import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AstroServiceError, getTransits } from "./client";

const planet = (name: string, lon: number) => ({
  planet: name, longitude: lon, retrograde: false, sign: "Aries", sign_sanskrit: "Mesha",
  degree_in_sign: lon % 30, degree_dms: "1°00'00\"", nakshatra: "Ashwini", nakshatra_pada: 1, speed_deg_per_day: 1,
});
const NAMES = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"];
const valid = {
  instant_utc: "2026-01-01T00:00:00+00:00",
  planets: NAMES.map((n) => planet(n, 1)),
  calculation: { ayanamsa_degrees: 24.2, ayanamsa_dms: "24°12'00\"", settings: { ayanamsa: "lahiri", node_type: "mean", house_system: "whole_sign" } },
};

function mockFetch(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}

describe("astro client", () => {
  beforeEach(() => {
    vi.stubEnv("ASTRO_SERVICE_URL", "http://astro.test/");
    vi.stubEnv("ASTRO_SERVICE_KEY", "secret-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends the service key and parses a valid response", async () => {
    const f = mockFetch(200, valid);
    vi.stubGlobal("fetch", f);
    const data = await getTransits();
    expect(data.planets).toHaveLength(9);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://astro.test/v1/transits");
    expect((init.headers as Record<string, string>)["x-astro-service-key"]).toBe("secret-key");
  });

  it("is unavailable when not configured", async () => {
    vi.stubEnv("ASTRO_SERVICE_URL", "");
    await expect(getTransits()).rejects.toMatchObject({ code: "unavailable" });
  });

  it("is unavailable when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(getTransits()).rejects.toMatchObject({ code: "unavailable" });
  });

  it("maps 401 and 422", async () => {
    vi.stubGlobal("fetch", mockFetch(401, {}));
    await expect(getTransits()).rejects.toMatchObject({ code: "unauthorized" });
    vi.stubGlobal("fetch", mockFetch(422, { detail: { code: "date_out_of_range" } }));
    await expect(getTransits()).rejects.toMatchObject({ code: "invalid_input", details: { code: "date_out_of_range" } });
  });

  it("rejects malformed or incomplete calculation data instead of displaying it", async () => {
    vi.stubGlobal("fetch", mockFetch(200, { ...valid, planets: valid.planets.slice(0, 8) }));
    await expect(getTransits()).rejects.toBeInstanceOf(AstroServiceError);
    vi.stubGlobal("fetch", mockFetch(200, { ...valid, planets: [...valid.planets.slice(0, 8), planet("Pluto", 1)] }));
    await expect(getTransits()).rejects.toMatchObject({ code: "bad_response" });
  });
});
