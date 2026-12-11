import { Suspense } from "react";
import { count } from "drizzle-orm";
import { requireStaff } from "@/lib/session";
import { listUsers } from "@/lib/data";
import { db, schema } from "@/lib/db";
import { StatusSelect } from "@/components/Small";
import { Loading, fmt } from "@/components/Shell";

export const metadata = { title: "Clients and team" };

export default function Page() {
  return (
    <>
      <h1>Clients and team</h1>
      <p className="muted">Everyone with an account. Admins can make a team member an operator.</p>
      <Suspense fallback={<Loading />}>
        <Users />
      </Suspense>
    </>
  );
}

async function Users() {
  const me = await requireStaff();
  const [users, counts] = await Promise.all([
    listUsers(),
    db.select({ ownerId: schema.plot.ownerId, n: count() }).from(schema.plot).groupBy(schema.plot.ownerId),
  ]);
  const plots = new Map(counts.map((c) => [c.ownerId, c.n]));
  return (
    <div className="scroll" style={{ marginTop: 18 }}>
      <table>
        <thead><tr><th>Name</th><th>Contact</th><th>Plots</th><th>Joined</th><th>Role</th></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td><b>{u.name}</b></td>
              <td className="small">{u.email}{u.phone ? <><br />{u.phone}</> : null}</td>
              <td>{plots.get(u.id) ?? 0}</td>
              <td className="small">{fmt(u.createdAt)}</td>
              <td>{me.role === "admin" ? <StatusSelect id={u.id} value={u.role} options={["owner", "operator", "admin"]} kind="role" /> : u.role}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
