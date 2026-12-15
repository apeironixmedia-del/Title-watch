import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

/**
 * Uptime check: confirms the app can reach the database, and that the nightly satellite and
 * radar scan is running (dates and yes/no only; no plot names or counts of plots).
 */
export async function GET() {
  const t = Date.now();
  try {
    await db.execute(sql`select 1`);
    const dbMs = Date.now() - t;
    const res = await db.execute(sql`
      select
        (select max(sat_last_scan_at) from plot where active) as last_scan_at,
        (select max(created_at) from sat_obs) as last_optical_saved_at,
        (select max(created_at) from radar_obs) as last_radar_saved_at,
        (select max(observed_on) from radar_obs) as newest_radar_image,
        (select count(*) from radar_obs where created_at > now() - interval '26 hours') as radar_readings_26h,
        (select bool_or(sat_error is not null or radar_error is not null) from plot where active) as scan_errors`);
    const row = ((res as unknown as { rows?: Record<string, unknown>[] }).rows ?? (res as unknown as Record<string, unknown>[]))[0] ?? {};
    const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());
    return Response.json({
      ok: true, dbMs,
      scan: {
        lastScanAt: iso(row.last_scan_at),
        lastOpticalSavedAt: iso(row.last_optical_saved_at),
        lastRadarSavedAt: iso(row.last_radar_saved_at),
        newestRadarImage: row.newest_radar_image == null ? null
          : row.newest_radar_image instanceof Date ? row.newest_radar_image.toISOString().slice(0, 10) : String(row.newest_radar_image).slice(0, 10),
        radarReadings26h: Number(row.radar_readings_26h ?? 0),
        errors: Boolean(row.scan_errors),
      },
    }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, dbMs: Date.now() - t }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
