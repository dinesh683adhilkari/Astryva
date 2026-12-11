-- =============================================================================
-- READ-ONLY catalog verification for 20261207120000_core_schema.sql.
-- Safe to run any number of times in the SQL Editor: it only SELECTs from the catalog.
-- Every row should show ok = true.
-- =============================================================================
with
expected_tables(t) as (values
  ('user_profiles'), ('user_preferences'), ('birth_profiles'), ('saved_charts'),
  ('subscriptions'), ('user_usage'), ('ai_conversations'), ('ai_messages')),
expected_policies(t, n) as (values
  ('user_profiles', 2), ('user_preferences', 2), ('birth_profiles', 4), ('saved_charts', 2),
  ('subscriptions', 1), ('user_usage', 1), ('ai_conversations', 4), ('ai_messages', 2)),
expected_indexes(i) as (values
  ('user_profiles_username_key'), ('birth_profiles_user_id_idx'), ('birth_profiles_one_default_per_user'),
  ('birth_profiles_id_user_key'), ('saved_charts_user_id_idx'), ('saved_charts_cache_key'),
  ('subscriptions_user_id_idx'), ('user_usage_daily_key'), ('user_preferences_user_id_key'),
  ('ai_conversations_user_idx'), ('ai_conversations_id_user_key'),
  ('ai_messages_conversation_idx'), ('ai_messages_user_idx')),
expected_fks(c) as (values
  ('saved_charts_profile_owner_fk'), ('ai_conversations_profile_owner_fk'), ('ai_messages_conversation_owner_fk')),
expected_functions(f) as (values
  ('public.increment_usage(uuid,text,integer,integer)'), ('public.set_default_birth_profile(uuid)'),
  ('private.set_updated_at()'), ('private.enforce_birth_profile_cap()'), ('private.touch_conversation()'),
  ('private.handle_new_user()'), ('private.sync_user_email()')),
checks(category, item, expected, actual) as (
  select 'table', t, 'exists', case when to_regclass('public.' || t) is null then 'missing' else 'exists' end
    from expected_tables
  union all
  select 'rls', t, 'enabled',
         case when (select relrowsecurity from pg_class where oid = to_regclass('public.' || t)) then 'enabled' else 'DISABLED' end
    from expected_tables
  union all
  select 'policies', e.t, e.n::text,
         (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = e.t)::text
    from expected_policies e
  union all
  select 'policy roles', 'all public policies', 'authenticated only',
         coalesce(nullif(string_agg(distinct array_to_string(roles, ','), ' | '), 'authenticated'), 'authenticated only')
    from pg_policies where schemaname = 'public' and tablename in (select t from expected_tables)
  union all
  select 'index', i, 'exists', case when to_regclass('public.' || i) is null then 'missing' else 'exists' end
    from expected_indexes
  union all
  select 'foreign key', c, 'exists',
         case when exists (select 1 from pg_constraint where conname = c and contype = 'f') then 'exists' else 'missing' end
    from expected_fks
  union all
  select 'foreign keys', 'to auth.users with on delete cascade', '8',
         (select count(*) from pg_constraint
           where contype = 'f' and confrelid = 'auth.users'::regclass and confdeltype = 'c'
             and conrelid in (select to_regclass('public.' || t) from expected_tables))::text
  union all
  select 'check constraints', 'on the 8 tables', '>= 30',
         (select count(*) from pg_constraint
           where contype = 'c' and conrelid in (select to_regclass('public.' || t) from expected_tables))::text
  union all
  select 'function', f, 'exists', case when to_regprocedure(f) is null then 'missing' else 'exists' end
    from expected_functions
  union all
  select 'function search_path', 'all 7 functions pinned', '7',
         (select count(*) from pg_proc p
           where p.oid in (select to_regprocedure(f) from expected_functions)
             and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))::text
  union all
  select 'trigger', tgname, 'enabled', case when tgenabled <> 'D' then 'enabled' else 'DISABLED' end
    from pg_trigger
   where tgrelid = 'auth.users'::regclass and tgname in ('on_auth_user_created', 'on_auth_user_email_changed')
  union all
  select 'trigger count', 'on auth.users (ours)', '2',
         (select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass
             and tgname in ('on_auth_user_created', 'on_auth_user_email_changed'))::text
  union all
  select 'grants', 'anon privileges on the 8 tables', '0',
         (select count(*) from information_schema.role_table_grants
           where grantee = 'anon' and table_schema = 'public' and table_name in (select t from expected_tables))::text
  union all
  select 'grants', 'authenticated INSERT/UPDATE on server-only tables', '0',
         (select count(*) from information_schema.role_table_grants
           where grantee = 'authenticated' and table_schema = 'public'
             and table_name in ('saved_charts', 'subscriptions', 'user_usage')
             and privilege_type in ('INSERT', 'UPDATE'))::text
  union all
  select 'grants', 'authenticated may execute increment_usage', 'false',
         has_function_privilege('authenticated', 'public.increment_usage(uuid,text,integer,integer)', 'execute')::text
  union all
  select 'grants', 'anon may execute set_default_birth_profile', 'false',
         has_function_privilege('anon', 'public.set_default_birth_profile(uuid)', 'execute')::text
  union all
  select 'schema', 'private schema usable by anon/authenticated', 'false',
         (has_schema_privilege('anon', 'private', 'usage') or has_schema_privilege('authenticated', 'private', 'usage'))::text
)
select category, item, expected, actual,
       case
         when expected like '>= %' then actual::int >= substr(expected, 4)::int
         else expected = actual
       end as ok
from checks
order by ok, category, item;
