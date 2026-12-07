import type { Planet } from "@/lib/astro/client";

const SIGN_ABBR = ["Ar", "Ta", "Ge", "Cn", "Le", "Vi", "Li", "Sc", "Sg", "Cp", "Aq", "Pi"];
const SIGN_FULL = [
  "Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo",
  "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces",
];
export const GRAHA_ABBR: Record<Planet["planet"], string> = {
  Sun: "Su", Moon: "Mo", Mars: "Ma", Mercury: "Me", Jupiter: "Ju",
  Venus: "Ve", Saturn: "Sa", Rahu: "Ra", Ketu: "Ke",
};

const C = 200;
const R_OUTER = 190;
const R_SIGNS = 158;
const R_PLANETS = [128, 104, 80];

/** Ecliptic longitude → SVG point. 0° Aries sits at 9 o'clock; longitude increases anticlockwise. */
function point(lon: number, r: number) {
  const a = ((180 - lon) * Math.PI) / 180;
  return { x: C + r * Math.cos(a), y: C - r * Math.sin(a) };
}

function layout(planets: Planet[]) {
  // Stagger bodies that would overlap onto inner rings.
  const sorted = [...planets].sort((a, b) => a.longitude - b.longitude);
  const placed: { p: Planet; ring: number }[] = [];
  for (const p of sorted) {
    const clash = (ring: number) =>
      placed.some((q) => q.ring === ring && Math.abs(((q.p.longitude - p.longitude + 540) % 360) - 180) < 9);
    const ring = [0, 1, 2].find((r) => !clash(r)) ?? 2;
    placed.push({ p, ring });
  }
  return placed;
}

/**
 * Sidereal zodiac wheel. Pure presentation: every position is passed in from the calculation
 * service. With no planets it renders the empty wheel (used for the unavailable state).
 */
export function SkyWheel({ planets, title }: { planets: Planet[]; title: string }) {
  return (
    <svg viewBox="0 0 400 400" role="img" aria-labelledby="sky-wheel-title" className="h-auto w-full">
      <title id="sky-wheel-title">{title}</title>
      <circle cx={C} cy={C} r={R_OUTER} fill="none" stroke="var(--color-gold-400)" strokeOpacity="0.55" />
      <circle cx={C} cy={C} r={R_SIGNS - 14} fill="none" stroke="var(--color-gold-400)" strokeOpacity="0.25" />
      <circle cx={C} cy={C} r={56} fill="none" stroke="var(--color-lavender-300)" strokeOpacity="0.2" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = point(i * 30, R_OUTER);
        const b = point(i * 30, R_SIGNS - 14);
        const label = point(i * 30 + 15, R_SIGNS + 8);
        return (
          <g key={i}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--color-gold-400)" strokeOpacity="0.4" />
            <text
              x={label.x}
              y={label.y}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-mist-400 font-mono text-[11px] tracking-wider"
            >
              <tspan>{SIGN_ABBR[i]}</tspan>
              <title>{SIGN_FULL[i]}</title>
            </text>
          </g>
        );
      })}
      {Array.from({ length: 72 }, (_, i) => {
        const a = point(i * 5, R_OUTER);
        const b = point(i * 5, R_OUTER - (i % 6 === 0 ? 0 : 5));
        return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--color-gold-400)" strokeOpacity="0.35" />;
      })}
      {layout(planets).map(({ p, ring }) => {
        const tick = point(p.longitude, R_SIGNS - 14);
        const tickIn = point(p.longitude, R_SIGNS - 22);
        const pos = point(p.longitude, R_PLANETS[ring]);
        const isLuminary = p.planet === "Sun" || p.planet === "Moon";
        return (
          <g key={p.planet}>
            <line x1={tick.x} y1={tick.y} x2={tickIn.x} y2={tickIn.y} stroke="var(--color-gold-300)" strokeWidth="1.5" />
            <circle
              cx={pos.x}
              cy={pos.y}
              r={13}
              fill="var(--color-night-800)"
              stroke={isLuminary ? "var(--color-gold-400)" : "var(--color-lavender-300)"}
              strokeOpacity={isLuminary ? 0.9 : 0.5}
            />
            <text
              x={pos.x}
              y={pos.y}
              textAnchor="middle"
              dominantBaseline="central"
              className={`font-mono text-[10px] ${isLuminary ? "fill-gold-300" : "fill-ivory-50"}`}
            >
              {GRAHA_ABBR[p.planet]}
              {p.retrograde && p.planet !== "Rahu" && p.planet !== "Ketu" ? "℞" : ""}
            </text>
            <title>{`${p.planet} ${p.degree_dms} ${p.sign}${p.retrograde ? " (retrograde)" : ""}`}</title>
          </g>
        );
      })}
    </svg>
  );
}
