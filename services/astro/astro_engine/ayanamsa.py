"""Ayanamsa (sidereal offset) models.

Only ayanamsas whose defining constants are documented in docs/ASTROLOGY_ENGINE.md are
offered. Others (Raman, Krishnamurti, True Chitra) are planned, not guessed.

Lahiri (Chitrapaksha) as adopted by the Indian Calendar Reform Committee: mean ayanamsa of
23°15'00.658" at 1956-03-21 00:00 TT, less the nutation then in effect, which gives the mean
value 23.245524743° at JD 2435553.5. It is carried to other epochs with the IAU 1976 (Lieske)
general precession in longitude. This matches the constants used by Swiss Ephemeris for
SE_SIDM_LAHIRI.

The *true* ayanamsa (mean + Δψ) is subtracted from true-equinox-of-date longitudes, which is
equivalent to subtracting the mean ayanamsa from mean-equinox longitudes.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum


class AyanamsaName(str, Enum):
    LAHIRI = "lahiri"


@dataclass(frozen=True)
class _Definition:
    t0_jd_tt: float
    value_at_t0: float  # degrees, mean


_DEFINITIONS: dict[AyanamsaName, _Definition] = {
    AyanamsaName.LAHIRI: _Definition(t0_jd_tt=2435553.5, value_at_t0=23.250182778 - 0.004658035),
}


def _general_precession_arcsec(T: float) -> float:
    """IAU 1976 accumulated general precession in longitude from J2000.0 (Lieske et al. 1977)."""
    return 5029.0966 * T + 1.11113 * T**2 - 0.000006 * T**3


def mean_ayanamsa(name: AyanamsaName, centuries_tt: float) -> float:
    d = _DEFINITIONS[name]
    T0 = (d.t0_jd_tt - 2451545.0) / 36525.0
    delta = (_general_precession_arcsec(centuries_tt) - _general_precession_arcsec(T0)) / 3600.0
    return d.value_at_t0 + delta


def true_ayanamsa(name: AyanamsaName, centuries_tt: float, nutation_longitude_deg: float) -> float:
    return mean_ayanamsa(name, centuries_tt) + nutation_longitude_deg
