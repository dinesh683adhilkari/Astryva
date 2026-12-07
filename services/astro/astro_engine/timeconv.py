"""Local civil time -> UTC using the IANA tz database (historical offsets included).

The offset in force on the birth date is used, never today's offset. Example: Asia/Kathmandu
was UTC+05:30 until 1986 and UTC+05:45 afterwards.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


class TimeConversionError(ValueError):
    """Raised when a local time cannot be mapped to a single UTC instant."""

    def __init__(self, code: str, message: str, details: dict | None = None):
        super().__init__(message)
        self.code = code
        self.details = details or {}


@dataclass(frozen=True)
class ResolvedTime:
    utc: datetime
    local: datetime
    utc_offset_minutes: int
    timezone: str
    was_ambiguous: bool


def get_zone(tz_name: str) -> ZoneInfo:
    try:
        return ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise TimeConversionError("unknown_timezone", f"Unknown IANA timezone: {tz_name!r}") from exc


def local_to_utc(d: date, t: time, tz_name: str, fold: int | None = None) -> ResolvedTime:
    """Convert a wall-clock time to UTC.

    ``fold`` selects between two instants when the clock was set back (0 = first, 1 = second).
    If the time is ambiguous and ``fold`` is None, an error is raised so the caller can ask the
    user instead of guessing. Times inside a forward clock change do not exist and are rejected.
    """
    zone = get_zone(tz_name)
    naive = datetime.combine(d, t.replace(tzinfo=None))

    first = naive.replace(tzinfo=zone, fold=0)
    second = naive.replace(tzinfo=zone, fold=1)
    off0, off1 = first.utcoffset(), second.utcoffset()
    assert off0 is not None and off1 is not None

    # Nonexistent: the round trip through UTC lands on a different wall time.
    roundtrip = first.astimezone(timezone.utc).astimezone(zone).replace(tzinfo=None)
    if roundtrip != naive:
        raise TimeConversionError(
            "nonexistent_local_time",
            "This local time did not exist in that timezone (clocks moved forward).",
            {"timezone": tz_name, "local": naive.isoformat()},
        )

    ambiguous = off0 != off1
    if ambiguous and fold is None:
        raise TimeConversionError(
            "ambiguous_local_time",
            "This local time occurred twice (clocks moved back). Choose which one.",
            {
                "timezone": tz_name,
                "local": naive.isoformat(),
                "options": [
                    {"fold": 0, "utc_offset_minutes": int(off0 / timedelta(minutes=1))},
                    {"fold": 1, "utc_offset_minutes": int(off1 / timedelta(minutes=1))},
                ],
            },
        )

    chosen = second if (ambiguous and fold == 1) else first
    offset = chosen.utcoffset()
    assert offset is not None
    return ResolvedTime(
        utc=chosen.astimezone(timezone.utc),
        local=chosen,
        utc_offset_minutes=int(offset / timedelta(minutes=1)),
        timezone=tz_name,
        was_ambiguous=ambiguous,
    )
