from collections.abc import AsyncIterator
from datetime import UTC, datetime

from sqlalchemy import DateTime, MetaData, event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.types import TypeDecorator

from .config import get_config
from .realtime.hub import hub


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention={
        "ix": "ix_%(table_name)s_%(column_0_N_name)s",
        "uq": "uq_%(table_name)s_%(column_0_N_name)s",
        "fk": "fk_%(table_name)s_%(column_0_name)s",
        "pk": "pk_%(table_name)s",
    })


class UTC_(TypeDecorator):
    """Timezone-aware UTC on every database (SQLite drops the zone)."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, v, dialect):
        return v.astimezone(UTC) if v else v

    def process_result_value(self, v, dialect):
        if v is None:
            return v
        return v.replace(tzinfo=UTC) if v.tzinfo is None else v.astimezone(UTC)


def now() -> datetime:
    return datetime.now(UTC)


def make_engine(url: str):
    if url.startswith("sqlite"):
        eng = create_async_engine(url, connect_args={"timeout": 15})

        @event.listens_for(eng.sync_engine, "connect")
        def _pragmas(conn, _):
            cur = conn.cursor()
            cur.execute("PRAGMA journal_mode=WAL")
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()
            # Let SQLAlchemy control transactions, otherwise SAVEPOINT is broken in sqlite3.
            conn.isolation_level = None

        @event.listens_for(eng.sync_engine, "begin")
        def _begin(conn):
            # Take the write lock up front: writers wait for each other instead of failing midway.
            conn.exec_driver_sql("BEGIN IMMEDIATE")

        return eng
    return create_async_engine(url, pool_pre_ping=True, pool_size=10, max_overflow=20)


engine = make_engine(get_config().database_url)
Session = async_sessionmaker(engine, expire_on_commit=False)


async def get_db() -> AsyncIterator[AsyncSession]:
    async with Session() as s:
        yield s


def emit(db: AsyncSession, channel_id: str, type_: str, data: dict | None = None, to: str = "admin") -> None:
    """Queue an event. It is sent only after the transaction commits (see `commit`)."""
    db.info.setdefault("events", []).append((channel_id, type_, data or {}, frozenset(to.split())))


async def commit(db: AsyncSession) -> None:
    events = db.info.pop("events", [])
    await db.commit()
    for e in events:
        await hub.publish(*e)
