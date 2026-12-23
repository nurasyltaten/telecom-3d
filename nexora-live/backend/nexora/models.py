import secrets
import uuid
from datetime import datetime

from sqlalchemy import JSON, BigInteger, Boolean, ForeignKey, Index, Integer, String, Text, UniqueConstraint, false, text, true
from sqlalchemy.orm import Mapped, mapped_column

from .db import UTC_, Base, now


def uid() -> str:
    return uuid.uuid4().hex


def token() -> str:
    return secrets.token_urlsafe(24)


class Id:
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=uid)
    created_at: Mapped[datetime] = mapped_column(UTC_, default=now)


def channel_fk():
    return mapped_column(ForeignKey("channels.id", ondelete="CASCADE"), index=True)


class User(Id, Base):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))


class AuthSession(Id, Base):
    """A signed-in device: a browser, the Windows app or a phone. Deleting the row signs it out."""

    __tablename__ = "auth_sessions"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(UTC_)
    kind: Mapped[str] = mapped_column(String(10), default="browser", server_default="browser")  # browser | desktop | mobile
    name: Mapped[str] = mapped_column(String(60), default="Браузер", server_default="Браузер")
    platform: Mapped[str] = mapped_column(String(10), default="other", server_default="other")
    online: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    seen_at: Mapped[datetime | None] = mapped_column(UTC_)
    # Kaspi Monitor on Android: a separate key that can only report notifications.
    monitor_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    monitor_listening: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    monitor_seen_at: Mapped[datetime | None] = mapped_column(UTC_)


class Pairing(Id, Base):
    """One QR code. Lives for minutes and connects at most one phone."""

    __tablename__ = "pairings"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    secret_hash: Mapped[str] = mapped_column(String(64), unique=True)
    claim_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    status: Mapped[str] = mapped_column(String(10), default="open")  # open | claimed | approved | denied | done
    match_code: Mapped[str | None] = mapped_column(String(4))
    name: Mapped[str] = mapped_column(String(60), default="")
    platform: Mapped[str] = mapped_column(String(10), default="other")
    expires_at: Mapped[datetime] = mapped_column(UTC_)


class Channel(Id, Base):
    __tablename__ = "channels"
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    slug: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(60))
    settings: Mapped[dict] = mapped_column(JSON, default=dict)  # validated by schemas.ChannelSettings
    # The owner declared being an adult entitled to accept payments. NULL = money features are off.
    operator_confirmed_at: Mapped[datetime | None] = mapped_column(UTC_)


class ControlState(Base):
    """Live switch of a channel. Its row lock orders PAUSE/RESUME against new donations."""

    __tablename__ = "control_states"
    channel_id: Mapped[str] = mapped_column(ForeignKey("channels.id", ondelete="CASCADE"), primary_key=True)
    paused: Mapped[bool] = mapped_column(Boolean, default=False)
    revision: Mapped[int] = mapped_column(Integer, default=0)
    changed_at: Mapped[datetime] = mapped_column(UTC_, default=now)
    changed_by: Mapped[str] = mapped_column(String(60), default="")


class Command(Id, Base):
    """Journal of remote commands. `client_id` is chosen by the sender, so a resend runs once."""

    __tablename__ = "commands"
    channel_id: Mapped[str] = mapped_column(ForeignKey("channels.id", ondelete="CASCADE"))
    client_id: Mapped[str] = mapped_column(String(32))
    device_id: Mapped[str] = mapped_column(String(32))  # no FK: the journal outlives devices
    device_name: Mapped[str] = mapped_column(String(60))
    device_kind: Mapped[str] = mapped_column(String(10))
    kind: Mapped[str] = mapped_column(String(24))
    args: Mapped[dict] = mapped_column(JSON, default=dict)
    ok: Mapped[bool] = mapped_column(Boolean, default=True)
    error: Mapped[str | None] = mapped_column(String(200))
    acked_at: Mapped[datetime | None] = mapped_column(UTC_)
    acked_by: Mapped[str | None] = mapped_column(String(60))
    __table_args__ = (UniqueConstraint("channel_id", "client_id"), Index("ix_commands_feed", "channel_id", "created_at"))


class PaymentSignal(Id, Base):
    """A Kaspi notification seen on a phone. A hint for the streamer, never a proof of payment."""

    __tablename__ = "payment_signals"
    channel_id: Mapped[str] = mapped_column(ForeignKey("channels.id", ondelete="CASCADE"))
    fingerprint: Mapped[str] = mapped_column(String(64))
    sender_name: Mapped[str | None] = mapped_column(String(60))
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    music_url: Mapped[str | None] = mapped_column(String(300))
    posted_at: Mapped[datetime] = mapped_column(UTC_)
    device_name: Mapped[str] = mapped_column(String(60))
    seen_by: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(12), default="unverified")  # unverified | confirmed | dismissed
    donation_id: Mapped[str | None] = mapped_column(ForeignKey("donations.id", ondelete="SET NULL"))
    __table_args__ = (UniqueConstraint("channel_id", "fingerprint"), Index("ix_signals_feed", "channel_id", "status", "posted_at"))

