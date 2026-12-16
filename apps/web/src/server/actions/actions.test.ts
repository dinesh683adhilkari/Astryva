import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Server Actions and the /auth/callback handler with Supabase mocked: verifies validation,
 * enumeration-safe responses, redirect sanitising, the reset gate and that user ids only ever
 * come from verified claims.
 */

class RedirectSignal extends Error {
  constructor(public url: string) {
    super(`NEXT_REDIRECT ${url}`);
  }
}

const auth = {
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  resend: vi.fn(),
  signInWithOAuth: vi.fn(),
  getClaims: vi.fn(),
  verifyOtp: vi.fn(),
  exchangeCodeForSession: vi.fn(),
};
const updateCalls: { patch: unknown; id: unknown }[] = [];
const db = {
  auth,
  from: vi.fn(() => {
    const q = {
      patch: undefined as unknown,
      update(patch: unknown) {
        q.patch = patch;
        return q;
      },
      eq(_col: string, id: unknown) {
        updateCalls.push({ patch: q.patch, id });
        return q;
      },
      select: () => q,
      maybeSingle: async () => ({ data: { id: updateCalls.at(-1)?.id }, error: null }),
    };
    return q;
  }),
};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
vi.mock("@/lib/auth/site-url", () => ({ getSiteUrl: async () => "https://astryva.test" }));
vi.mock("@/server/auth-providers", () => ({ getEnabledOAuthProviders: vi.fn(async () => [] as string[]) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url);
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ getAll: () => [] }) }));

const actions = await import("@/server/actions/auth");
const { updateProfileAction } = await import("@/server/actions/profile");
const { GET } = await import("@/app/auth/callback/route");
const providers = await import("@/server/auth-providers");

const IDLE = { status: "idle" as const };
const USER_ID = "11111111-1111-4111-8111-111111111111";
const now = () => Math.floor(Date.now() / 1000);

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof RedirectSignal) return e.url;
    throw e;
  }
  throw new Error("expected a redirect");
}

function claims(amr: { method: string; timestamp: number }[] = [{ method: "password", timestamp: now() }]) {
  return { data: { claims: { sub: USER_ID, email: "me@example.com", amr } }, error: null };
}

beforeEach(() => {
  Object.values(auth).forEach((f) => f.mockReset());
  updateCalls.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("signUpAction", () => {
  const valid = { fullName: "Asha", email: "New@Example.com", password: "a long passphrase", confirmPassword: "a long passphrase" };

  it("returns field errors without calling Supabase, and never echoes passwords", async () => {
    const r = await actions.signUpAction(IDLE, form({ ...valid, confirmPassword: "nope", email: "bad" }));
    expect(r.status).toBe("error");
    expect(r.fieldErrors).toMatchObject({ email: expect.any(String), confirmPassword: "Passwords do not match" });
    expect(JSON.stringify(r.values)).not.toContain("passphrase");
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("signs up with normalised email and a sanitised callback URL, then shows the neutral page", async () => {
    auth.signUp.mockResolvedValue({ data: { user: { identities: [{}] } }, error: null });
    const url = await redirectOf(actions.signUpAction(IDLE, form({ ...valid, next: "https://evil.com" })));
    expect(url).toBe("/verify-email?sent=1");
    const arg = auth.signUp.mock.calls[0][0];
    expect(arg.email).toBe("new@example.com");
    expect(arg.options.emailRedirectTo).toBe("https://astryva.test/auth/callback?next=%2Fsettings%2Fprofile");
    expect(arg.options.data).toEqual({ full_name: "Asha" });
  });

  it("is enumeration-safe: an existing account gets exactly the same response", async () => {
    auth.signUp.mockResolvedValue({ data: { user: { identities: [] } }, error: null });
    expect(await redirectOf(actions.signUpAction(IDLE, form(valid)))).toBe("/verify-email?sent=1");
    auth.signUp.mockResolvedValue({ data: {}, error: { code: "user_already_exists", status: 422 } });
    expect(await redirectOf(actions.signUpAction(IDLE, form(valid)))).toBe("/verify-email?sent=1");
  });

  it("goes straight to the app when Supabase signs the user in (confirmation disabled)", async () => {
    auth.signUp.mockResolvedValue({ data: { user: { identities: [{}] }, session: { access_token: "x" } }, error: null });
    expect(await redirectOf(actions.signUpAction(IDLE, form({ ...valid, next: "/charts/1" })))).toBe("/charts/1");
    expect(await redirectOf(actions.signUpAction(IDLE, form({ ...valid, next: "//evil.com" })))).toBe("/settings/profile");
  });

  it("maps weak passwords and rate limits", async () => {
    auth.signUp.mockResolvedValue({ data: {}, error: { code: "weak_password", status: 422 } });
    expect((await actions.signUpAction(IDLE, form(valid))).fieldErrors?.password).toMatch(/easy to guess/);
    auth.signUp.mockResolvedValue({ data: {}, error: { code: "over_email_send_rate_limit", status: 429 } });
    expect((await actions.signUpAction(IDLE, form(valid))).message).toMatch(/Too many attempts/);
  });
});

describe("signInAction", () => {
  it("gives one generic message for wrong password and unknown user", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: "invalid_credentials", status: 400 } });
    const r = await actions.signInAction(IDLE, form({ email: "x@example.com", password: "wrong" }));
    expect(r).toMatchObject({ status: "error", code: "invalid_credentials", message: "That email and password combination is not correct." });
    expect(r.values).toEqual({ email: "x@example.com" });
  });

  it("flags unconfirmed accounts", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: "email_not_confirmed", status: 400 } });
    expect((await actions.signInAction(IDLE, form({ email: "x@example.com", password: "pw" }))).code).toBe("email_not_confirmed");
  });

  it("redirects only to safe same-origin paths after success", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { session: {} }, error: null });
    expect(await redirectOf(actions.signInAction(IDLE, form({ email: "x@example.com", password: "pw", next: "/charts/1" })))).toBe("/charts/1");
    expect(await redirectOf(actions.signInAction(IDLE, form({ email: "x@example.com", password: "pw", next: "//evil.com" })))).toBe("/settings/profile");
  });
});

