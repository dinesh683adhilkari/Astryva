import type { PGlite, Transaction } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { as, createTestDatabase, createUser } from "./pglite-supabase";

/**
 * Executes supabase/migrations against local Postgres (PGlite) and checks
 * constraints and Row Level Security. Live-Supabase verification is separate.
 */

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";

let db: PGlite;

const birth = (overrides: Record<string, unknown> = {}) => ({
  profile_name: "Me",
  birth_date: "1995-08-15",
  birth_time: "06:30:00",
  birth_time_accuracy: "exact",
  birth_timezone: "Asia/Kathmandu",
  birth_place: "Kathmandu, Nepal",
  latitude: 27.7172,
  longitude: 85.324,
  ...overrides,
});

async function insertBirth(tx: Transaction, values: Record<string, unknown>) {
  const cols = Object.keys(values);
  const params = cols.map((_, i) => `$${i + 1}`).join(", ");
  const res = await tx.query<{ id: string }>(
    `insert into public.birth_profiles (${cols.join(", ")}) values (${params}) returning id`,
    Object.values(values),
  );
  return res.rows[0].id;
}

async function expectError(p: Promise<unknown>, pattern: RegExp) {
  await expect(p).rejects.toThrow(pattern);
}

const RLS_DENIED = /row-level security|permission denied/;

let aliceProfile: string;
let bobProfile: string;
let aliceConversation: string;

beforeAll(async () => {
  db = await createTestDatabase();
  await createUser(db, ALICE, "alice@example.test", "Alice");
  await createUser(db, BOB, "bob@example.test");
  aliceProfile = await as(db, "authenticated", ALICE, (tx) => insertBirth(tx, birth({ is_default: true })));
  bobProfile = await as(db, "authenticated", BOB, (tx) => insertBirth(tx, birth({ profile_name: "Bob" })));
  aliceConversation = await as(db, "authenticated", ALICE, async (tx) =>
    (await tx.query<{ id: string }>("insert into public.ai_conversations (title) values ('Career') returning id")).rows[0].id,
  );
}, 60_000);

describe("signup bootstrap", () => {
  it("creates a profile and preferences row for each new auth user", async () => {
    const rows = await as(db, "authenticated", ALICE, (tx) =>
      tx.query<{ email: string; full_name: string; preferred_language: string }>(
        "select p.email, p.full_name, pr.preferred_language from public.user_profiles p join public.user_preferences pr on pr.user_id = p.id",
      ),
    );
    expect(rows.rows).toEqual([{ email: "alice@example.test", full_name: "Alice", preferred_language: "en" }]);
  });

  it("mirrors e-mail changes from auth.users", async () => {
    await db.query("update auth.users set email = 'alice2@example.test' where id = $1", [ALICE]);
    const r = await as(db, "authenticated", ALICE, (tx) => tx.query<{ email: string }>("select email from public.user_profiles"));
    expect(r.rows[0].email).toBe("alice2@example.test");
  });
});

describe("user_profiles", () => {
  it("lets a user update allowed columns of their own profile", async () => {
    await as(db, "authenticated", ALICE, (tx) =>
      tx.query("update public.user_profiles set username = 'alice', country = 'NP' where id = $1", [ALICE]),
    );
    const r = await db.query<{ username: string }>("select username from public.user_profiles where id = $1", [ALICE]);
    expect(r.rows[0].username).toBe("alice");
  });

  it("does not let a user change their mirrored e-mail", async () => {
    await expectError(
      as(db, "authenticated", ALICE, (tx) => tx.query("update public.user_profiles set email = 'x@y.z'")),
      /permission denied/,
    );
  });

  it("silently affects zero rows when updating someone else's profile", async () => {
    const r = await as(db, "authenticated", ALICE, (tx) =>
      tx.query("update public.user_profiles set full_name = 'hacked' where id = $1", [BOB]),
    );
    expect(r.affectedRows).toBe(0);
  });

  it("rejects invalid values", async () => {
    await expectError(
      as(db, "authenticated", ALICE, (tx) => tx.query("update public.user_profiles set username = 'Bad Name!'")),
      /check constraint/,
    );
    await expectError(
      as(db, "authenticated", ALICE, (tx) => tx.query("update public.user_profiles set country = 'nepal'")),
      /check constraint/,
    );
  });
});

