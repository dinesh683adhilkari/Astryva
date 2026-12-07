-- =============================================================================
-- Astryva core schema: users, preferences, birth profiles, charts,
-- subscriptions, usage, AI conversations.
--
-- Additive only: creates new objects, drops nothing. Idempotency is not
-- attempted; apply exactly once (Supabase CLI tracks applied migrations).
-- Rollback: supabase/rollbacks/20261207120000_core_schema.down.sql (destructive —
-- requires explicit approval).
--
-- Compatible with PostgreSQL 15+ (uses ON DELETE SET NULL (column)).
-- =============================================================================

-- Helpers live in a schema that PostgREST does not expose.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to service_role;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- user_profiles: account-level details (NOT birth data — see birth_profiles)
-- -----------------------------------------------------------------------------
create table public.user_profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text check (char_length(full_name) between 1 and 120),
  username      text check (username ~ '^[a-z0-9_]{3,30}$'),
  email         text,  -- mirrored from auth.users by trigger; not user-editable
  avatar_url    text check (char_length(avatar_url) <= 2048 and avatar_url ~ '^https://'),
  date_of_birth date check (date_of_birth >= date '1900-01-01'),
  gender        text check (gender in ('female', 'male', 'non_binary', 'other', 'prefer_not_to_say')),
  country       text check (country ~ '^[A-Z]{2}$'),  -- ISO 3166-1 alpha-2
  timezone      text check (char_length(timezone) between 1 and 64),  -- IANA name, validated in app
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index user_profiles_username_key on public.user_profiles (username) where username is not null;
create trigger user_profiles_updated_at before update on public.user_profiles
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- user_preferences: one row per user
-- -----------------------------------------------------------------------------
create table public.user_preferences (
  id                         uuid primary key default gen_random_uuid(),
  user_id                    uuid not null unique references auth.users (id) on delete cascade,
  preferred_language         text not null default 'en' check (preferred_language in ('en', 'ne', 'hi')),
  preferred_astrology_system text not null default 'vedic' check (preferred_astrology_system in ('vedic')),
  preferred_chart_style      text not null default 'north_indian'
                               check (preferred_chart_style in ('north_indian', 'south_indian', 'east_indian')),
  notification_preferences   jsonb not null default '{}'::jsonb
                               check (jsonb_typeof(notification_preferences) = 'object'
                                      and pg_column_size(notification_preferences) <= 4096),
  theme_preference           text not null default 'dark' check (theme_preference in ('dark', 'light', 'system')),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);
create trigger user_preferences_updated_at before update on public.user_preferences
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- birth_profiles: many per user (self, family, partner...)
-- -----------------------------------------------------------------------------
create table public.birth_profiles (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users (id) on delete cascade,
  profile_name        text not null check (char_length(profile_name) between 1 and 60),
  full_name           text check (char_length(full_name) between 1 and 120),
  relationship        text not null default 'self'
                        check (relationship in ('self', 'partner', 'family', 'friend', 'other')),
  birth_date          date not null
                        check (birth_date between date '1850-01-01' and date '2149-12-31'),  -- engine range
  birth_time          time,  -- null when unknown
  birth_time_accuracy text not null default 'exact'
                        check (birth_time_accuracy in ('exact', 'approximate', 'unknown')),
  birth_time_fold     smallint check (birth_time_fold in (0, 1)),  -- disambiguates repeated local times
  birth_timezone      text not null check (char_length(birth_timezone) between 1 and 64),
  birth_place         text not null check (char_length(birth_place) between 1 and 200),
  latitude            numeric(9, 6) not null check (latitude between -90 and 90),
  longitude           numeric(9, 6) not null check (longitude between -180 and 180),
  place_id            text check (char_length(place_id) <= 200),
  is_default          boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint birth_time_matches_accuracy
    check ((birth_time is null) = (birth_time_accuracy = 'unknown')),
  -- Target for composite foreign keys that pin child rows to the same owner.
  constraint birth_profiles_id_user_key unique (id, user_id)
);
create index birth_profiles_user_id_idx on public.birth_profiles (user_id, created_at);
create unique index birth_profiles_one_default_per_user on public.birth_profiles (user_id) where is_default;
create trigger birth_profiles_updated_at before update on public.birth_profiles
  for each row execute function private.set_updated_at();

-- Hard ceiling against abuse; plan-specific limits are enforced in the app.
create or replace function private.enforce_birth_profile_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 42));
  if (select count(*) from public.birth_profiles where user_id = new.user_id) >= 100 then
    raise exception 'birth profile limit reached' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger birth_profiles_cap before insert on public.birth_profiles
  for each row execute function private.enforce_birth_profile_cap();

