import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@/lib/db/types";
import { ServiceError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Db } from "@/lib/supabase/server";
import { createBirthProfile, deleteBirthProfile, getBirthProfile, listBirthProfiles, updateBirthProfile } from "@/server/services/birth-profile";
import { getOrCalculateBirthChart, liveChartEngine, listSavedCharts, supabaseChartRepository } from "@/server/services/chart";
import { addAssistantMessage, addUserMessage, createConversation, getConversation, listConversations } from "@/server/services/conversation";
import { getEffectivePlan } from "@/server/services/subscription";
import { consumeUsage, getTodayUsage } from "@/server/services/usage";
import { getMyProfile, updateMyProfile } from "@/server/services/user-profile";

/**
 * LIVE tests against the configured Supabase project (migrations must be applied).
 * Opt-in:  RUN_SUPABASE_LIVE_TESTS=1 npm run test:live
 * Creates two throwaway users (astryva-test+…@example.com) and deletes them afterwards;
 * ON DELETE CASCADE removes all of their rows.
 */

const envFile = join(__dirname, "..", "..", "..", ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const enabled =
  process.env.RUN_SUPABASE_LIVE_TESTS === "1" &&
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && process.env.SUPABASE_SECRET_KEY);

type TestUser = { id: string; db: Db };

/** Postgres insufficient_privilege: returned for revoked grants and RLS WITH CHECK failures. */
const DENIED = "42501";

async function code(p: Promise<unknown>) {
  try {
    await p;
    return "resolved";
  } catch (e) {
    return e instanceof ServiceError ? e.code : `other:${String(e)}`;
  }
}

