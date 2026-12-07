import { describe, expect, it, vi } from "vitest";

import { AstroServiceError, type BirthChart } from "@/lib/astro/client";
import type { BirthProfile, SavedChart } from "@/lib/db/types";
import { ServiceError } from "@/lib/errors";

import { getOrCalculateBirthChart, inputFingerprint, type ChartEngine, type ChartRepository } from "./chart";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const PROFILE = "33333333-3333-4333-8333-333333333333";

const profile = (overrides: Partial<BirthProfile> = {}): BirthProfile => ({
  id: PROFILE,
  user_id: USER,
  profile_name: "Me",
  full_name: null,
  relationship: "self",
  birth_date: "1995-08-15",
  birth_time: "06:30:00",
  birth_time_accuracy: "exact",
  birth_time_fold: null,
  birth_timezone: "Asia/Kathmandu",
  birth_place: "Kathmandu",
  latitude: 27.7172,
  longitude: 85.324,
  place_id: null,
  is_default: true,
  created_at: "",
  updated_at: "",
  ...overrides,
});

const engineChart = {
  ascendant: { longitude: 120.5, sign: "Leo" },
  planets: [],
  houses: [],
  calculation: {
    engine: "astryva-astro",
    engine_version: "0.1.0",
    ephemeris: "skyfield-de440s",
    zodiac: "sidereal",
    settings: { ayanamsa: "lahiri", node_type: "mean", house_system: "whole_sign" },
    settings_fingerprint: "abcdef0123456789",
  },
  birth_time: { utc: "1995-08-15T00:45:00+00:00", utc_offset_minutes: 345, timezone: "Asia/Kathmandu" },
} as unknown as BirthChart;

function setup(opts: { owned?: BirthProfile | null; cached?: SavedChart | null; engineError?: unknown } = {}) {
  const repo: ChartRepository = {
    findOwnedProfile: vi.fn(async () => (opts.owned === undefined ? profile() : opts.owned)),
    findCached: vi.fn(async () => opts.cached ?? null),
    insert: vi.fn(async (row) => ({ ...row, id: "new", created_at: "now" }) as SavedChart),
  };
  const engine: ChartEngine = {
    info: vi.fn(async () => ({ status: "ok" as const, engine: "astryva-astro", version: "0.1.0", ephemeris: "x" })),
    calculate: vi.fn(async () => {
      if (opts.engineError) throw opts.engineError;
      return engineChart;
    }),
  };
  return { repo, engine };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return "resolved";
  } catch (e) {
    return e instanceof ServiceError ? e.code : String(e);
  }
}

describe("getOrCalculateBirthChart", () => {
  it("calculates, then stores the engine output with reproducibility metadata", async () => {
    const deps = setup();
    const { chart, cached } = await getOrCalculateBirthChart(deps, { id: USER }, PROFILE);
    expect(cached).toBe(false);
    expect(deps.engine.calculate).toHaveBeenCalledWith({
      date: "1995-08-15",
      time: "06:30:00",
      timezone: "Asia/Kathmandu",
      latitude: 27.7172,
      longitude: 85.324,
      fold: null,
      settings: { ayanamsa: "lahiri", node_type: "mean", house_system: "whole_sign" },
    });
    expect(chart).toMatchObject({
      user_id: USER,
      birth_profile_id: PROFILE,
      chart_type: "birth_chart",
      engine_version: "0.1.0",
      settings_fingerprint: "abcdef0123456789",
      calculation_settings: { ayanamsa: "lahiri", node_type: "mean", house_system: "whole_sign" },
      chart_data: engineChart,
    });
    expect(chart.input_fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns the cached calculation without calling the engine again", async () => {
    const cachedRow = { id: "old" } as SavedChart;
    const deps = setup({ cached: cachedRow });
    const res = await getOrCalculateBirthChart(deps, { id: USER }, PROFILE);
    expect(res).toEqual({ chart: cachedRow, cached: true });
    expect(deps.engine.calculate).not.toHaveBeenCalled();
    expect(deps.repo.insert).not.toHaveBeenCalled();
  });

  it("treats a profile the user does not own as not found (no existence leak)", async () => {
    expect(await code(getOrCalculateBirthChart(setup({ owned: null }), { id: USER }, PROFILE))).toBe("not_found");
    // Defence in depth: even if a repository returned another user's row, it is refused.
    const foreign = setup({ owned: profile({ user_id: OTHER }) });
    expect(await code(getOrCalculateBirthChart(foreign, { id: USER }, PROFILE))).toBe("not_found");
    expect(foreign.engine.calculate).not.toHaveBeenCalled();
  });

  it("rejects malformed ids before touching the database", async () => {
    const deps = setup();
    expect(await code(getOrCalculateBirthChart(deps, { id: USER }, "not-a-uuid"))).toBe("validation");
    expect(deps.repo.findOwnedProfile).not.toHaveBeenCalled();
  });

  it("rejects unsupported settings", async () => {
    expect(await code(getOrCalculateBirthChart(setup(), { id: USER }, PROFILE, { ayanamsa: "raman" }))).toBe("validation");
  });

  it("requires a birth time and never invents one", async () => {
    const deps = setup({ owned: profile({ birth_time: null, birth_time_accuracy: "unknown" }) });
    expect(await code(getOrCalculateBirthChart(deps, { id: USER }, PROFILE))).toBe("birth_time_required");
    expect(deps.engine.calculate).not.toHaveBeenCalled();
  });

  it("maps engine errors to service errors and stores nothing", async () => {
    const ambiguous = setup({
      engineError: new AstroServiceError("invalid_input", "x", { code: "ambiguous_local_time", options: [] }),
    });
    expect(await code(getOrCalculateBirthChart(ambiguous, { id: USER }, PROFILE))).toBe("ambiguous_birth_time");
    expect(ambiguous.repo.insert).not.toHaveBeenCalled();

    const down = setup({ engineError: new AstroServiceError("unavailable", "x") });
    expect(await code(getOrCalculateBirthChart(down, { id: USER }, PROFILE))).toBe("unavailable");

    const bad = setup({ engineError: new AstroServiceError("bad_response", "x") });
    expect(await code(getOrCalculateBirthChart(bad, { id: USER }, PROFILE))).toBe("unavailable");
    expect(bad.repo.insert).not.toHaveBeenCalled();
  });
});

describe("inputFingerprint", () => {
  const base = { date: "1995-08-15", time: "06:30:00", timezone: "Asia/Kathmandu", latitude: 27.7172, longitude: 85.324, fold: null };
  it("is stable and sensitive to every input", () => {
    expect(inputFingerprint(base)).toBe(inputFingerprint({ ...base }));
    for (const change of [{ date: "1995-08-16" }, { time: "06:31:00" }, { timezone: "Asia/Kolkata" }, { latitude: 27.7173 }, { fold: 1 as const }]) {
      expect(inputFingerprint({ ...base, ...change })).not.toBe(inputFingerprint(base));
    }
  });
});