-- -----------------------------------------------------------------------------
-- saved_charts: engine output + everything needed to reproduce it.
-- Written only by trusted server code after calling the calculation engine.
-- -----------------------------------------------------------------------------
create table public.saved_charts (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  birth_profile_id     uuid not null,
  chart_type           text not null check (chart_type in ('birth_chart', 'vimshottari_dasha')),
  chart_data           jsonb not null check (jsonb_typeof(chart_data) = 'object'),
  calculation_settings jsonb not null check (jsonb_typeof(calculation_settings) = 'object'),
  birth_input          jsonb not null check (jsonb_typeof(birth_input) = 'object'),  -- snapshot of inputs used
  input_fingerprint    text not null check (input_fingerprint ~ '^[0-9a-f]{64}$'),
  settings_fingerprint text not null check (char_length(settings_fingerprint) between 8 and 64),
  engine_version       text not null check (char_length(engine_version) between 1 and 32),
  calculated_at        timestamptz not null,
  created_at           timestamptz not null default now(),
  constraint saved_charts_profile_owner_fk foreign key (birth_profile_id, user_id)
    references public.birth_profiles (id, user_id) on delete cascade,
  -- One stored result per (profile, type, inputs, settings, engine) — the calculation cache key.
  constraint saved_charts_cache_key unique
    (birth_profile_id, chart_type, input_fingerprint, settings_fingerprint, engine_version)
);
create index saved_charts_user_id_idx on public.saved_charts (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- subscriptions: written only by server-side payment verification
-- -----------------------------------------------------------------------------
create table public.subscriptions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  plan_id          text not null check (plan_id in ('free', 'premium', 'pro')),
  status           text not null check (status in ('pending', 'active', 'expired', 'cancelled', 'refunded')),
  billing_cycle    text not null check (billing_cycle in ('monthly', 'yearly', 'one_time')),
  starts_at        timestamptz not null,
  expires_at       timestamptz,
  payment_provider text check (payment_provider in ('khalti', 'esewa', 'manual')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint subscriptions_period_valid check (expires_at is null or expires_at > starts_at)
);
create index subscriptions_user_id_idx on public.subscriptions (user_id, expires_at desc);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- user_usage: daily counters per feature, written only by the server
-- -----------------------------------------------------------------------------
create table public.user_usage (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  feature_name text not null check (feature_name ~ '^[a-z][a-z0-9_]{1,49}$'),
  usage_count  integer not null default 0 check (usage_count >= 0),
  usage_date   date not null default (now() at time zone 'utc')::date,
  created_at   timestamptz not null default now(),
  constraint user_usage_daily_key unique (user_id, feature_name, usage_date)
);

-- -----------------------------------------------------------------------------
-- ai_conversations / ai_messages
-- -----------------------------------------------------------------------------
create table public.ai_conversations (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  birth_profile_id  uuid,
  title             text not null default 'New conversation' check (char_length(title) between 1 and 200),
  conversation_type text not null default 'general'
                      check (conversation_type in ('general', 'birth_chart', 'career', 'relationship',
                                                   'dasha', 'transit', 'compatibility', 'horoscope')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint ai_conversations_id_user_key unique (id, user_id),
  constraint ai_conversations_profile_owner_fk foreign key (birth_profile_id, user_id)
    references public.birth_profiles (id, user_id) on delete set null (birth_profile_id)
);
create index ai_conversations_user_idx on public.ai_conversations (user_id, updated_at desc);
create trigger ai_conversations_updated_at before update on public.ai_conversations
  for each row execute function private.set_updated_at();

create table public.ai_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role            text not null check (role in ('user', 'assistant', 'system', 'tool')),
  content         text not null check (char_length(content) between 1 and 32000),
  metadata        jsonb not null default '{}'::jsonb
                    check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 65536),
  created_at      timestamptz not null default now(),
  constraint ai_messages_conversation_owner_fk foreign key (conversation_id, user_id)
    references public.ai_conversations (id, user_id) on delete cascade
);
create index ai_messages_conversation_idx on public.ai_messages (conversation_id, created_at);
create index ai_messages_user_idx on public.ai_messages (user_id);

-- Bump the conversation's updated_at when a message arrives.
create or replace function private.touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_conversations set updated_at = now() where id = new.conversation_id;
  return new;
end;
$$;
create trigger ai_messages_touch_conversation after insert on public.ai_messages
  for each row execute function private.touch_conversation();

