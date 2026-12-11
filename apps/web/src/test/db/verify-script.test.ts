import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

import { createTestDatabase, MIGRATIONS_DIR } from "./pglite-supabase";

/** The read-only verification script must report every check OK on a correctly migrated DB. */
it("supabase/verify script passes against the migrated schema", async () => {
  const db = await createTestDatabase();
  const sql = readFileSync(join(MIGRATIONS_DIR, "..", "verify", "20261207120000_core_schema.verify.sql"), "utf8");
  const res = await db.query<{ category: string; item: string; expected: string; actual: string; ok: boolean }>(sql);
  const failed = res.rows.filter((r) => !r.ok);
  expect(failed).toEqual([]);
  expect(res.rows.length).toBeGreaterThan(50);
}, 60_000);

it("supabase/verify script detects a weakened schema", async () => {
  const db = await createTestDatabase();
  await db.exec(`
    alter table public.ai_messages disable row level security;
    drop policy "own charts: delete" on public.saved_charts;
    grant select on public.birth_profiles to anon;
    grant insert on public.subscriptions to authenticated;
  `);
  const sql = readFileSync(join(MIGRATIONS_DIR, "..", "verify", "20261207120000_core_schema.verify.sql"), "utf8");
  const res = await db.query<{ category: string; item: string; ok: boolean }>(sql);
  const failed = res.rows.filter((r) => !r.ok).map((r) => `${r.category}:${r.item}`).sort();
  expect(failed).toEqual([
    "grants:anon privileges on the 8 tables",
    "grants:authenticated INSERT/UPDATE on server-only tables",
    "policies:saved_charts",
    "rls:ai_messages",
  ]);
}, 60_000);
