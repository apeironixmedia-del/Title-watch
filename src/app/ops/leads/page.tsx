import { Suspense } from "react";
import { requireStaff } from "@/lib/session";
import { listLeads } from "@/lib/data";
import { StatusSelect } from "@/components/Small";
import { Loading, fmt } from "@/components/Shell";

export const metadata = { title: "Leads" };

export default function Page() {
  return (
    <>
      <h1>Leads</h1>
      <p className="muted">Free-check requests from the website, newest first.</p>
      <Suspense fallback={<Loading />}>
        <Leads />
      </Suspense>
    </>
  );
}

function wa(phone: string, name: string) {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("0")) d = "234" + d.slice(1);
  return `https://wa.me/${d}?text=${encodeURIComponent(`Hello ${name}, thank you for asking for a free land check. Could you send a photo of the survey plan for the plot?`)}`;
}

async function Leads() {
  await requireStaff();
  const leads = await listLeads();
  if (!leads.length) return <p className="muted" style={{ marginTop: 18 }}>No leads yet. They appear here when someone fills in the form on the website.</p>;
  return (
    <div className="scroll" style={{ marginTop: 18 }}>
      <table>
        <thead><tr><th>Received</th><th>Name</th><th>Contact</th><th>Land</th><th>Status</th></tr></thead>
        <tbody>
          {leads.map((l) => (
            <tr key={l.id}>
              <td className="small">{fmt(l.createdAt)}</td>
              <td><b>{l.name}</b>{l.message ? <div className="tiny muted">{l.message}</div> : null}</td>
              <td className="small"><a href={wa(l.phone, l.name.split(" ")[0])} target="_blank" rel="noopener">{l.phone}</a>{l.email ? <><br />{l.email}</> : null}</td>
              <td className="small">{l.location || "-"}{l.plots ? <div className="muted">{l.plots} plot{l.plots > 1 ? "s" : ""}</div> : null}</td>
              <td><StatusSelect id={l.id} value={l.status} options={["New", "Contacted", "Signed up", "Not a fit"]} kind="lead" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