-- -----------------------------------------------------------------------------
-- New-user bootstrap and e-mail mirroring (from auth.users)
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
begin
  insert into public.user_profiles (id, email, full_name)
  values (new.id, new.email, left(v_name, 120));
  insert into public.user_preferences (user_id) values (new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function private.sync_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.user_profiles set email = new.email where id = new.id;
  return new;
end;
$$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.sync_user_email();

-- -----------------------------------------------------------------------------
-- Usage counter. Callable by the server (service_role) only.
-- Atomically adds p_amount to today's counter if the result stays within p_limit
-- (null = unlimited). Returns the new count, or NULL when the limit would be exceeded
-- (in which case nothing is recorded). Race-free: one statement, row-locked by ON CONFLICT.
-- -----------------------------------------------------------------------------
create or replace function public.increment_usage(
  p_user_id uuid,
  p_feature text,
  p_amount  integer default 1,
  p_limit   integer default null
)
returns integer
language sql
security invoker
set search_path = ''
as $$
  insert into public.user_usage (user_id, feature_name, usage_count)
  select p_user_id, p_feature, p_amount
  where p_amount > 0 and (p_limit is null or p_amount <= p_limit)
  on conflict (user_id, feature_name, usage_date)
  do update set usage_count = public.user_usage.usage_count + excluded.usage_count
    where p_limit is null or public.user_usage.usage_count + excluded.usage_count <= p_limit
  returning usage_count;
$$;
revoke execute on function public.increment_usage(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.increment_usage(uuid, text, integer, integer) to service_role;

-- -----------------------------------------------------------------------------
-- Switch the default birth profile atomically (clear, then set, in one transaction).
-- SECURITY INVOKER: runs under the caller's RLS, so only the caller's rows are touched.
-- -----------------------------------------------------------------------------
create or replace function public.set_default_birth_profile(p_profile_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.birth_profiles where id = p_profile_id) then
    raise exception 'birth profile not found' using errcode = 'no_data_found';
  end if;
  update public.birth_profiles set is_default = false
    where user_id = (select auth.uid()) and is_default and id <> p_profile_id;
  update public.birth_profiles set is_default = true where id = p_profile_id;
end;
$$;
revoke execute on function public.set_default_birth_profile(uuid) from public, anon;
grant execute on function public.set_default_birth_profile(uuid) to authenticated, service_role;

-- =============================================================================
-- Privileges (defence in depth on top of RLS)
-- Supabase grants ALL on public tables to anon/authenticated by default; narrow it.
-- =============================================================================
revoke all on public.user_profiles, public.user_preferences, public.birth_profiles,
              public.saved_charts, public.subscriptions, public.user_usage,
              public.ai_conversations, public.ai_messages
  from anon, authenticated;

grant select on public.user_profiles to authenticated;
grant update (full_name, username, avatar_url, date_of_birth, gender, country, timezone)
  on public.user_profiles to authenticated;

grant select on public.user_preferences to authenticated;
grant update (preferred_language, preferred_astrology_system, preferred_chart_style,
              notification_preferences, theme_preference)
  on public.user_preferences to authenticated;

grant select, insert, delete on public.birth_profiles to authenticated;
grant update (profile_name, full_name, relationship, birth_date, birth_time, birth_time_accuracy,
              birth_time_fold, birth_timezone, birth_place, latitude, longitude, place_id, is_default)
  on public.birth_profiles to authenticated;

grant select, delete on public.saved_charts to authenticated;
grant select on public.subscriptions to authenticated;
grant select on public.user_usage to authenticated;

grant select, insert, delete on public.ai_conversations to authenticated;
grant update (title, conversation_type, birth_profile_id) on public.ai_conversations to authenticated;
grant select, insert on public.ai_messages to authenticated;

grant all on public.user_profiles, public.user_preferences, public.birth_profiles,
             public.saved_charts, public.subscriptions, public.user_usage,
             public.ai_conversations, public.ai_messages
  to service_role;

-- =============================================================================
-- Row Level Security
-- (select auth.uid()) is evaluated once per statement (Supabase performance guidance).
-- =============================================================================
alter table public.user_profiles    enable row level security;
alter table public.user_preferences enable row level security;
alter table public.birth_profiles   enable row level security;
alter table public.saved_charts     enable row level security;
alter table public.subscriptions    enable row level security;
alter table public.user_usage       enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages      enable row level security;

-- user_profiles (rows created by trigger; never inserted or deleted by users)
create policy "own profile: read" on public.user_profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "own profile: update" on public.user_profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- user_preferences
create policy "own preferences: read" on public.user_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own preferences: update" on public.user_preferences
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- birth_profiles
create policy "own birth profiles: read" on public.birth_profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own birth profiles: insert" on public.birth_profiles
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own birth profiles: update" on public.birth_profiles
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own birth profiles: delete" on public.birth_profiles
  for delete to authenticated using (user_id = (select auth.uid()));

-- saved_charts: read/delete own; writes are server-only (service_role bypasses RLS)
create policy "own charts: read" on public.saved_charts
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own charts: delete" on public.saved_charts
  for delete to authenticated using (user_id = (select auth.uid()));

-- subscriptions / usage: read-only for the owner
create policy "own subscriptions: read" on public.subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own usage: read" on public.user_usage
  for select to authenticated using (user_id = (select auth.uid()));

-- ai_conversations
create policy "own conversations: read" on public.ai_conversations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own conversations: insert" on public.ai_conversations
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own conversations: update" on public.ai_conversations
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own conversations: delete" on public.ai_conversations
  for delete to authenticated using (user_id = (select auth.uid()));

-- ai_messages: users may add only their own 'user' turns; assistant/tool/system turns are server-written
create policy "own messages: read" on public.ai_messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own messages: insert user turns" on public.ai_messages
  for insert to authenticated with check (user_id = (select auth.uid()) and role = 'user');
