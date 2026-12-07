"""Panchang at an instant and place.

- Tithi: Moon − Sun elongation / 12°, 1..30 (1..15 Shukla, 16..30 Krishna).
- Yoga: (sidereal Sun + sidereal Moon) / 13°20', 1..27.
- Karana: elongation / 6°, 60 half-tithis; #1 Kimstughna, #2..#57 cycle the 7 movable karanas,
  #58 Shakuni, #59 Chatushpada, #60 Naga.
- Vara: weekday of the most recent local sunrise (the Vedic day runs sunrise to sunrise).
- Sunrise/sunset: Sun's upper limb with standard refraction (centre at −0.8333°).

Values are for the requested instant. Start/end times of each element are planned.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from .chart import ChartSettings, sidereal_positions
from .constants import MOVABLE_KARANAS, TITHIS, VARA_LORDS, VARAS, YOGAS
from .ephemeris import EphemerisProvider, default_provider
from .vedic import nakshatra_of, norm


def tithi_of(elongation: float) -> dict:
    n = int(norm(elongation) // 12.0) + 1  # 1..30
    paksha = "Shukla" if n <= 15 else "Krishna"
    k = (n - 1) % 15
    if n == 15:
        name = "Purnima"
    elif n == 30:
        name = "Amavasya"
    else:
        name = TITHIS[k]
    return {"number": n, "name": name, "paksha": paksha, "fraction_elapsed": round((norm(elongation) % 12.0) / 12.0, 6)}


def karana_of(elongation: float) -> dict:
    k = int(norm(elongation) // 6.0) + 1  # 1..60
    if k == 1:
        name = "Kimstughna"
    elif k <= 57:
        name = MOVABLE_KARANAS[(k - 2) % 7]
    else:
        name = ("Shakuni", "Chatushpada", "Naga")[k - 58]
    return {"number": k, "name": name}


def yoga_of(sun_sid: float, moon_sid: float) -> dict:
    n = int(norm(sun_sid + moon_sid) * 27 // 360) % 27 + 1
    return {"number": n, "name": YOGAS[n - 1]}


def panchang(
    when_utc: datetime,
    lat: float,
    lon: float,
    tz_name: str,
    settings: ChartSettings = ChartSettings(),
    provider: EphemerisProvider | None = None,
) -> dict:
    p = provider or default_provider()
    planets, _, meta = sidereal_positions(when_utc, settings, p)
    sun, moon = planets["Sun"]["longitude"], planets["Moon"]["longitude"]
    elong = norm(moon - sun)

    zone = ZoneInfo(tz_name)
    rises, sets = p.sunrises_sunsets(when_utc - timedelta(days=1, hours=12), when_utc + timedelta(days=1, hours=12), lat, lon)
    prev_rise = max((r for r in rises if r <= when_utc), default=None)
    next_rise = min((r for r in rises if r > when_utc), default=None)
    local_date = when_utc.astimezone(zone).date()
    day_rise = next((r for r in rises if r.astimezone(zone).date() == local_date), None)
    day_set = next((s for s in sets if s.astimezone(zone).date() == local_date), None)

    warnings = []
    if prev_rise is not None:
        vara_day = prev_rise.astimezone(zone).weekday()
    else:
        vara_day = when_utc.astimezone(zone).weekday()
        warnings.append("No sunrise found near this instant (polar day/night); civil weekday used for Vara.")

    nak = nakshatra_of(moon)
    return {
        "instant_utc": when_utc.isoformat(),
        "tithi": tithi_of(elong),
        "nakshatra": {"index": nak.index, "name": nak.name, "pada": nak.pada, "lord": nak.lord},
        "yoga": yoga_of(sun, moon),
        "karana": karana_of(elong),
        "vara": {"name": VARAS[vara_day], "lord": VARA_LORDS[vara_day]},
        "sunrise": day_rise.astimezone(zone).isoformat() if day_rise else None,
        "sunset": day_set.astimezone(zone).isoformat() if day_set else None,
        "next_sunrise": next_rise.astimezone(zone).isoformat() if next_rise else None,
        "sun_longitude": sun,
        "moon_longitude": moon,
        "moon_sun_elongation": round(elong, 6),
        "warnings": warnings,
        "calculation": {"settings": settings.to_dict(), **meta},
    }
