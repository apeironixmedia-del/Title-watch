import "server-only";
import { fromUrl, type GeoTIFFImage } from "geotiff";
import type { LatLng } from "./geo";

/**
 * Reads free Sentinel-1 radar images (Copernicus GRD, mirrored on AWS Open Data in the
 * "sentinel-s1-l1c" bucket; no account or key needed). Radar sees through cloud and works
 * at night, so it keeps watching through the rainy season when optical images are blank.
 *
 * The images are in radar geometry (not map-projected). Each plot is placed on the image
 * with the image's own geolocation grid, corrected for the plot's height using the free
 * Copernicus 30 m elevation model, and only the few pixels needed are downloaded.
 */
const BUCKET = "https://sentinel-s1-l1c.s3.amazonaws.com";
const DEM = "https://copernicus-dem-30m.s3.amazonaws.com";
/** One line covers both satellites shown together. */
export const S1_ATTRIBUTION = "Contains modified Copernicus Sentinel data (Sentinel-1 and Sentinel-2)";

/** How far around the plot the reference ring reaches, in metres. */
const RING = 300;
/** Ground grid spacing for sampling, in metres (images have 10 m pixels). */
const STEP = 10;
/** Satellite ground speed along latitude, degrees per second (about 7 km/s). */
const LAT_RATE = 0.0605;

export class RadarUnavailable extends Error {}

export type Pass = "A" | "D";
export type RadarProduct = { id: string; prefix: string; date: string; start: number; stop: number; pass: Pass };
export type RadarReading = {
  /** Same viewing geometry: pass direction plus the angle the plot is seen at, e.g. "D41". */
  track: string; incidence: number; pixels: number;
  /** Backscatter in dB (sigma nought), plot average and land-around-the-plot average. */
  vv: number; vh: number; ring: { vv: number; vh: number } | null;
};

/* ------------------------------------------------------------------ finding images */

