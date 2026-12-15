"use server";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/lib/db";
import { requireStaff, requireUser } from "@/lib/session";
import { getPlotFor, today } from "@/lib/data";
import { sendEmail } from "@/lib/email";
import { brand } from "@/lib/brand";
import type { ActionResult } from "./plots";
import { stagesFor, stageLabel } from "@/lib/build";
import { REFERRAL_KINDS } from "@/lib/referrals";
import { scanPlots } from "@/lib/satScan";

const Version = z.object({
  releaseNum: z.number().int(),
  releaseDate: z.string().regex(/^\d{4}-\d\d-\d\d$/).nullable(),
  capturedDate: z.string().regex(/^\d{4}-\d\d-\d\d$/).nullable(),
  source: z.string().max(200).nullable(),
  resolution: z.string().max(40).nullable(),
});

export async function saveVersions(plotId: string, versions: z.input<typeof Version>[]): Promise<ActionResult & { added?: number }> {
  const u = await requireStaff();
  await getPlotFor(u, plotId);
  const vs = z.array(Version).max(100).parse(versions);
  if (!vs.length) return { ok: true, added: 0 };
  const before = await db.$count(schema.imageryVersion, eq(schema.imageryVersion.plotId, plotId));
  await db.insert(schema.imageryVersion)
    .values(vs.map((v) => ({ id: crypto.randomUUID(), plotId, ...v })))
    .onConflictDoUpdate({
      target: [schema.imageryVersion.plotId, schema.imageryVersion.releaseNum],
      set: { capturedDate: sql`excluded.captured_date`, source: sql`excluded.source`, resolution: sql`excluded.resolution` },
    });
  const after = await db.$count(schema.imageryVersion, eq(schema.imageryVersion.plotId, plotId));
  revalidatePath(`/ops/plots/${plotId}`);
  return { ok: true, added: after - before };
}

const CheckInput = z.object({
  plotId: z.string(),
  finding: z.string().trim().min(2).max(120),
  level: z.enum(["clear", "watch", "alert"]),
  note: z.string().trim().max(2000).optional().default(""),
  beforeRelease: z.number().int().nullable().optional(),
  afterRelease: z.number().int().nullable().optional(),
  beforeLabel: z.string().max(200).nullable().optional(),
  afterLabel: z.string().max(200).nullable().optional(),
  checkedOn: z.string().regex(/^\d{4}-\d\d-\d\d$/).optional(),
  afterImageDate: z.string().regex(/^\d{4}-\d\d-\d\d$/).nullable().optional(),
  stage: z.string().max(40).nullable().optional(),
  visibleToOwner: z.boolean().optional().default(true),
  notifyOwner: z.boolean().optional().default(true),
});

const VERDICT = { clear: "No change seen on your land", watch: "Something to keep an eye on", alert: "Possible activity on your land" } as const;
const BUILD_VERDICT = { clear: "Work is progressing", watch: "Progress to keep an eye on", alert: "Your building project needs attention" } as const;

export async function logCheck(input: z.input<typeof CheckInput>): Promise<ActionResult> {
  const u = await requireStaff();
  const parsed = CheckInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const d = parsed.data;
  const p = await getPlotFor(u, d.plotId);
  const checkedOn = d.checkedOn ?? today();
  const build = p.purpose === "build";
  const stages = stagesFor(p.storeys);
  if (d.stage && !stages.some((s) => s.key === d.stage)) return { ok: false, error: "Unknown build stage" };
  const stage = build ? d.stage ?? null : null;
  await db.insert(schema.check).values({
    id: crypto.randomUUID(), plotId: p.id, operatorId: u.id, checkedOn, finding: d.finding, level: d.level, note: d.note || null,
    beforeRelease: d.beforeRelease ?? null, afterRelease: d.afterRelease ?? null, beforeLabel: d.beforeLabel ?? null, afterLabel: d.afterLabel ?? null,
    afterImageDate: d.afterImageDate ?? null, stage, visibleToOwner: d.visibleToOwner,
  });
  await refreshPlotStatus(p.id);
  if (stage) await db.update(schema.plot).set({ stallNotifiedOn: null }).where(eq(schema.plot.id, p.id));
  // A logged check means someone has looked: the flagged change becomes the new normal.
  if (p.satFlag) await clearSatFlag(p.id, p.satFlagSince);

  if (d.visibleToOwner && d.notifyOwner) {
    const owner = await db.query.user.findFirst({ where: eq(schema.user.id, p.ownerId) });
    if (owner) {
      const v = build ? BUILD_VERDICT[d.level] : VERDICT[d.level];
      const stageLine = build && stage ? `\nBuilding stage seen: ${stageLabel(stages, stage)}` : "";
      await sendEmail(owner.email, `${d.level === "alert" ? "Alert: " : ""}${build ? "Build update" : v} · ${p.name}`,
        `Hello ${owner.name},\n\nWe checked ${p.name}${p.location ? " (" + p.location + ")" : ""} on ${checkedOn}.\n\n${v}.${stageLine}\nWhat we saw: ${d.finding}${d.note ? ". " + d.note : ""}\n\nSee the before-and-after images in your report:\n${brand.url}/report/${p.id}\n\nThis is a satellite check, not a legal opinion, an official survey or a structural inspection.${brand.whatsapp ? "\nQuestions? WhatsApp " + brand.whatsapp : ""}`);
    }
  }
  revalidatePath(`/ops/plots/${p.id}`); revalidatePath("/ops"); revalidatePath("/app");
  return { ok: true };
}

