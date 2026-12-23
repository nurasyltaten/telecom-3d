"""Turns a viewer's link into a track using official oEmbed endpoints only.

The viewer's URL is parsed, never fetched: we extract an id, rebuild a canonical
URL and send it as a parameter to a fixed host. That rules out SSRF.
"""
import logging
import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlsplit

import httpx

from ...errors import DomainError

log = logging.getLogger("nexora.music")
YT_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"}
SC_HOSTS = {"soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"}
SC_RESERVED = {"sets", "discover", "search", "you", "stream", "upload", "charts", "pages"}
OEMBED = {"youtube": "https://www.youtube.com/oembed", "soundcloud": "https://soundcloud.com/oembed"}


@dataclass(frozen=True)
class Track:
    source: str
    external_id: str
    url: str
    title: str = ""
    artist: str = ""
    cover_url: str | None = None


def parse_link(url: str) -> Track:
    url = url.strip()
    if "://" not in url:
        url = "https://" + url
    try:
        p = urlsplit(url)
        host = (p.hostname or "").lower()
        port = p.port
    except ValueError:
        raise DomainError("bad_link", "Это не похоже на ссылку", 422) from None
    if p.scheme not in ("http", "https") or p.username or port not in (None, 80, 443):
        raise DomainError("bad_link", "Это не похоже на ссылку", 422)
    parts = [x for x in p.path.split("/") if x]
    vid = None
    if host == "youtu.be" and parts:
        vid = parts[0]
    elif host in YT_HOSTS:
        if parts == ["watch"]:
            vid = parse_qs(p.query).get("v", [None])[0]
        elif len(parts) == 2 and parts[0] in ("shorts", "embed", "live"):
            vid = parts[1]
    if vid and re.fullmatch(r"[A-Za-z0-9_-]{11}", vid):
        return Track("youtube", vid, f"https://www.youtube.com/watch?v={vid}")
    if host in SC_HOSTS and len(parts) == 2 and parts[0] not in SC_RESERVED and parts[1] not in SC_RESERVED:
        if all(re.fullmatch(r"[A-Za-z0-9_-]{1,100}", x) for x in parts):
            path = "/".join(parts).lower()
            return Track("soundcloud", path, f"https://soundcloud.com/{path}")
    if host.endswith("spotify.com") or host == "music.apple.com":
        raise DomainError("unsupported_source", "Spotify и Apple Music не разрешают воспроизведение в эфире. "
                          "Найдите трек на YouTube или SoundCloud.", 422)
    raise DomainError("unsupported_source", "Нужна ссылка на видео YouTube или трек SoundCloud", 422)


LINK = re.compile(r"(?<![\w.-])(?:https?://)?(?:[a-z]+\.)?(?:youtube\.com|youtu\.be|soundcloud\.com)/[^\s<>\"'«»]+", re.I)


def split_link(text: str) -> tuple[str, str | None]:
    """Takes the first playable link out of a message, so it is not shown on air."""
    for m in LINK.finditer(text):
        try:
            url = parse_link(m.group().rstrip(".,;:!?)…")).url
        except DomainError:
            continue
        return " ".join((text[:m.start()] + " " + text[m.end():]).split()), url
    return text, None


class MusicResolver:
    def __init__(self, transport: httpx.AsyncBaseTransport | None = None):
        self.transport = transport

    async def resolve(self, url: str) -> Track:
        t = parse_link(url)
        try:
            async with httpx.AsyncClient(timeout=6, transport=self.transport) as c:
                r = await c.get(OEMBED[t.source], params={"url": t.url, "format": "json"})
        except httpx.HTTPError as e:
            log.warning("oEmbed unavailable", extra={"ctx": {"source": t.source, "error": type(e).__name__}})
            raise DomainError("source_unavailable", "Музыкальный сервис не отвечает. Попробуйте позже.", 502) from None
        if r.status_code in (400, 401, 403, 404):
            raise DomainError("track_unavailable", "Трек недоступен: удалён, закрыт или его нельзя встраивать", 422)
        try:
            data = r.raise_for_status().json()
            title, artist = str(data["title"]), str(data.get("author_name") or "")
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            raise DomainError("source_unavailable", "Музыкальный сервис вернул ошибку. Попробуйте позже.", 502) from None
        cover = None
        if t.source == "youtube":
            artist = artist.removesuffix(" - Topic")
            cover = f"https://i.ytimg.com/vi/{t.external_id}/hqdefault.jpg"
        else:
            title = title.removesuffix(f" by {artist}")
            thumb = str(data.get("thumbnail_url") or "")
            u = urlsplit(thumb)
            if u.scheme == "https" and (u.hostname or "").endswith(".sndcdn.com"):
                cover = thumb
        return Track(t.source, t.external_id, t.url, title[:200], artist[:120], cover)


resolver = MusicResolver()
