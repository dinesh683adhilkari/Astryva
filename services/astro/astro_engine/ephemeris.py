"""Astronomical layer: tropical positions from an ephemeris.

``EphemerisProvider`` is the replaceable boundary. The default implementation uses Skyfield
(MIT licence) with JPL DE440s. A Swiss Ephemeris provider can be added behind the same
interface if a Swiss Ephemeris Professional Licence is obtained (see docs/DECISION_LOG.md).

All longitudes returned here are tropical, geocentric, apparent, referred to the true
equinox and ecliptic of date. Sidereal conversion happens in ``ayanamsa.py``.
"""

from __future__ import annotations

import math
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Protocol

import numpy as np
from skyfield.api import Loader, wgs84
from skyfield import almanac
from skyfield.framelib import ecliptic_frame
from skyfield.nutationlib import iau2000a_radians, mean_obliquity

ARCSEC_PER_DEG = 3600.0
# DE440s coverage, with a small margin.
MIN_SUPPORTED = datetime(1850, 1, 1, tzinfo=timezone.utc)
MAX_SUPPORTED = datetime(2149, 12, 31, tzinfo=timezone.utc)

_BODY_KEYS = {
    "Sun": "sun",
    "Moon": "moon",
    "Mars": "mars barycenter",
    "Mercury": "mercury",
    "Jupiter": "jupiter barycenter",
    "Venus": "venus",
    "Saturn": "saturn barycenter",
}


class OutOfRangeError(ValueError):
    pass


@dataclass(frozen=True)
class BodyState:
    longitude: float  # degrees [0, 360)
    latitude: float  # degrees
    speed: float  # degrees/day in longitude (negative = retrograde)
    distance_au: float


@dataclass(frozen=True)
class Angles:
    ascendant: float  # tropical, true equinox of date
    midheaven: float
    ramc: float  # local apparent sidereal time in degrees
    true_obliquity: float


@dataclass(frozen=True)
class AstroMoment:
    jd_ut: float
    jd_tt: float
    centuries_tt: float  # Julian centuries TT since J2000.0
    nutation_longitude: float  # degrees (Δψ)
    true_obliquity: float  # degrees


class EphemerisProvider(Protocol):
    name: str

    def moment(self, when: datetime) -> AstroMoment: ...
    def bodies(self, when: datetime) -> dict[str, BodyState]: ...
    def mean_node(self, when: datetime) -> BodyState: ...
    def true_node(self, when: datetime) -> BodyState: ...
    def angles(self, when: datetime, lat: float, lon: float) -> Angles: ...
    def sunrises_sunsets(
        self, start: datetime, end: datetime, lat: float, lon: float
    ) -> tuple[list[datetime], list[datetime]]: ...


def _norm(deg: float) -> float:
    return deg % 360.0


def _check_range(when: datetime) -> None:
    if when.tzinfo is None:
        raise ValueError("datetime must be timezone-aware")
    if not (MIN_SUPPORTED <= when <= MAX_SUPPORTED):
        raise OutOfRangeError(
            f"Date {when.date().isoformat()} is outside the supported range "
            f"{MIN_SUPPORTED.year}-{MAX_SUPPORTED.year}."
        )


