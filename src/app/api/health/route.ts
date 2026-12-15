import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

/** Uptime check: confirms the app can reach the database. Reveals nothing else. */
export async function GET() {
  const t = Date.now();
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, dbMs: Date.now() - t }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, dbMs: Date.now() - t }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
