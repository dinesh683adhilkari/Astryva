"""Birth chart (Janma Kundali) assembly."""

from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass
from datetime import datetime
from enum import Enum

from .ayanamsa import AyanamsaName, true_ayanamsa
from .constants import ENGINE_NAME, ENGINE_VERSION, PLANETS, SIGN_LORDS, SIGNS, SIGNS_SANSKRIT
from .ephemeris import EphemerisProvider, default_provider
from .vedic import (
    VARGA_NAMES, Varga, aspected_signs, degree_in_sign, dignity, dms, nakshatra_of, norm,
    sign_index, varga_sign,
)

POLAR_LATITUDE = 66.0


class NodeType(str, Enum):
    MEAN = "mean"
    TRUE = "true"


class HouseSystem(str, Enum):
    WHOLE_SIGN = "whole_sign"
    EQUAL = "equal"  # 30° houses, first cusp at the ascendant degree


@dataclass(frozen=True)
class ChartSettings:
    ayanamsa: AyanamsaName = AyanamsaName.LAHIRI
    node_type: NodeType = NodeType.MEAN
    house_system: HouseSystem = HouseSystem.WHOLE_SIGN

    def to_dict(self) -> dict:
        return {k: (v.value if isinstance(v, Enum) else v) for k, v in asdict(self).items()}

    def fingerprint(self) -> str:
        payload = json.dumps({"engine": ENGINE_VERSION, **self.to_dict()}, sort_keys=True)
        return hashlib.sha256(payload.encode()).hexdigest()[:16]


def sidereal_positions(
    when: datetime, settings: ChartSettings, provider: EphemerisProvider | None = None
) -> tuple[dict[str, dict], float, dict]:
    """Sidereal longitudes of the nine grahas at an instant (no houses)."""
    p = provider or default_provider()
    m = p.moment(when)
    ayan = true_ayanamsa(settings.ayanamsa, m.centuries_tt, m.nutation_longitude)
    bodies = p.bodies(when)
    node = p.mean_node(when) if settings.node_type is NodeType.MEAN else p.true_node(when)

    raw: dict[str, tuple[float, float, float]] = {
        name: (b.longitude, b.latitude, b.speed) for name, b in bodies.items()
    }
    raw["Rahu"] = (node.longitude, 0.0, node.speed)
    raw["Ketu"] = (norm(node.longitude + 180.0), 0.0, node.speed)

    out: dict[str, dict] = {}
    for name in PLANETS:
        trop, lat, speed = raw[name]
        sid = norm(trop - ayan)
        s = sign_index(sid)
        nak = nakshatra_of(sid)
        if name in ("Rahu", "Ketu"):
            retro = True  # nodes are conventionally always retrograde in Jyotish
        elif name in ("Sun", "Moon"):
            retro = False
        else:
            retro = speed < 0
        out[name] = {
            "planet": name,
            "longitude": round(sid, 6),
            "tropical_longitude": round(trop, 6),
            "latitude": round(lat, 6),
            "speed_deg_per_day": round(speed, 6),
            "retrograde": retro,
            "sign_index": s,
            "sign": SIGNS[s],
            "sign_sanskrit": SIGNS_SANSKRIT[s],
            "degree_in_sign": round(degree_in_sign(sid), 6),
            "degree_dms": dms(degree_in_sign(sid)),
            "nakshatra": nak.name,
            "nakshatra_index": nak.index,
            "nakshatra_pada": nak.pada,
            "nakshatra_lord": nak.lord,
            "dignity": dignity(name, s),
        }
    meta = {
        "jd_ut": m.jd_ut,
        "jd_tt": m.jd_tt,
        "ayanamsa_degrees": round(ayan, 6),
        "ayanamsa_dms": dms(ayan),
        "true_obliquity": round(m.true_obliquity, 6),
        "nutation_longitude": round(m.nutation_longitude, 6),
    }
    return out, ayan, meta


