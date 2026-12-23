from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from ..db import now


def day_start(tz: str, days_ago: int = 0) -> datetime:
    """Local midnight in the channel timezone, as UTC."""
    local = now().astimezone(ZoneInfo(tz)).date() - timedelta(days=days_ago)
    return datetime(local.year, local.month, local.day, tzinfo=ZoneInfo(tz)).astimezone(UTC)


def week_start(tz: str) -> datetime:
    return day_start(tz, now().astimezone(ZoneInfo(tz)).weekday())
