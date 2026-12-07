import { afterEach, describe, expect, it, vi } from "vitest";

import { ConfigError, getPublicSupabaseEnv, isSupabaseConfigured } from "@/lib/env";
import { fromDbError, ServiceError } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { isProtectedPath } from "@/lib/supabase/proxy";
import { BirthProfileInput, BirthProfilePatch, Id, parse, UserProfilePatch } from "@/lib/validation";

afterEach(() => vi.unstubAllEnvs());

const PUB = "sb_publishable_abcdefghijklmnopqrstuvwxyz";
const SECRET = "sb_secret_abcdefghijklmnopqrstuvwxyz0123";

describe("environment validation", () => {
  it("reports missing Supabase variables by name", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect(isSupabaseConfigured()).toBe(false);
    try {
      getPublicSupabaseEnv();
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as ConfigError).missing).toEqual(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]);
    }
  });

  it("refuses a secret key placed in the public variable", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", SECRET);
    expect(() => getPublicSupabaseEnv()).toThrow(/secret key in a public variable/);
  });

  it("accepts a valid configuration", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", PUB);
    expect(getPublicSupabaseEnv()).toEqual({ url: "https://example.supabase.co", publishableKey: PUB });
  });

  it("admin client requires the secret key and rejects a publishable one", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", PUB);
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(() => createAdminClient()).toThrow(ConfigError);
    vi.stubEnv("SUPABASE_SECRET_KEY", PUB);
    expect(() => createAdminClient()).toThrow(/publishable key supplied/);
    vi.stubEnv("SUPABASE_SECRET_KEY", SECRET);
    expect(() => createAdminClient()).not.toThrow();
  });
});

describe("validation", () => {
  const valid = {
    profileName: "Me",
    birthDate: "1995-08-15",
    birthTime: "06:30",
    birthTimeAccuracy: "exact",
    birthTimezone: "Asia/Kathmandu",
    birthPlace: "Kathmandu, Nepal",
    latitude: 27.7172,
    longitude: 85.324,
  };

  it("accepts a valid birth profile and defaults the relationship", () => {
    expect(parse(BirthProfileInput, valid).relationship).toBe("self");
  });

  it.each([
    ["future date", { birthDate: "2999-01-01" }],
    ["pre-1850 date", { birthDate: "1700-01-01" }],
    ["bad time", { birthTime: "25:00" }],
    ["unknown timezone", { birthTimezone: "Mars/Olympus" }],
    ["latitude out of range", { latitude: 91 }],
    ["missing time with exact accuracy", { birthTime: null }],
    ["time given with unknown accuracy", { birthTimeAccuracy: "unknown" }],
    ["empty name", { profileName: "   " }],
  ])("rejects %s", (_, change) => {
    expect(() => parse(BirthProfileInput, { ...valid, ...change })).toThrow(ServiceError);
  });

  it("accepts an unknown birth time when marked unknown", () => {
    expect(() => parse(BirthProfileInput, { ...valid, birthTime: null, birthTimeAccuracy: "unknown" })).not.toThrow();
  });

  it("patches must change time and accuracy together", () => {
    expect(() => parse(BirthProfilePatch, { birthTime: null })).toThrow(ServiceError);
    expect(() => parse(BirthProfilePatch, { birthTime: null, birthTimeAccuracy: "unknown" })).not.toThrow();
    expect(() => parse(BirthProfilePatch, {})).toThrow(ServiceError);
  });

  it("rejects invalid user/record ids", () => {
    for (const bad of ["", "123", "not-a-uuid", "11111111-1111-1111-1111-11111111111Z", null, 42]) {
      expect(() => parse(Id, bad)).toThrow(ServiceError);
    }
    expect(parse(Id, "11111111-1111-4111-8111-111111111111")).toBeTruthy();
  });

  it("does not allow e-mail or id in profile patches", () => {
    const parsed = parse(UserProfilePatch, { fullName: "A", email: "x@y.z", id: "x" });
    expect(parsed).toEqual({ fullName: "A" });
  });

  it("returns field-level issues", () => {
    try {
      parse(BirthProfileInput, { ...valid, latitude: 200 });
    } catch (e) {
      expect((e as ServiceError).details).toEqual([expect.objectContaining({ path: "latitude" })]);
    }
  });
});

describe("database error mapping", () => {
  it.each([
    ["23505", "conflict"],
    ["23514", "validation"],
    ["23503", "not_found"],
    ["42501", "forbidden"],
    ["PGRST116", "not_found"],
    ["XX000", "internal"],
  ])("%s → %s and hides database detail", (code, expected) => {
    const e = fromDbError({ code, message: "secret internal detail about table x" }, "thing");
    expect(e.code).toBe(expected);
    expect(e.message).not.toContain("secret internal detail");
  });
});

describe("proxy route protection", () => {
  it("matches protected prefixes exactly", () => {
    expect(isProtectedPath("/dashboard")).toBe(true);
    expect(isProtectedPath("/dashboard/x")).toBe(true);
    expect(isProtectedPath("/dashboarding")).toBe(false);
    expect(isProtectedPath("/")).toBe(false);
    expect(isProtectedPath("/legal/privacy")).toBe(false);
  });
});

describe("patch schemas never inject defaults", () => {
  it("a name-only patch leaves relationship untouched", () => {
    expect(parse(BirthProfilePatch, { profileName: "Mum" })).toEqual({ profileName: "Mum" });
  });
});
