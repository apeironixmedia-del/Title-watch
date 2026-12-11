"use server";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { brand } from "@/lib/brand";
import { requireStaff } from "@/lib/session";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

const LeadInput = z.object({
  name: z.string().trim().min(2, "Enter your name").max(120),
  phone: z.string().trim().min(7, "Enter a phone or WhatsApp number").max(30),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]).optional(),
  location: z.string().trim().max(160).optional(),
  plots: z.coerce.number().int().min(1).max(10000).optional().catch(undefined),
  message: z.string().trim().max(2000).optional(),
});

export type LeadState = { ok: boolean; error?: string };

export async function submitLead(_prev: LeadState, form: FormData): Promise<LeadState> {
  if (form.get("website")) return { ok: true }; // honeypot: bots fill hidden fields
  const parsed = LeadInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const d = parsed.data;
  await db.insert(schema.lead).values({
    id: crypto.randomUUID(), name: d.name, phone: d.phone, email: d.email || null,
    location: d.location || null, plots: d.plots ?? null, message: d.message || null,
  });
  const notify = (process.env.LEADS_NOTIFY_EMAIL ?? process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim();
  if (notify) {
    await sendEmail(notify, `New lead: ${d.name}`,
      `${d.name} asked for a free check.\nPhone: ${d.phone}\nEmail: ${d.email || "-"}\nLocation: ${d.location || "-"}\nPlots: ${d.plots ?? "-"}\n\n${d.message || ""}\n\nOpen the console: ${brand.url}/ops/leads`);
  }
  return { ok: true };
}

export async function setLeadStatus(id: string, status: string) {
  await requireStaff();
  if (!["New", "Contacted", "Signed up", "Not a fit"].includes(status)) return;
  await db.update(schema.lead).set({ status }).where(eq(schema.lead.id, id));
  revalidatePath("/ops/leads");
}
