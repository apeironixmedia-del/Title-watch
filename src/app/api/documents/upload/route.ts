import { NextResponse, type NextRequest } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { isStaff } from "@/lib/session";
import { db, schema } from "@/lib/db";

const ALLOWED = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];

/** Issues a short-lived token so the browser can upload a private document straight to Blob storage. */
export async function POST(req: NextRequest) {
  const body = (await req.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const s = await auth.api.getSession({ headers: req.headers });
        if (!s) throw new Error("Log in to upload documents");
        const m = pathname.match(/^docs\/([^/]+)\/[^/]+$/);
        if (!m) throw new Error("Invalid upload path");
        const p = await db.query.plot.findFirst({ where: eq(schema.plot.id, m[1]) });
        if (!p || (p.ownerId !== s.user.id && !isStaff(s.user))) throw new Error("You can't upload to this plot");
        return { allowedContentTypes: ALLOWED, maximumSizeInBytes: 25 * 1024 * 1024, addRandomSuffix: true, access: "private" as const };
      },
    });
    return NextResponse.json(json);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
