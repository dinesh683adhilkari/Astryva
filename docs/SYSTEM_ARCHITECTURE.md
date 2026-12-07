# System architecture

```
Browser ──HTTPS──> Next.js (Vercel)  ──service key──> Astro service (FastAPI, Python host)
                    │  Server Components / Route Handlers / Server Actions
                    │  AI orchestration ──> LLM provider adapter (Anthropic / OpenAI / Gemini)
                    │  Payments ──> Khalti / eSewa (+ international TBD) ──webhooks──┐
                    └──> Supabase (Auth, Postgres + RLS, Storage, pgvector) <───────┘
```

## Responsibilities
- **Next.js (`apps/web`)**: UI, auth (Supabase SSR cookies), authorization, business logic,
  usage limits, AI orchestration, payment verification, PDF coordination, admin.
- **Astro service (`services/astro`)**: stateless, deterministic calculations only. No user data
  stored. Reachable only from the Next.js server (shared key; private networking in production).
- **Supabase**: source of truth for users, birth profiles, cached chart results, conversations,
  subscriptions, payments, audit logs. RLS on every user table.

## Data flow: birth chart
1. User saves a birth profile (validated with Zod; place resolved to lat/lon + IANA tz).
2. Server calls `/v1/chart`; result stored with `engine_version` + `settings_fingerprint`.
3. Re-calculation happens only when inputs, settings or engine version change.

## Data flow: AI question
Question → resolve birth profile (ownership check) → load stored chart/dasha → choose relevant
facts → optional tool calls to the engine (transits, panchang) → optional RAG over licensed
knowledge → LLM with structured facts → validate output schema → stream → persist per privacy
settings → record token usage.

## Design system
Dark "night" theme first. Tokens in `apps/web/src/app/globals.css` (`@theme`): night 950–600,
gold 300–500, ivory 50, lavender 300, mist 400. Fonts: Fraunces (display), Instrument Sans (UI),
JetBrains Mono (numbers, tabular). Editorial layout: rules and numbered sections, not card grids.
Reduced-motion respected globally. Charts are SVG rendered from engine data only.

## Caching
Next.js Cache Components: public engine output (current sky) cached with `cacheLife("minutes")`,
**only on success**. Per-user chart results are persisted in Postgres, not in framework caches.
