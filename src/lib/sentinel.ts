import "server-only";
import { fromUrl, type GeoTIFFImage } from "geotiff";
import proj4 from "proj4";
import type { LatLng } from "./geo";

/**
 * Reads free Sentinel-2 L2A imagery (Copernicus data, mirrored as Cloud-Optimised GeoTIFFs
 * in the AWS Open Data "sentinel-cogs" bucket; no account or key needed). Only the few
 * pixels over a plot are fetched, using HTTP range requests.
 */
const BUCKET = "https://sentinel-cogs.s3.us-west-2.amazonaws.com";
const ROOT = "sentinel-s2-l2a-cogs";
export const S2_ATTRIBUTION = "Contains modified Copernicus Sentinel data";

/**
 * Scene classification classes we trust: vegetation, bare soil, water. Class 7 ("unclassified")
 * is left out: around Lagos it is mostly haze and cloud edges, which skew the readings.
 */
const CLEAR = new Set([4, 5, 6]);
const WATER = 6;

/** The image is incomplete in the archive (some uploads are partial): skip it, don't retry. */
export class SceneUnavailable extends Error {}

export type Scene = { id: string; date: string; prefix: string };
export type Reading = {
  pixels: number; clearFrac: number;
  ndvi: number; ndbi: number; red: number; water: number;
  /** Same indices for the land around the plot, when enough of it is cloud-free. */
  ring: { ndvi: number; ndbi: number; red: number } | null;
};
/** How far around the plot the reference ring reaches, in metres. */
const RING = 300;

const mgrsForward = (proj4 as unknown as { mgrs: { forward: (ll: [number, number], acc?: number) => string } }).mgrs.forward;

/** The 100 km MGRS square (Sentinel-2 tile) a point falls in, e.g. "31NEH". */
export function tileFor(lat: number, lng: number) {
  const ref = mgrsForward([lng, lat], 1);
  const m = /^(\d{1,2})([C-X])([A-Z]{2})/.exec(ref);
  if (!m) throw new Error(`Unexpected MGRS reference ${ref}`);
  return { tile: m[0], zone: Number(m[1]), band: m[2], square: m[3] };
}

/** Plot outline as [lat, lng] points; a pin becomes a 50 m square around it. */
export function outlineFor(p: { boundary: LatLng[]; centerLat: number | null; centerLng: number | null }): LatLng[] | null {
  if (p.boundary.length >= 3) return p.boundary;
  if (p.centerLat == null || p.centerLng == null) return null;
  const dLat = 25 / 111_320, dLng = 25 / (111_320 * Math.cos((p.centerLat * Math.PI) / 180));
  const [a, b] = [p.centerLat, p.centerLng];
  return [[a - dLat, b - dLng], [a - dLat, b + dLng], [a + dLat, b + dLng], [a + dLat, b - dLng]];
}