class SkyfieldProvider:
    name = "skyfield-de440s"

    def __init__(self, data_dir: str | os.PathLike[str] | None = None):
        directory = Path(data_dir or os.environ.get("ASTRO_DATA_DIR", Path(__file__).parent.parent / "data"))
        directory.mkdir(parents=True, exist_ok=True)
        loader = Loader(str(directory), verbose=False)
        self.ts = loader.timescale(builtin=True)
        self.eph = loader("de440s.bsp")
        self.earth = self.eph["earth"]
        self._bodies = {name: self.eph[key] for name, key in _BODY_KEYS.items()}

    # ---- time -------------------------------------------------------------------------
    def _t(self, when: datetime):
        _check_range(when)
        return self.ts.from_datetime(when.astimezone(timezone.utc))

    def moment(self, when: datetime) -> AstroMoment:
        t = self._t(when)
        dpsi, deps = iau2000a_radians(t)
        eps_mean = mean_obliquity(t.tdb) / ARCSEC_PER_DEG
        return AstroMoment(
            jd_ut=float(t.ut1),
            jd_tt=float(t.tt),
            centuries_tt=(float(t.tt) - 2451545.0) / 36525.0,
            nutation_longitude=math.degrees(float(dpsi)),
            true_obliquity=eps_mean + math.degrees(float(deps)),
        )

    # ---- planets ----------------------------------------------------------------------
    def bodies(self, when: datetime) -> dict[str, BodyState]:
        t0 = self._t(when)
        step = 1.0 / 24.0  # one hour either side, central difference
        t = self.ts.tt_jd(np.array([t0.tt - step, t0.tt, t0.tt + step]))
        observer = self.earth.at(t)
        out: dict[str, BodyState] = {}
        for name, body in self._bodies.items():
            lat, lon, dist = observer.observe(body).apparent().frame_latlon(ecliptic_frame)
            lons = lon.degrees
            speed = (((lons[2] - lons[0] + 180.0) % 360.0) - 180.0) / (2 * step)
            out[name] = BodyState(
                longitude=_norm(float(lons[1])),
                latitude=float(lat.degrees[1]),
                speed=float(speed),
                distance_au=float(dist.au[1]),
            )
        return out

    # ---- lunar nodes ------------------------------------------------------------------
    def mean_node(self, when: datetime) -> BodyState:
        """Mean ascending node (Meeus, Astronomical Algorithms 2nd ed., eq. 47.7),
        converted from the mean to the true equinox of date by adding Δψ."""
        m = self.moment(when)
        T = m.centuries_tt
        omega = 125.0445479 - 1934.1362891 * T + 0.0020754 * T**2 + T**3 / 467441.0 - T**4 / 60616000.0
        speed = -1934.1362891 / 36525.0
        return BodyState(_norm(omega + m.nutation_longitude), 0.0, speed, 0.0)

    def true_node(self, when: datetime) -> BodyState:
        """Osculating ascending node of the Moon's geocentric orbit on the ecliptic of date."""
        t0 = self._t(when)
        step = 1.0 / 24.0
        t = self.ts.tt_jd(np.array([t0.tt - step, t0.tt, t0.tt + step]))
        rel = (self.eph["moon"] - self.earth).at(t)
        r, v = rel.frame_xyz_and_velocity(ecliptic_frame)
        h = np.cross(r.au.T, v.au_per_d.T)  # shape (3 times, 3)
        nodes = np.degrees(np.arctan2(h[:, 0], -h[:, 1])) % 360.0
        speed = (((nodes[2] - nodes[0] + 180.0) % 360.0) - 180.0) / (2 * step)
        return BodyState(float(nodes[1]), 0.0, float(speed), 0.0)

    # ---- angles -----------------------------------------------------------------------
    def angles(self, when: datetime, lat: float, lon: float) -> Angles:
        t = self._t(when)
        m = self.moment(when)
        ramc = _norm(float(t.gast) * 15.0 + lon)
        eps = math.radians(m.true_obliquity)
        theta = math.radians(ramc)
        phi = math.radians(lat)
        asc = math.degrees(
            math.atan2(math.cos(theta), -(math.sin(theta) * math.cos(eps) + math.tan(phi) * math.sin(eps)))
        )
        mc = math.degrees(math.atan2(math.sin(theta), math.cos(theta) * math.cos(eps)))
        return Angles(ascendant=_norm(asc), midheaven=_norm(mc), ramc=ramc, true_obliquity=m.true_obliquity)

    # ---- sunrise / sunset -------------------------------------------------------------
    def sunrises_sunsets(
        self, start: datetime, end: datetime, lat: float, lon: float
    ) -> tuple[list[datetime], list[datetime]]:
        """Upper-limb sunrise/sunset with standard refraction (Sun centre at -0.8333°)."""
        observer = self.earth + wgs84.latlon(lat, lon)
        t0, t1 = self._t(start), self._t(end)
        sun = self.eph["sun"]
        rt, ry = almanac.find_risings(observer, sun, t0, t1)
        st, sy = almanac.find_settings(observer, sun, t0, t1)
        rises = [ti.utc_datetime() for ti, ok in zip(rt, ry) if ok]
        sets = [ti.utc_datetime() for ti, ok in zip(st, sy) if ok]
        return rises, sets


@lru_cache(maxsize=1)
def default_provider() -> SkyfieldProvider:
    return SkyfieldProvider()
