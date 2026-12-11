# Supabase: migrations and setup

Project: **Astryva** · ref `ymelrgpmeavgxahztjvf` · https://ymelrgpmeavgxahztjvf.supabase.co

| File | Purpose |
|---|---|
| `migrations/20261207120000_core_schema.sql` | Tables, constraints, indexes, triggers, functions, grants, RLS policies |
| `verify/20261207120000_core_schema.verify.sql` | **Read-only** catalog check (tables, RLS, policy counts, indexes, FKs, constraints, functions, triggers, grants). Every row should be `ok = true`. |
| `config.jsonc` | Supabase CLI config (local stack only; contains no secrets — `env(...)` references) |
| `rollbacks/20261207120000_core_schema.down.sql` | **Destructive** rollback — deletes all data in these tables. Owner approval + backup required. Never applied automatically. |

The migration is **additive**: it creates objects and drops nothing. If any of its tables
already exist it stops with an error rather than altering them.

## Apply — option A: SQL Editor (no CLI login needed)
1. Dashboard → **SQL Editor** → **New query**.
2. Type `begin;` on the first line, paste the entire contents of
   `migrations/20261207120000_core_schema.sql` below it, and add `commit;` as the last line.
   The explicit transaction means that if any statement fails, nothing is applied.
3. Click **Run**. Expect "Success. No rows returned".
4. Verify: **Table Editor** shows 8 tables, each with the "RLS enabled" badge; **Database →
   Functions** lists `increment_usage` and `set_default_birth_profile`.

> If you apply this way, record it so the CLI does not re-apply it later:
> `npx supabase migration repair --status applied 20261207120000` (after `supabase link`).

## Verify the catalog (read-only)
Run `verify/20261207120000_core_schema.verify.sql` in the SQL Editor. Failing checks sort to the
top; all rows should show `ok = true`. The same script runs in CI against PGlite (and a test
proves it flags disabled RLS, a dropped policy and widened grants).

## Reconcile migration history after applying in the SQL Editor
The SQL Editor does not record migrations, so the CLI would otherwise think
`20261207120000` is pending. Mark it applied — this only writes a row to
`supabase_migrations.schema_migrations`; it does **not** run the migration again:
```bash
# from the repository root (needs your Supabase login + database password)
npx supabase login
npx supabase link --project-ref ymelrgpmeavgxahztjvf
npx supabase migration list                                   # expect: Local 20261207120000, Remote empty
npx supabase migration repair --status applied 20261207120000
npx supabase migration list                                   # expect: Local and Remote both 20261207120000
```
Do **not** run `supabase db push` before the repair: it would try to re-run the migration.
It would stop at the first `CREATE TABLE` ("relation already exists"); every statement before
that point is idempotent (`CREATE SCHEMA IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, grants),
so nothing would change — but it is avoidable noise.

## Apply — option B: Supabase CLI
```bash
npx supabase login                                   # opens browser; stores an access token locally
npx supabase link --project-ref ymelrgpmeavgxahztjvf # asks for the database password
npx supabase db push --dry-run                       # review what will run
npx supabase db push
```

## Dashboard settings to check (manual)
- **Authentication → Sign In / Providers → Email**: enabled; "Confirm email" ON (required for
  production; the live tests create pre-confirmed users through the admin API, so they work either way).
- **Authentication → URL Configuration**: Site URL = your web origin (e.g. `http://localhost:3000`
  in development); add production URLs before launch.
- **Project Settings → API Keys**: use the *publishable* key and a *secret* key (`sb_secret_…`).
  Legacy anon/service_role JWT keys are not needed.
- **Project Settings → Data API**: exposed schemas = `public` only (the `private` schema must not be exposed).

## Verify after applying
```bash
cd apps/web
# with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY in .env.local
RUN_SUPABASE_LIVE_TESTS=1 npm run test:live
```
Start the calculation service first if you want the chart-persistence test to run instead of skip.

## Regenerate TypeScript types (after linking)
```bash
npx supabase gen types typescript --project-id ymelrgpmeavgxahztjvf --schema public > apps/web/src/lib/db/types.ts
```
Then re-append the convenience aliases (see the bottom of the current file).

## Seed data
None. Plans/prices are not stored yet (Phase 13). The live test suite creates its own throwaway
users and removes them; no fake users or subscriptions are ever seeded.
