import proj4 from "proj4";

export type LatLng = [number, number];

const MINNA = "+ellps=clrk80 +towgs84=-92,-93,122,0,0,0,0 +units=m +no_defs";

/** Coordinate systems found on Nigerian survey plans (Minna datum) plus GPS. */
export const CRS: Record<string, { label: string; def: string | null }> = {
  wb: { label: "Nigeria West Belt (Minna), most South-West plans incl. Lagos", def: "+proj=tmerc +lat_0=4 +lon_0=4.5 +k=0.99975 +x_0=230738.26 +y_0=0 " + MINNA },
  mb: { label: "Nigeria Mid Belt (Minna), central states incl. FCT", def: "+proj=tmerc +lat_0=4 +lon_0=8.5 +k=0.99975 +x_0=670553.98 +y_0=0 " + MINNA },
  eb: { label: "Nigeria East Belt (Minna), eastern states", def: "+proj=tmerc +lat_0=4 +lon_0=12.5 +k=0.99975 +x_0=1110369.7 +y_0=0 " + MINNA },
  u31: { label: "UTM zone 31N (Minna), west of 6°E incl. Lagos", def: "+proj=utm +zone=31 " + MINNA },
  u32: { label: "UTM zone 32N (Minna), 6°E to 12°E incl. Abuja", def: "+proj=utm +zone=32 " + MINNA },
  u33: { label: "UTM zone 33N (Minna), east of 12°E", def: "+proj=utm +zone=33 " + MINNA },
  wgs: { label: "GPS latitude, longitude (WGS84)", def: null },
};

export const inNigeria = ([lat, lng]: LatLng) => lat > 3.5 && lat < 14.2 && lng > 2.5 && lng < 15;

export type ParseResult = { pts: LatLng[]; bad: string[]; ambiguous: { en: LatLng; ne: LatLng } | null };

/** Parses a beacon table pasted from a survey plan. Uses the last two numbers on each line. */
export function parseCoords(text: string, crs: string, order: "auto" | "en" | "ne", unit: "m" | "ft"): ParseResult {
  const pts: LatLng[] = [], bad: string[] = [];
  let ambiguous: ParseResult["ambiguous"] = null;
  const def = CRS[crs]?.def;
  for (const line of text.split(/\n/).map((s) => s.trim()).filter(Boolean)) {
    const s = crs !== "wgs" ? line.replace(/(\d),(?=\d{3}(\D|$))/g, "$1") : line;
    const nums = (s.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    if (nums.length < 2) { bad.push(line); continue; }
    const a = nums[nums.length - 2], b = nums[nums.length - 1];
    if (crs === "wgs" || !def) { pts.push([a, b]); continue; }
    const f = unit === "ft" ? 0.3048 : 1;
    const conv = (e: number, n: number): LatLng => {
      const [lng, lat] = proj4(def, "WGS84", [e * f, n * f]);
      return [lat, lng];
    };
    let p: LatLng;
    if (order === "en") p = conv(a, b);
    else if (order === "ne") p = conv(b, a);
    else {
      const p1 = conv(a, b), p2 = conv(b, a);
      if (inNigeria(p1) && inNigeria(p2) && !pts.length) ambiguous = { en: p1, ne: p2 };
      p = inNigeria(p1) ? p1 : inNigeria(p2) ? p2 : p1;
    }
    pts.push(p);
  }
  return { pts: pts.map(([la, ln]) => [+la.toFixed(7), +ln.toFixed(7)]), bad, ambiguous };
}

export function areaM2(pts: LatLng[]) {
  if (pts.length < 3) return 0;
  const R = 6378137, r = Math.PI / 180;
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += (q[1] - p[1]) * r * (2 + Math.sin(p[0] * r) + Math.sin(q[0] * r));
  }
  return Math.abs((a * R * R) / 2);
}

export const centroid = (pts: LatLng[]): LatLng =>
  [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

export function areaText(a: number | null | undefined) {
  if (!a) return "Pin only (no boundary)";
  const plots = a / 668.9;
  return `${Math.round(a).toLocaleString()} m² · ${(a / 4046.86).toFixed(2)} acres · ≈ ${plots < 10 ? plots.toFixed(1) : Math.round(plots)} plots of 60×120 ft`;
}

/** Reads "6.47, 3.62" or a Google Maps link. */
export function parseLatLng(input: string): LatLng | null {
  let s = input || "";
  try { s = decodeURIComponent(s); } catch { /* keep raw */ }
  const m = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || s.match(/[?&](?:q|ll|query)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/(-?\d+\.\d+)\s*[, ]\s*(-?\d+\.\d+)/);
  if (!m) return null;
  const ll: LatLng = [+m[1], +m[2]];
  return inNigeria(ll) ? ll : null;
}
