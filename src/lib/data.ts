import "server-only";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db, schema } from "./db";
import { isStaff } from "./session";
import type { SessionUser } from "./auth";

const { plot, check, imageryVersion, document, referral, user, lead, setting } = schema;

export type Status = "none" | "clear" | "watch" | "alert";

export function today() {
  // Lagos date, so "due" matches the client's calendar.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
}

export function nextCheck(p: { lastCheckedOn: string | null; checkEveryDays: number }) {
  if (!p.lastCheckedOn) return { next: today(), dueIn: 0, due: true };
  const d = new Date(p.lastCheckedOn + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + p.checkEveryDays);
  const next = d.toISOString().slice(0, 10);
  const dueIn = Math.round((Date.parse(next) - Date.parse(today())) / 864e5);
  return { next, dueIn, due: dueIn <= 0 };
}

/** Loads a plot the user may see (owner or staff), or 404s. */
export async function getPlotFor(u: SessionUser, id: string) {
  const p = await db.query.plot.findFirst({ where: eq(plot.id, id) });
  if (!p || (!isStaff(u) && p.ownerId !== u.id)) notFound();
  return p;
}

export async function listPlotsForOwner(ownerId: string) {
  return db.select().from(plot).where(eq(plot.ownerId, ownerId)).orderBy(asc(plot.name));
}

export async function listAllPlots() {
  return db
    .select({ plot, ownerName: user.name, ownerEmail: user.email, ownerPhone: user.phone })
    .from(plot).innerJoin(user, eq(user.id, plot.ownerId))
    .orderBy(asc(plot.name));
}

export async function checksFor(plotId: string, ownerView: boolean) {
  const where = ownerView ? and(eq(check.plotId, plotId), eq(check.visibleToOwner, true)) : eq(check.plotId, plotId);
  return db.select().from(check).where(where).orderBy(desc(check.checkedOn), desc(check.createdAt));
}

export async function latestChecks(plotIds: string[]) {
  if (!plotIds.length) return new Map<string, typeof check.$inferSelect>();
  const rows = await db.select().from(check).where(and(inArray(check.plotId, plotIds), eq(check.visibleToOwner, true))).orderBy(desc(check.checkedOn), desc(check.createdAt));
  const m = new Map<string, typeof check.$inferSelect>();
  for (const r of rows) if (!m.has(r.plotId)) m.set(r.plotId, r);
  return m;
}

export const versionsFor = (plotId: string) =>
  db.select().from(imageryVersion).where(eq(imageryVersion.plotId, plotId)).orderBy(desc(imageryVersion.releaseDate));

export const documentsFor = (plotId: string) =>
  db.select().from(document).where(eq(document.plotId, plotId)).orderBy(desc(document.createdAt));

export const referralsFor = (plotId: string) =>
  db.select().from(referral).where(eq(referral.plotId, plotId)).orderBy(desc(referral.createdAt));

export const listLeads = () => db.select().from(lead).orderBy(desc(lead.createdAt));

export const listUsers = () => db.select({ id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, createdAt: user.createdAt }).from(user).orderBy(desc(user.createdAt));

export async function getSettings() {
  const rows = await db.select().from(setting);
  return Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, string>;
}

/** Dated site photos for a build plot, newest first. */
export const sitePhotosFor = (plotId: string) =>
  db.select().from(document)
    .where(and(eq(document.plotId, plotId), eq(document.kind, "Site photo")))
    .orderBy(desc(document.takenOn), desc(document.createdAt));

/** Checks that recorded a building stage, grouped by plot (for dashboard progress). */
export async function stageChecksFor(plotIds: string[], ownerView: boolean) {
  const m = new Map<string, Pick<typeof check.$inferSelect, "checkedOn" | "stage" | "afterImageDate">[]>();
  if (!plotIds.length) return m;
  const conds = [inArray(check.plotId, plotIds), isNotNull(check.stage)];
  if (ownerView) conds.push(eq(check.visibleToOwner, true));
  const rows = await db.select({ plotId: check.plotId, checkedOn: check.checkedOn, stage: check.stage, afterImageDate: check.afterImageDate })
    .from(check).where(and(...conds)).orderBy(desc(check.checkedOn));
  for (const { plotId, ...r } of rows) m.set(plotId, [...(m.get(plotId) ?? []), r]);
  return m;
}
