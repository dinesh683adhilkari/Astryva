"""Pure Jyotish primitives on sidereal longitudes (no astronomy here, fully unit-testable)."""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from .constants import (
    DEFAULT_ASPECTS, EXALTATION, NAKSHATRA_SPAN, NAKSHATRAS, DASHA_SEQUENCE,
    SIGN_LORDS, SIGNS, SPECIAL_ASPECTS,
)


def norm(deg: float) -> float:
    return deg % 360.0


def sign_index(lon: float) -> int:
    return int(norm(lon) // 30.0) % 12


def degree_in_sign(lon: float) -> float:
    return norm(lon) % 30.0


def dms(deg: float) -> str:
    total = round(abs(deg) * 3600)
    d, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    return f"{d}°{m:02d}'{s:02d}\""


@dataclass(frozen=True)
class NakshatraPosition:
    index: int  # 0..26
    name: str
    pada: int  # 1..4
    lord: str
    fraction_elapsed: float  # 0..1 within the nakshatra


def nakshatra_of(lon: float) -> NakshatraPosition:
    lon = norm(lon)
    # Multiply before dividing: 13°20' is not exactly representable, so lon // span would
    # misplace exact boundaries (e.g. 40.0° must be Rohini, not Krittika).
    quarter = int(lon * 108 // 360) % 108  # global pada index 0..107
    idx = quarter // 4
    pada = quarter % 4 + 1
    within = lon - idx * NAKSHATRA_SPAN
    return NakshatraPosition(
        index=idx,
        name=NAKSHATRAS[idx],
        pada=pada,
        lord=DASHA_SEQUENCE[idx % 9],
        fraction_elapsed=within / NAKSHATRA_SPAN,
    )


def dignity(planet: str, sign: int) -> str | None:
    if planet in EXALTATION:
        if sign == EXALTATION[planet]:
            return "exalted"
        if sign == (EXALTATION[planet] + 6) % 12:
            return "debilitated"
    if SIGN_LORDS[sign] == planet:
        return "own_sign"
    return None


# ---- divisional charts (Parashari varga rules) -----------------------------------------
class Varga(str, Enum):
    D1 = "D1"
    D2 = "D2"
    D3 = "D3"
    D7 = "D7"
    D9 = "D9"
    D10 = "D10"
    D12 = "D12"


VARGA_NAMES = {
    Varga.D1: "Rashi", Varga.D2: "Hora", Varga.D3: "Drekkana", Varga.D7: "Saptamsa",
    Varga.D9: "Navamsa", Varga.D10: "Dasamsa", Varga.D12: "Dwadasamsa",
}


def varga_sign(lon: float, varga: Varga) -> int:
    s = sign_index(lon)
    d = degree_in_sign(lon)
    odd = s % 2 == 0  # Aries (index 0) is an odd sign
    if varga is Varga.D1:
        return s
    if varga is Varga.D2:
        first_half = d < 15.0
        # Odd signs: Sun's hora (Leo) then Moon's (Cancer); even signs reversed.
        return (4 if first_half else 3) if odd else (3 if first_half else 4)
    if varga is Varga.D3:
        return (s + 4 * int(d // 10.0)) % 12
    if varga is Varga.D7:
        part = int(d // (30.0 / 7.0))
        return (s + part) % 12 if odd else (s + 6 + part) % 12
    if varga is Varga.D9:
        return int(norm(lon) * 9 // 30.0) % 12
    if varga is Varga.D10:
        part = int(d // 3.0)
        return (s + part) % 12 if odd else (s + 8 + part) % 12
    if varga is Varga.D12:
        return (s + int(d // 2.5)) % 12
    raise ValueError(varga)


# ---- aspects -----------------------------------------------------------------------------
def aspected_signs(planet: str, from_sign: int, node_aspects: tuple[int, ...] = DEFAULT_ASPECTS) -> list[int]:
    counts = SPECIAL_ASPECTS.get(planet, node_aspects if planet in ("Rahu", "Ketu") else DEFAULT_ASPECTS)
    return [(from_sign + c - 1) % 12 for c in counts]


def sign_name(i: int) -> str:
    return SIGNS[i % 12]
