"""Kaspi notifications of an iPhone, read on the streamer's own Windows computer.

iOS sends notifications to a paired computer itself, Microsoft's Phone Link shows them, and
Windows lets a program read shown notifications once the person allows it in the settings.
Works only when the server runs on that computer. Only toasts of Phone Link are looked at,
and what is found is an UNVERIFIED hint like any other.
"""
import asyncio
import hashlib
import logging
import sys
from collections import deque
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime

from sqlalchemy import select

from ..config import get_config
from ..db import Session, commit, now
from ..errors import DomainError
from ..models import Channel, Integration
from ..schemas import SignalIn, iso
from . import kaspi_text, signals

log = logging.getLogger("nexora.phone_link")
KIND = "phone_link"
APPS = ("microsoft.yourphone", "microsoftwindows.crossdevice")
EVERY = 2


@dataclass(frozen=True)
class Toast:
    id: int
    app: str
    at: datetime
    text: str


@dataclass
class Status:
    access: str = "unknown"  # unknown | allowed | denied | missing
    phone: int = 0
    kaspi: int = 0
    found: int = 0
    # Kaspi texts that were not understood: memory only, shown to the owner alone.
    missed: deque = field(default_factory=lambda: deque(maxlen=5))
    seen: deque = field(default_factory=lambda: deque(maxlen=2000))


status: dict[str, Status] = {}


def _init() -> None:
    if sys.platform == "win32":
        try:
            from winrt.runtime import ApartmentType, init_apartment
            init_apartment(ApartmentType.MULTI_THREADED)
        except (ImportError, OSError):
            pass  # not installed (reported by read) or already initialised


_one = ThreadPoolExecutor(1, "phone-link", _init)  # Windows objects stay in one thread


def available() -> bool:
    return sys.platform == "win32" and get_config().env != "production"


def _read_windows(ask: bool) -> tuple[str, list[Toast]]:
    try:
        from winrt.windows.ui.notifications import NotificationKinds
        from winrt.windows.ui.notifications.management import UserNotificationListener, UserNotificationListenerAccessStatus as Access
    except ImportError:
        return "missing", []
    listener = UserNotificationListener.current
    access = listener.request_access_async().get() if ask else listener.get_access_status()
    if access != Access.ALLOWED:
        return "denied" if access == Access.DENIED else "unknown", []
    out = []
    for n in listener.get_notifications_async(NotificationKinds.TOAST).get():
        try:
            app = n.app_info.app_user_model_id
            if not app.lower().startswith(APPS):
                continue
            lines = [t.text for b in n.notification.visual.bindings for t in b.get_text_elements()]
            at = n.creation_time
            out.append(Toast(int(n.id), app, at if at.tzinfo else at.replace(tzinfo=UTC), "\n".join(lines)))
        except (OSError, AttributeError):  # it was dismissed while we were reading
            continue
    return "allowed", out


read: Callable[[bool], tuple[str, list[Toast]]] = _read_windows


async def poll(ask: bool = False) -> None:
    async with Session() as db:
        rows = (await db.execute(select(Integration, Channel).join(Channel, Channel.id == Integration.channel_id)
                                 .where(Integration.kind == KIND, Integration.enabled.is_(True)))).all()
        if not rows:
            return
        await db.commit()
        access, toasts = await asyncio.get_running_loop().run_in_executor(_one, read, ask)
        for i, ch in rows:
            st = status.setdefault(ch.id, Status())
            st.access = access
            since = datetime.fromisoformat(i.config["since"])
            for t in toasts:
                if t.at < since:
                    continue
                key = hashlib.sha256(f"{t.id}|{t.at.isoformat()}|{t.text}".encode()).hexdigest()
                if key in st.seen:
                    continue
                st.seen.append(key)
                st.phone += 1
                p = kaspi_text.parse(t.text)
                if "kaspi" not in t.text.lower():
                    if p:  # maybe Kaspi without its name: show it to the owner instead of guessing
                        st.missed.append(t.text[:400])
                    continue
                st.kaspi += 1
                if not p:
                    st.missed.append(t.text[:400])
                    continue
                try:
                    await signals.receive(db, ch, None, SignalIn(
                        fingerprint=key, amount_minor=p.amount_minor, sender_name=p.sender, music_url=p.song, posted_at=t.at))
                    await commit(db)
                    st.found += 1
                except DomainError as e:  # too old
                    log.info("Toast skipped", extra={"ctx": {"code": e.code}})


async def run() -> None:
    failed = False
    while True:
        try:
            await poll()
            failed = False
        except Exception:
            if not failed:  # once, not every two seconds
                log.exception("Phone Link reading failed")
            failed = True
        await asyncio.sleep(EVERY)


async def switch(db, ch: Channel, on: bool) -> None:
    i = await db.scalar(select(Integration).where(Integration.channel_id == ch.id, Integration.kind == KIND))
    if not i:
        db.add(i := Integration(channel_id=ch.id, kind=KIND, config={}))
    if on and not i.enabled:
        i.config = {"since": iso(now())}
        status[ch.id] = Status()
    i.enabled = on
    if not on:
        status.pop(ch.id, None)


async def view(db, ch: Channel) -> dict:
    on = await db.scalar(select(Integration.enabled).where(Integration.channel_id == ch.id, Integration.kind == KIND))
    st = status.get(ch.id, Status())
    return {"available": available(), "enabled": bool(on), "access": st.access, "phone": st.phone, "kaspi": st.kaspi,
            "found": st.found, "missed": list(st.missed)}