describe("signOutAction", () => {
  it("defaults to this device and supports everywhere", async () => {
    auth.signOut.mockResolvedValue({ error: null });
    expect(await redirectOf(actions.signOutAction(form({})))).toBe("/login?signed_out=1");
    expect(auth.signOut).toHaveBeenLastCalledWith({ scope: "local" });
    expect(await redirectOf(actions.signOutAction(form({ scope: "global" })))).toBe("/login?signed_out=everywhere");
    expect(auth.signOut).toHaveBeenLastCalledWith({ scope: "global" });
    await redirectOf(actions.signOutAction(form({ scope: "anything-else" })));
    expect(auth.signOut).toHaveBeenLastCalledWith({ scope: "local" });
  });
});

describe("forgotPasswordAction / resendVerificationAction", () => {
  it("respond identically whether or not the address exists", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    const a = await actions.forgotPasswordAction(IDLE, form({ email: "exists@example.com" }));
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: { code: "unexpected_failure", status: 500 } });
    const b = await actions.forgotPasswordAction(IDLE, form({ email: "nobody@example.com" }));
    expect(a.status).toBe("success");
    expect(b.message).toBe(a.message);
    expect(auth.resetPasswordForEmail.mock.calls[0][1]).toEqual({
      redirectTo: "https://astryva.test/auth/callback?next=%2Freset-password",
    });

    auth.resend.mockResolvedValue({ data: {}, error: null });
    const c = await actions.resendVerificationAction(IDLE, form({ email: "exists@example.com" }));
    auth.resend.mockResolvedValue({ data: {}, error: { code: "unexpected_failure", status: 500 } });
    const d = await actions.resendVerificationAction(IDLE, form({ email: "nobody@example.com" }));
    expect(c.status).toBe("success");
    expect(d.message).toBe(c.message);
  });
});

