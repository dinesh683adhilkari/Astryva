"""Validation against independently published astronomical events (USNO / NASA tables).

Each instant is published to the minute, so tolerances allow ~1 minute of motion:
Sun ~0.0007°/min, Moon−Sun elongation ~0.0085°/min.
"""

from datetime import datetime, timezone

import math
import pytest

from astro_engine.ayanamsa import AyanamsaName, mean_ayanamsa, true_ayanamsa
from astro_engine.ephemeris import default_provider

UTC = timezone.utc


def angdiff(a: float, b: float) -> float:
    return abs(((a - b + 180.0) % 360.0) - 180.0)


@pytest.fixture(scope="module")
def p():
    return default_provider()


@pytest.mark.parametrize(
    "when,expected",
    [
        (datetime(2024, 3, 20, 3, 6, tzinfo=UTC), 0.0),      # March equinox
        (datetime(2024, 6, 20, 20, 51, tzinfo=UTC), 90.0),   # June solstice
        (datetime(2024, 9, 22, 12, 44, tzinfo=UTC), 180.0),  # September equinox
        (datetime(2024, 12, 21, 9, 21, tzinfo=UTC), 270.0),  # December solstice
    ],
)
def test_solar_cardinal_points(p, when, expected):
    assert angdiff(p.bodies(when)["Sun"].longitude, expected) < 0.01


@pytest.mark.parametrize(
    "when,expected",
    [
        (datetime(2024, 1, 11, 11, 57, tzinfo=UTC), 0.0),    # new moon
        (datetime(2024, 1, 25, 17, 54, tzinfo=UTC), 180.0),  # full moon
        (datetime(2024, 4, 8, 18, 21, tzinfo=UTC), 0.0),     # new moon (total solar eclipse)
    ],
)
def test_lunations(p, when, expected):
    b = p.bodies(when)
    assert angdiff(b["Moon"].longitude - b["Sun"].longitude, expected) < 0.02


@pytest.mark.parametrize(
    "when,retro",
    [
        (datetime(2024, 3, 20, tzinfo=UTC), False),
        (datetime(2024, 4, 10, tzinfo=UTC), True),   # Mercury retrograde 1 Apr – 25 Apr 2024
        (datetime(2024, 5, 5, tzinfo=UTC), False),
    ],
)
def test_mercury_retrograde_2024(p, when, retro):
    assert (p.bodies(when)["Mercury"].speed < 0) is retro


def test_mean_node_matches_meeus_at_j2000(p):
    # Meeus eq. 47.7 at T=0 gives 125.0445479° (mean equinox); Δψ at J2000 ≈ −13.9".
    node = p.mean_node(datetime(2000, 1, 1, 12, tzinfo=UTC))
    assert angdiff(node.longitude, 125.0445479 - 13.9 / 3600) < 0.001


def test_true_node_close_to_mean_node(p):
    # The true node oscillates about the mean node by less than ~1.8°.
    for year in (1950, 1987, 2024, 2100):
        when = datetime(year, 6, 1, tzinfo=UTC)
        assert angdiff(p.true_node(when).longitude, p.mean_node(when).longitude) < 2.0


@pytest.mark.parametrize(
    "when,lat,lon",
    [
        (datetime(2024, 3, 20, 3, 6, tzinfo=UTC), 27.7172, 85.324),  # Kathmandu
        (datetime(1990, 7, 1, 18, 0, tzinfo=UTC), -33.86, 151.21),   # Sydney
        (datetime(2010, 1, 1, 6, 0, tzinfo=UTC), 51.5, -0.12),       # London
        (datetime(1965, 11, 3, 22, 15, tzinfo=UTC), 19.07, 72.88),   # Mumbai
    ],
)
def test_ascendant_is_rising_on_eastern_horizon(p, when, lat, lon):
    """Independent check: convert the ascendant back to the horizon frame."""
    a = p.angles(when, lat, lon)
    eps, lam, phi = math.radians(a.true_obliquity), math.radians(a.ascendant), math.radians(lat)
    ra = math.atan2(math.sin(lam) * math.cos(eps), math.cos(lam))
    dec = math.asin(math.sin(lam) * math.sin(eps))
    H = math.radians(a.ramc) - ra
    alt = math.degrees(math.asin(math.sin(phi) * math.sin(dec) + math.cos(phi) * math.cos(dec) * math.cos(H)))
    assert abs(alt) < 1e-6
    assert math.sin(H) < 0  # east of the meridian


def test_lahiri_at_j2000():
    # The published mean Lahiri value for J2000.0 is about 23°51'25"; true (with Δψ) about 23°51'11".
    assert abs(mean_ayanamsa(AyanamsaName.LAHIRI, 0.0) - (23 + 51 / 60 + 25 / 3600)) < 2 / 3600
    assert abs(true_ayanamsa(AyanamsaName.LAHIRI, 0.0, -13.9 / 3600) - (23 + 51 / 60 + 11 / 3600)) < 2 / 3600


def test_lahiri_rate_is_general_precession():
    per_century = mean_ayanamsa(AyanamsaName.LAHIRI, 1.0) - mean_ayanamsa(AyanamsaName.LAHIRI, 0.0)
    assert abs(per_century * 3600 - 5030.2) < 1.0  # ≈ 50.3"/year
