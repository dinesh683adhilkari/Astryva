"""Vimshottari dasha.

Method: the Moon's sidereal nakshatra determines the first mahadasha lord; the unelapsed
fraction of that nakshatra times the lord's years gives the balance at birth. Sub-periods
follow the same 9-lord sequence starting from the parent lord, each lasting
parent_length * lord_years / 120.

The year length is a convention; default is the Julian year (365.25 days).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from enum import Enum

from .constants import DASHA_SEQUENCE, DASHA_YEARS
from .vedic import nakshatra_of

TOTAL_YEARS = 120


class DashaYear(str, Enum):
    JULIAN = "julian"  # 365.25 days
    SIDEREAL = "sidereal"  # 365.256363 days
    SAVANA = "savana"  # 360 days

    @property
    def days(self) -> float:
        return {"julian": 365.25, "sidereal": 365.256363, "savana": 360.0}[self.value]


@dataclass
class DashaPeriod:
    lord: str
    level: int  # 1 = maha, 2 = antar, 3 = pratyantar
    start: datetime
    end: datetime
    children: list["DashaPeriod"] = field(default_factory=list)

    def to_dict(self) -> dict:
        out = {
            "lord": self.lord, "level": self.level,
            "start": self.start.isoformat(), "end": self.end.isoformat(),
        }
        if self.children:
            out["children"] = [c.to_dict() for c in self.children]
        return out


def _rotation(start_lord: str) -> list[str]:
    i = DASHA_SEQUENCE.index(start_lord)
    return list(DASHA_SEQUENCE[i:] + DASHA_SEQUENCE[:i])


def _subdivide(parent: DashaPeriod, depth: int, max_depth: int) -> None:
    if depth > max_depth:
        return
    total = parent.end - parent.start
    cursor = parent.start
    for lord in _rotation(parent.lord):
        length = total * (DASHA_YEARS[lord] / TOTAL_YEARS)
        child = DashaPeriod(lord, depth, cursor, cursor + length)
        _subdivide(child, depth + 1, max_depth)
        parent.children.append(child)
        cursor += length
    parent.children[-1].end = parent.end  # absorb floating-point residue


@dataclass(frozen=True)
class DashaResult:
    moon_nakshatra: str
    first_lord: str
    balance_years: float
    periods: list[DashaPeriod]


def vimshottari(
    moon_sidereal_lon: float,
    birth_utc: datetime,
    year: DashaYear = DashaYear.JULIAN,
    depth: int = 2,
) -> DashaResult:
    if not 1 <= depth <= 3:
        raise ValueError("depth must be 1, 2 or 3")
    nak = nakshatra_of(moon_sidereal_lon)
    lord = nak.lord
    year_td = timedelta(days=year.days)
    elapsed = year_td * (DASHA_YEARS[lord] * nak.fraction_elapsed)
    cycle_start = birth_utc - elapsed

    periods: list[DashaPeriod] = []
    cursor = cycle_start
    for l in _rotation(lord):
        length = year_td * DASHA_YEARS[l]
        p = DashaPeriod(l, 1, cursor, cursor + length)
        _subdivide(p, 2, depth)
        periods.append(p)
        cursor += length

    return DashaResult(
        moon_nakshatra=nak.name,
        first_lord=lord,
        balance_years=DASHA_YEARS[lord] * (1.0 - nak.fraction_elapsed),
        periods=periods,
    )


def active_periods(periods: list[DashaPeriod], at: datetime) -> list[DashaPeriod]:
    """Return the chain [maha, antar, pratyantar...] active at ``at``."""
    chain: list[DashaPeriod] = []
    level = periods
    while level:
        found = next((p for p in level if p.start <= at < p.end), None)
        if not found:
            break
        chain.append(found)
        level = found.children
    return chain