describe("resetPasswordAction", () => {
  const pw = { password: "brand new phrase", confirmPassword: "brand new phrase" };

  it("refuses without a session, or with an ordinary password-login session", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: { message: "no session" } });
    expect((await actions.resetPasswordAction(IDLE, form(pw))).code).toBe("link_expired");
    auth.getClaims.mockResolvedValue(claims());
    expect((await actions.resetPasswordAction(IDLE, form(pw))).code).toBe("link_expired");
    auth.getClaims.mockResolvedValue(claims([{ method: "otp", timestamp: now() - 3600 }]));
    expect((await actions.resetPasswordAction(IDLE, form(pw))).code).toBe("link_expired");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("updates the password from a fresh link session and signs out other sessions", async () => {
    auth.getClaims.mockResolvedValue(claims([{ method: "otp", timestamp: now() - 30 }]));
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    auth.signOut.mockResolvedValue({ error: null });
    expect(await redirectOf(actions.resetPasswordAction(IDLE, form(pw)))).toBe("/settings/profile?notice=password-updated");
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "brand new phrase" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("maps same_password to the field", async () => {
    auth.getClaims.mockResolvedValue(claims([{ method: "otp", timestamp: now() }]));
    auth.updateUser.mockResolvedValue({ data: {}, error: { code: "same_password", status: 422 } });
    expect((await actions.resetPasswordAction(IDLE, form(pw))).fieldErrors?.password).toMatch(/different/);
  });
});

describe("signInWithGoogleAction", () => {
  it("is refused when Google is not enabled in Supabase", async () => {
    expect(await redirectOf(actions.signInWithGoogleAction(form({})))).toBe("/login?error=provider_disabled");
    expect(auth.signInWithOAuth).not.toHaveBeenCalled();
  });
  it("redirects to the provider URL with a sanitised callback when enabled", async () => {
    vi.mocked(providers.getEnabledOAuthProviders).mockResolvedValueOnce(["google"]);
    auth.signInWithOAuth.mockResolvedValue({ data: { url: "https://x.supabase.co/auth/v1/authorize?provider=google" }, error: null });
    expect(await redirectOf(actions.signInWithGoogleAction(form({ next: "https://evil.com" })))).toMatch(/^https:\/\/x\.supabase\.co\//);
    expect(auth.signInWithOAuth.mock.calls[0][0].options.redirectTo).toBe("https://astryva.test/auth/callback?next=%2Fsettings%2Fprofile");
  });
});

describe("updateProfileAction", () => {
  it("requires a verified session", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect((await updateProfileAction(IDLE, form({ fullName: "X" }))).code).toBe("unauthorized");
    expect(db.from).not.toHaveBeenCalledWith("user_profiles");
  });

  it("updates only the caller's row and ignores client-supplied ids and roles", async () => {
    auth.getClaims.mockResolvedValue(claims());
    const r = await updateProfileAction(
      IDLE,
      form({ id: "22222222-2222-4222-8222-222222222222", user_id: "x", role: "admin", plan: "pro", fullName: " Asha ", username: "Asha_1", country: "NP", timezone: "Asia/Kathmandu", gender: "", dateOfBirth: "" }),
    );
    expect(r.status).toBe("success");
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0].id).toBe(USER_ID);
    expect(updateCalls[0].patch).toEqual({
      full_name: "Asha",
      username: "asha_1",
      country: "NP",
      timezone: "Asia/Kathmandu",
      gender: null,
      date_of_birth: null,
    });
  });

  it("returns field errors for invalid values", async () => {
    auth.getClaims.mockResolvedValue(claims());
    const r = await updateProfileAction(IDLE, form({ username: "no spaces!", country: "Nepal", timezone: "Mars/Olympus", dateOfBirth: "2999-01-01" }));
    expect(r.status).toBe("error");
    expect(Object.keys(r.fieldErrors ?? {}).sort()).toEqual(["country", "dateOfBirth", "timezone", "username"]);
    expect(updateCalls).toHaveLength(0);
  });
});

describe("GET /auth/callback", () => {
  const call = async (qs: string) => {
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest(`https://astryva.test/auth/callback${qs}`));
    return { status: res.status, location: res.headers.get("location") };
  };
  const TOKEN = "pkce_0123456789abcdef0123456789abcdef";

  it("verifies e-mail links and sends recovery to /reset-password", async () => {
    auth.verifyOtp.mockResolvedValue({ data: {}, error: null });
    expect(await call(`?token_hash=${TOKEN}&type=signup`)).toEqual({
      status: 303,
      location: "https://astryva.test/settings/profile?notice=email-verified",
    });
    expect((await call(`?token_hash=${TOKEN}&type=recovery&next=/charts`)).location).toBe("https://astryva.test/reset-password");
    expect((await call(`?token_hash=${TOKEN}&type=email&next=/charts/9`)).location).toBe("https://astryva.test/charts/9");
  });

  it("never redirects off-site", async () => {
    auth.verifyOtp.mockResolvedValue({ data: {}, error: null });
    auth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: null });
    for (const next of ["https://evil.com", "//evil.com", "/%5Cevil.com"]) {
      expect((await call(`?token_hash=${TOKEN}&type=signup&next=${encodeURIComponent(next)}`)).location).toMatch(/^https:\/\/astryva\.test\//);
      expect((await call(`?code=${TOKEN}&next=${encodeURIComponent(next)}`)).location).toBe("https://astryva.test/settings/profile");
    }
  });

  it("rejects expired, reused, malformed and unknown links", async () => {
    auth.verifyOtp.mockResolvedValue({ data: {}, error: { code: "otp_expired", status: 403 } });
    expect((await call(`?token_hash=${TOKEN}&type=signup`)).location).toBe("https://astryva.test/login?error=link_expired");
    expect((await call(`?token_hash=${TOKEN}&type=sms`)).location).toBe("https://astryva.test/login?error=link_invalid");
    expect((await call(`?token_hash=<script>&type=signup`)).location).toBe("https://astryva.test/login?error=link_invalid");
    expect((await call("")).location).toBe("https://astryva.test/login?error=link_invalid");
    expect((await call("?error=access_denied&error_code=otp_expired")).location).toBe("https://astryva.test/login?error=link_expired");
    expect((await call("?error=access_denied")).location).toBe("https://astryva.test/login?error=oauth_failed");
    auth.exchangeCodeForSession.mockResolvedValue({ data: {}, error: { code: "bad_code_verifier", status: 400 } });
    expect((await call(`?code=${TOKEN}`)).location).toBe("https://astryva.test/login?error=link_other_browser");
  });

  it("is not cacheable and sends no referrer", async () => {
    const { NextRequest } = await import("next/server");
    const res = await GET(new NextRequest("https://astryva.test/auth/callback"));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  });
});
