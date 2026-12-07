# Database design (as built)

Source of truth: `supabase/migrations/20261207120000_core_schema.sql`. Setup and apply
instructions: `supabase/README.md`. TypeScript types: `apps/web/src/lib/db/types.ts`.

## Principles
1. **Account data ≠ birth data.** `user_profiles` describes the account; charts are always
   calculated from `birth_profiles` (many per user: self, family, partner…).
2. **Ownership is enforced by the database**, not trusted from the browser:
   RLS on every table using `(select auth.uid())`; `user_id` defaults to `auth.uid()`; composite
   foreign keys `(child.parent_id, child.user_id) → parent(id, user_id)` make it impossible to
   attach a chart, conversation or message to another user's record — even from server code.
3. **Least privilege.** Supabase's default `ALL` grants to `anon`/`authenticated` are revoked;
   only the needed verbs (and, for updates, only the editable columns) are granted back.
   `anon` has no access to any of these tables.
4. **Integrity-critical writes are server-only** (secret key, after the user is verified):
   `saved_charts` (only engine output may be stored), assistant/tool `ai_messages`,
   `subscriptions` (only after payment verification), `user_usage` (atomic limit check).
5. **Reproducibility.** Each saved chart stores the input snapshot, its SHA-256
   `input_fingerprint`, `calculation_settings`, the engine's `settings_fingerprint` and
   `engine_version`. The unique key over these five columns is the calculation cache key.
6. **Cascade on account deletion.** Deleting the `auth.users` row removes all of the user's data.

## Tables

| Table | Purpose | User can | Server-only |
|---|---|---|---|
| `user_profiles` | Account details (name, username, e-mail mirror, avatar, optional DOB, gender, country, timezone) | read own; update name/username/avatar/DOB/gender/country/timezone | insert (trigger at sign-up); e-mail sync (trigger) |
| `user_preferences` | Language, astrology system, chart style, notification JSON, theme — 1 row per user | read/update own | insert (trigger) |
| `birth_profiles` | Birth data per person; `birth_time` nullable with `birth_time_accuracy` (`exact`/`approximate`/`unknown`); `birth_time_fold` for repeated local times; one default per user; hard cap 100 | full CRUD on own | — |
| `saved_charts` | Engine output (`chart_data` JSONB) + reproducibility metadata | read/delete own | insert |
| `subscriptions` | Plan, status, cycle, period, provider | read own | all writes |
| `user_usage` | Daily counters per feature (`unique(user_id, feature_name, usage_date)`) | read own | writes via `increment_usage` |
| `ai_conversations` | Title, type, optional birth profile (set null if the profile is deleted) | full CRUD on own | — |
| `ai_messages` | Turns with role, content (≤32k chars), metadata JSONB | read own; insert own **`user`** turns | `assistant`/`tool`/`system` turns |

Columns deliberately **added** beyond the brief: `birth_profiles.relationship`,
`birth_time_accuracy`, `birth_time_fold`; `saved_charts.birth_input`, `input_fingerprint`,
`settings_fingerprint`; `ai_conversations.birth_profile_id`. They are needed for honest handling
of unknown birth times, DST ambiguity, reproducibility and chart-aware chats.

## Functions
| Function | Who may call | What it does |
|---|---|---|
| `public.increment_usage(user, feature, amount=1, limit=null)` | `service_role` | Atomically adds usage if it stays ≤ limit; returns the new count or NULL (nothing recorded) |
| `public.set_default_birth_profile(id)` | `authenticated` | Clears the old default and sets the new one in one transaction (SECURITY INVOKER → caller's RLS) |
| `private.*` (triggers) | — | `updated_at`, new-user bootstrap, e-mail mirror, conversation touch, profile cap. `private` is not exposed by the Data API. |

## Indexes
Primary keys; `birth_profiles(user_id, created_at)`; partial unique `birth_profiles(user_id) where is_default`;
`saved_charts(user_id, created_at desc)` + the cache-key unique index; `subscriptions(user_id, expires_at desc)`;
`user_usage` unique daily key; `ai_conversations(user_id, updated_at desc)`;
`ai_messages(conversation_id, created_at)` and `(user_id)`; partial unique `user_profiles(username)`.

## Not yet modelled (later phases)
`plans`/pricing (Phase 13), `payment_transactions` (Phase 13), `saved_readings` and
`generated_reports` (Phases 9/12), `feedback`, `knowledge_*` (Phase 8), `admin` roles and
`audit_logs` (Phase 14). These are intentionally absent rather than stubbed.

## Rollback and changes
Future schema changes are new, additive migration files. The rollback script in
`supabase/rollbacks/` is destructive and only run with explicit owner approval after a backup.
Backups: Supabase daily backups (point-in-time recovery requires a paid plan).
