/**
 * Decides whether free Sentinel-1 radar readings show a large, lasting change on a plot.
 * Radar sees through cloud, so it keeps watch in the rainy season, but its pixels are
 * grainy ("speckle"): a single image proves nothing. A flag needs two images in a row
 * from the same track, both well away from several earlier images from that track.
 * A flag is a prompt for a person to look at the sharp imagery, never a verdict on its own.
 */
export type RadarLite = {
  observedOn: string; pass: string; incidence: number; pixels: number;
  vv: number; vh: number; ringVv?: number | null; ringVh?: number | null;
};
export type RadarFlag = { label: string; detail: string; since: string };

const DAY = 864e5;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const f1 = (n: number) => n.toFixed(1);
const nice = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Thresholds in decibels, kept together so they are easy to tune against real cases. */
export const RADAR_RULES = {
  sameTrackDeg: 1.0,      // readings within this viewing angle (and same direction) are comparable
  pairMaxGapDays: 30,     // a track is revisited every 6 to 12 days
  baseMinAgeDays: 20,
  baseMaxAgeDays: 200,
  minBaseline: 3,         // speckle: compare with the middle of several earlier images
  smallPlotPixels: 16,    // fewer pixels than this: noisier, so thresholds are raised
  smallPlotFactor: 1.4,
  structureRise: 4.5,     // VV rise: walls and roofs bounce the signal straight back
  vegetatedVh: -17,       // VH this high before means the plot had real vegetation
  clearingDrop: 3.5,      // VH fall when vegetation is cleared or the ground levelled
  waterVv: -18,           // VV this low means smooth open water
  waterDrop: 6,
};

/** Readings comparable with the newest one: same pass direction and nearly the same angle. */
function newestTrack(obs: RadarLite[], r: typeof RADAR_RULES) {
  const last = obs[obs.length - 1];
  return obs.filter((o) => o.pass === last.pass && Math.abs(o.incidence - last.incidence) <= r.sameTrackDeg);
}

export function trackName(pass: string, incidence: number) {
  return `${pass === "A" ? "evening" : "morning"} pass, ${Math.round(incidence)}°`;
}

/**
 * `obs` are radar readings for one plot. Only readings on or after `baselineFrom` are used,
 * so a change the team has already reviewed becomes the new normal. Each track (the morning
 * and evening passes, which see the plot from opposite sides) is judged on its own; when the
 * other side has looked since, it must see the change too. That filters out effects only one
 * side sees, such as a new tower next door "leaning" into the plot's pixels in a dense area.
 */
export function detectRadarChange(obs: RadarLite[], baselineFrom: string | null, r = RADAR_RULES): RadarFlag | null {
  const use = obs.filter((o) => !baselineFrom || o.observedOn >= baselineFrom).sort((x, y) => x.observedOn.localeCompare(y.observedOn));
  const tracks: RadarLite[][] = [];
  let rest = use;
  while (rest.length) {
    const t = newestTrack(rest, r);
    tracks.push(t);
    rest = rest.filter((o) => !t.includes(o));
  }
  for (const t of tracks) {
    const j = judge(t, r);
    if (!j) continue;
    const others = tracks.filter((o) => o !== t);
    if (others.every((o) => corroborates(o, j, r))) return j.flag;
  }
  return null;
}

type Kind = "water" | "structure" | "clearing";
type Judged = { flag: RadarFlag; kind: Kind; since: string; k: number };

/** Median levels of a track's readings 20 to 200 days before `before`. */
function baseline(track: RadarLite[], before: string, r: typeof RADAR_RULES, relative: boolean) {
  const base = track.filter((o) => {
    const age = days(o.observedOn, before);
    return age >= r.baseMinAgeDays && age <= r.baseMaxAgeDays;
  });
  const rel = (o: RadarLite, k: "vv" | "vh") => o[k] - (relative ? (k === "vv" ? o.ringVv! : o.ringVh!) : 0);
  return {
    base, rel,
    vv: median(base.map((o) => o.vv)), vh: median(base.map((o) => o.vh)),
    rVv: median(base.map((o) => rel(o, "vv"))), rVh: median(base.map((o) => rel(o, "vh"))),
  };
}
const hasRing = (o: RadarLite) => o.ringVv != null && o.ringVh != null;

/** True unless the other track has looked since the change and saw nothing like it. */
function corroborates(other: RadarLite[], j: Judged, r: typeof RADAR_RULES) {
  const after = other.filter((o) => o.observedOn >= j.since);
  if (!after.length) return true; // not looked since: no evidence either way
  const n = after[after.length - 1];
  const relative = other.every(hasRing);
  const B = baseline(other, j.since, r, relative);
  if (B.base.length < 2) return true;
  if (j.kind === "water") return n.vv <= r.waterVv + 2;
  if (j.kind === "structure") return B.rel(n, "vv") >= B.rVv + r.structureRise * j.k * 0.5;
  return B.rel(n, "vh") <= B.rVh - r.clearingDrop * j.k * 0.5;
}

function judge(track: RadarLite[], r: typeof RADAR_RULES): Judged | null {
  if (track.length < r.minBaseline + 2) return null;
  const [a, b] = track.slice(-2);
  if (days(a.observedOn, b.observedOn) > r.pairMaxGapDays) return null;
  // Relative to the land around the plot when known: rain and soil moisture change the whole
  // area; clearing or building changes only the plot.
  const relative = track.every(hasRing);
  const B = baseline(track.slice(0, -2), a.observedOn, r, relative);
  if (B.base.length < r.minBaseline) return null;
  const { rel } = B;
  const k = Math.min(a.pixels, b.pixels) < r.smallPlotPixels ? r.smallPlotFactor : 1;
  const both = (f: (o: RadarLite) => boolean) => f(a) && f(b);
  const when = `on radar images from ${nice(a.observedOn)} and ${nice(b.observedOn)} (${trackName(a.pass, a.incidence)}), compared with ${B.base.length} earlier ones${relative ? " and with the land around it" : ""}`;
  const out = (kind: Kind, label: string, what: string): Judged => ({ kind, k, since: a.observedOn, flag: { label, detail: `${what} ${when}.`, since: a.observedOn } });

  if (B.vv > r.waterVv + 3 && both((o) => o.vv <= r.waterVv && rel(o, "vv") <= B.rVv - r.waterDrop * 0.75)) {
    return out("water", "Radar: standing water or flooding", `The plot now reflects like open water (VV ${f1(B.vv)} dB to ${f1(a.vv)} and ${f1(b.vv)} dB)`);
  }
  if (both((o) => rel(o, "vv") >= B.rVv + r.structureRise * k && o.vv >= B.vv + r.structureRise * k * 0.75)) {
    return out("structure", "Radar: possible new structure", `The radar return rose sharply (VV ${f1(B.vv)} dB to ${f1(a.vv)} and ${f1(b.vv)} dB), as walls, roofs or stacked materials do`);
  }
  if (B.vh >= r.vegetatedVh && both((o) => rel(o, "vh") <= B.rVh - r.clearingDrop * k && o.vh <= B.vh - r.clearingDrop * k * 0.75)) {
    return out("clearing", "Radar: vegetation cleared or ground levelled", `The vegetation signal fell (VH ${f1(B.vh)} dB to ${f1(a.vh)} and ${f1(b.vh)} dB)`);
  }
  return null;
}
