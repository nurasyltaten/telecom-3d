"""Validated input and configuration. Anything a user can store passes through here."""
import unicodedata
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit
from zoneinfo import available_timezones

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator


def _clean(v: str) -> str:
    # Drop control and direction-override characters: they can break or spoof on-air text.
    v = "".join(c for c in unicodedata.normalize("NFC", v)
                if unicodedata.category(c) not in ("Cc", "Cf", "Cs", "Co") or c == "\u200d")
    return " ".join(v.split())


def _text(max_len: int, min_len: int = 0):
    def check(v: str) -> str:
        v = _clean(v)
        if len(v) < min_len:
            raise ValueError("Заполните поле")
        if len(v) > max_len:
            raise ValueError(f"Не длиннее {max_len} символов")
        return v
    return Annotated[str, Field(max_length=max_len * 4), AfterValidator(check)]


Name = _text(40, 1)
Message = _text(300)
Title = _text(80, 1)
Amount = Annotated[int, Field(gt=0, le=10_000_000_000)]  # tiyn, up to 100 000 000 ₸
Color = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
Slug = Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{2,31}$")]
Id = Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]
AlertStyle = Literal["neon", "cyber", "royal", "portal", "minimal"]
Sound = Literal["none", "pulse", "impact", "fanfare", "warp", "chime"]
Period = Literal["stream", "day", "week", "all"]


class In(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- auth -------------------------------------------------------------------
class DeviceInfo(In):
    kind: Literal["browser", "desktop", "mobile"] = "browser"
    name: _text(60) = ""
    platform: Literal["windows", "android", "ios", "macos", "linux", "other"] = "other"


class Register(In):
    device: DeviceInfo | None = None
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    channel_name: _text(60, 1)
    slug: Slug

    @field_validator("email")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.lower()


class Login(In):
    device: DeviceInfo | None = None
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)


class PasswordChange(In):
    current: str = Field(max_length=128)
    new: str = Field(min_length=10, max_length=128)


# --- settings ---------------------------------------------------------------
def _kaspi_link(v: str) -> str:
    v = v.strip()
    if v:
        p = urlsplit(v)
        host = p.hostname or ""
        if p.scheme != "https" or p.username or not (host == "kaspi.kz" or host.endswith(".kaspi.kz")):
            raise ValueError("Нужна ссылка вида https://pay.kaspi.kz/…")
    return v


class DonationSettings(In):
    enabled: bool = True
    min_amount_minor: Amount = 10_000
    quick_amounts_minor: list[Amount] = Field([50_000, 100_000, 200_000, 500_000], max_length=8)
    kaspi_link: Annotated[str, Field(max_length=300), AfterValidator(_kaspi_link)] = ""
    instructions: _text(400) = ""
    intent_ttl_hours: int = Field(24, ge=1, le=168)
    # Applies to automatic confirmations; manual confirmation is already a review.
    hold_auto_alerts: bool = False
    blocked_words: list[_text(40, 1)] = Field([], max_length=200)


class AlertTier(In):
    min_amount_minor: int = Field(ge=0, le=10_000_000_000)
    style: AlertStyle
    sound: Sound
    duration_ms: int = Field(ge=2000, le=20_000)


class AlertSettings(In):
    enabled: bool = True
    volume: float = Field(0.7, ge=0, le=1)
    tiers: list[AlertTier] = Field([
        AlertTier(min_amount_minor=0, style="minimal", sound="chime", duration_ms=5000),
        AlertTier(min_amount_minor=100_000, style="neon", sound="pulse", duration_ms=6000),
        AlertTier(min_amount_minor=300_000, style="portal", sound="warp", duration_ms=7000),
        AlertTier(min_amount_minor=700_000, style="cyber", sound="impact", duration_ms=8000),
        AlertTier(min_amount_minor=1_500_000, style="royal", sound="fanfare", duration_ms=10_000),
    ], min_length=1, max_length=8)

    @model_validator(mode="after")
    def _ordered(self):
        self.tiers.sort(key=lambda t: t.min_amount_minor)
        mins = [t.min_amount_minor for t in self.tiers]
        if len(set(mins)) != len(mins):
            raise ValueError("Пороги уровней должны отличаться")
        if mins[0] != 0:
            raise ValueError("Первый уровень должен начинаться с 0 ₸")
        return self


class MusicSettings(In):
    enabled: bool = True
    auto_approve: bool = False
    auto_advance: bool = True
    max_active_per_viewer: int = Field(2, ge=1, le=20)
    max_queue: int = Field(30, ge=1, le=200)
    max_track_seconds: int = Field(360, ge=30, le=3600)
    volume: int = Field(60, ge=0, le=100)
    paused: bool = False
    # A link in the message of a confirmed donation of at least this sum orders the song.
    from_donations: bool = True
    min_donation_minor: Amount = 10_000


class ChannelSettings(In):
    timezone: str = "Asia/Almaty"
    donations: DonationSettings = DonationSettings()
    alerts: AlertSettings = AlertSettings()
    music: MusicSettings = MusicSettings()

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str) -> str:
        if v not in available_timezones():
            raise ValueError("Неизвестный часовой пояс")
        return v


class ChannelUpdate(In):
    name: _text(60, 1)
    slug: Slug
    settings: ChannelSettings


# --- donations --------------------------------------------------------------
class DonationIntent(In):
    donor_name: _text(40) = ""
    anonymous: bool = False
    message: Message = ""
    amount_minor: Amount

    @model_validator(mode="after")
    def _who(self):
        if not self.anonymous and not self.donor_name:
            raise ValueError("Укажите имя или выберите анонимный донат")
        return self


class ManualDonation(DonationIntent):
    receipt: str | None = Field(None, pattern=r"^[0-9A-Za-z-]{3,40}$")
    allow_duplicate: bool = False


