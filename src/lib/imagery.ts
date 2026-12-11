/**
 * Esri World Imagery + Wayback archive. Runs in the browser (the archive allows cross-origin requests).
 */
export const LIVE_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const LABEL_TILES = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
export const ATTRIBUTION = "Imagery © Esri, Maxar, Earthstar Geographics and the GIS user community";
const CONFIG = "https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json";

export type Release = { num: number; date: string; url: string; meta: string };
export type FoundVersion = { releaseNum: number; releaseDate: string; capturedDate: string | null; source: string | null; resolution: string | null };

let releases: Release[] | null = null;

export async function getReleases(): Promise<Release[]> {
  if (releases) return releases;
  const j: Record<string, { itemTitle: string; itemURL: string; metadataLayerUrl: string }> = await (await fetch(CONFIG)).json();
  releases = Object.entries(j)
    .map(([num, v]) => ({
      num: +num,
      date: (v.itemTitle.match(/\d{4}-\d\d-\d\d/) || [""])[0],
      url: v.itemURL.replace("{level}", "{z}").replace("{row}", "{y}").replace("{col}", "{x}"),
      meta: v.metadataLayerUrl,
    }))
    .filter((x) => x.date)
    .sort((a, b) => b.date.localeCompare(a.date));
  return releases;
}

/** Tile URL template for a Wayback release number (sync; falls back to the documented URL pattern). */
export const releaseTiles = (num: number) =>
  `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${num}/{z}/{y}/{x}`;

function tileXY(lat: number, lng: number, z: number) {
  const n = 2 ** z, r = (lat * Math.PI) / 180;
  return { x: Math.floor(((lng + 180) / 360) * n), y: Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) };
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

async function captureInfo(rel: Release, lat: number, lng: number, z: number) {
  const geo = encodeURIComponent(JSON.stringify({ x: lng, y: lat, spatialReference: { wkid: 4326 } }));
  for (const layer of [23 - z, 22 - z, 24 - z]) {
    try {
      const j = await (await fetch(`${rel.meta}/${layer}/query?f=json&where=1%3D1&outFields=*&returnGeometry=false&spatialRel=esriSpatialRelIntersects&geometryType=esriGeometryPoint&inSR=4326&geometry=${geo}`)).json();
      const a = j?.features?.[0]?.attributes;
      if (a) {
        const captured = a.SRC_DATE2 ? ymd(new Date(a.SRC_DATE2)) : a.SRC_DATE ? String(a.SRC_DATE).replace(/^(\d{4})(\d\d)(\d\d).*/, "$1-$2-$3") : null;
        return { capturedDate: captured, source: a.NICE_DESC || a.SRC_DESC || null, resolution: a.SRC_RES != null ? String(a.SRC_RES) : a.SAMP_RES != null ? String(a.SAMP_RES) : null };
      }
    } catch { /* try next layer */ }
  }
  return { capturedDate: null, source: null, resolution: null };
}

/** Walks the archive for one spot and returns each distinct image, newest first. */
export async function findVersions(lat: number, lng: number, onProgress?: (n: number) => void): Promise<FoundVersion[]> {
  const rels = await getReleases();
  const z = 17, { x, y } = tileXY(lat, lng, z);
  const found: { releaseNum: number; releaseDate: string }[] = [];
  let i = 0, guard = 0;
  while (i < rels.length && guard < 40) {
    guard++;
    const rel = rels[i];
    const j = await (await fetch(`https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tilemap/${rel.num}/${z}/${y}/${x}`)).json();
    if (!j.data || j.data[0] !== 1) break;
    const sel = j.select?.[0] ?? rel.num;
    const idx = rels.findIndex((q) => q.num === sel);
    const sr = rels[idx >= 0 ? idx : i];
    if (!found.some((f) => f.releaseNum === sr.num)) {
      found.push({ releaseNum: sr.num, releaseDate: sr.date });
      onProgress?.(found.length);
    }
    i = (idx >= 0 ? idx : i) + 1;
  }
  return Promise.all(found.map(async (f) => ({ ...f, ...(await captureInfo(rels.find((q) => q.num === f.releaseNum)!, lat, lng, z)) })));
}

export const fmtDay = (s: string | null | undefined) =>
  s ? new Date(s + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

export const versionLabel = (v: { capturedDate: string | null; releaseDate: string | null; source: string | null }) =>
  (v.capturedDate ? fmtDay(v.capturedDate) : "Released " + fmtDay(v.releaseDate)) + (v.source ? " · " + v.source : "");
