import { randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { Database } from "@/lib/db/types";
import { ServiceError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Db } from "@/lib/supabase/server";
import { getVerifiedClaims, isRecentLinkSession } from "@/server/auth";
import { getMyProfile, updateMyProfile } from "@/server/services/user-profile";

/**
 * LIVE authentication tests against the configured Supabase project.
 * Opt-in:  RUN_SUPABASE_LIVE_TESTS=1 npm run test:live
 *
 * No e-mail is ever sent: verification and recovery links are minted with the admin
 * generateLink API (which returns the token hash instead of mailing it), so no message can
 * bounce from the @example.com test addresses. Every user created here is deleted afterwards.
 */

const envFile = join(__dirname, "..", "..", "..", ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const enabled =
  process.env.RUN_SUPABASE_LIVE_TESTS === "1" &&
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && process.env.SUPABASE_SECRET_KEY);

const newEmail = () => `astryva-test+${randomUUID()}@example.com`;
const newPassword = () => randomBytes(18).toString("base64url");

describe.skipIf(!enabled)("Supabase live authentication", () => {
  let admin: Db;
  const created: string[] = [];

  function publicClient(): Db {
    return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  /** A confirmed user, signed in with a password on a fresh client. */
  async function confirmedUser() {
    const email = newEmail();
    const password = newPassword();
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new Error(`createUser failed: ${error?.code}`);
    created.push(data.user.id);
    const db = publicClient();
    const s = await db.auth.signInWithPassword({ email, password });
    if (s.error) throw new Error(`sign-in failed: ${s.error.code}`);
    return { id: data.user.id, email, password, db };
  }

  beforeAll(() => {
    admin = createAdminClient();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    for (const id of created) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) console.error("cleanup failed for a test user", error.code);
    }
  });

  it("registration: unconfirmed users cannot sign in; the verification link works once", async () => {
    const email = newEmail();
    const password = newPassword();
    const { data: link, error } = await admin.auth.admin.generateLink({ type: "signup", email, password });
    expect(error).toBeNull();
    created.push(link.user!.id);
    expect(link.user!.email_confirmed_at ?? null).toBeNull();

    // Profile row is created by the sign-up trigger.
    const { data: profile } = await admin.from("user_profiles").select("id,email").eq("id", link.user!.id).single();
    expect(profile).toEqual({ id: link.user!.id, email });

    const before = await publicClient().auth.signInWithPassword({ email, password });
    expect(before.error?.code).toBe("email_not_confirmed");

    const client = publicClient();
    const verified = await client.auth.verifyOtp({
      token_hash: link.properties!.hashed_token,
      type: link.properties!.verification_type as "signup",
    });
    expect(verified.error).toBeNull();
    expect(verified.data.session).not.toBeNull();
    const claims = await getVerifiedClaims(client);
    expect(claims?.sub).toBe(link.user!.id);

    const reuse = await publicClient().auth.verifyOtp({ token_hash: link.properties!.hashed_token, type: "signup" });
    expect(reuse.error?.code).toBe("otp_expired");

    const after = await publicClient().auth.signInWithPassword({ email, password });
    expect(after.error).toBeNull();
    expect(after.data.user?.email_confirmed_at).toBeTruthy();
  });

  it("invalid credentials: wrong password and unknown account are indistinguishable", async () => {
    const u = await confirmedUser();
    const wrong = await publicClient().auth.signInWithPassword({ email: u.email, password: "not-the-password" });
    const unknown = await publicClient().auth.signInWithPassword({ email: newEmail(), password: "not-the-password" });
    expect(wrong.error?.code).toBe("invalid_credentials");
    expect(unknown.error?.code).toBe(wrong.error?.code);
    expect(unknown.error?.status).toBe(wrong.error?.status);
    expect(unknown.error?.message).toBe(wrong.error?.message);
  });

  it("password reset: only a recovery-link session qualifies; old password stops working; other sessions end", async () => {
    const u = await confirmedUser();
    // A password-login session must not be accepted by the reset gate.
    expect(isRecentLinkSession(await getVerifiedClaims(u.db))).toBe(false);

    const { data: link, error } = await admin.auth.admin.generateLink({ type: "recovery", email: u.email });
    expect(error).toBeNull();
    const recovery = publicClient();
    const v = await recovery.auth.verifyOtp({ token_hash: link.properties!.hashed_token, type: "recovery" });
    expect(v.error).toBeNull();
    expect(isRecentLinkSession(await getVerifiedClaims(recovery))).toBe(true);

    const next = newPassword();
    expect((await recovery.auth.updateUser({ password: next })).error).toBeNull();
    expect((await recovery.auth.signOut({ scope: "others" })).error).toBeNull();

    // The other (password) session can no longer be refreshed; the recovery session still can.
    expect((await u.db.auth.refreshSession()).error).not.toBeNull();
    expect((await recovery.auth.refreshSession()).error).toBeNull();

    expect((await publicClient().auth.signInWithPassword({ email: u.email, password: u.password })).error?.code).toBe("invalid_credentials");
    expect((await publicClient().auth.signInWithPassword({ email: u.email, password: next })).error).toBeNull();

    const reuse = await publicClient().auth.verifyOtp({ token_hash: link.properties!.hashed_token, type: "recovery" });
    expect(reuse.error?.code).toBe("otp_expired");
  });

  it("logout: local sign-out ends this session; global sign-out revokes every device", async () => {
    const u = await confirmedUser();
    const second = publicClient();
    expect((await second.auth.signInWithPassword({ email: u.email, password: u.password })).error).toBeNull();
    const third = publicClient();
    expect((await third.auth.signInWithPassword({ email: u.email, password: u.password })).error).toBeNull();

    expect((await u.db.auth.signOut({ scope: "local" })).error).toBeNull();
    expect(await getVerifiedClaims(u.db)).toBeNull();
    expect((await second.auth.refreshSession()).error).toBeNull(); // other devices unaffected

    expect((await second.auth.signOut({ scope: "global" })).error).toBeNull();
    expect((await third.auth.refreshSession()).error).not.toBeNull();
  });

  it("session persistence: a refreshed session keeps the same verified user", async () => {
    const u = await confirmedUser();
    const before = await getVerifiedClaims(u.db);
    const r = await u.db.auth.refreshSession();
    expect(r.error).toBeNull();
    const after = await getVerifiedClaims(u.db);
    expect(after?.sub).toBe(before?.sub);
    expect(after?.sub).toBe(u.id);
  });

  it("expired and tampered access tokens are rejected", async () => {
    const u = await confirmedUser();
    const token = (await u.db.auth.getSession()).data.session!.access_token;
    expect((await u.db.auth.getClaims(token)).error).toBeNull();

    const [h, p, s] = token.split(".");
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    const forged = `${h}.${Buffer.from(JSON.stringify({ ...payload, sub: randomUUID() })).toString("base64url")}.${s}`;
    expect((await publicClient().auth.getClaims(forged)).error).not.toBeNull();

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime((payload.exp + 120) * 1000);
    expect((await publicClient().auth.getClaims(token)).error).not.toBeNull();
  });

  it("users cannot grant themselves privileges through user metadata", async () => {
    const u = await confirmedUser();
    const r = await u.db.auth.updateUser({ data: { role: "admin", plan: "premium", is_admin: true } });
    expect(r.error).toBeNull();
    const { data } = await admin.auth.admin.getUserById(u.id);
    expect(data.user?.app_metadata).not.toHaveProperty("role");
    expect(data.user?.app_metadata).not.toHaveProperty("plan");
    expect(data.user?.role).toBe("authenticated");

    await u.db.auth.refreshSession();
    const token = (await u.db.auth.getSession()).data.session!.access_token;
    const claims = (await u.db.auth.getClaims(token)).data!.claims;
    expect(claims.role).toBe("authenticated");
  });

  it("profiles: each user reads and updates only their own; anonymous access is refused", async () => {
    const alice = await confirmedUser();
    const bob = await confirmedUser();

    const code = async (p: Promise<unknown>) => p.then(() => "resolved", (e) => (e instanceof ServiceError ? e.code : `other:${e}`));
    expect(await code(getMyProfile(alice.db, bob.id))).toBe("not_found");
    expect(await code(updateMyProfile(alice.db, bob.id, { fullName: "Hijacked" }))).toBe("not_found");
    const bobRow = await admin.from("user_profiles").select("full_name").eq("id", bob.id).single();
    expect(bobRow.data?.full_name).not.toBe("Hijacked");

    const mine = await updateMyProfile(alice.db, alice.id, { fullName: "Alice", country: "NP", timezone: "Asia/Kathmandu" });
    expect(mine).toMatchObject({ id: alice.id, full_name: "Alice", country: "NP" });

    const anon = publicClient();
    expect(await getVerifiedClaims(anon)).toBeNull();
    const { data } = await anon.from("user_profiles").select("id").eq("id", alice.id);
    expect(data ?? []).toEqual([]);
  });
});