def birth_chart(
    when_utc: datetime,
    lat: float,
    lon: float,
    settings: ChartSettings = ChartSettings(),
    provider: EphemerisProvider | None = None,
) -> dict:
    p = provider or default_provider()
    planets, ayan, meta = sidereal_positions(when_utc, settings, p)
    angles = p.angles(when_utc, lat, lon)
    asc = norm(angles.ascendant - ayan)
    mc = norm(angles.midheaven - ayan)
    asc_sign = sign_index(asc)
    asc_nak = nakshatra_of(asc)

    warnings: list[str] = []
    if abs(lat) >= POLAR_LATITUDE:
        warnings.append("Birthplace is near or beyond a polar circle; the ascendant changes very fast and may be unreliable.")

    # Houses
    houses = []
    for h in range(12):
        if settings.house_system is HouseSystem.WHOLE_SIGN:
            s = (asc_sign + h) % 12
            cusp = s * 30.0
        else:
            cusp = norm(asc + 30.0 * h)
            s = sign_index(cusp)
        houses.append({
            "house": h + 1,
            "sign_index": s,
            "sign": SIGNS[s],
            "cusp_longitude": round(cusp, 6),
            "lord": SIGN_LORDS[s],
            "occupants": [],
        })

    def house_of(lon_sid: float) -> int:
        if settings.house_system is HouseSystem.WHOLE_SIGN:
            return (sign_index(lon_sid) - asc_sign) % 12 + 1
        return int(norm(lon_sid - asc) // 30.0) + 1

    for name, pl in planets.items():
        h = house_of(pl["longitude"])
        pl["house"] = h
        houses[h - 1]["occupants"].append(name)

    # Lordship: which houses each planet rules.
    for name, pl in planets.items():
        pl["lord_of_houses"] = [hs["house"] for hs in houses if hs["lord"] == name]

    # Conjunctions (same sign) with angular separation.
    names = list(planets)
    conjunctions = []
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            if {a, b} == {"Rahu", "Ketu"}:
                continue
            if planets[a]["sign_index"] == planets[b]["sign_index"]:
                sep = abs(((planets[a]["longitude"] - planets[b]["longitude"] + 180) % 360) - 180)
                conjunctions.append({"planets": [a, b], "sign": planets[a]["sign"], "separation_degrees": round(sep, 4)})

    # Graha drishti (sign-based).
    aspects = []
    for name, pl in planets.items():
        for target_sign in aspected_signs(name, pl["sign_index"]):
            target_house = (target_sign - asc_sign) % 12 + 1 if settings.house_system is HouseSystem.WHOLE_SIGN else None
            aspects.append({
                "planet": name,
                "aspected_sign": SIGNS[target_sign],
                "aspected_house": target_house,
                "aspected_planets": [n for n, q in planets.items() if q["sign_index"] == target_sign and n != name],
            })

    # Divisional charts.
    vargas = {}
    for v in Varga:
        vargas[v.value] = {
            "name": VARGA_NAMES[v],
            "ascendant_sign": SIGNS[varga_sign(asc, v)],
            "ascendant_sign_index": varga_sign(asc, v),
            "placements": {n: varga_sign(pl["longitude"], v) for n, pl in planets.items()},
        }

    return {
        "ascendant": {
            "longitude": round(asc, 6),
            "sign_index": asc_sign,
            "sign": SIGNS[asc_sign],
            "sign_sanskrit": SIGNS_SANSKRIT[asc_sign],
            "degree_in_sign": round(degree_in_sign(asc), 6),
            "degree_dms": dms(degree_in_sign(asc)),
            "nakshatra": asc_nak.name,
            "nakshatra_pada": asc_nak.pada,
            "lord": SIGN_LORDS[asc_sign],
        },
        "midheaven": {"longitude": round(mc, 6), "sign": SIGNS[sign_index(mc)]},
        "moon_sign": planets["Moon"]["sign"],
        "sun_sign": planets["Sun"]["sign"],
        "planets": [planets[n] for n in PLANETS],
        "houses": houses,
        "conjunctions": conjunctions,
        "aspects": aspects,
        "divisional_charts": vargas,
        "warnings": warnings,
        "calculation": {
            "engine": ENGINE_NAME,
            "engine_version": ENGINE_VERSION,
            "ephemeris": p.name,
            "zodiac": "sidereal",
            "settings": settings.to_dict(),
            "settings_fingerprint": settings.fingerprint(),
            "instant_utc": when_utc.isoformat(),
            "latitude": lat,
            "longitude": lon,
            "ramc": round(angles.ramc, 6),
            **meta,
        },
    }