async function listPrefixes(prefix: string): Promise<string[]> {
  const out: string[] = [];
  let token = "";
  do {
    const url = `${BUCKET}/?list-type=2&delimiter=/&prefix=${encodeURIComponent(prefix)}${token ? `&continuation-token=${encodeURIComponent(token)}` : ""}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`Sentinel-1 listing failed (${res.status})`);
    const xml = await res.text();
    for (const m of xml.matchAll(/<CommonPrefixes><Prefix>([^<]+)<\/Prefix><\/CommonPrefixes>/g)) out.push(m[1]);
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (/<NextContinuationToken>([^<]+)</.exec(xml)?.[1] ?? "") : "";
  } while (token);
  return out;
}

const NAME = /(S1[A-D])_IW_GRDH_1SDV_(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})_\d{8}T(\d{2})(\d{2})(\d{2})_(\d{6})_([0-9A-F]{6})_[0-9A-F]{4}\/$/;
const hms = (h: string, m: string, s: string) => +h * 3600 + +m * 60 + +s;

type Footprint = { minLat: number; maxLat: number; polys: [number, number][][] };
const footprints = new Map<string, Promise<Footprint | null>>();
function footprint(prefix: string) {
  if (!footprints.has(prefix)) {
    footprints.set(prefix, (async () => {
      const res = await fetch(`${BUCKET}/${prefix}productInfo.json`, { cache: "no-store" });
      if (res.status === 404 || res.status === 403) return null;
      if (!res.ok) throw new Error(`Sentinel-1 product info ${res.status}`);
      const j = await res.json();
      const polys: [number, number][][] = (j.footprint?.coordinates ?? []).map((p: [number, number][][]) => p[0]);
      const lats = polys.flat().map((c) => c[1]);
      return lats.length ? { minLat: Math.min(...lats), maxLat: Math.max(...lats), polys } : null;
    })());
    if (footprints.size > 5000) footprints.delete(footprints.keys().next().value!);
  }
  return footprints.get(prefix)!;
}
const covers = (f: Footprint, lat: number, lng: number) => f.polys.some((poly) => insideLL(lng, lat, poly));

/**
 * Radar images taken on `day` (YYYY-MM-DD) that cover each point. Sentinel-1 passes over
 * at about 05:45 (heading south) and 18:15 (heading north) local solar time, so only images
 * from those windows are looked at, and within each satellite pass only the few products
 * near the point's latitude.
 */
export async function radarProductsOn(day: string, points: { key: string; lat: number; lng: number }[]) {
  const [y, m, d] = day.split("-").map(Number);
  const all = (await listPrefixes(`GRD/${y}/${m}/${d}/IW/DV/`)).flatMap((prefix) => {
    const n = NAME.exec(prefix);
    if (!n) return [];
    const start = hms(n[5], n[6], n[7]);
    let stop = hms(n[8], n[9], n[10]);
    if (stop < start) stop += 86400;
    return [{ prefix, id: prefix.split("/").at(-2)!, start, stop, take: `${n[1]}_${n[12]}` }];
  });

  const found = new Map<string, RadarProduct[]>();
  await Promise.all(points.map(async (pt) => {
    const out: RadarProduct[] = [];
    for (const pass of ["D", "A"] as const) {
      // Local solar time of the pass at this longitude, as UTC seconds of the day.
      const centre = ((pass === "D" ? 5.75 : 18.25) * 3600 - (pt.lng / 15) * 3600 + 86400) % 86400;
      const near = all.filter((p) => Math.abs(p.start - centre) <= 25 * 60);
      const takes = new Map<string, typeof near>();
      for (const p of near) takes.set(p.take, [...(takes.get(p.take) ?? []), p]);
      for (const prods of takes.values()) {
        prods.sort((a, b) => a.start - b.start);
        // One footprint tells us where this pass is; predict when it crosses the point's latitude.
        const mid = prods[prods.length >> 1];
        const f = await footprint(mid.prefix);
        if (!f) continue;
        const midLat = (f.minLat + f.maxLat) / 2, midT = (mid.start + mid.stop) / 2;
        const t = midT + (pass === "D" ? midLat - pt.lat : pt.lat - midLat) / LAT_RATE;
        for (const p of prods.filter((q) => q.start - 20 <= t && q.stop + 20 >= t)) {
          const fp = p === mid ? f : await footprint(p.prefix);
          if (fp && covers(fp, pt.lat, pt.lng)) { out.push({ id: p.id, prefix: p.prefix, date: day, start: p.start, stop: p.stop, pass }); break; }
        }
      }
    }
    found.set(pt.key, out);
  }));
  return found;
}

/* ------------------------------------------------------------------ elevation */

const demTiles = new Map<string, Promise<{ image: GeoTIFFImage; ox: number; oy: number; rx: number; ry: number } | null>>();
function demTile(lat: number, lng: number) {
  const la = Math.floor(lat), lo = Math.floor(lng);
  const name = `Copernicus_DSM_COG_10_${la >= 0 ? "N" : "S"}${String(Math.abs(la)).padStart(2, "0")}_00_${lo >= 0 ? "E" : "W"}${String(Math.abs(lo)).padStart(3, "0")}_00_DEM`;
  if (!demTiles.has(name)) {
    demTiles.set(name, (async () => {
      const head = await fetch(`${DEM}/${name}/${name}.tif`, { method: "HEAD", cache: "no-store" });
      if (!head.ok) return null; // open sea: no tile
      const image = await (await fromUrl(`${DEM}/${name}/${name}.tif`)).getImage();
      const [ox, oy] = image.getOrigin();
      const [rx, ry] = image.getResolution();
      return { image, ox, oy, rx, ry: Math.abs(ry) };
    })().catch(() => null));
  }
  return demTiles.get(name)!;
}

/** Ground height (m) for points in a small area, or zeros if the model is unreachable. */
async function heights(pts: LatLng[]): Promise<number[]> {
  const lat0 = pts.reduce((a, p) => a + p[0], 0) / pts.length, lng0 = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const t = await demTile(lat0, lng0);
  if (!t) return pts.map(() => 0);
  const col = (lng: number) => (lng - t.ox) / t.rx - 0.5, row = (lat: number) => (t.oy - lat) / t.ry - 0.5;
  const w = t.image.getWidth(), h = t.image.getHeight();
  const cs = pts.map((p) => col(p[1])), rs = pts.map((p) => row(p[0]));
  const c0 = Math.max(0, Math.floor(Math.min(...cs))), c1 = Math.min(w - 1, Math.ceil(Math.max(...cs)));
  const r0 = Math.max(0, Math.floor(Math.min(...rs))), r1 = Math.min(h - 1, Math.ceil(Math.max(...rs)));
  const data = (await t.image.readRasters({ window: [c0, r0, c1 + 1, r1 + 1], interleave: false }))[0] as ArrayLike<number>;
  const ww = c1 - c0 + 1;
  const at = (c: number, r: number) => data[(Math.min(r1, Math.max(r0, r)) - r0) * ww + (Math.min(c1, Math.max(c0, c)) - c0)];
  return pts.map((_, i) => {
    const c = cs[i], r = rs[i], fc = Math.floor(c), fr = Math.floor(r), dc = c - fc, dr = r - fr;
    return (at(fc, fr) * (1 - dc) + at(fc + 1, fr) * dc) * (1 - dr) + (at(fc, fr + 1) * (1 - dc) + at(fc + 1, fr + 1) * dc) * dr;
  });
}

/* ------------------------------------------------------------------ reading an image */

type Grid = { lines: number[]; pixels: number[]; lat: number[][]; lng: number[][]; h: number[][]; inc: number[][] };
type Lut = { lines: number[]; pixels: number[][]; values: number[][] };
type Meta = { grid: Grid; width: number; height: number; rangeSpacing: number; cal: Record<"vv" | "vh", Lut>; noise: Record<"vv" | "vh", Lut | null> };

const num = (s: string) => Number(s);
const nums = (s: string) => s.trim().split(/\s+/).map(Number);

async function getText(url: string) {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 404 || res.status === 403) throw new RadarUnavailable(`Missing ${url.split("/").slice(-2).join("/")}`);
  if (!res.ok) throw new Error(`Sentinel-1 ${res.status} for ${url.split("/").slice(-2).join("/")}`);
  return res.text();
}

function parseGrid(xml: string): Omit<Meta, "cal" | "noise"> {
  const pts = [...xml.matchAll(/<geolocationGridPoint>[\s\S]*?<line>(\d+)<\/line>\s*<pixel>(\d+)<\/pixel>\s*<latitude>([^<]+)<\/latitude>\s*<longitude>([^<]+)<\/longitude>\s*<height>([^<]+)<\/height>\s*<incidenceAngle>([^<]+)<\/incidenceAngle>/g)]
    .map((m) => ({ line: +m[1], pixel: +m[2], lat: num(m[3]), lng: num(m[4]), h: num(m[5]), inc: num(m[6]) }));
  const lines = [...new Set(pts.map((p) => p.line))].sort((a, b) => a - b);
  const pixels = [...new Set(pts.map((p) => p.pixel))].sort((a, b) => a - b);
  const mk = () => lines.map(() => pixels.map(() => NaN));
  const grid: Grid = { lines, pixels, lat: mk(), lng: mk(), h: mk(), inc: mk() };
  for (const p of pts) {
    const i = lines.indexOf(p.line), j = pixels.indexOf(p.pixel);
    grid.lat[i][j] = p.lat; grid.lng[i][j] = p.lng; grid.h[i][j] = p.h; grid.inc[i][j] = p.inc;
  }
  if (lines.length < 2 || pixels.length < 2 || grid.lat.flat().some(Number.isNaN)) throw new RadarUnavailable("Irregular geolocation grid");
  const tag = (k: string) => num(new RegExp(`<${k}>([^<]+)<`).exec(xml)?.[1] ?? "NaN");
  return { grid, width: tag("numberOfSamples"), height: tag("numberOfLines"), rangeSpacing: tag("rangePixelSpacing") || 10 };
}

function parseLut(xml: string, vector: string, values: string): Lut {
  const lut: Lut = { lines: [], pixels: [], values: [] };
  for (const m of xml.matchAll(new RegExp(`<${vector}>[\\s\\S]*?<line>(-?\\d+)</line>\\s*<pixel count="\\d+">([^<]*)</pixel>[\\s\\S]*?<${values} count="\\d+">([^<]*)</${values}>`, "g"))) {
    lut.lines.push(+m[1]); lut.pixels.push(nums(m[2])); lut.values.push(nums(m[3]));
  }
  return lut;
}

/** Index i with a[i] <= x < a[i+1] (clamped), and the fraction between them. */
function bracket(a: number[], x: number): [number, number] {
  if (x <= a[0]) return [0, 0];
  if (x >= a[a.length - 1]) return [a.length - 2, 1];
  let lo = 0, hi = a.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (a[mid] <= x) lo = mid; else hi = mid; }
  return [lo, (x - a[lo]) / (a[lo + 1] - a[lo])];
}

function lutAt(l: Lut, line: number, pixel: number) {
  const [i, f] = l.lines.length > 1 ? bracket(l.lines, line) : [0, 0];
  const row = (k: number) => { const [j, g] = bracket(l.pixels[k], pixel); return l.values[k][j] * (1 - g) + l.values[k][j + 1] * g; };
  return l.lines.length > 1 ? row(i) * (1 - f) + row(i + 1) * f : row(0);
}

function gridAt(g: Grid, k: "lat" | "lng" | "h" | "inc", line: number, pixel: number) {
  const [i, f] = bracket(g.lines, line), [j, e] = bracket(g.pixels, pixel);
  const a = g[k];
  return (a[i][j] * (1 - e) + a[i][j + 1] * e) * (1 - f) + (a[i + 1][j] * (1 - e) + a[i + 1][j + 1] * e) * f;
}

/** Image position (line, pixel) of a ground point at the grid's reference height. */
function locate(g: Grid, lat: number, lng: number): [number, number] | null {
  // Start from the nearest grid point, then refine with Newton steps on the interpolated grid.
  let best = [0, 0], bd = Infinity;
  for (let i = 0; i < g.lines.length; i++) for (let j = 0; j < g.pixels.length; j++) {
    const d = (g.lat[i][j] - lat) ** 2 + (g.lng[i][j] - lng) ** 2;
    if (d < bd) { bd = d; best = [i, j]; }
  }
  let L = g.lines[best[0]], P = g.pixels[best[1]];
  for (let it = 0; it < 12; it++) {
    const la = gridAt(g, "lat", L, P), lo = gridAt(g, "lng", L, P);
    const dLa = lat - la, dLo = lng - lo;
    if (Math.abs(dLa) < 1e-7 && Math.abs(dLo) < 1e-7) break;
    const a = (gridAt(g, "lat", L + 10, P) - la) / 10, b = (gridAt(g, "lat", L, P + 10) - la) / 10;
    const c = (gridAt(g, "lng", L + 10, P) - lo) / 10, d = (gridAt(g, "lng", L, P + 10) - lo) / 10;
    const det = a * d - b * c;
    if (!det) return null;
    L += (d * dLa - b * dLo) / det; P += (a * dLo - c * dLa) / det;
  }
  const lastL = g.lines[g.lines.length - 1], lastP = g.pixels[g.pixels.length - 1];
  if (L < 0 || P < 0 || L > lastL || P > lastP) return null;
  return [L, P];
}

const toDb = (x: number) => 10 * Math.log10(Math.max(x, 1e-5));

/** One radar image: lazily loads its geolocation, calibration and pixel layers. */
export class RadarReader {
  private metaP?: Promise<Meta>;
  private tiffs = new Map<string, Promise<GeoTIFFImage>>();
  private files: unknown[] = [];
  constructor(readonly product: RadarProduct) {}

  private meta(): Promise<Meta> {
    this.metaP ??= (async () => {
      const base = `${BUCKET}/${this.product.prefix}annotation/`;
      const [ann, cvv, cvh, nvv, nvh] = await Promise.all([
        getText(`${base}iw-vv.xml`), getText(`${base}calibration/calibration-iw-vv.xml`), getText(`${base}calibration/calibration-iw-vh.xml`),
        getText(`${base}calibration/noise-iw-vv.xml`).catch(() => ""), getText(`${base}calibration/noise-iw-vh.xml`).catch(() => ""),
      ]);
      const noise = (x: string) => {
        if (!x) return null;
        // Older files call it "noiseVector"/"noiseLut"; newer ones split range and azimuth noise.
        const l = /<noiseRangeVector>/.test(x) ? parseLut(x, "noiseRangeVector", "noiseRangeLut") : parseLut(x, "noiseVector", "noiseLut");
        return l.lines.length ? l : null;
      };
      return {
        ...parseGrid(ann),
        cal: { vv: parseLut(cvv, "calibrationVector", "sigmaNought"), vh: parseLut(cvh, "calibrationVector", "sigmaNought") },
        noise: { vv: noise(nvv), vh: noise(nvh) },
      };
    })();
    return this.metaP;
  }

  private tiff(pol: "vv" | "vh") {
    if (!this.tiffs.has(pol)) {
      this.tiffs.set(pol, fromUrl(`${BUCKET}/${this.product.prefix}measurement/iw-${pol}.tiff`).then((t) => {
        this.files.push(t);
        return t.getImage();
      }));
    }
    return this.tiffs.get(pol)!;
  }

  close() {
    for (const t of this.files) (t as unknown as { close?: () => void }).close?.();
    this.files = [];
    this.tiffs.clear();
  }

  /** Average backscatter over the plot and the land around it. Null if the plot is off the image. */
  async sample(outline: LatLng[]): Promise<RadarReading | null> {
    const m = await this.meta();
    const g = m.grid;
    // A local metric frame around the plot.
    const lat0 = outline.reduce((a, p) => a + p[0], 0) / outline.length, lng0 = outline.reduce((a, p) => a + p[1], 0) / outline.length;
    const ky = 111_320, kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
    const poly = outline.map(([la, lo]) => [(lo - lng0) * kx, (la - lat0) * ky] as [number, number]);
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);

    let plotPts: [number, number][] = [];
    const ringPts: [number, number][] = [];
    for (let y = minY - RING, iy = 0; y <= maxY + RING; y += STEP, iy++) for (let x = minX - RING, ix = 0; x <= maxX + RING; x += STEP, ix++) {
      const inPlot = inside([x, y], poly) || edgeDist([x, y], poly) <= 5;
      if (inPlot) plotPts.push([x, y]);
      // The ring only sets the local level, so every other pixel each way is plenty.
      else if (ix % 2 === 0 && iy % 2 === 0 && edgeDist([x, y], poly) > 20) ringPts.push([x, y]);
    }
    if (plotPts.length < 4) {
      plotPts = [];
      for (let y = -15; y <= 15; y += STEP) for (let x = -15; x <= 15; x += STEP) plotPts.push([x, y]);
    }
    const all = [...plotPts, ...ringPts];
    const ll: LatLng[] = all.map(([x, y]) => [lat0 + y / ky, lng0 + x / kx]);

    const centre = locate(g, lat0, lng0);
    if (!centre) return null;
    const inc = gridAt(g, "inc", centre[0], centre[1]);
    // Higher ground shows up nearer the satellite: shift each point by its height above the
    // grid's reference surface, divided by tan(incidence), along the range direction.
    const hs = await heights(ll);
    const tanI = Math.tan((inc * Math.PI) / 180);
    const pos = ll.map(([la, lo], i): [number, number] | null => {
      const lp = locate(g, la, lo);
      if (!lp) return null;
      const dh = hs[i] - gridAt(g, "h", lp[0], lp[1]);
      return [Math.round(lp[0]), Math.round(lp[1] - dh / tanI / m.rangeSpacing)];
    });
    const ok = pos.filter((p): p is [number, number] => !!p && p[0] >= 0 && p[1] >= 0 && p[0] < m.height && p[1] < m.width);
    if (ok.length < all.length * 0.9) return null; // near the edge of the image

    const L0 = Math.min(...ok.map((p) => p[0])), L1 = Math.max(...ok.map((p) => p[0]));
    const P0 = Math.min(...ok.map((p) => p[1])), P1 = Math.max(...ok.map((p) => p[1]));
    const read = async (pol: "vv" | "vh") => {
      const img = await this.tiff(pol);
      return (await img.readRasters({ window: [P0, L0, P1 + 1, L1 + 1], interleave: false }))[0] as ArrayLike<number>;
    };
    const [dvv, dvh] = await Promise.all([read("vv"), read("vh")]);
    const ww = P1 - P0 + 1;
    const sigma = (pol: "vv" | "vh", data: ArrayLike<number>, [L, P]: [number, number]) => {
      const dn = data[(L - L0) * ww + (P - P0)];
      if (!dn) return NaN; // no data
      const a = lutAt(m.cal[pol], L, P), n = m.noise[pol] ? lutAt(m.noise[pol]!, L, P) : 0;
      return Math.max(dn * dn - n, 0) / (a * a);
    };
    const mean = (idx: number[]) => {
      let vv = 0, vh = 0, c = 0;
      for (const i of idx) {
        const p = pos[i];
        if (!p) continue;
        const a = sigma("vv", dvv, p), b = sigma("vh", dvh, p);
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        vv += a; vh += b; c++;
      }
      return c ? { c, vv: toDb(vv / c), vh: toDb(vh / c) } : null;
    };
    const plotIdx = plotPts.map((_, i) => i), ringIdx = ringPts.map((_, i) => i + plotPts.length);
    const pm = mean(plotIdx);
    if (!pm || pm.c < plotIdx.length * 0.75) return null;
    const rm = mean(ringIdx);
    return {
      track: `${this.product.pass}${Math.round(inc)}`, incidence: inc, pixels: pm.c,
      vv: pm.vv, vh: pm.vh, ring: rm && rm.c >= ringIdx.length * 0.5 ? { vv: rm.vv, vh: rm.vh } : null,
    };
  }
}

/* ------------------------------------------------------------------ geometry */

function insideLL(x: number, y: number, ring: [number, number][]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inside = ([x, y]: [number, number], poly: [number, number][]) => insideLL(x, y, poly);

function edgeDist([x, y]: [number, number], poly: [number, number][]) {
  let d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x1, y1] = poly[j], [x2, y2] = poly[i];
    const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L)) : 0;
    d = Math.min(d, Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)));
  }
  return d;
}
