import "server-only";
import { and, asc, desc, eq, gt, inArray, isNull, lt, or } from "drizzle-orm";
import { db, schema } from "./db";
import type { Plot } from "./db/schema";
import { tileFor, outlineFor, listScenes, SceneReader, SceneUnavailable } from "./sentinel";
import { radarProductsOn, RadarReader, RadarUnavailable } from "./sentinel1";
import { detectChange } from "./satChange";
import { detectRadarChange } from "./radarChange";
import { sendEmail } from "./email";
import { brand } from "./brand";
import { today } from "./data";
import type { LatLng } from "./geo";

const { plot, satObs, radarObs } = schema;

/** How far back the first scan of a new plot reads, to build its "before" picture. */
export const BACKFILL_DAYS = 150;
/** Same for radar: images are larger, and a pass comes every few days whatever the weather. */
export const RADAR_BACKFILL_DAYS = 75;
const RADAR_PARALLEL_DAYS = 6;
/** Whole-image cloud cover above which an image is skipped without reading the plot. */
const SKIP_CLOUD = 90, SKIP_CLOUD_BACKFILL = 60;

const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const opsEmail = () => process.env.LEADS_NOTIFY_EMAIL || (process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim() || "";

type Item = {
  p: Plot; outline: LatLng[]; lat: number; lng: number; scannedTo: string; clearOn: string | null; error: string | null; backfill: boolean;
  touched: boolean; radarTo: string; radarLast: string | null; radarError: string | null;
};
export type ScanSummary = {
  plots: number; scenes: number; readings: number; radarImages: number; radarReadings: number;
  flagged: number; stoppedEarly: boolean; errors: string[];
};

/** Plots due a scan: active, located, not scanned in the last 20 hours; least recently scanned first. */
export async function plotsDue(limit = 300) {
  const cutoff = new Date(Date.now() - 20 * 3600e3);
  return db.select().from(plot)
    .where(and(eq(plot.active, true), or(isNull(plot.satLastScanAt), lt(plot.satLastScanAt, cutoff))))
    .orderBy(asc(plot.satLastScanAt)).limit(limit);
}

/**
 * Reads new Sentinel-2 images, then new Sentinel-1 radar images, for these plots; stores
 * the readings; and raises a flag for the operator when a large change lasts across two
 * images. Plots on the same 100 km tile share each image download. Stops cleanly when the
 * time budget runs out; the next run carries on from where it stopped.
 */
export async function scanPlots(plots: Plot[], budgetMs = 240_000): Promise<ScanSummary> {
  const t0 = Date.now();
  const now = today();
  const sum: ScanSummary = { plots: 0, scenes: 0, readings: 0, radarImages: 0, radarReadings: 0, flagged: 0, stoppedEarly: false, errors: [] };

  const groups = new Map<string, Item[]>();
  const items: Item[] = [];
  for (const p of plots) {
    const outline = outlineFor(p);
    if (!outline) continue;
    const lat = outline.reduce((a, q) => a + q[0], 0) / outline.length, lng = outline.reduce((a, q) => a + q[1], 0) / outline.length;
    const tile = p.satTile ?? tileFor(lat, lng).tile;
    if (!p.satTile) p.satTile = tile;
    const item: Item = {
      p, outline, lat, lng, scannedTo: p.satScannedTo ?? addDays(now, -BACKFILL_DAYS), clearOn: p.satLastClearOn, error: null, backfill: !p.satScannedTo,
      touched: false, radarTo: p.radarScannedTo ?? addDays(now, -RADAR_BACKFILL_DAYS), radarLast: p.radarLastOn, radarError: null,
    };
    items.push(item);
    groups.set(tile, [...(groups.get(tile) ?? []), item]);
  }

  // Optical first: it is cheap per image and gives the clearest readings when there is no cloud.
  for (const [tile, items] of groups) {
    if (Date.now() - t0 > budgetMs) { sum.stoppedEarly = true; break; }
    for (const it of items) it.touched = true;
    try {
      const from = items.reduce((m, i) => (i.scannedTo < m ? i.scannedTo : m), items[0].scannedTo);
      const scenes = await listScenes(tile, from, now);
      let i = 0;
      dates: while (i < scenes.length) {
        const date = scenes[i].date;
        const sameDay = scenes.filter((s) => s.date === date);
        i += sameDay.length;
        for (const sc of sameDay) {
          const need = items.filter((it) => it.scannedTo < date);
          if (!need.length) continue;
          const reader = new SceneReader(sc);
          try {
            const meta = await reader.meta();
            if (meta.cloud > (need.every((n) => n.backfill) ? SKIP_CLOUD_BACKFILL : SKIP_CLOUD)) continue;
            sum.scenes++;
            for (const it of need) {
              const r = await reader.sample(it.outline);
              if (!r || !Number.isFinite(r.ndvi)) continue;
              await db.insert(satObs).values({
                id: crypto.randomUUID(), plotId: it.p.id, sceneId: sc.id, observedOn: date,
                pixels: r.pixels, clearFrac: r.clearFrac, ndvi: r.ndvi, ndbi: r.ndbi, red: r.red, water: r.water,
                ringNdvi: r.ring?.ndvi ?? null, ringNdbi: r.ring?.ndbi ?? null, ringRed: r.ring?.red ?? null,
              }).onConflictDoNothing();
              if (!it.clearOn || it.clearOn < date) it.clearOn = date;
              sum.readings++;
            }
          } catch (e) {
            if (e instanceof SceneUnavailable) continue; // incomplete upload: nothing to read
            // Leave this date unprocessed so the next run retries it.
            const msg = `${sc.id}: ${e instanceof Error ? e.message : String(e)}`;
            sum.errors.push(msg);
            for (const it of need) it.error = msg;
            break dates;
          } finally {
            reader.close();
          }
        }
        for (const it of items) if (it.scannedTo < date) it.scannedTo = date;
        if (Date.now() - t0 > budgetMs) { sum.stoppedEarly = true; break; }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      sum.errors.push(`${tile}: ${msg}`);
      for (const it of items) it.error = msg;
    }
  }

  // Then radar, with whatever time is left: it sees through the cloud that blanks optical images.
  const radarItems = items.filter((it) => it.touched || !sum.stoppedEarly);
  if (radarItems.length && Date.now() - t0 < budgetMs) await scanRadar(radarItems, now, t0 + budgetMs, sum);
  else if (radarItems.length) sum.stoppedEarly = true;

  for (const it of items) {
    if (!it.touched) continue;
    sum.plots++;
    const p = it.p;
    const flag = p.satFlag ? null : await evaluate(p.id, p.satBaselineFrom);
    await db.update(plot).set({
      satTile: p.satTile, satScannedTo: it.scannedTo, satLastScanAt: new Date(), satLastClearOn: it.clearOn, satError: it.error,
      radarScannedTo: it.radarTo, radarLastOn: it.radarLast, radarError: it.radarError,
      ...(flag ? { satFlag: flag.label, satFlagDetail: flag.detail, satFlagSince: flag.since, satFlagOn: now } : {}),
    }).where(eq(plot.id, p.id));
    if (flag) {
      sum.flagged++;
      const to = opsEmail();
      if (to) await sendEmail(to, `Satellite flag: ${flag.label} on ${p.name}`,
        `${flag.label}. ${flag.detail}\n\nThis comes from ${flag.source === "radar" ? "free Sentinel-1 radar (it sees through cloud, but only coarsely)" : "free 10 m Sentinel-2 imagery"}. Please look at the sharp imagery and log a check, or dismiss the flag.\n\n${brand.url}/ops/plots/${p.id}`);
    }
  }
  return sum;
}

/**
 * Walks forward day by day through the radar archive. A day counts as done only once every
 * image of it was read, and the last few days are looked at again on the next run because
 * images are sometimes uploaded late.
 */
async function scanRadar(items: Item[], now: string, deadline: number, sum: ScanSummary) {
  const last = addDays(now, -1); // today's passes are usually not uploaded yet
  const settled = addDays(now, -4);
  const from = items.reduce((m, i) => (i.radarTo < m ? i.radarTo : m), items[0].radarTo);
  const have = new Set((await db.select({ plotId: radarObs.plotId, sceneId: radarObs.sceneId }).from(radarObs)
    .where(and(inArray(radarObs.plotId, items.map((i) => i.p.id)), gt(radarObs.observedOn, from))))
    .map((r) => `${r.plotId}|${r.sceneId}`));

  const dayList: string[] = [];
  for (let day = addDays(from, 1); day <= last; day = addDays(day, 1)) dayList.push(day);

  /** Reads one day's images for the plots that still need it. Returns an error message, or null. */
  const scanDay = async (day: string, need: Item[]): Promise<string | null> => {
    let found: Awaited<ReturnType<typeof radarProductsOn>>;
    try {
      found = await radarProductsOn(day, need.map((it) => ({ key: it.p.id, lat: it.lat, lng: it.lng })));
    } catch (e) {
      return `Radar ${day}: ${e instanceof Error ? e.message : String(e)}`;
    }
    const readers = new Map<string, RadarReader>();
    try {
      for (const it of need) {
        for (const prod of found.get(it.p.id) ?? []) {
          if (have.has(`${it.p.id}|${prod.id}`)) continue;
          let reader = readers.get(prod.id);
          if (!reader) { reader = new RadarReader(prod); readers.set(prod.id, reader); sum.radarImages++; }
          let r;
          try {
            r = await reader.sample(it.outline);
          } catch (e) {
            if (e instanceof RadarUnavailable) continue; // incomplete upload: nothing to read
            return `${prod.id}: ${e instanceof Error ? e.message : String(e)}`;
          }
          if (!r) continue;
          await db.insert(radarObs).values({
            id: crypto.randomUUID(), plotId: it.p.id, sceneId: prod.id, observedOn: day, pass: prod.pass, incidence: r.incidence,
            pixels: r.pixels, vv: r.vv, vh: r.vh, ringVv: r.ring?.vv ?? null, ringVh: r.ring?.vh ?? null,
          }).onConflictDoNothing();
          have.add(`${it.p.id}|${prod.id}`);
          if (!it.radarLast || it.radarLast < day) it.radarLast = day;
          sum.radarReadings++;
        }
      }
      return null;
    } finally {
      for (const r of readers.values()) r.close();
    }
  };

  // A few days at a time in parallel; a day only counts as done when it and every day before it succeeded.
  for (let i = 0; i < dayList.length; i += RADAR_PARALLEL_DAYS) {
    if (Date.now() > deadline) { sum.stoppedEarly = true; break; }
    const chunk = dayList.slice(i, i + RADAR_PARALLEL_DAYS).map((day) => ({ day, need: items.filter((it) => it.radarTo < day) }));
    const results = await Promise.all(chunk.map((c) => (c.need.length ? scanDay(c.day, c.need) : null)));
    const failed = results.findIndex((r) => r);
    for (const [j, { day, need }] of chunk.entries()) {
      if (failed >= 0 && j >= failed) break;
      for (const it of need) { it.radarTo = day < settled ? day : settled > it.radarTo ? settled : it.radarTo; it.radarError = null; }
    }
    if (failed >= 0) {
      const msg = results[failed]!;
      sum.errors.push(msg);
      for (const it of chunk[failed].need) it.radarError = msg;
      break; // the failed day is retried on the next run
    }
  }
}

async function evaluate(plotId: string, baselineFrom: string | null) {
  const obs = await db.select({ observedOn: satObs.observedOn, ndvi: satObs.ndvi, ndbi: satObs.ndbi, red: satObs.red, water: satObs.water, ringNdvi: satObs.ringNdvi, ringNdbi: satObs.ringNdbi, ringRed: satObs.ringRed })
    .from(satObs).where(eq(satObs.plotId, plotId)).orderBy(asc(satObs.observedOn));
  const optical = detectChange(obs, baselineFrom);
  if (optical) return { ...optical, source: "optical" as const };
  const radar = await db.select({ observedOn: radarObs.observedOn, pass: radarObs.pass, incidence: radarObs.incidence, pixels: radarObs.pixels, vv: radarObs.vv, vh: radarObs.vh, ringVv: radarObs.ringVv, ringVh: radarObs.ringVh })
    .from(radarObs).where(eq(radarObs.plotId, plotId)).orderBy(asc(radarObs.observedOn));
  const r = detectRadarChange(radar, baselineFrom);
  return r ? { ...r, source: "radar" as const } : null;
}

/** Readings for display, newest first. */
export const satObsFor = (plotId: string, limit = 12) =>
  db.select().from(satObs).where(eq(satObs.plotId, plotId)).orderBy(desc(satObs.observedOn)).limit(limit);
export const radarObsFor = (plotId: string, limit = 12) =>
  db.select().from(radarObs).where(eq(radarObs.plotId, plotId)).orderBy(desc(radarObs.observedOn)).limit(limit);

/** Forget readings, e.g. after the boundary moved, so the next scan starts fresh. */
export async function resetScan(plotIds: string[]) {
  if (!plotIds.length) return;
  await db.delete(satObs).where(inArray(satObs.plotId, plotIds));
  await db.delete(radarObs).where(inArray(radarObs.plotId, plotIds));
  await db.update(plot).set({
    radarScannedTo: null, radarLastOn: null, radarError: null,
    satTile: null, satScannedTo: null, satLastScanAt: null, satLastClearOn: null, satBaselineFrom: null,
    satFlag: null, satFlagDetail: null, satFlagSince: null, satFlagOn: null, satError: null,
  }).where(inArray(plot.id, plotIds));
}
