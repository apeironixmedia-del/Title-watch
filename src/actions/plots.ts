"use server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/lib/db";
import { requireUser, isStaff } from "@/lib/session";
import { areaM2, centroid, inNigeria, type LatLng } from "@/lib/geo";
import { sendEmail } from "@/lib/email";
import { brand } from "@/lib/brand";
import { getPlotFor } from "@/lib/data";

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
});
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
    // Owners can't change their own check frequency (it is tied to their plan); staff can.
    ...(isStaff(u) ? { checkEveryDays: d.checkEveryDays } : {}),
  };

  if (d.id) {
    const existing = await getPlotFor(u, d.id);
    const moved = JSON.stringify(existing.boundary) !== JSON.stringify(pts);
    await db.update(schema.plot).set(values).where(eq(schema.plot.id, d.id));
    if (moved) await db.delete(schema.imageryVersion).where(eq(schema.imageryVersion.plotId, d.id));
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

  if (!isStaff(u)) {
    const notify = (process.env.LEADS_NOTIFY_EMAIL ?? process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim();
    if (notify) await sendEmail(notify, `New plot added: ${d.name}`, `${u.name} (${u.email}) added a plot: ${d.name}${d.location ? ", " + d.location : ""}.\n\nOpen it: ${brand.url}/ops/plots/${id}`);
  }
  revalidatePath("/app"); revalidatePath("/ops");
  return { ok: true, id };
}

export async function deletePlot(id: string): Promise<ActionResult> {
  const u = await requireUser();
  if (!isStaff(u)) return { ok: false, error: "Only the monitoring team can delete plots. Contact us." };
  await db.delete(schema.plot).where(eq(schema.plot.id, id));
  revalidatePath("/ops");
  return { ok: true };
}
