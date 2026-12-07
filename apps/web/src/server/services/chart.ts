import "server-only";

import { createHash } from "node:crypto";

import {
  AstroServiceError,
  calculateBirthChart,
  getEngineInfo,
  type BirthChart,
  type BirthChartRequest,
  type EngineInfo,
} from "@/lib/astro/client";
import type { BirthProfile, InsertRow, Json, SavedChart } from "@/lib/db/types";
import { fromDbError, ServiceError } from "@/lib/errors";
import type { Db } from "@/lib/supabase/server";
import { ChartSettingsInput, Id, parse, type ChartSettings } from "@/lib/validation";

/**
 * Chart persistence: Next.js validates → verifies the user → calls the deterministic engine →
 * stores the engine's output with everything needed to reproduce it. The AI never produces
 * chart data; only engine responses that pass schema validation are saved.
 */

// ---- ports ---------------------------------------------------------------------------------

export interface ChartRepository {
  /** User-scoped (RLS): returns null for missing OR not-owned profiles. */
  findOwnedProfile(profileId: string): Promise<BirthProfile | null>;
  /** User-scoped (RLS). */
  findCached(key: CacheLookup): Promise<SavedChart | null>;
  /** Privileged write, called only after ownership was verified. Idempotent on the cache key. */
  insert(row: InsertRow<"saved_charts">): Promise<SavedChart>;
}

export interface ChartEngine {
  info(): Promise<EngineInfo>;
  calculate(req: BirthChartRequest): Promise<BirthChart>;
}

type CacheLookup = {
  birthProfileId: string;
  chartType: "birth_chart";
  inputFingerprint: string;
  engineVersion: string;
  settings: ChartSettings;
};

// ---- pure helpers ----------------------------------------------------------------------------

export type BirthInputSnapshot = {
  date: string;
  time: string; // HH:MM:SS
  timezone: string;
  latitude: number;
  longitude: number;
  fold: 0 | 1 | null;
};

export function normaliseTime(t: string): string {
  return t.length === 5 ? `${t}:00` : t.slice(0, 8);
}

export function birthInputSnapshot(p: BirthProfile): BirthInputSnapshot {
  if (!p.birth_time || p.birth_time_accuracy === "unknown") {
    throw new ServiceError(
      "birth_time_required",
      "A birth time is needed to calculate the ascendant and houses. Add an approximate time to continue.",
    );
  }
  return {
    date: p.birth_date,
    time: normaliseTime(p.birth_time),
    timezone: p.birth_timezone,
    latitude: Number(Number(p.latitude).toFixed(6)),
    longitude: Number(Number(p.longitude).toFixed(6)),
    fold: p.birth_time_fold ?? null,
  };
}

/** Stable SHA-256 of the calculation inputs (key order fixed). */
export function inputFingerprint(s: BirthInputSnapshot): string {
  const canonical = JSON.stringify([s.date, s.time, s.timezone, s.latitude, s.longitude, s.fold]);
  return createHash("sha256").update(canonical).digest("hex");
}

function mapEngineError(err: unknown): never {
  if (err instanceof AstroServiceError) {
    if (err.code === "invalid_input") {
      const detail = (err.details ?? {}) as { code?: string };
      if (detail.code === "ambiguous_local_time") {
        throw new ServiceError("ambiguous_birth_time", "This birth time occurred twice locally; choose which one.", err.details);
      }
      if (detail.code === "nonexistent_local_time") {
        throw new ServiceError("nonexistent_birth_time", "This local time did not exist (clocks moved forward).", err.details);
      }
      throw new ServiceError("validation", "Birth details were rejected by the calculation engine", err.details);
    }
    throw new ServiceError("unavailable", "The calculation service is temporarily unavailable", { cause: err.code });
  }
  throw err;
}

// ---- service ---------------------------------------------------------------------------------

