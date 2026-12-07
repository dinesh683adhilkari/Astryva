import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PGlite, type Transaction } from "@electric-sql/pglite";

/**
 * Local Postgres (PGlite) with a minimal emulation of what Supabase provides:
 * the anon/authenticated/service_role roles, auth.users, auth.uid(), and
 * Supabase's default grants on the public schema. The real migration files
 * are then applied unchanged.
 *
 * This verifies the SQL and RLS logic locally. It is NOT a substitute for the
 * live Supabase tests (src/test/integration/supabase.live.test.ts).
 */
const SUPABASE_EMULATION = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export const MIGRATIONS_DIR = join(__dirname, "..", "..", "..", "..", "..", "supabase", "migrations");

export async function createTestDatabase() {
  const db = new PGlite();
  await db.exec(SUPABASE_EMULATION);
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
  }
  return db;
}

export async function createUser(db: PGlite, id: string, email: string, fullName?: string) {
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
    id,
    email,
    JSON.stringify(fullName ? { full_name: fullName } : {}),
  ]);
}

type Role = "anon" | "authenticated" | "service_role";

/** Run fn inside a transaction as a given role and (optionally) authenticated user. */
export async function as<T>(db: PGlite, role: Role, userId: string | null, fn: (tx: Transaction) => Promise<T>) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId ?? ""]);
    await tx.exec(`set local role ${role}`);
    return fn(tx);
  });
}
