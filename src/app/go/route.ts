import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { isStaff } from "@/lib/session";

/** After login: send operators to the console and owners to their plots. */
export async function GET(req: NextRequest) {
  const s = await auth.api.getSession({ headers: req.headers });
  const to = !s ? "/login" : isStaff(s.user) ? "/ops" : "/app";
  return NextResponse.redirect(new URL(to, req.url));
}
