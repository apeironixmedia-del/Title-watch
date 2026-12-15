import "server-only";
import { and, asc, desc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { db, schema } from "./db";
import type { Plot } from "./db/schema";
import { tileFor, outlineFor, listScenes, SceneReader, SceneUnavailable } from "./sentinel";
import { detectChange } from "./satChange";
import { sendEmail } from "./email";
import { brand } from "./brand";
import { today } from "./data";
import type { LatLng } from "./geo";

const { plot, satObs } = schema;

/** How far back the first scan of a new plot reads, to build its "before" picture. */
export const BACKFILL_DAYS = 150;
/** Whole-image cloud cover above which an image is skipped without reading the plot. */
const SKIP_CLOUD = 90, SKIP_CLOUD_BACKFILL = 60;

const addDays = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const opsEmail = () => process.env.LEADS_NOTIFY_EMAIL || (process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim() || "";

type Item = { p: Plot; outline: LatLng[]; scannedTo: string; clearOn: string | null; error: string | null; backfill: boolean };
export type ScanSummary = { plots: number; scenes: number; readings: number; flagged: number; stoppedEarly: boolean; errors: string[] };

/** Plots due a scan: active, located, not scanned in the last 20 hours; least recently scanned first. */
export async function plotsDue(limit = 300) {
  const cutoff = new Date(Date.now() - 20 * 3600e3);
  return db.select().from(plot)
    .where(and(eq(plot.active, true), or(isNull(plot.satLastScanAt), lt(plot.satLastScanAt, cutoff))))
    .orderBy(asc(plot.satLastScanAt)).limit(limit);
}

/**
 * Reads new Sentinel-2 images for these plots, stores cloud-free readings, and raises a
 * flag for the operator when a large change lasts across two images. Plots on the same
 * 100 km tile share each image download. Stops cleanly when the time budget runs out;
 * the next run carries on from where it stopped.
 */
export async function scanPlots(plots: Plot[], budgetMs = 240_000): Promise<ScanSummary> {
  const t0 = Date.now();
  const now = today();
  const sum: ScanSummary = { plots: 0, scenes: 0, readings: 0, flagged: 0, stoppedEarly: false, errors: [] };

  const groups = new Map<string, Item[]>();
  for (const p of plots) {
    const outline = outlineFor(p);
    if (!outline) continue;
    const lat = outline.reduce((a, q) => a + q[0], 0) / outline.length, lng = outline.reduce((a, q) => a + q[1], 0) / outline.length;
    const tile = p.satTile ?? tileFor(lat, lng).tile;
    if (!p.satTile) p.satTile = tile;
    const item: Item = { p, outline, scannedTo: p.satScannedTo ?? addDays(now, -BACKFILL_DAYS), clearOn: p.satLastClearOn, error: null, backfill: !p.satScannedTo };
    groups.set(tile, [...(groups.get(tile) ?? []), item]);
  }

  for (const [tile, items] of groups) {
    if (Date.now() - t0 > budgetMs) { sum.stoppedEarly = true; break; }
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

    for (const it of items) {
      sum.plots++;
      const p = it.p;
      const flag = p.satFlag ? null : await evaluate(p.id, p.satBaselineFrom);
      await db.update(plot).set({
        satTile: p.satTile, satScannedTo: it.scannedTo, satLastScanAt: new Date(), satLastClearOn: it.clearOn, satError: it.error,
        ...(flag ? { satFlag: flag.label, satFlagDetail: flag.detail, satFlagSince: flag.since, satFlagOn: now } : {}),
      }).where(eq(plot.id, p.id));
      if (flag) {
        sum.flagged++;
        const to = opsEmail();
        if (to) await sendEmail(to, `Satellite flag: ${flag.label} on ${p.name}`,
          `${flag.label}. ${flag.detail}\n\nThis comes from free 10 m Sentinel-2 imagery. Please look at the sharp imagery and log a check, or dismiss the flag.\n\n${brand.url}/ops/plots/${p.id}`);
      }
    }
  }
  return sum;
}

async function evaluate(plotId: string, baselineFrom: string | null) {
  const obs = await db.select({ observedOn: satObs.observedOn, ndvi: satObs.ndvi, ndbi: satObs.ndbi, red: satObs.red, water: satObs.water, ringNdvi: satObs.ringNdvi, ringNdbi: satObs.ringNdbi, ringRed: satObs.ringRed })
    .from(satObs).where(eq(satObs.plotId, plotId)).orderBy(asc(satObs.observedOn));
  return detectChange(obs, baselineFrom);
}

/** Readings for display, newest first. */
export const satObsFor = (plotId: string, limit = 12) =>
  db.select().from(satObs).where(eq(satObs.plotId, plotId)).orderBy(desc(satObs.observedOn)).limit(limit);

/** Forget readings, e.g. after the boundary moved, so the next scan starts fresh. */
export async function resetScan(plotIds: string[]) {
  if (!plotIds.length) return;
  await db.delete(satObs).where(inArray(satObs.plotId, plotIds));
  await db.update(plot).set({
    satTile: null, satScannedTo: null, satLastScanAt: null, satLastClearOn: null, satBaselineFrom: null,
    satFlag: null, satFlagDetail: null, satFlagSince: null, satFlagOn: null, satError: null,
  }).where(inArray(plot.id, plotIds));
}