describe.skipIf(!enabled)("Supabase live integration", () => {
  let admin: Db;
  let anon: Db;
  let alice: TestUser;
  let bob: TestUser;
  const created: string[] = [];

  function publicClient(): Db {
    return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  async function makeUser(name: string): Promise<TestUser> {
    const email = `astryva-test+${randomUUID()}@example.com`;
    const password = randomBytes(24).toString("base64url");
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: name },
    });
    if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
    created.push(data.user.id);
    const db = publicClient();
    const signIn = await db.auth.signInWithPassword({ email, password });
    if (signIn.error) throw new Error(`sign-in failed: ${signIn.error.message}`);
    return { id: data.user.id, db };
  }

  const birth = {
    profileName: "Me",
    birthDate: "1995-08-15",
    birthTime: "06:30",
    birthTimeAccuracy: "exact",
    birthTimezone: "Asia/Kathmandu",
    birthPlace: "Kathmandu, Nepal",
    latitude: 27.7172,
    longitude: 85.324,
  };

  beforeAll(async () => {
    admin = createAdminClient();
    anon = publicClient();
    alice = await makeUser("Alice Test");
    bob = await makeUser("Bob Test");
  }, 60_000);

  afterAll(async () => {
    for (const id of created) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) console.error(`cleanup failed for test user ${id}: ${error.message}`);
    }
  }, 60_000);

  it("connects, and the anonymous role cannot read private tables", async () => {
    const { error } = await admin.from("user_profiles").select("id", { head: true, count: "exact" });
    expect(error).toBeNull();
    // Table privileges are revoked from anon, so this must be a hard permission error.
    for (const table of ["user_profiles", "user_preferences", "birth_profiles", "saved_charts", "subscriptions", "user_usage", "ai_conversations", "ai_messages"] as const) {
      const anonRead = await anon.from(table).select("*");
      expect(anonRead.error?.code, table).toBe(DENIED);
    }
  });

  it("creates a user profile and preferences at sign-up, readable by the owner", async () => {
    const profile = await getMyProfile(alice.db, alice.id);
    expect(profile.full_name).toBe("Alice Test");
    expect(profile.email).toMatch(/^astryva-test\+/);
    const updated = await updateMyProfile(alice.db, alice.id, { country: "NP", timezone: "Asia/Kathmandu" });
    expect(updated.country).toBe("NP");
  });

  it("users cannot read another user's account profile", async () => {
    expect(await code(getMyProfile(bob.db, alice.id))).toBe("not_found");
  });

  let aliceProfileId: string;

  it("creates multiple birth profiles; the first becomes default", async () => {
    const me = await createBirthProfile(alice.db, birth);
    const mum = await createBirthProfile(alice.db, {
      ...birth,
      profileName: "Mum",
      relationship: "family",
      birthTime: null,
      birthTimeAccuracy: "unknown",
    });
    aliceProfileId = me.id;
    expect(me.is_default).toBe(true);
    expect(mum.is_default).toBe(false);
    expect(me.user_id).toBe(alice.id);
    expect((await listBirthProfiles(alice.db)).length).toBe(2);
  });

  it("isolates birth profiles between users", async () => {
    expect(await listBirthProfiles(bob.db)).toEqual([]);
    expect(await code(getBirthProfile(bob.db, aliceProfileId))).toBe("not_found");
    expect(await code(updateBirthProfile(bob.db, aliceProfileId, { profileName: "x" }))).toBe("not_found");
    expect(await code(deleteBirthProfile(bob.db, aliceProfileId))).toBe("not_found");
    const forged = await bob.db.from("birth_profiles").insert({
      user_id: alice.id,
      profile_name: "forged",
      birth_date: "2000-01-01",
      birth_time: "00:00",
      birth_timezone: "UTC",
      birth_place: "x",
      latitude: 0,
      longitude: 0,
    });
    expect(forged.error?.code).toBe(DENIED); // RLS WITH CHECK violation
    expect((await getBirthProfile(alice.db, aliceProfileId)).profile_name).toBe("Me");
  });

  it("rejects invalid input and invalid ids", async () => {
    expect(await code(createBirthProfile(alice.db, { ...birth, latitude: 500 }))).toBe("validation");
    expect(await code(getBirthProfile(alice.db, "not-a-uuid"))).toBe("validation");
    expect(await code(getBirthProfile(alice.db, randomUUID()))).toBe("not_found");
  });

  it("enforces database constraints, the single-default index and set_default_birth_profile", async () => {
    // Raw inserts bypass the app's Zod validation, so these reach the CHECK constraints.
    const raw = (over: Record<string, unknown>) =>
      alice.db.from("birth_profiles").insert({
        profile_name: "raw",
        birth_date: "2000-01-01",
        birth_time: "00:00",
        birth_timezone: "UTC",
        birth_place: "x",
        latitude: 0,
        longitude: 0,
        ...over,
      });
    expect((await raw({ latitude: 500 })).error?.code).toBe("23514");
    expect((await raw({ birth_date: "1700-01-01" })).error?.code).toBe("23514");
    expect((await raw({ birth_time: null, birth_time_accuracy: "exact" })).error?.code).toBe("23514");
    expect((await raw({ relationship: "enemy" })).error?.code).toBe("23514");
    expect((await raw({ is_default: true })).error?.code).toBe("23505"); // a default already exists

    const profiles = await listBirthProfiles(alice.db);
    const mum = profiles.find((p) => p.profile_name === "Mum")!;
    const { error: setErr } = await alice.db.rpc("set_default_birth_profile", { p_profile_id: mum.id });
    expect(setErr).toBeNull();
    const after = await listBirthProfiles(alice.db);
    expect(after.filter((p) => p.is_default).map((p) => p.id)).toEqual([mum.id]);
    // Restore and confirm another user cannot use the function on Alice's profile.
    expect((await alice.db.rpc("set_default_birth_profile", { p_profile_id: aliceProfileId })).error).toBeNull();
    const bobTry = await bob.db.rpc("set_default_birth_profile", { p_profile_id: mum.id });
    expect(bobTry.error?.code).toBe("P0002");
    expect((await getBirthProfile(alice.db, aliceProfileId)).is_default).toBe(true);

    // Deleting a birth profile detaches (not deletes) conversations that referenced it.
    const temp = await createBirthProfile(alice.db, { ...birth, profileName: "Temp" });
    const conv = await createConversation(alice.db, { title: "Temp chat", birthProfileId: temp.id });
    await deleteBirthProfile(alice.db, temp.id);
    const { conversation } = await getConversation(alice.db, conv.id);
    expect(conversation.birth_profile_id).toBeNull();
    expect(conversation.user_id).toBe(alice.id);
  });

  it("persists an engine-calculated chart, reuses it, and isolates it", async (ctx) => {
    try {
      await liveChartEngine.info();
    } catch {
      ctx.skip(); // calculation service not running: reported as skipped, not passed
    }
    const deps = { repo: supabaseChartRepository(alice.db, admin), engine: liveChartEngine };
    const first = await getOrCalculateBirthChart(deps, { id: alice.id }, aliceProfileId);
    expect(first.cached).toBe(false);
    expect(first.chart.engine_version).toBeTruthy();
    const second = await getOrCalculateBirthChart(deps, { id: alice.id }, aliceProfileId);
    expect(second).toMatchObject({ cached: true, chart: { id: first.chart.id } });

    expect((await listSavedCharts(alice.db, aliceProfileId)).length).toBe(1);
    expect(await listSavedCharts(bob.db, aliceProfileId)).toEqual([]);
    const bobDeps = { repo: supabaseChartRepository(bob.db, admin), engine: liveChartEngine };
    expect(await code(getOrCalculateBirthChart(bobDeps, { id: bob.id }, aliceProfileId))).toBe("not_found");
  }, 60_000);

  it("users cannot write charts directly", async () => {
    const { error } = await alice.db.from("saved_charts").insert({
      user_id: alice.id,
      birth_profile_id: aliceProfileId,
      chart_type: "birth_chart",
      chart_data: {},
      calculation_settings: {},
      birth_input: {},
      input_fingerprint: "f".repeat(64),
      settings_fingerprint: "0123456789abcdef",
      engine_version: "forged",
      calculated_at: new Date().toISOString(),
    });
    expect(error?.code).toBe(DENIED);
  });

  it("persists AI conversations with isolation and server-only assistant turns", async () => {
    const conv = await createConversation(alice.db, { title: "Career", conversationType: "career", birthProfileId: aliceProfileId });
    await addUserMessage(alice.db, conv.id, "What does my 10th house say?");
    await addAssistantMessage(admin, alice.id, conv.id, "Interpretation…", { model: "test" });
    const { messages } = await getConversation(alice.db, conv.id);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);

    expect(await listConversations(bob.db)).toEqual([]);
    expect(await code(getConversation(bob.db, conv.id))).toBe("not_found");
    // Composite FK (conversation_id, user_id): the conversation is not Bob's → FK violation.
    expect(await code(addUserMessage(bob.db, conv.id, "hi"))).toBe("not_found");
    expect(await code(addAssistantMessage(admin, bob.id, conv.id, "spoof"))).toBe("not_found");
    const forged = await alice.db.from("ai_messages").insert({ conversation_id: conv.id, role: "assistant", content: "forged" });
    expect(forged.error?.code).toBe(DENIED);
    expect((await getConversation(alice.db, conv.id)).messages).toHaveLength(2);
  });

  it("users cannot grant themselves subscriptions; default plan is free", async () => {
    const { error } = await alice.db.from("subscriptions").insert({
      user_id: alice.id,
      plan_id: "pro",
      status: "active",
      billing_cycle: "yearly",
      starts_at: new Date().toISOString(),
    });
    expect(error?.code).toBe(DENIED);
    expect((await getEffectivePlan(alice.db)).planId).toBe("free");
  });

  it("usage is enforced server-side and cannot be reset by users", async () => {
    expect(await consumeUsage(admin, alice.id, "live_test", { limit: 2 })).toBe(1);
    expect(await consumeUsage(admin, alice.id, "live_test", { limit: 2 })).toBe(2);
    expect(await code(consumeUsage(admin, alice.id, "live_test", { limit: 2 }))).toBe("limit_reached");
    expect(await getTodayUsage(alice.db, "live_test")).toBe(2);
    expect(await getTodayUsage(bob.db, "live_test")).toBe(0);
    const reset = await alice.db.from("user_usage").update({ usage_count: 0 }).eq("feature_name", "live_test");
    expect(reset.error?.code).toBe(DENIED);
    const rpc = await alice.db.rpc("increment_usage", { p_user_id: alice.id, p_feature: "live_test", p_amount: 1 });
    expect(rpc.error?.code).toBe(DENIED);
    expect(await getTodayUsage(alice.db, "live_test")).toBe(2);
  });
});