class DonationConfirm(In):
    amount_minor: Amount | None = None  # what actually arrived, if it differs
    receipt: str | None = Field(None, pattern=r"^[0-9A-Za-z-]{3,40}$")


class Reason(In):
    reason: _text(200) = ""


class DonationEdit(In):
    donor_name: Name
    message: Message = ""


class AlertTest(In):
    style: AlertStyle
    sound: Sound = "none"
    duration_ms: int = Field(6000, ge=2000, le=20_000)
    donor_name: Name = "Тестовый донат"
    message: Message = ""
    amount_minor: Amount = 500_000


# --- streams, goals ---------------------------------------------------------
class StreamStart(In):
    title: Title


class GoalIn(In):
    title: Title
    target_minor: Amount
    offset_minor: int = Field(0, ge=0, le=10_000_000_000)


# --- music ------------------------------------------------------------------
class MusicLink(In):
    url: str = Field(min_length=8, max_length=500)


class MusicSubmit(MusicLink):
    requested_by: Name


class QueueOrder(In):
    ids: list[Id] = Field(max_length=200)


class PlayerControl(In):
    paused: bool | None = None
    volume: int | None = Field(None, ge=0, le=100)


class PlayerEvent(In):
    request_id: Id
    event: Literal["ended", "failed"]


# --- overlays ---------------------------------------------------------------
Font = Literal["onest", "unbounded", "jetbrains", "playfair", "rubik"]


class ElementStyle(In):
    font: Font = "onest"
    text: Color = "#F4F6F8"
    accent: Color = "#C8FF4D"
    background: Color = "#0E1013"
    background_opacity: float = Field(0.72, ge=0, le=1)
    opacity: float = Field(1, ge=0, le=1)
    radius: int = Field(20, ge=0, le=80)
    scale: float = Field(1, ge=0.5, le=3)


class ElementProps(In):
    title: _text(60) = ""
    period: Period = "stream"
    limit: Literal[1, 3, 5, 10, 50] = 10
    goal_id: Id | None = None
    show_amounts: bool = True


class Element(In):
    id: str = Field(pattern=r"^[0-9a-zA-Z_-]{1,40}$")
    type: Literal["alerts", "leaderboard", "music_player", "music_queue", "goal", "recent"]
    x: float = Field(ge=-4000, le=8000)
    y: float = Field(ge=-4000, le=8000)
    w: float = Field(ge=40, le=8000)
    h: float = Field(ge=40, le=8000)
    style: ElementStyle = ElementStyle()
    props: ElementProps = ElementProps()


class SceneIn(In):
    name: _text(60, 1)
    width: int = Field(ge=200, le=4000)
    height: int = Field(ge=200, le=4000)
    elements: list[Element] = Field([], max_length=20)

    @model_validator(mode="after")
    def _unique(self):
        if len({e.id for e in self.elements}) != len(self.elements):
            raise ValueError("Повторяющийся id элемента")
        if sum(e.type == "alerts" for e in self.elements) > 1 or sum(e.type == "music_player" for e in self.elements) > 1:
            raise ValueError("В сцене может быть только один блок алертов и один плеер")
        return self


class KaspiPayIn(In):
    enabled: bool
    allowed_ips: list[Annotated[str, Field(max_length=64)]] = Field(["194.187.247.152"], max_length=10)

    @field_validator("allowed_ips")
    @classmethod
    def _ips(cls, v: list[str]) -> list[str]:
        import ipaddress
        return [str(ipaddress.ip_network(i.strip(), strict=False)) for i in v]


# --- devices and remote control ---------------------------------------------
Secret = Annotated[str, Field(min_length=20, max_length=64, pattern=r"^[0-9A-Za-z_-]+$")]


class PairClaim(In):
    secret: Secret
    name: _text(60, 1)
    platform: Literal["android", "ios", "other"]


class PairPoll(In):
    claim: Secret


class MonitorStatus(In):
    listening: bool


class SignalIn(In):
    """Only parsed fields: the notification text (it may show a balance) stays on the phone."""

    fingerprint: str = Field(pattern=r"^[0-9a-f]{64}$")
    amount_minor: Amount
    sender_name: _text(60) = ""
    music_url: str | None = Field(None, max_length=300)
    posted_at: datetime

    @field_validator("posted_at")
    @classmethod
    def _aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("Нужно время с часовым поясом")
        return v


class NoArgs(In):
    pass


class IdArg(In):
    id: Id


class PausedArg(In):
    paused: bool


class VolumeArg(In):
    volume: int = Field(ge=0, le=100)


class EnabledArg(In):
    enabled: bool


class OverlayArg(IdArg, EnabledArg):
    pass


class GoalArg(GoalIn):
    id: Id | None = None


class DonationArg(IdArg, DonationConfirm):
    pass


class SignalConfirm(In):
    """Either an existing request to confirm, or who to credit."""

    id: Id
    donation_id: Id | None = None
    donor_name: _text(40) = ""
    anonymous: bool = False
    amount_minor: Amount | None = None
    receipt: str | None = Field(None, pattern=r"^[0-9A-Za-z-]{3,40}$")
    play_music: bool = True
    checked_in_kaspi: Literal[True]  # the streamer saw the money in the bank's own app

    @model_validator(mode="after")
    def _who(self):
        if not self.donation_id and not self.anonymous and not self.donor_name:
            raise ValueError("Укажите имя или выберите анонимный донат")
        return self


class CommandIn(In):
    id: str = Field(pattern=r"^[0-9a-f]{32}$")
    kind: str = Field(max_length=24)
    args: dict = Field(default_factory=dict)


class Page(BaseModel):
    items: list
    total: int


def iso(d: datetime | None) -> str | None:
    return d.isoformat() if d else None
