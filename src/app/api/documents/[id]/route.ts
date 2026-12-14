import { NextResponse, type NextRequest } from "next/server";
import { get } from "@vercel/blob";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { isStaff } from "@/lib/session";
import { db, schema } from "@/lib/db";

/** Streams a private document to its owner or the monitoring team. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await auth.api.getSession({ headers: req.headers });
  if (!s) return NextResponse.json({ error: "Log in first" }, { status: 401 });
  const d = await db.query.document.findFirst({ where: eq(schema.document.id, id) });
  if (!d || (d.ownerId !== s.user.id && !isStaff(s.user))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await get(d.blobUrl, { access: "private" });
  if (!r || r.statusCode !== 200) return NextResponse.json({ error: "File missing" }, { status: 404 });
  const download = req.nextUrl.searchParams.has("download");
  return new NextResponse(r.stream, {
    headers: {
      "content-type": r.blob.contentType,
      "content-disposition": `${download ? "attachment" : "inline"}; filename="${encodeURIComponent(d.fileName)}"`,
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}
