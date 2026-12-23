import secrets
import uuid
from datetime import datetime

from sqlalchemy import JSON, BigInteger, Boolean, ForeignKey, Index, Integer, String, Text, UniqueConstraint, text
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
    __tablename__ = "auth_sessions"
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(UTC_)


class Channel(Id, Base):
    __tablename__ = "channels"
    owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    slug: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(60))
    settings: Mapped[dict] = mapped_column(JSON, default=dict)  # validated by schemas.ChannelSettings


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
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(String(12), default="pending")
    provider: Mapped[str | None] = mapped_column(String(20))
    external_id: Mapped[str | None] = mapped_column(String(64))
    alert_held: Mapped[bool] = mapped_column(Boolean, default=False)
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
