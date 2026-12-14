import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { stageChecksFor, today } from "@/lib/data";
import { buildState } from "@/components/BuildProgress";
import { sendEmail } from "@/lib/email";
import { brand } from "@/lib/brand";
import { fmt } from "@/components/Shell";

const { plot, user } = schema;

/**
 * Daily job (Vercel Cron): emails the owner and the operator once when a building
 * project shows no new stage for the plot's stall period. Logging a new stage resets it.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorised" }, { status: 401 });
  }

  const rows = await db
    .select({ plot, ownerEmail: user.email, ownerName: user.name })
    .from(plot).innerJoin(user, eq(user.id, plot.ownerId))
    .where(and(eq(plot.purpose, "build"), isNull(plot.stallNotifiedOn)));
  const stageChecks = await stageChecksFor(rows.map((r) => r.plot.id), true);
  const now = today();
  const ops = process.env.LEADS_NOTIFY_EMAIL || (process.env.ADMIN_EMAILS ?? "").split(",")[0]?.trim();

  const flagged: string[] = [];
  for (const { plot: p, ownerEmail, ownerName } of rows) {
    const s = buildState(p, stageChecks.get(p.id) ?? [], now);
    if (!s.stalled) continue;
    const since = s.prog.reachedOn ?? p.buildStart;
    const where = s.prog.current ? `The latest stage we have seen is "${s.prog.current.label}"` : "We have not yet seen building work start";
    const body = `Hello ${ownerName.split(" ")[0]},\n\n${where}${since ? `, on images from ${fmt(since)}` : ""}. That is more than ${p.stallMonths} months without visible progress on ${p.name}.\n\nThis can mean work has paused. Before you release more money, it may be worth asking your contractor${p.contractorName ? ` (${p.contractorName})` : ""} for an update, or asking us for a site visit with photos.\n\nSee the timeline: ${brand.url}/app/plots/${p.id}\n\nSatellite images can miss work inside the building, so treat this as a prompt to ask, not proof that work has stopped.\n\n${brand.name}`;
    await sendEmail(ownerEmail, `No visible building progress on ${p.name}`, body);
    if (ops) await sendEmail(ops, `Stalled build: ${p.name}`, `${ownerName} (${ownerEmail}): ${where.toLowerCase()}${since ? ` since ${fmt(since)}` : ""}.\n\n${brand.url}/ops/plots/${p.id}`);
    await db.update(plot).set({ stallNotifiedOn: now }).where(eq(plot.id, p.id));
    flagged.push(p.id);
  }
  return Response.json({ checked: rows.length, flagged: flagged.length });
}
