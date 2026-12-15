/**
 * Decides whether free 10 m Sentinel-2 readings show a large, lasting change on a plot.
 * A flag is a prompt for a person to look at the sharp imagery, never a verdict on its own.
 */
export type ObsLite = {
  observedOn: string; ndvi: number; ndbi: number; red: number; water: number;
  ringNdvi?: number | null; ringNdbi?: number | null; ringRed?: number | null;
};
export type SatFlag = { label: string; detail: string; since: string };

const DAY = 864e5;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const f2 = (n: number) => n.toFixed(2);
const nice = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Thresholds, kept together so they are easy to tune against real cases. */
export const RULES = {
  pairMaxGapDays: 90,      // the two newest readings must be this close together (rainy season gaps are long)
  baseMinAgeDays: 20,      // baseline readings are at least this much older than the first new one
  baseMaxAgeDays: 200,
  minBaseline: 2,
  vegetatedNdvi: 0.35,     // the plot counted as vegetated before
  ndviDrop: 0.2,           // vegetation index fall that counts as clearing
  redRise: 0.06,           // red reflectance rise: fresh sand or bare earth
  ndbiRise: 0.12,          // built-up index rise: roofs, concrete, compacted ground
  waterNew: 0.5,           // share of pixels classed as water
};

/**
 * `obs` are cloud-free readings for one plot. Only readings on or after `baselineFrom`
 * are used, so a change the team has already reviewed becomes the new normal.
 *
 * Changes are measured relative to the land around the plot when that is known: harmattan
 * haze and the dry season shift the whole area, while clearing or sand-filling a plot
 * shifts only the plot. Each rule needs both the relative and the plain change.
 */
export function detectChange(obs: ObsLite[], baselineFrom: string | null, r = RULES): SatFlag | null {
  let use = obs.filter((o) => !baselineFrom || o.observedOn >= baselineFrom).sort((x, y) => x.observedOn.localeCompare(y.observedOn));
  const withRing = use.filter((o) => o.ringNdvi != null && o.ringNdbi != null && o.ringRed != null);
  const relative = withRing.length >= r.minBaseline + 2;
  if (relative) use = withRing;
  if (use.length < r.minBaseline + 2) return null;
  const [a, b] = use.slice(-2);
  if (days(a.observedOn, b.observedOn) > r.pairMaxGapDays) return null;
  const base = use.slice(0, -2).filter((o) => {
    const age = days(o.observedOn, a.observedOn);
    return age >= r.baseMinAgeDays && age <= r.baseMaxAgeDays;
  });
  if (base.length < r.minBaseline) return null;

  // Relative value: plot minus its surroundings (or the plain value without a ring).
  const rel = (o: ObsLite, k: "ndvi" | "ndbi" | "red") =>
    o[k] - (relative ? (k === "ndvi" ? o.ringNdvi! : k === "ndbi" ? o.ringNdbi! : o.ringRed!) : 0);
  const B = {
    ndvi: median(base.map((o) => o.ndvi)), red: median(base.map((o) => o.red)), ndbi: median(base.map((o) => o.ndbi)), water: median(base.map((o) => o.water)),
    rNdvi: median(base.map((o) => rel(o, "ndvi"))), rRed: median(base.map((o) => rel(o, "red"))), rNdbi: median(base.map((o) => rel(o, "ndbi"))),
  };
  const both = (f: (o: ObsLite) => boolean) => f(a) && f(b);
  const when = `on images from ${nice(a.observedOn)} and ${nice(b.observedOn)}, compared with ${base.length} earlier images${relative ? " and with the land around it" : ""}`;
  const flag = (label: string, what: string): SatFlag => ({ label, detail: `${what} ${when}.`, since: a.observedOn });

  if (B.water < 0.2 && both((o) => o.water >= r.waterNew)) {
    return flag("Standing water or flooding", "Most of the plot now reads as water");
  }
  const cleared = B.ndvi >= r.vegetatedNdvi
    && both((o) => rel(o, "ndvi") <= B.rNdvi - r.ndviDrop && o.ndvi <= B.ndvi - r.ndviDrop * 0.75);
  const brighter = both((o) => rel(o, "red") >= B.rRed + r.redRise && o.red >= B.red + r.redRise * 0.75);
  if (cleared) {
    return flag(brighter ? "Cleared, now bare ground or sand" : "Vegetation cleared",
      `Vegetation index fell from ${f2(B.ndvi)} to ${f2(a.ndvi)} and ${f2(b.ndvi)}${brighter ? `, and the ground got brighter (red ${f2(B.red)} to ${f2(b.red)})` : ""}`);
  }
  if (brighter) {
    return flag("Bare ground or sand-filling", `The ground got much brighter (red reflectance ${f2(B.red)} to ${f2(a.red)} and ${f2(b.red)})`);
  }
  if (both((o) => rel(o, "ndbi") >= B.rNdbi + r.ndbiRise && rel(o, "ndvi") <= B.rNdvi - 0.1)) {
    return flag("New hard surface or structure", `Built-up index rose from ${f2(B.ndbi)} to ${f2(a.ndbi)} and ${f2(b.ndbi)}`);
  }
  return null;
}