async function listPrefixes(prefix: string): Promise<string[]> {
  const out: string[] = [];
  let token = "";
  do {
    const url = `${BUCKET}/?list-type=2&delimiter=/&prefix=${encodeURIComponent(prefix)}${token ? `&continuation-token=${encodeURIComponent(token)}` : ""}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`Sentinel-2 listing failed (${res.status})`);
    const xml = await res.text();
    for (const m of xml.matchAll(/<CommonPrefixes><Prefix>([^<]+)<\/Prefix><\/CommonPrefixes>/g)) out.push(m[1]);
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (/<NextContinuationToken>([^<]+)</.exec(xml)?.[1] ?? "") : "";
  } while (token);
  return out;
}

/** Images of a tile taken after `after` (exclusive) up to `until` (inclusive), oldest first. */
export async function listScenes(tile: string, after: string, until: string): Promise<Scene[]> {
  const { zone, band, square } = tileFor0(tile);
  const months: string[] = [];
  const d = new Date(after.slice(0, 7) + "-01T00:00:00Z");
  const end = new Date(until.slice(0, 7) + "-01T00:00:00Z");
  while (d <= end) { months.push(`${d.getUTCFullYear()}/${d.getUTCMonth() + 1}`); d.setUTCMonth(d.getUTCMonth() + 1); }

  const best = new Map<string, Scene & { n: number }>();
  for (const ym of months) {
    for (const prefix of await listPrefixes(`${ROOT}/${zone}/${band}/${square}/${ym}/`)) {
      const m = /\/(S2[A-D])_(\w+?)_(\d{4})(\d{2})(\d{2})_(\d+)_L2A\/$/.exec(prefix);
      if (!m) continue;
      const date = `${m[3]}-${m[4]}-${m[5]}`;
      if (date <= after || date > until) continue;
      const key = `${m[1]}_${date}`, n = Number(m[6]);
      const id = prefix.split("/").at(-2)!;
      // Reprocessed copies get a higher number: keep the newest processing of each image.
      if (!best.has(key) || best.get(key)!.n < n) best.set(key, { id, date, prefix, n });
    }
  }
  return [...best.values()].map(({ id, date, prefix }) => ({ id, date, prefix })).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function tileFor0(tile: string) {
  const m = /^(\d{1,2})([C-X])([A-Z]{2})$/.exec(tile);
  if (!m) throw new Error(`Bad tile ${tile}`);
  return { zone: Number(m[1]), band: m[2], square: m[3] };
}

type BandInfo = { href: string; scale: number; offset: number };
type Raster = { image: GeoTIFFImage; ox: number; oy: number; res: number; close: () => void };

/** One image: lazily opens the four layers we need and samples plots from them. */
export class SceneReader {
  private item?: { cloud: number; epsg: number; bands: Record<"red" | "nir" | "swir16" | "scl", BandInfo> };
  private rasters = new Map<string, Promise<Raster>>();
  constructor(readonly scene: Scene) {}

  async meta() {
    if (this.item) return this.item;
    const res = await fetch(`${BUCKET}/${this.scene.prefix}${this.scene.id}.json`, { cache: "no-store" });
    if (res.status === 404 || res.status === 403) throw new SceneUnavailable(`No metadata for ${this.scene.id}`);
    if (!res.ok) throw new Error(`Sentinel-2 metadata ${res.status} for ${this.scene.id}`);
    const j = await res.json();
    const props = j.properties ?? {};
    const epsg = Number(props["proj:epsg"] ?? String(props["proj:code"] ?? "").replace("EPSG:", ""));
    // Since processing baseline 04.00 (25 Jan 2022) ESA adds +1000 to every value. This mirror
    // usually removes it already and says so in "boa_offset_applied"; the per-band "offset" field
    // is then wrong (applying it makes forest read as negative reflectance). Trust the flag first.
    const applied = props["earthsearch:boa_offset_applied"] ?? props["sentinel:boa_offset_applied"];
    const defaultOffset = applied === true ? 0 : this.scene.date >= "2022-01-25" ? -0.1 : 0;
    const band = (...keys: string[]): BandInfo => {
      const a = keys.map((k) => j.assets?.[k]).find((x) => x?.href);
      if (!a) throw new SceneUnavailable(`Layer ${keys[0]} missing in ${this.scene.id}`);
      const rb = a["raster:bands"]?.[0] ?? {};
      return { href: a.href, scale: rb.scale ?? 1e-4, offset: applied === true ? 0 : rb.offset ?? defaultOffset };
    };
    this.item = {
      cloud: Number(props["eo:cloud_cover"] ?? 100), epsg,
      bands: { red: band("red", "B04"), nir: band("nir", "B08"), swir16: band("swir16", "B11"), scl: band("scl", "SCL") },
    };
    return this.item;
  }

  private open(href: string): Promise<Raster> {
    if (!this.rasters.has(href)) {
      this.rasters.set(href, (async () => {
        const tiff = await fromUrl(href);
        const image = await tiff.getImage();
        const [ox, oy] = image.getOrigin();
        const [res] = image.getResolution();
        const close = () => { (tiff as unknown as { close?: () => void }).close?.(); };
        return { image, ox, oy, res, close };
      })());
    }
    return this.rasters.get(href)!;
  }

  close() {
    for (const r of this.rasters.values()) r.then((x) => x.close()).catch(() => {});
    this.rasters.clear();
  }

  /** Reads a window of a layer covering the given UTM points; returns a sampler by UTM position. */
  private async window(href: string, xs: number[], ys: number[]) {
    const r = await this.open(href);
    const w = r.image.getWidth(), h = r.image.getHeight();
    const col = (x: number) => Math.floor((x - r.ox) / r.res);
    const row = (y: number) => Math.floor((r.oy - y) / r.res);
    const c0 = Math.max(0, Math.min(...xs.map(col))), c1 = Math.min(w - 1, Math.max(...xs.map(col)));
    const r0 = Math.max(0, Math.min(...ys.map(row))), r1 = Math.min(h - 1, Math.max(...ys.map(row)));
    if (c0 > c1 || r0 > r1) return null;
    const data = (await r.image.readRasters({ window: [c0, r0, c1 + 1, r1 + 1], interleave: false }))[0] as ArrayLike<number>;
    const ww = c1 - c0 + 1;
    return (x: number, y: number) => {
      const c = col(x), rr = row(y);
      if (c < c0 || c > c1 || rr < r0 || rr > r1) return 0;
      return data[(rr - r0) * ww + (c - c0)];
    };
  }

  /** Averages the plot's 10 m pixels. Returns null if the plot is outside this image. */
  async sample(outline: LatLng[], minClear = 0.75): Promise<Reading | null> {
    const m = await this.meta();
    if (!m.epsg) throw new Error(`No projection for ${this.scene.id}`);
    const north = m.epsg >= 32601 && m.epsg <= 32660;
    const zone = m.epsg % 100;
    const utm = `+proj=utm +zone=${zone}${north ? "" : " +south"} +datum=WGS84 +units=m +no_defs`;
    const poly = outline.map(([lat, lng]) => proj4("EPSG:4326", utm, [lng, lat]) as [number, number]);

    // Pixel centres on the 10 m grid that fall inside the plot (or within 5 m of its edge).
    const red = await this.open(m.bands.red.href);
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const minX = Math.min(...xs) - 10, maxX = Math.max(...xs) + 10, minY = Math.min(...ys) - 10, maxY = Math.max(...ys) + 10;
    const centres: [number, number][] = [];
    const startX = red.ox + (Math.floor((minX - red.ox) / 10) + 0.5) * 10;
    const startY = red.oy - (Math.floor((red.oy - maxY) / 10) + 0.5) * 10;
    for (let y = startY; y >= minY; y -= 10) for (let x = startX; x <= maxX; x += 10) {
      if (inside([x, y], poly) || edgeDist([x, y], poly) <= 5) centres.push([x, y]);
    }
    if (centres.length < 4) {
      // Small plot: use the 4 pixels nearest its middle.
      const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cy = ys.reduce((a, b) => a + b, 0) / ys.length;
      const all: [number, number][] = [];
      for (let y = startY; y >= minY; y -= 10) for (let x = startX; x <= maxX; x += 10) all.push([x, y]);
      all.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
      centres.splice(0, centres.length, ...all.slice(0, 4));
    }
    // Surrounding ring (up to RING m out, at least 15 m from the plot): the local "weather"
    // reference. Haze or seasonal browning shifts the ring too; real work on the plot does not.
    const ring: [number, number][] = [];
    for (let y = startY + RING; y >= minY - RING; y -= 10) for (let x = startX - RING; x <= maxX + RING; x += 10) {
      if (!inside([x, y], poly) && edgeDist([x, y], poly) > 15) ring.push([x, y]);
    }
    const ax = [...centres, ...ring].map((c) => c[0]), ay = [...centres, ...ring].map((c) => c[1]);

    const scl = await this.window(m.bands.scl.href, ax, ay);
    if (!scl) return null;
    const classes = centres.map(([x, y]) => scl(x, y));
    if (classes.every((c) => c === 0)) return null; // no data here (edge of the satellite's path)
    const clear = centres.filter((_, i) => CLEAR.has(classes[i]));
    const clearFrac = clear.length / centres.length;
    const empty = { pixels: centres.length, clearFrac, ndvi: NaN, ndbi: NaN, red: NaN, water: NaN, ring: null };
    if (clearFrac < minClear) return empty;

    const [r, n, s] = await Promise.all([
      this.window(m.bands.red.href, ax, ay), this.window(m.bands.nir.href, ax, ay), this.window(m.bands.swir16.href, ax, ay),
    ]);
    if (!r || !n || !s) return null;
    const refl = (b: BandInfo, dn: number) => dn * b.scale + b.offset;
    const mean = (pts: [number, number][]) => {
      let sr = 0, sn = 0, ss = 0, cnt = 0, water = 0;
      for (const [x, y] of pts) {
        const dr = r(x, y), dn = n(x, y), ds = s(x, y);
        if (!dr || !dn || !ds) continue; // 0 = no data
        sr += refl(m.bands.red, dr); sn += refl(m.bands.nir, dn); ss += refl(m.bands.swir16, ds); cnt++;
        if (scl(x, y) === WATER) water++;
      }
      if (!cnt) return null;
      const R = sr / cnt, N = sn / cnt, S = ss / cnt;
      return { n: cnt, ndvi: (N - R) / (N + R || 1), ndbi: (S - N) / (S + N || 1), red: R, water: water / cnt };
    };
    const plotMean = mean(clear);
    if (!plotMean) return { ...empty, clearFrac: 0 };
    // Ring: land pixels only (open water reacts to haze differently), and only if enough are clear.
    const ringLand = ring.filter(([x, y]) => { const c = scl(x, y); return c === 4 || c === 5; });
    const ringClear = ringLand.length / (ring.length || 1);
    const ringMean = ringClear >= 0.3 ? mean(ringLand) : null;
    return {
      pixels: centres.length, clearFrac,
      ndvi: plotMean.ndvi, ndbi: plotMean.ndbi, red: plotMean.red, water: plotMean.water,
      ring: ringMean ? { ndvi: ringMean.ndvi, ndbi: ringMean.ndbi, red: ringMean.red } : null,
    };
  }
}

function inside([x, y]: [number, number], poly: [number, number][]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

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
