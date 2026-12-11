import { Suspense } from "react";
import Link from "next/link";
import { requireUser, isStaff } from "@/lib/session";
import { SignOut } from "@/components/Small";
import { Loading } from "@/components/Shell";

export const metadata = { title: "Account" };

export default function Page() {
  return (
    <>
      <h1>Account</h1>
      <Suspense fallback={<Loading />}>
        <Account />
      </Suspense>
    </>
  );
}

async function Account() {
  const u = await requireUser();
  return (
    <div className="card" style={{ maxWidth: 560, marginTop: 18 }}>
      <dl className="kv">
        <dt>Name</dt><dd>{u.name}</dd>
        <dt>Email</dt><dd>{u.email}</dd>
        <dt>Phone</dt><dd>{u.phone || "Not given"}</dd>
      </dl>
      <div className="row" style={{ marginTop: 18 }}>
        {isStaff(u) && <Link href="/ops" className="btn">Operator console</Link>}
        <Link href="/forgot-password" className="btn">Change password</Link>
        <SignOut />
      </div>
    </div>
  );
}
