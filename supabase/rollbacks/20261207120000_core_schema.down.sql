-- =============================================================================
-- ROLLBACK for 20261207120000_core_schema.sql
--
-- !!! DESTRUCTIVE: permanently deletes every row in these tables. !!!
-- Do NOT run without explicit owner approval and a verified backup.
-- Kept outside supabase/migrations so the CLI never applies it automatically.
-- =============================================================================
begin;

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_email_changed on auth.users;

drop function if exists public.increment_usage(uuid, text, integer, integer);
drop function if exists public.set_default_birth_profile(uuid);

drop table if exists public.ai_messages;
drop table if exists public.ai_conversations;
drop table if exists public.user_usage;
drop table if exists public.subscriptions;
drop table if exists public.saved_charts;
drop table if exists public.birth_profiles;
drop table if exists public.user_preferences;
drop table if exists public.user_profiles;

drop function if exists private.handle_new_user();
drop function if exists private.sync_user_email();
drop function if exists private.touch_conversation();
drop function if exists private.enforce_birth_profile_cap();
drop function if exists private.set_updated_at();
drop schema if exists private;

commit;
