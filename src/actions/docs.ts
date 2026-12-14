"use server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { del } from "@vercel/blob";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/lib/db";
import { requireUser, isStaff } from "@/lib/session";
import { getPlotFor } from "@/lib/data";
import type { ActionResult } from "./plots";

const DocInput = z.object({
  plotId: z.string(),
  kind: z.enum(["Certificate of Occupancy", "Governor's Consent", "Deed of Assignment", "Survey plan", "Receipt", "Photo", "Site photo", "Other"]),
  fileName: z.string().max(200),
  pathname: z.string().max(400),
  url: z.string().url(),
  size: z.number().int().nonnegative().optional(),
  contentType: z.string().max(100).optional(),
  takenOn: z.string().regex(/^\d{4}-\d\d-\d\d$/).optional(),
  caption: z.string().trim().max(300).optional(),
});

/** Records a document after the browser finished uploading it to private storage. */
export async function recordDocument(input: z.input<typeof DocInput>): Promise<ActionResult> {
  const u = await requireUser();
  const d = DocInput.parse(input);
  const p = await getPlotFor(u, d.plotId);
  if (!d.pathname.startsWith(`docs/${p.id}/`)) return { ok: false, error: "Upload path does not match this plot" };
  if (!new URL(d.url).hostname.endsWith(".blob.vercel-storage.com")) return { ok: false, error: "Unexpected storage address" };
  await db.insert(schema.document).values({
    id: crypto.randomUUID(), plotId: p.id, ownerId: p.ownerId, kind: d.kind, fileName: d.fileName,
    blobPath: d.pathname, blobUrl: d.url, size: d.size ?? null, contentType: d.contentType ?? null,
    takenOn: d.kind === "Site photo" ? d.takenOn ?? null : null, caption: d.caption || null,
  });
  revalidatePath(`/app/plots/${p.id}`); revalidatePath(`/ops/plots/${p.id}`); revalidatePath(`/report/${p.id}`);
  return { ok: true };
}

export async function deleteDocument(id: string): Promise<ActionResult> {
  const u = await requireUser();
  const d = await db.query.document.findFirst({ where: eq(schema.document.id, id) });
  if (!d || (d.ownerId !== u.id && !isStaff(u))) return { ok: false, error: "Not found" };
  try { await del(d.blobUrl); } catch { /* already gone from storage */ }
  await db.delete(schema.document).where(eq(schema.document.id, id));
  revalidatePath(`/app/plots/${d.plotId}`); revalidatePath(`/ops/plots/${d.plotId}`);
  return { ok: true };
}
