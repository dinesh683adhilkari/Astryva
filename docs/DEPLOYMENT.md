# Deployment (plan — nothing deployed yet)

## Web (`apps/web`)
Vercel (or any Node host supporting Next 16). Env: `ASTRO_SERVICE_URL`, `ASTRO_SERVICE_KEY`,
Supabase keys, AI keys, payment secrets.

## Astro service (`services/astro`)
Any persistent Python host (Railway, Render, Fly.io, a VPS). Requirements:
- Python ≥ 3.12, `pip install .` from `pyproject.toml`.
- Persistent or baked-in `data/de440s.bsp` (~32 MB) — download at image build, set `ASTRO_DATA_DIR`.
- `ASTRO_ENV=production`, `ASTRO_SERVICE_KEY` (≥32 chars, same as web).
- Run: `uvicorn astro_engine.api:app --host 0.0.0.0 --port $PORT --workers 2`.
- Prefer private networking between web and service; otherwise HTTPS only.

## Database
Supabase managed Postgres; migrations applied with the Supabase CLI from `supabase/migrations`.

Production deploys and domain changes require the owner's explicit approval.