class Stream(Id, Base):
    __tablename__ = "streams"
    channel_id: Mapped[str] = channel_fk()
    title: Mapped[str] = mapped_column(String(100))
    started_at: Mapped[datetime] = mapped_column(UTC_, default=now)
    ended_at: Mapped[datetime | None] = mapped_column(UTC_)
    __table_args__ = (
        Index("uq_streams_one_live", "channel_id", unique=True,
              sqlite_where=text("ended_at IS NULL"), postgresql_where=text("ended_at IS NULL")),
    )


class Donation(Id, Base):
    __tablename__ = "donations"
    channel_id: Mapped[str] = mapped_column(ForeignKey("channels.id", ondelete="CASCADE"))
    stream_id: Mapped[str | None] = mapped_column(ForeignKey("streams.id", ondelete="SET NULL"), index=True)
    code: Mapped[str] = mapped_column(String(8))
    donor_name: Mapped[str] = mapped_column(String(40))
    donor_key: Mapped[str | None] = mapped_column(String(80))  # NULL = anonymous
    message: Mapped[str] = mapped_column(String(300), default="")
    music_url: Mapped[str | None] = mapped_column(String(300))  # song asked for in the message
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(12), default="pending")
    provider: Mapped[str | None] = mapped_column(String(20))
    external_id: Mapped[str | None] = mapped_column(String(64))
    alert_held: Mapped[bool] = mapped_column(Boolean, default=False)
    # Confirmed while the system was paused: goes on air on RESUME.
    alert_paused: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    aired_at: Mapped[datetime | None] = mapped_column(UTC_)
    confirmed_at: Mapped[datetime | None] = mapped_column(UTC_)
    __table_args__ = (
        UniqueConstraint("channel_id", "code"),
        UniqueConstraint("channel_id", "provider", "external_id"),
        Index("ix_donations_feed", "channel_id", "status", "confirmed_at"),
    )


class DonationEvent(Id, Base):
    """Append-only audit trail of every donation."""

    __tablename__ = "donation_events"
    donation_id: Mapped[str] = mapped_column(ForeignKey("donations.id", ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String(20))
    actor: Mapped[str] = mapped_column(String(20))  # viewer | streamer | kaspi_pay | system
    detail: Mapped[str] = mapped_column(String(300), default="")


class Goal(Id, Base):
    __tablename__ = "goals"
    channel_id: Mapped[str] = channel_fk()
    title: Mapped[str] = mapped_column(String(80))
    target_minor: Mapped[int] = mapped_column(BigInteger)
    offset_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    featured: Mapped[bool] = mapped_column(Boolean, default=False)
    started_at: Mapped[datetime] = mapped_column(UTC_, default=now)
    completed_at: Mapped[datetime | None] = mapped_column(UTC_)
    archived_at: Mapped[datetime | None] = mapped_column(UTC_)


class MusicRequest(Id, Base):
    __tablename__ = "music_requests"
    channel_id: Mapped[str] = mapped_column(ForeignKey("channels.id", ondelete="CASCADE"))
    source: Mapped[str] = mapped_column(String(16))
    external_id: Mapped[str] = mapped_column(String(200))
    url: Mapped[str] = mapped_column(String(300))
    title: Mapped[str] = mapped_column(String(200))
    artist: Mapped[str] = mapped_column(String(120), default="")
    cover_url: Mapped[str | None] = mapped_column(Text)
    requested_by: Mapped[str] = mapped_column(String(40))
    viewer_hash: Mapped[str | None] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(12), default="pending")
    position: Mapped[int] = mapped_column(Integer, default=0)
    started_at: Mapped[datetime | None] = mapped_column(UTC_)
    ended_at: Mapped[datetime | None] = mapped_column(UTC_)
    __table_args__ = (
        Index("ix_music_queue", "channel_id", "status", "position"),
        Index("uq_music_one_playing", "channel_id", unique=True,
              sqlite_where=text("status = 'playing'"), postgresql_where=text("status = 'playing'")),
    )


class OverlayScene(Id, Base):
    __tablename__ = "overlay_scenes"
    channel_id: Mapped[str] = channel_fk()
    name: Mapped[str] = mapped_column(String(60))
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    elements: Mapped[list] = mapped_column(JSON, default=list)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    token: Mapped[str] = mapped_column(String(48), unique=True, default=token)


class OverlayPreset(Id, Base):
    __tablename__ = "overlay_presets"
    channel_id: Mapped[str] = channel_fk()
    name: Mapped[str] = mapped_column(String(60))
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    elements: Mapped[list] = mapped_column(JSON, default=list)


class Integration(Id, Base):
    __tablename__ = "integrations"
    channel_id: Mapped[str] = channel_fk()
    kind: Mapped[str] = mapped_column(String(20))
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    key_hash: Mapped[str | None] = mapped_column(String(64), unique=True)
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    last_seen_at: Mapped[datetime | None] = mapped_column(UTC_)
    __table_args__ = (UniqueConstraint("channel_id", "kind"),)
