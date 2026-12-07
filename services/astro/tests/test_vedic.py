from datetime import date, datetime, time, timedelta, timezone

import pytest

from astro_engine.constants import DASHA_YEARS
from astro_engine.dasha import DashaYear, active_periods, vimshottari
from astro_engine.panchang import karana_of, tithi_of, yoga_of
from astro_engine.timeconv import TimeConversionError, local_to_utc
from astro_engine.vedic import Varga, dignity, nakshatra_of, varga_sign

UTC = timezone.utc


# ---- nakshatra -------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "lon,name,pada,lord",
    [
        (0.0, "Ashwini", 1, "Ketu"),
        (3.3333, "Ashwini", 1, "Ketu"),
        (3.3334, "Ashwini", 2, "Ketu"),
        (13.3334, "Bharani", 1, "Venus"),
        (40.0, "Rohini", 1, "Moon"),
        (359.99, "Revati", 4, "Mercury"),
        (186.6667, "Swati", 1, "Rahu"),
    ],
)
def test_nakshatra_boundaries(lon, name, pada, lord):
    n = nakshatra_of(lon)
    assert (n.name, n.pada, n.lord) == (name, pada, lord)


# ---- divisional charts -----------------------------------------------------------------------
def test_navamsa_starting_signs():
    assert varga_sign(0.1, Varga.D9) == 0        # movable Aries starts from Aries
    assert varga_sign(30.1, Varga.D9) == 9       # fixed Taurus starts from 9th = Capricorn
    assert varga_sign(60.1, Varga.D9) == 6       # dual Gemini starts from 5th = Libra
    assert varga_sign(29.9, Varga.D9) == 8       # last navamsa of Aries = Sagittarius
    assert varga_sign(359.9, Varga.D9) == 11     # last navamsa of Pisces = Pisces (vargottama)


def test_hora_drekkana_d12():
    assert varga_sign(5, Varga.D2) == 4    # odd sign first half → Leo
    assert varga_sign(35, Varga.D2) == 3   # even sign first half → Cancer
    assert varga_sign(25, Varga.D3) == 8   # Aries 3rd drekkana → Sagittarius (9th)
    assert varga_sign(45, Varga.D3) == 5   # Taurus 2nd drekkana → Virgo (5th)
    assert varga_sign(31, Varga.D12) == 1  # Taurus first dwadasamsa → Taurus


def test_d10_even_sign_starts_from_ninth():
    assert varga_sign(30.5, Varga.D10) == 9  # Taurus → 9th from Taurus = Capricorn
    assert varga_sign(0.5, Varga.D10) == 0


def test_dignity():
    assert dignity("Sun", 0) == "exalted"
    assert dignity("Sun", 6) == "debilitated"
    assert dignity("Saturn", 9) == "own_sign"
    assert dignity("Rahu", 1) is None


# ---- dasha -----------------------------------------------------------------------------------
def test_dasha_full_cycle_is_120_years_and_contiguous():
    birth = datetime(1990, 5, 17, 6, 30, tzinfo=UTC)
    res = vimshottari(100.0, birth, DashaYear.JULIAN, depth=3)
    total = res.periods[-1].end - res.periods[0].start
    assert abs(total - timedelta(days=120 * 365.25)) < timedelta(seconds=1)
    for a, b in zip(res.periods, res.periods[1:]):
        assert a.end == b.start
    for maha in res.periods:
        assert maha.children[0].lord == maha.lord
        assert maha.children[0].start == maha.start and maha.children[-1].end == maha.end
        assert len(maha.children) == 9 and len(maha.children[0].children) == 9


def test_dasha_balance_at_nakshatra_start_and_middle():
    birth = datetime(2000, 1, 1, tzinfo=UTC)
    r0 = vimshottari(0.0, birth)  # 0° Ashwini → full Ketu dasha remains
    assert r0.first_lord == "Ketu" and abs(r0.balance_years - 7) < 1e-9
    assert r0.periods[0].start == birth
    half = 13.3333333333 * 1.5  # middle of Bharani → half of Venus 20y
    r1 = vimshottari(half, birth)
    assert r1.first_lord == "Venus" and abs(r1.balance_years - 10) < 1e-6


def test_antardasha_length_formula():
    res = vimshottari(0.0, datetime(2000, 1, 1, tzinfo=UTC))
    ketu = res.periods[0]
    venus_ad = ketu.children[1]
    expected = timedelta(days=365.25 * 7 * DASHA_YEARS["Venus"] / 120)
    assert abs((venus_ad.end - venus_ad.start) - expected) < timedelta(seconds=1)


def test_active_chain():
    birth = datetime(2000, 1, 1, tzinfo=UTC)
    res = vimshottari(0.0, birth, depth=3)
    chain = active_periods(res.periods, birth + timedelta(days=1))
    assert [c.lord for c in chain] == ["Ketu", "Ketu", "Ketu"]


# ---- panchang primitives ---------------------------------------------------------------------
def test_tithi_names():
    assert tithi_of(0.5)["name"] == "Pratipada" and tithi_of(0.5)["paksha"] == "Shukla"
    assert tithi_of(170)["name"] == "Purnima"
    assert tithi_of(185)["paksha"] == "Krishna" and tithi_of(185)["number"] == 16
    assert tithi_of(359)["name"] == "Amavasya"


def test_karana_sequence():
    assert karana_of(1)["name"] == "Kimstughna"
    assert karana_of(7)["name"] == "Bava"
    assert karana_of(6 * 7 + 1)["name"] == "Vishti"
    assert karana_of(6 * 57 + 1)["name"] == "Shakuni"
    assert karana_of(359)["name"] == "Naga"


def test_yoga():
    assert yoga_of(0, 1)["name"] == "Vishkambha"
    assert yoga_of(180, 179.9)["name"] == "Vaidhriti"


# ---- historical timezones --------------------------------------------------------------------
def test_kathmandu_historical_offset():
    assert local_to_utc(date(1980, 6, 1), time(12), "Asia/Kathmandu").utc_offset_minutes == 330
    assert local_to_utc(date(1990, 6, 1), time(12), "Asia/Kathmandu").utc_offset_minutes == 345


def test_india_wartime_offset():
    # IST was advanced to UTC+06:30 in Calcutta during part of WWII (tzdb Asia/Kolkata: +0630 1942-1945).
    assert local_to_utc(date(1943, 6, 1), time(12), "Asia/Kolkata").utc_offset_minutes == 390


def test_nonexistent_and_ambiguous_times():
    with pytest.raises(TimeConversionError) as e:
        local_to_utc(date(2021, 3, 14), time(2, 30), "America/New_York")
    assert e.value.code == "nonexistent_local_time"
    with pytest.raises(TimeConversionError) as e:
        local_to_utc(date(2021, 11, 7), time(1, 30), "America/New_York")
    assert e.value.code == "ambiguous_local_time"
    a = local_to_utc(date(2021, 11, 7), time(1, 30), "America/New_York", fold=0)
    b = local_to_utc(date(2021, 11, 7), time(1, 30), "America/New_York", fold=1)
    assert b.utc - a.utc == timedelta(hours=1)


def test_unknown_timezone():
    with pytest.raises(TimeConversionError):
        local_to_utc(date(2000, 1, 1), time(0), "Mars/Olympus")
