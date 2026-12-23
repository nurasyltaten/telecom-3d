"""Kaspi notifications sent by the iPhone itself through Apple's Shortcuts app.

The owner makes an automation "when Kaspi notifies me, send its text to this address"
(iOS 27), or a shortcut that reads the screen on demand. The address holds a key that can
report texts and nothing else. The result is an UNVERIFIED hint like any other.
"""
import hashlib
import json
import secrets
from collections import deque
from dataclasses import dataclass, field
from urllib.parse import parse_qsl

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import now
from ..models import Channel, Integration
from ..schemas import SignalIn, iso
from . import kaspi_text, signals
from .auth import sha

KIND = "iphone"


@dataclass
class Counts:
    got: int = 0
    found: int = 0
    missed: deque = field(default_factory=lambda: deque(maxlen=5))  # memory only, shown to the owner alone


counts: dict[str, Counts] = {}


def text_of(body: bytes, content_type: str) -> str:
    """Shortcuts can send JSON, a form or plain text; the owner may name the fields as they like."""
    raw = body.decode("utf-8", "replace")
    parts: list[str] = []

    def walk(v) -> None:
        if isinstance(v, dict):
            for x in v.values():
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)
        elif isinstance(v, str):
            parts.append(v)

    if "x-www-form-urlencoded" in content_type:
        parts = [v for _, v in parse_qsl(raw)]
    else:
        try:
            walk(json.loads(raw))
        except (ValueError, RecursionError):
            parts = [raw]
    return "\n".join(p.strip() for p in parts if p.strip()).replace("\x00", "")[:8000]


async def _row(db: AsyncSession, ch: Channel) -> Integration | None:
    return await db.scalar(select(Integration).where(Integration.channel_id == ch.id, Integration.kind == KIND))


async def new_key(db: AsyncSession, ch: Channel) -> str:
    i = await _row(db, ch)
    if not i:
        db.add(i := Integration(channel_id=ch.id, kind=KIND, config={}))
    raw = secrets.token_urlsafe(18)
    i.key_hash, i.enabled, i.last_seen_at = sha(raw), True, None
    counts[ch.id] = Counts()
    return raw


async def off(db: AsyncSession, ch: Channel) -> None:
    if i := await _row(db, ch):
        i.key_hash, i.enabled = None, False
    counts.pop(ch.id, None)


async def find(db: AsyncSession, key: str) -> tuple[Integration, Channel] | None:
    row = (await db.execute(select(Integration, Channel).join(Channel, Channel.id == Integration.channel_id).where(
        Integration.kind == KIND, Integration.key_hash == sha(key), Integration.enabled.is_(True)))).first()
    return (row[0], row[1]) if row else None


async def receive(db: AsyncSession, i: Integration, ch: Channel, text: str) -> str:
    at = i.last_seen_at = now()
    c = counts.setdefault(ch.id, Counts())
    c.got += 1
    p = kaspi_text.parse_screen(text)
    if not p:
        if text:
            c.missed.append(text[:600])
        return "ignored"
    # A repeated send within seconds is one event; a later equal transfer is another.
    key = hashlib.sha256(f"{i.id}|{int(at.timestamp()) // 10}|{p}".encode()).hexdigest()
    new = await signals.receive(db, ch, None, SignalIn(
        fingerprint=key, amount_minor=p.amount_minor, sender_name=p.sender, music_url=p.song, posted_at=at), source="iPhone")
    c.found += new
    return "unverified" if new else "duplicate"


async def view(db: AsyncSession, ch: Channel) -> dict:
    i, c = await _row(db, ch), counts.get(ch.id, Counts())
    return {"enabled": bool(i and i.enabled), "last_seen_at": iso(i.last_seen_at) if i else None,
            "got": c.got, "found": c.found, "missed": list(c.missed)}
