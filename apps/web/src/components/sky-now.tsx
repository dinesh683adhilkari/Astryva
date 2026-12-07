import { cacheLife } from "next/cache";

import { AstroServiceError, getTransits, type Transits } from "@/lib/astro/client";
import { GRAHA_ABBR, SkyWheel } from "@/components/sky-wheel";

type Result = { ok: true; data: Transits } | { ok: false; reason: string };

/** Cached only on success: a thrown error is not stored, so an outage is retried next request. */
async function cachedTransits(): Promise<Transits> {
  "use cache";
  cacheLife("minutes");
  return getTransits();
}

async function loadSky(): Promise<Result> {
  try {
    return { ok: true, data: await cachedTransits() };
  } catch (err) {
    const reason = err instanceof AstroServiceError ? err.code : "unavailable";
    if (!(err instanceof AstroServiceError)) console.error("sky-now", err);
    return { ok: false, reason };
  }
}

function formatInstant(iso: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(iso));
}

/** Live sidereal sky computed by the Astryva calculation service. */
export async function SkyNow() {
  const result = await loadSky();

  if (!result.ok) {
    return (
      <figure className="mx-auto w-full max-w-md">
        <div className="opacity-50">
          <SkyWheel planets={[]} title="Sidereal zodiac wheel" />
        </div>
        <figcaption className="mt-4 text-center text-sm text-mist-400">
          Live planetary positions are temporarily unavailable.
        </figcaption>
      </figure>
    );
  }

  const { data } = result;
  return (
    <figure className="mx-auto w-full max-w-md">
      <SkyWheel planets={data.planets} title="The sky right now, sidereal zodiac" />
      <figcaption className="mt-5 space-y-3">
        <p className="text-center text-xs uppercase tracking-[0.2em] text-mist-400">
          The sky at {formatInstant(data.instant_utc)} UTC · Lahiri ayanamsa {data.calculation.ayanamsa_dms}
        </p>
        <ul className="grid grid-cols-3 gap-x-4 gap-y-1.5 font-mono text-[12px] text-mist-400 tabular">
          {data.planets.map((p) => (
            <li key={p.planet} className="flex justify-between gap-2">
              <span className="text-ivory-50">{GRAHA_ABBR[p.planet]}</span>
              <span>
                {p.sign.slice(0, 3)} {Math.floor(p.degree_in_sign)}°
              </span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
