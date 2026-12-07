# Database design (Supabase Postgres) — draft for Phase 4

All user-owned tables: `user_id uuid not null references auth.users on delete cascade`, RLS
enabled, policies `user_id = (select auth.uid())`. Admin access goes through server-side code with
role checks, never through broad client policies.

| Table | Key columns | Notes |
|---|---|---|
| profiles | id (=auth.users.id), display_name, locale, role (`user`/`admin`), history_enabled | 1:1 with auth user |
| birth_profiles | id, user_id, label, name, birth_date, birth_time (nullable), time_accuracy (`exact`/`approx`/`unknown`), place_name, latitude, longitude, timezone, fold, is_primary, created_at | multiple per user |
| chart_results | id, birth_profile_id, user_id, engine_version, settings_fingerprint, settings jsonb, result jsonb, computed_at | unique (birth_profile_id, engine_version, settings_fingerprint) — cache; JSON kept whole rather than normalised into planet rows to avoid duplication |
| conversations | id, user_id, birth_profile_id, title, created_at, deleted_at | |
| messages | id, conversation_id, user_id, role, content, facts jsonb, model, input_tokens, output_tokens, created_at | |
| saved_readings | id, user_id, birth_profile_id, kind, title, content, source_message_id | |
| generated_reports | id, user_id, birth_profile_id, kind, storage_path, engine_version, created_at | private Storage bucket, signed URLs |
| plans | code (`free`/`premium`/`pro`), limits jsonb, prices jsonb, active | configurable |
| subscriptions | id, user_id, plan_code, status, current_period_start/end, provider | prepaid periods |
| payment_transactions | id, user_id, provider, provider_ref (unique), amount_minor, currency, status, raw_verification jsonb, verified_at | idempotent by provider_ref |
| usage_records | id, user_id, feature, quantity, tokens, cost_micro_usd, created_at | rate limits + cost tracking |
| feedback | id, user_id, message_id, rating, comment | |
| knowledge_documents / knowledge_chunks | source, licence, attribution / content, embedding vector | admin-managed, public read only if licensed |
| ai_provider_configs | provider, model, purpose, enabled, params | no secrets stored here |
| audit_logs | id, actor_id, action, target, metadata, created_at | insert-only, admin read |

Backups: Supabase daily backups (PITR on paid tier). Migrations live in `supabase/migrations`.
