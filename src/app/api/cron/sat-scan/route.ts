import { plotsDue, scanPlots } from "@/lib/satScan";

export const maxDuration = 300;

/** Daily job (Vercel Cron): reads new free Sentinel-2 images and Sentinel-1 radar for every plot and flags large changes. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorised" }, { status: 401 });
  }
  const plots = await plotsDue();
  const summary = await scanPlots(plots, 250_000);
  if (summary.errors.length) console.error("[sat] scan errors", summary.errors.slice(0, 5));
  return Response.json(summary);
}