export async function getOrCalculateBirthChart(
  deps: { repo: ChartRepository; engine: ChartEngine },
  user: { id: string },
  birthProfileId: string,
  settingsInput?: unknown,
): Promise<{ chart: SavedChart; cached: boolean }> {
  const profileId = parse(Id, birthProfileId);
  const settings = parse(ChartSettingsInput, settingsInput);

  // 1. Ownership: RLS-scoped read. Another user's profile looks exactly like a missing one.
  const profile = await deps.repo.findOwnedProfile(profileId);
  if (!profile || profile.user_id !== user.id) throw new ServiceError("not_found", "birth profile not found");

  const snapshot = birthInputSnapshot(profile);
  const fingerprint = inputFingerprint(snapshot);

  // 2. Reuse an identical earlier calculation (same inputs, settings and engine version).
  let engine: EngineInfo;
  try {
    engine = await deps.engine.info();
  } catch (err) {
    mapEngineError(err);
  }
  const cached = await deps.repo.findCached({
    birthProfileId: profileId,
    chartType: "birth_chart",
    inputFingerprint: fingerprint,
    engineVersion: engine.version,
    settings,
  });
  if (cached) return { chart: cached, cached: true };

  // 3. Calculate with the deterministic engine.
  let result: BirthChart;
  try {
    result = await deps.engine.calculate({ ...snapshot, settings });
  } catch (err) {
    mapEngineError(err);
  }

  // 4. Persist exactly what the engine returned, plus reproducibility metadata.
  const chart = await deps.repo.insert({
    user_id: user.id, // from the verified session, never from input
    birth_profile_id: profileId,
    chart_type: "birth_chart",
    chart_data: result as unknown as Json,
    calculation_settings: result.calculation.settings,
    birth_input: snapshot,
    input_fingerprint: fingerprint,
    settings_fingerprint: result.calculation.settings_fingerprint,
    engine_version: result.calculation.engine_version,
    calculated_at: new Date().toISOString(),
  });
  return { chart, cached: false };
}

// ---- Supabase adapters ---------------------------------------------------------------------

const CACHE_CONFLICT = "birth_profile_id,chart_type,input_fingerprint,settings_fingerprint,engine_version";

export function supabaseChartRepository(userDb: Db, adminDb: Db): ChartRepository {
  return {
    async findOwnedProfile(profileId) {
      const { data, error } = await userDb.from("birth_profiles").select("*").eq("id", profileId).maybeSingle();
      if (error) throw fromDbError(error, "birth profile");
      return data;
    },
    async findCached(k) {
      const { data, error } = await userDb
        .from("saved_charts")
        .select("*")
        .eq("birth_profile_id", k.birthProfileId)
        .eq("chart_type", k.chartType)
        .eq("input_fingerprint", k.inputFingerprint)
        .eq("engine_version", k.engineVersion)
        .contains("calculation_settings", k.settings)
        .order("calculated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw fromDbError(error, "saved chart");
      return data;
    },
    async insert(row) {
      const { data, error } = await adminDb
        .from("saved_charts")
        .upsert(row, { onConflict: CACHE_CONFLICT, ignoreDuplicates: true })
        .select("*")
        .maybeSingle();
      if (error) throw fromDbError(error, "saved chart");
      if (data) return data;
      // A concurrent request stored the same calculation first: return that row.
      const existing = await adminDb
        .from("saved_charts")
        .select("*")
        .eq("user_id", row.user_id)
        .eq("birth_profile_id", row.birth_profile_id)
        .eq("chart_type", row.chart_type)
        .eq("input_fingerprint", row.input_fingerprint)
        .eq("settings_fingerprint", row.settings_fingerprint)
        .eq("engine_version", row.engine_version)
        .single();
      if (existing.error) throw fromDbError(existing.error, "saved chart");
      return existing.data;
    },
  };
}

let engineInfoCache: { value: EngineInfo; at: number } | null = null;

export const liveChartEngine: ChartEngine = {
  async info() {
    if (engineInfoCache && Date.now() - engineInfoCache.at < 60_000) return engineInfoCache.value;
    const value = await getEngineInfo();
    engineInfoCache = { value, at: Date.now() };
    return value;
  },
  calculate: calculateBirthChart,
};

// ---- reads / deletes (user-scoped) ---------------------------------------------------------

export async function listSavedCharts(db: Db, birthProfileId: string): Promise<SavedChart[]> {
  const profileId = parse(Id, birthProfileId);
  const { data, error } = await db
    .from("saved_charts")
    .select("*")
    .eq("birth_profile_id", profileId)
    .order("calculated_at", { ascending: false });
  if (error) throw fromDbError(error, "saved charts");
  return data;
}

export async function deleteSavedChart(db: Db, chartId: string): Promise<void> {
  const id = parse(Id, chartId);
  const { data, error } = await db.from("saved_charts").delete().eq("id", id).select("id");
  if (error) throw fromDbError(error, "saved chart");
  if (!data.length) throw new ServiceError("not_found", "saved chart not found");
}