/** Plot status follows its most recent owner-visible check. */
async function refreshPlotStatus(plotId: string) {
  const [last] = await db.select().from(schema.check)
    .where(sql`${schema.check.plotId} = ${plotId} and ${schema.check.visibleToOwner}`)
    .orderBy(sql`${schema.check.checkedOn} desc, ${schema.check.createdAt} desc`).limit(1);
  await db.update(schema.plot).set({ status: last ? last.level : "none", lastCheckedOn: last ? last.checkedOn : null }).where(eq(schema.plot.id, plotId));
}

export async function deleteCheck(id: string): Promise<ActionResult> {
  await requireStaff();
  const c = await db.query.check.findFirst({ where: eq(schema.check.id, id) });
  if (!c) return { ok: false, error: "Already removed" };
  await db.delete(schema.check).where(eq(schema.check.id, id));
  await refreshPlotStatus(c.plotId);
  revalidatePath(`/ops/plots/${c.plotId}`); revalidatePath("/ops"); revalidatePath("/app");
  return { ok: true };
}

export async function setCheckFrequency(plotId: string, days: number): Promise<ActionResult> {
  await requireStaff();
  if (![7, 14, 30, 90].includes(days)) return { ok: false, error: "Invalid frequency" };
  await db.update(schema.plot).set({ checkEveryDays: days }).where(eq(schema.plot.id, plotId));
  revalidatePath(`/ops/plots/${plotId}`); revalidatePath("/ops");
  return { ok: true };
}


export async function createReferral(plotId: string, kind: string, note: string): Promise<ActionResult> {
  const u = await requireUser();
  const p = await getPlotFor(u, plotId);
  if (!REFERRAL_KINDS.includes(kind)) return { ok: false, error: "Unknown request type" };
  const s = Object.fromEntries((await db.select().from(schema.setting)).map((r) => [r.key, r.value]));
  const partner = /Title|Legal/.test(kind) ? s.lawyerName || "Partner lawyer" : /Site visit/.test(kind) ? "Operations team" : s.surveyorName || "Partner surveyor";
  await db.insert(schema.referral).values({ id: crypto.randomUUID(), plotId: p.id, kind, partner, note: note.trim().slice(0, 1000) || null });
  revalidatePath(`/ops/plots/${p.id}`); revalidatePath(`/app/plots/${p.id}`);
  return { ok: true };
}

export async function setReferralStatus(id: string, status: string): Promise<ActionResult> {
  await requireStaff();
  if (!["Requested", "In progress", "Done", "Cancelled"].includes(status)) return { ok: false };
  await db.update(schema.referral).set({ status }).where(eq(schema.referral.id, id));
  revalidatePath("/ops");
  return { ok: true };
}

const SETTING_KEYS = ["lawyerName", "lawyerPhone", "surveyorName", "surveyorPhone"] as const;

export async function saveSettings(_prev: ActionResult, form: FormData): Promise<ActionResult> {
  await requireStaff();
  for (const k of SETTING_KEYS) {
    const value = String(form.get(k) ?? "").trim().slice(0, 200);
    await db.insert(schema.setting).values({ key: k, value }).onConflictDoUpdate({ target: schema.setting.key, set: { value } });
  }
  revalidatePath("/ops/settings");
  return { ok: true };
}

export async function setUserRole(userId: string, role: string): Promise<ActionResult> {
  const u = await requireStaff();
  if (u.role !== "admin") return { ok: false, error: "Only admins can change roles" };
  if (!["owner", "operator", "admin"].includes(role)) return { ok: false, error: "Unknown role" };
  if (userId === u.id && role !== "admin") return { ok: false, error: "You can't remove your own admin role" };
  await db.update(schema.user).set({ role }).where(eq(schema.user.id, userId));
  revalidatePath("/ops/clients");
  return { ok: true };
}

async function clearSatFlag(plotId: string, since: string | null) {
  await db.update(schema.plot).set({ satFlag: null, satFlagDetail: null, satFlagSince: null, satFlagOn: null, ...(since ? { satBaselineFrom: since } : {}) })
    .where(eq(schema.plot.id, plotId));
}

/** Operator looked at a satellite flag and found nothing to report. */
export async function dismissSatFlag(plotId: string): Promise<ActionResult> {
  const u = await requireStaff();
  const p = await getPlotFor(u, plotId);
  await clearSatFlag(p.id, p.satFlagSince);
  revalidatePath(`/ops/plots/${p.id}`); revalidatePath("/ops");
  return { ok: true };
}

/** Runs the Sentinel-2 scan for one plot now (the nightly job does all plots). */
export async function scanSatNow(plotId: string): Promise<ActionResult & { summary?: string }> {
  const u = await requireStaff();
  const p = await getPlotFor(u, plotId);
  const s = await scanPlots([p], 200_000);
  revalidatePath(`/ops/plots/${p.id}`); revalidatePath("/ops"); revalidatePath(`/app/plots/${p.id}`);
  if (s.errors.length && !s.readings && !s.radarReadings) return { ok: false, error: `Scan failed: ${s.errors[0]}` };
  const fresh = await db.query.plot.findFirst({ where: eq(schema.plot.id, p.id) });
  const upTo = fresh?.satScannedTo ? ` Images checked up to ${fresh.satScannedTo}.` : "";
  const optical = s.scenes === 0
    ? "No new optical images."
    : `Read ${s.scenes} new optical image${s.scenes === 1 ? "" : "s"}: ${s.readings} cloud-free over the plot.`;
  const radar = s.radarImages === 0 ? " No new radar images." : ` Read ${s.radarReadings} new radar image${s.radarReadings === 1 ? "" : "s"}.`;
  const summary = `${optical}${radar}${s.flagged ? " Change flagged." : ""}${upTo}`;
  return { ok: true, summary: summary + (s.stoppedEarly ? " More to read: it will carry on tonight." : "") };
}
