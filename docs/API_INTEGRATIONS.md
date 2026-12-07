# External integrations

| Integration | Purpose | Status | Credentials needed |
|---|---|---|---|
| JPL DE440s (via Skyfield) | Ephemeris | **Working** (downloaded at first run to `services/astro/data/`) | none |
| Supabase | Auth, DB, storage | Phase 4 | project URL, publishable key, secret key |
| Anthropic API | AI guide | Phase 8 | `ANTHROPIC_API_KEY` |
| OpenAI / Gemini | Optional adapters | Phase 8+ | optional keys |
| Geocoding | Birthplace search | Phase 5 — options: GeoNames (free, attribution), OpenStreetMap Nominatim (strict usage policy; self-host or paid provider for production), or a commercial geocoder | depends on choice |
| Timezone lookup | lat/lon → IANA tz | Phase 5 — `timezonefinder` (MIT, offline) in the astro service | none |
| Khalti ePayment | NPR payments | Phase 13 — initiate → redirect → server **lookup API** verification | live/test secret key (merchant account) |
| eSewa ePay v2 | NPR payments | Phase 13 — HMAC-SHA256 signed form; verify signature + status-check API | merchant code + secret key |
| International cards | USD payments | Decision required (see D-005) | — |
| Sentry | Error monitoring | Phase 16 | DSN |

Never treat a redirect as proof of payment: access is granted only after the provider's
server-side verification succeeds and the amount/currency/reference match our record.
