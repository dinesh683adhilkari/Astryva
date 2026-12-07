import "server-only";

import { z } from "zod";

/**
 * Server-only client for the Python calculation service.
 * The service key never reaches the browser: this module imports "server-only".
 */

export class AstroServiceError extends Error {
  constructor(
    public readonly code: "unavailable" | "unauthorized" | "invalid_input" | "bad_response",
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AstroServiceError";
  }
}

const SIGNS = [
  "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
  "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
] as const;

export const PlanetSchema = z.object({
  planet: z.enum(["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"]),
  longitude: z.number().min(0).max(360),
  retrograde: z.boolean(),
  sign: z.enum(SIGNS),
  sign_sanskrit: z.string(),
  degree_in_sign: z.number(),
  degree_dms: z.string(),
  nakshatra: z.string(),
  nakshatra_pada: z.number().int().min(1).max(4),
  speed_deg_per_day: z.number(),
});
export type Planet = z.infer<typeof PlanetSchema>;

export const TransitsSchema = z.object({
  instant_utc: z.string(),
  planets: z.array(PlanetSchema).length(9),
  calculation: z.object({
    ayanamsa_degrees: z.number(),
    ayanamsa_dms: z.string(),
    settings: z.object({ ayanamsa: z.string(), node_type: z.string(), house_system: z.string() }),
  }),
});
export type Transits = z.infer<typeof TransitsSchema>;

function config() {
  const url = process.env.ASTRO_SERVICE_URL;
  const key = process.env.ASTRO_SERVICE_KEY;
  if (!url) throw new AstroServiceError("unavailable", "ASTRO_SERVICE_URL is not configured");
  return { url: url.replace(/\/$/, ""), key };
}

async function post<T>(path: string, body: unknown, schema: z.ZodType<T>, timeoutMs = 8000): Promise<T> {
  const { url, key } = config();
  let res: Response;
  try {
    res = await fetch(`${url}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { "x-astro-service-key": key } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (err) {
    throw new AstroServiceError("unavailable", "Calculation service unreachable", String(err));
  }
  if (res.status === 401) throw new AstroServiceError("unauthorized", "Calculation service rejected the key");
  if (res.status === 422) {
    const detail = await res.json().catch(() => null);
    throw new AstroServiceError("invalid_input", "Calculation input rejected", detail?.detail);
  }
  if (!res.ok) throw new AstroServiceError("unavailable", `Calculation service error ${res.status}`);
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) throw new AstroServiceError("bad_response", "Unexpected calculation response", parsed.error.issues);
  return parsed.data;
}

/** Current sidereal positions of the nine grahas (geocentric; location only affects metadata). */
export function getTransits(instant?: Date): Promise<Transits> {
  return post(
    "/v1/transits",
    {
      latitude: 27.7172,
      longitude: 85.324,
      timezone: "Asia/Kathmandu",
      ...(instant ? { instant: instant.toISOString() } : {}),
    },
    TransitsSchema,
  );
}