describe("birth_profiles", () => {
  it("supports multiple profiles per user", async () => {
    await as(db, "authenticated", ALICE, (tx) =>
      insertBirth(tx, birth({ profile_name: "Mother", relationship: "family", birth_time: null, birth_time_accuracy: "unknown" })),
    );
    const r = await as(db, "authenticated", ALICE, (tx) => tx.query("select id from public.birth_profiles"));
    expect(r.rows.length).toBe(2);
  });

  it("isolates users: Bob cannot see, update or delete Alice's profiles", async () => {
    await as(db, "authenticated", BOB, async (tx) => {
      const seen = await tx.query("select id from public.birth_profiles where id = $1", [aliceProfile]);
      expect(seen.rows).toEqual([]);
      const upd = await tx.query("update public.birth_profiles set profile_name = 'x' where id = $1", [aliceProfile]);
      expect(upd.affectedRows).toBe(0);
      const del = await tx.query("delete from public.birth_profiles where id = $1", [aliceProfile]);
      expect(del.affectedRows).toBe(0);
    });
    const still = await db.query("select 1 from public.birth_profiles where id = $1", [aliceProfile]);
    expect(still.rows.length).toBe(1);
  });

  it("ignores a forged user_id on insert (RLS rejects it)", async () => {
    await expectError(
      as(db, "authenticated", BOB, (tx) => insertBirth(tx, birth({ user_id: ALICE }))),
      RLS_DENIED,
    );
  });

  it("does not let a profile be moved to another user", async () => {
    await expectError(
      as(db, "authenticated", ALICE, (tx) =>
        tx.query("update public.birth_profiles set user_id = $1 where id = $2", [BOB, aliceProfile]),
      ),
      /permission denied/,
    );
  });

  it("enforces birth data constraints", async () => {
    const bad = [
      birth({ birth_date: "1700-01-01" }),
      birth({ latitude: 95 }),
      birth({ birth_time: null, birth_time_accuracy: "exact" }),
      birth({ birth_time_accuracy: "unknown" }),
      birth({ profile_name: "" }),
    ];
    for (const b of bad) {
      await expectError(as(db, "authenticated", ALICE, (tx) => insertBirth(tx, b)), /check constraint/);
    }
  });

  it("allows only one default profile per user, switched atomically", async () => {
    await expectError(
      as(db, "authenticated", ALICE, (tx) => insertBirth(tx, birth({ profile_name: "Dup", is_default: true }))),
      /unique/,
    );
    const second = await as(db, "authenticated", ALICE, (tx) => insertBirth(tx, birth({ profile_name: "Second" })));
    await as(db, "authenticated", ALICE, (tx) => tx.query("select public.set_default_birth_profile($1)", [second]));
    const r = await db.query<{ id: string }>("select id from public.birth_profiles where user_id = $1 and is_default", [ALICE]);
    expect(r.rows.map((x) => x.id)).toEqual([second]);
  });

  it("set_default_birth_profile cannot touch another user's profile", async () => {
    await expectError(
      as(db, "authenticated", ALICE, (tx) => tx.query("select public.set_default_birth_profile($1)", [bobProfile])),
      /not found/,
    );
  });

  it("denies anonymous access entirely", async () => {
    await expectError(as(db, "anon", null, (tx) => tx.query("select * from public.birth_profiles")), /permission denied/);
  });
});

