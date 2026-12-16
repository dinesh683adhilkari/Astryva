import { describe, expect, it } from "vitest";

import { DEFAULT_AFTER_LOGIN, safeNextPath } from "@/lib/auth/redirect";
import { isGuestOnlyPath, isProtectedPath } from "@/lib/supabase/proxy";
import { EmailOnlyInput, ResetPasswordInput, SignInInput, SignUpInput } from "@/lib/validation/auth";
import { isRecentLinkSession, RESET_WINDOW_SECONDS } from "@/server/auth";

describe("safeNextPath (open-redirect protection)", () => {
  it.each([
    ["/settings/profile", "/settings/profile"],
    ["/charts/123?tab=d9#top", "/charts/123?tab=d9#top"],
    ["%2Fsettings%2Fprofile", "/settings/profile"],
  ])("accepts same-origin path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    "https://evil.com",
    "//evil.com",
    "///evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "%2F%2Fevil.com",
    "%252F%252Fevil.com",
    "/%5Cevil.com",
    "javascript:alert(1)",
    "data:text/html,x",
    "/\tevil",
    "/%0d%0aSet-Cookie:x=1",
    "evil.com",
    "",
    "/auth/callback?code=x",
    "/api/anything",
    "/_next/static/x",
    "/" + "a".repeat(600),
    "%E0%A4%A",
  ])("rejects %s", (input) => {
    expect(safeNextPath(input)).toBe(DEFAULT_AFTER_LOGIN);
  });

  it("rejects non-strings and honours a custom fallback", () => {
    expect(safeNextPath(undefined)).toBe(DEFAULT_AFTER_LOGIN);
    expect(safeNextPath(["/x"])).toBe(DEFAULT_AFTER_LOGIN);
    expect(safeNextPath("https://evil.com", "/")).toBe("/");
  });
});

describe("proxy route classification", () => {
  it("protects account areas, including /settings", () => {
    for (const p of ["/settings", "/settings/profile", "/dashboard", "/charts/1", "/chat"]) expect(isProtectedPath(p)).toBe(true);
    for (const p of ["/", "/login", "/settingsx", "/legal/privacy", "/auth/callback"]) expect(isProtectedPath(p)).toBe(false);
  });
  it("guest-only pages exclude reset-password and verify-email", () => {
    for (const p of ["/login", "/signup", "/forgot-password"]) expect(isGuestOnlyPath(p)).toBe(true);
    for (const p of ["/reset-password", "/verify-email", "/loginx", "/"]) expect(isGuestOnlyPath(p)).toBe(false);
  });
});

describe("auth input validation", () => {
  const good = { email: "  Person@Example.COM ", password: "correct horse", confirmPassword: "correct horse" };

  it("normalises email and accepts a valid sign-up", () => {
    const r = SignUpInput.parse({ ...good, fullName: "  " });
    expect(r.email).toBe("person@example.com");
    expect(r.fullName).toBeUndefined();
  });
  it.each([
    [{ ...good, email: "not-an-email" }, "email"],
    [{ ...good, email: "" }, "email"],
    [{ ...good, password: "short", confirmPassword: "short" }, "password"],
    [{ ...good, password: "x".repeat(73), confirmPassword: "x".repeat(73) }, "password"],
    [{ ...good, password: "        ", confirmPassword: "        " }, "password"],
    [{ ...good, confirmPassword: "different" }, "confirmPassword"],
    [{ ...good, fullName: "x".repeat(121) }, "fullName"],
  ])("rejects invalid sign-up (%#) on %s", (input, field) => {
    const r = SignUpInput.safeParse(input);
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path[0] === field)).toBe(true);
  });
  it("sign-in requires a password but does not reveal policy", () => {
    expect(SignInInput.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
    expect(SignInInput.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
  });
  it("email-only and reset schemas", () => {
    expect(EmailOnlyInput.safeParse({ email: "a@b.co" }).success).toBe(true);
    expect(EmailOnlyInput.safeParse({ email: "a@" }).success).toBe(false);
    expect(ResetPasswordInput.safeParse({ password: "new password!", confirmPassword: "new password!" }).success).toBe(true);
    expect(ResetPasswordInput.safeParse({ password: "new password!", confirmPassword: "nope" }).success).toBe(false);
  });
});

describe("isRecentLinkSession (password-reset gate)", () => {
  const now = 1_800_000_000;
  it("accepts an e-mailed-link session inside the window", () => {
    expect(isRecentLinkSession({ amr: [{ method: "otp", timestamp: now - 60 }] }, now)).toBe(true);
    expect(isRecentLinkSession({ amr: [{ method: "recovery", timestamp: now - RESET_WINDOW_SECONDS }] }, now)).toBe(true);
  });
  it("rejects password sessions, stale links, future timestamps and missing claims", () => {
    expect(isRecentLinkSession({ amr: [{ method: "password", timestamp: now }] }, now)).toBe(false);
    expect(isRecentLinkSession({ amr: [{ method: "otp", timestamp: now - RESET_WINDOW_SECONDS - 1 }] }, now)).toBe(false);
    expect(isRecentLinkSession({ amr: [{ method: "otp", timestamp: now + 3600 }] }, now)).toBe(false);
    expect(isRecentLinkSession({ amr: [] }, now)).toBe(false);
    expect(isRecentLinkSession({}, now)).toBe(false);
    expect(isRecentLinkSession(null, now)).toBe(false);
  });
});
