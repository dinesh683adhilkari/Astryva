# Astrology engine (`services/astro`)

## Pipeline
1. **Local time → UTC** (`timeconv.py`): Python `zoneinfo` + IANA tzdb (historical offsets).
   Nonexistent wall times (spring-forward) → `422 nonexistent_local_time`. Repeated wall times
   (fall-back) → `422 ambiguous_local_time` with both options; the caller resends with `fold`.
2. **Tropical positions** (`ephemeris.py`, `SkyfieldProvider`): geocentric apparent ecliptic
   longitude/latitude, true equinox & ecliptic of date, from JPL DE440s. Speed by central
   difference (±1 h); retrograde = negative speed.
3. **Nodes**: mean node (Meeus eq. 47.7 + Δψ) or true (osculating) node from the Moon's geocentric
   r×v in the ecliptic-of-date frame. Ketu = Rahu + 180°. Nodes flagged retrograde by convention.
4. **Ayanamsa** (`ayanamsa.py`): Lahiri — mean 23.245524743° at JD 2435553.5 TT, carried by the
   IAU-1976 general precession in longitude p_A = 5029.0966″T + 1.11113″T² − 0.000006″T³;
   true ayanamsa = mean + Δψ (IAU 2000A). Sidereal λ = tropical(true eq.) − true ayanamsa.
5. **Angles**: RAMC = GAST·15 + east longitude; Asc = atan2(cos RAMC, −(sin RAMC cos ε + tan φ sin ε));
   MC = atan2(sin RAMC, cos RAMC cos ε), ε = true obliquity.
6. **Jyotish layer** (`vedic.py`, `chart.py`): signs, whole-sign (default) or equal houses,
   house lords, occupants, conjunctions (same sign + separation), graha drishti (all 7th; Mars 4/8,
   Jupiter 5/9, Saturn 3/10; nodes 7th only by default — traditions differ), dignity
   (exalted/debilitated/own sign for the seven visible grahas).
7. **Nakshatra/pada**: index = ⌊λ·108/360⌋ (exact-arithmetic, avoids 13°20′ rounding errors).
8. **Vargas**: D1, D2 (Parashari hora), D3, D7, D9, D10, D12 — rules in `vedic.varga_sign`.
9. **Vimshottari** (`dasha.py`): balance = (1 − fraction of Moon's nakshatra elapsed) × lord years;
   sub-periods = parent × years/120 in sequence from the parent lord; depth 1–3. Year length:
   julian (default) / sidereal / savana.
10. **Panchang** (`panchang.py`): tithi (elongation/12°), yoga ((☉+☽ sidereal)/13°20′), karana
    (elongation/6°; Kimstughna, 7 movable ×8, Shakuni, Chatushpada, Naga), vara from the latest
    sunrise, sunrise/sunset = upper limb with standard refraction (−0.8333°).

## API (all POST except health; header `X-Astro-Service-Key`)
`/v1/chart`, `/v1/dasha`, `/v1/panchang`, `/v1/transits`, `GET /health`. OpenAPI at `/docs`
outside production. Every chart returns `calculation` metadata: engine version, ephemeris,
settings, `settings_fingerprint`, JD UT/TT, ayanamsa, obliquity, RAMC.

## Validation (47 tests, `pytest`)
| Check | Reference | Tolerance | Result |
|---|---|---|---|
| Sun at 2024 equinoxes/solstices | USNO published instants (to the minute) | 0.01° | pass |
| Moon−Sun at 3 lunations 2024 | Published new/full moon instants | 0.02° | pass |
| Mercury retrograde Apr 2024 | Published stations 1 Apr / 25 Apr | sign of speed | pass |
| Mean node at J2000 | Meeus eq. 47.7 | 0.001° | pass |
| Ascendant on horizon | Independent spherical-trig back-conversion | alt < 1e-6° | pass |
| Lahiri at J2000 | Published 23°51′25″ mean / 23°51′11″ true | 2″ | pass |
| Kathmandu 1980 vs 1990 offset; Kolkata 1943 (+6:30) | tzdb | exact | pass |
| Nakshatra/pada, vargas, dasha, tithi/karana/yoga rules | Traditional definitions | exact | pass |

## Known limitations / pending
- Cross-validation of full charts against an independent Jyotish program (e.g. a published
  reference chart set) is **pending**; target agreement ≤ 1′ for planets, ≤ 1′ for lagna.
- Ayanamsas other than Lahiri, Bhava (Sripati) houses, tithi/nakshatra end times, Sade Sati,
  Ashtakoota (Guna Milan), more vargas (D16–D60), East Indian chart rendering: planned.
- Lagna is unreliable beyond ~66° latitude (warning returned).
- Dates limited to 1850–2149 (DE440s). A DE441 option could extend this.