describe("saved_charts", () => {
  const chart = (userId: string, profileId: string, inputFingerprint = "a".repeat(64)) => [
    userId, profileId, "birth_chart", JSON.stringify({ ascendant: {} }), JSON.stringify({ ayanamsa: "lahiri" }),
    JSON.stringify({ date: "1995-08-15" }), inputFingerprint, "0123456789abcdef", "0.1.0", new Date().toISOString(),
  ];
  const INSERT = `insert into public.saved_charts (user_id, birth_profile_id, chart_type, chart_data, calculation_settings,
    birth_input, input_fingerprint, settings_fingerprint, engine_version, calculated_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`;

  it("cannot be written by users directly (server-only)", async () => {
    await expectError(as(db, "authenticated", ALICE, (tx) => tx.query(INSERT, chart(ALICE, aliceProfile))), /permission denied/);
  });

  it("server (service_role) can write; the owner can read; others cannot", async () => {
    await as(db, "service_role", null, (tx) => tx.query(INSERT, chart(ALICE, aliceProfile)));
    const own = await as(db, "authenticated", ALICE, (tx) => tx.query("select id from public.saved_charts"));
    expect(own.rows.length).toBe(1);
    const other = await as(db, "authenticated", BOB, (tx) => tx.query("select id from public.saved_charts"));
    expect(other.rows.length).toBe(0);
  });

  it("cannot link a chart to a birth profile owned by a different user, even server-side", async () => {
    await expectError(as(db, "service_role", null, (tx) => tx.query(INSERT, chart(BOB, aliceProfile, "b".repeat(64)))), /foreign key/);
  });

  it("deduplicates identical calculations (cache key)", async () => {
    await expectError(as(db, "service_role", null, (tx) => tx.query(INSERT, chart(ALICE, aliceProfile))), /unique/);
  });
});

describe("subscriptions and usage", () => {
  it("users cannot grant themselves a subscription", async () => {
    await expectError(
      as(db, "authenticated", ALICE, (tx) =>
        tx.query(
          "insert into public.subscriptions (user_id, plan_id, status, billing_cycle, starts_at) values ($1,'pro','active','yearly',now())",
          [ALICE],
        ),
      ),
      /permission denied/,
    );
  });

  it("users cannot extend or alter an existing subscription", async () => {
    await as(db, "service_role", null, (tx) =>
      tx.query(
        "insert into public.subscriptions (user_id, plan_id, status, billing_cycle, starts_at, expires_at, payment_provider) values ($1,'premium','active','monthly',now(), now() + interval '30 days','khalti')",
        [ALICE],
      ),
    );
    await expectError(
      as(db, "authenticated", ALICE, (tx) => tx.query("update public.subscriptions set expires_at = now() + interval '10 years'")),
      /permission denied/,
    );
    const mine = await as(db, "authenticated", ALICE, (tx) => tx.query("select plan_id from public.subscriptions"));
    expect(mine.rows).toEqual([{ plan_id: "premium" }]);
    const bobs = await as(db, "authenticated", BOB, (tx) => tx.query("select plan_id from public.subscriptions"));
    expect(bobs.rows).toEqual([]);
  });

  it("usage is counted atomically by the server and cannot be reset by users", async () => {
    await as(db, "service_role", null, async (tx) => {
      await tx.query("select public.increment_usage($1, 'ai_message')", [ALICE]);
      const r = await tx.query<{ n: number }>("select public.increment_usage($1, 'ai_message', 2) as n", [ALICE]);
      expect(r.rows[0].n).toBe(3);
    });
    await expectError(
      as(db, "authenticated", ALICE, (tx) => tx.query("update public.user_usage set usage_count = 0")),
      /permission denied/,
    );
    await expectError(
      as(db, "authenticated", ALICE, (tx) => tx.query("delete from public.user_usage")),
      /permission denied/,
    );
    await expectError(
      as(db, "authenticated", ALICE, (tx) => tx.query("select public.increment_usage($1, 'ai_message', -3)", [ALICE])),
      /permission denied/,
    );
    // Limit enforcement: 3 used, limit 4 → one more allowed, then refused without recording.
    await as(db, "service_role", null, async (tx) => {
      const q = (amt: number, limit: number | null) =>
        tx.query<{ n: number | null }>("select public.increment_usage($1, 'ai_message', $2, $3) as n", [ALICE, amt, limit]);
      expect((await q(1, 4)).rows[0].n).toBe(4);
      expect((await q(1, 4)).rows[0].n).toBeNull();
      expect((await q(-5, null)).rows[0].n).toBeNull(); // non-positive amounts are ignored
      expect((await q(2, 1)).rows[0].n).toBeNull(); // first use larger than limit (other feature path)
    });
    const count = await db.query<{ usage_count: number }>(
      "select usage_count from public.user_usage where user_id = $1 and feature_name = 'ai_message'", [ALICE]);
    expect(count.rows[0].usage_count).toBe(4);
    const seen = await as(db, "authenticated", BOB, (tx) => tx.query("select * from public.user_usage"));
    expect(seen.rows).toEqual([]);
  });
});

