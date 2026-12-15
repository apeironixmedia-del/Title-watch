"use server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/lib/db";
import { requireUser, isStaff } from "@/lib/session";
import { areaM2, centroid, inNigeria, type LatLng } from "@/lib/geo";
import { sendEmail } from "@/lib/email";
import { brand } from "@/lib/brand";
import { getPlotFor, today } from "@/lib/data";
import { stagesFor } from "@/lib/build";
import { after } from "next/server";
import { resetScan, scanPlots } from "@/lib/satScan";

const PlotInput = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Give the plot a name").max(120),
  location: z.string().trim().max(160).optional().default(""),
  titleType: z.string().trim().max(80).optional().default(""),
  titleNo: z.string().trim().max(120).optional().default(""),
  surveyNo: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
  crs: z.string().max(10).optional().default(""),
  rawCoords: z.string().max(20000).optional().default(""),
  boundary: z.array(z.tuple([z.number(), z.number()])).max(500),
  checkEveryDays: z.coerce.number().int().refine((n) => [7, 14, 30, 90].includes(n)).optional().default(30),
  ownerEmail: z.string().trim().optional().default(""),
  purpose: z.enum(["protect", "build"]).optional().default("protect"),
  storeys: z.coerce.number().int().min(1).max(6).optional().default(1),
  contractorName: z.string().trim().max(120).optional().default(""),
  contractorPhone: z.string().trim().max(40).optional().default(""),
  buildStart: z.string().regex(/^\d{4}-\d\d-\d\d$/).or(z.literal("")).optional().default(""),
  buildTargetEnd: z.string().regex(/^\d{4}-\d\d-\d\d$/).or(z.literal("")).optional().default(""),
});
const DATE = /^\d{4}-\d\d-\d\d$/;
export type PlotInputT = z.input<typeof PlotInput>;
export type ActionResult = { ok: boolean; error?: string; id?: string };

export async function savePlot(input: PlotInputT): Promise<ActionResult> {
  const u = await requireUser();
  const parsed = PlotInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const d = parsed.data;
  const pts = d.boundary as LatLng[];
  if (pts.some((p) => !inNigeria(p))) return { ok: false, error: "Part of the boundary is outside Nigeria. Check the coordinates." };

  const geo = pts.length
    ? { centerLat: centroid(pts)[0], centerLng: centroid(pts)[1], areaM2: pts.length >= 3 ? areaM2(pts) : null }
    : { centerLat: null, centerLng: null, areaM2: null };
  const values = {
    name: d.name, location: d.location || null, titleType: d.titleType || null, titleNo: d.titleNo || null,
    surveyNo: d.surveyNo || null, notes: d.notes || null, crs: d.crs || null, rawCoords: d.rawCoords || null,
    boundary: pts, ...geo, updatedAt: new Date(),
    purpose: d.purpose, storeys: d.storeys,
    contractorName: d.purpose === "build" ? d.contractorName || null : null,
    contractorPhone: d.purpose === "build" ? d.contractorPhone || null : null,
    buildStart: d.purpose === "build" ? d.buildStart || null : null,
    buildTargetEnd: d.purpose === "build" ? d.buildTargetEnd || null : null,
    // Owners can't change their own check frequency (it is tied to their plan); staff can.
    ...(isStaff(u) ? { checkEveryDays: d.checkEveryDays } : {}),
  };

  if (d.id) {
    const existing = await getPlotFor(u, d.id);
    const moved = JSON.stringify(existing.boundary) !== JSON.stringify(pts);
    await db.update(schema.plot).set(values).where(eq(schema.plot.id, d.id));
    if (moved) {
      await db.delete(schema.imageryVersion).where(eq(schema.imageryVersion.plotId, d.id));
      await resetScan([d.id]);
      scanSoon(d.id);
    }
    revalidatePath("/app"); revalidatePath("/ops");
    return { ok: true, id: d.id };
  }

  let ownerId = u.id;
  if (isStaff(u) && d.ownerEmail) {
    const owner = await db.query.user.findFirst({ where: eq(schema.user.email, d.ownerEmail.toLowerCase()) });
    if (!owner) return { ok: false, error: "No client account with that email. Ask them to sign up first, or leave it empty to keep the plot under your account." };
    ownerId = owner.id;
  }
  const id = crypto.randomUUID();
  await db.insert(schema.plot).values({ id, ownerId, ...values, checkEveryDays: isStaff(u) ? d.checkEveryDays : 90 });
  scanSoon(id);

  if (!isStaff(u)) {
    const notify = (process.env.LEADS_NOTIFY_EMAIL ?? process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim();
    if (notify) await sendEmail(notify, `New plot added: ${d.name}`, `${u.name} (${u.email}) added a plot: ${d.name}${d.location ? ", " + d.location : ""}.\n\nOpen it: ${brand.url}/ops/plots/${id}`);
  }
  revalidatePath("/app"); revalidatePath("/ops");
  return { ok: true, id };
}

/** Builds the plot's satellite history right after the response is sent, so the first scan doesn't wait for the nightly run. */
function scanSoon(id: string) {
  after(async () => {
    try {
      const p = await db.query.plot.findFirst({ where: eq(schema.plot.id, id) });
      if (p) await scanPlots([p], 200_000);
    } catch (e) {
      console.error("[sat] first scan failed", e);
    }
  });
}

export async function deletePlot(id: string): Promise<ActionResult> {
  const u = await requireUser();
  if (!isStaff(u)) return { ok: false, error: "Only the monitoring team can delete plots. Contact us." };
  await db.delete(schema.plot).where(eq(schema.plot.id, id));
  revalidatePath("/ops");
  return { ok: true };
}

const ClaimInput = z.object({
  plotId: z.string(),
  stage: z.string().max(40).or(z.literal("")),
  claimedOn: z.string().regex(DATE).optional(),
  amount: z.coerce.number().int().min(0).max(10_000_000_000).nullable().optional(),
});

/** Records what the contractor says is done (or is asking payment for). An empty stage clears it. */
export async function setContractorClaim(input: z.input<typeof ClaimInput>): Promise<ActionResult> {
  const u = await requireUser();
  const parsed = ClaimInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const d = parsed.data;
  const p = await getPlotFor(u, d.plotId);
  if (p.purpose !== "build") return { ok: false, error: "Turn on build tracking for this plot first" };
  if (d.stage && !stagesFor(p.storeys).some((s) => s.key === d.stage)) return { ok: false, error: "Unknown stage" };
  await db.update(schema.plot).set({
    claimedStage: d.stage || null,
    claimedOn: d.stage ? d.claimedOn ?? today() : null,
    claimedAmount: d.stage ? d.amount ?? null : null,
    updatedAt: new Date(),
  }).where(eq(schema.plot.id, p.id));

  if (d.stage && !isStaff(u)) {
    const notify = (process.env.LEADS_NOTIFY_EMAIL ?? process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim();
    const label = stagesFor(p.storeys).find((s) => s.key === d.stage)?.label;
    if (notify) await sendEmail(notify, `Contractor claim to verify: ${p.name}`,
      `${u.name} says their contractor has reached "${label}" on ${p.name}${d.amount ? ` and is asking for ₦${d.amount.toLocaleString("en-NG")}` : ""}.\n\nCheck the latest imagery: ${brand.url}/ops/plots/${p.id}`);
  }
  revalidatePath(`/app/plots/${p.id}`); revalidatePath(`/ops/plots/${p.id}`); revalidatePath(`/report/${p.id}`);
  return { ok: true };
}