describe("ai_conversations and ai_messages", () => {
  it("owner can add their own user turns; the conversation is touched", async () => {
    const before = await db.query<{ updated_at: Date }>("select updated_at from public.ai_conversations where id = $1", [aliceConversation]);
    await as(db, "authenticated", ALICE, (tx) =>
      tx.query("insert into public.ai_messages (conversation_id, role, content) values ($1, 'user', 'What does my dasha mean?')", [aliceConversation]),
    );
    const after = await db.query<{ updated_at: Date }>("select updated_at from public.ai_conversations where id = $1", [aliceConversation]);
    expect(after.rows[0].updated_at.getTime()).toBeGreaterThanOrEqual(before.rows[0].updated_at.getTime());
  });

  it("users cannot forge assistant messages", async () => {
    await expectError(
      as(db, "authenticated", ALICE, (tx) =>
        tx.query("insert into public.ai_messages (conversation_id, role, content) values ($1, 'assistant', 'forged')", [aliceConversation]),
      ),
      RLS_DENIED,
    );
  });

  it("Bob cannot read or post into Alice's conversation", async () => {
    await as(db, "authenticated", BOB, async (tx) => {
      expect((await tx.query("select * from public.ai_conversations")).rows).toEqual([]);
      expect((await tx.query("select * from public.ai_messages")).rows).toEqual([]);
    });
    await expectError(
      as(db, "authenticated", BOB, (tx) =>
        tx.query("insert into public.ai_messages (conversation_id, role, content) values ($1, 'user', 'hi')", [aliceConversation]),
      ),
      /foreign key/,
    );
  });

  it("messages are immutable for users", async () => {
    await expectError(
      as(db, "authenticated", ALICE, (tx) => tx.query("update public.ai_messages set content = 'edited'")),
      /permission denied/,
    );
  });

  it("a conversation cannot reference another user's birth profile", async () => {
    await expectError(
      as(db, "authenticated", ALICE, (tx) =>
        tx.query("insert into public.ai_conversations (title, birth_profile_id) values ('x', $1)", [bobProfile]),
      ),
      /foreign key/,
    );
  });

  it("deleting a conversation deletes its messages", async () => {
    await as(db, "authenticated", ALICE, (tx) => tx.query("delete from public.ai_conversations where id = $1", [aliceConversation]));
    const r = await db.query("select 1 from public.ai_messages where conversation_id = $1", [aliceConversation]);
    expect(r.rows).toEqual([]);
  });
});

describe("account deletion", () => {
  it("deleting the auth user cascades to all of their data", async () => {
    await db.query("delete from auth.users where id = $1", [ALICE]);
    for (const t of ["user_profiles", "user_preferences", "birth_profiles", "saved_charts", "subscriptions", "user_usage", "ai_conversations", "ai_messages"]) {
      const col = t === "user_profiles" ? "id" : "user_id";
      const r = await db.query(`select 1 from public.${t} where ${col} = $1`, [ALICE]);
      expect(r.rows, t).toEqual([]);
    }
    const bob = await db.query("select 1 from public.birth_profiles where user_id = $1", [BOB]);
    expect(bob.rows.length).toBe(1);
  });
});
