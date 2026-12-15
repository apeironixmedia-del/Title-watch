import Link from "next/link";
import { Suspense } from "react";
import { count, eq, ne } from "drizzle-orm";
import { requireStaff } from "@/lib/session";
import { listAllPlots, nextCheck, stageChecksFor, today } from "@/lib/data";
import { buildState } from "@/components/BuildProgress";
import { db, schema } from "@/lib/db";
import { MapView } from "@/components/map/MapView";
import { Loading, LEVEL, fmt } from "@/components/Shell";

export const metadata = { title: "Operator console" };

export default function Page({ searchParams }: { searchParams: Promise<{ f?: string; q?: string }> }) {
  return (
    <Suspense fallback={<Loading label="Loading plots…" />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

const ORDER = { alert: 0, watch: 1, none: 2, clear: 3 } as const;

async function Dashboard({ searchParams }: { searchParams: Promise<{ f?: string; q?: string }> }) {
  await requireStaff();
  const { f = "", q = "" } = await searchParams;
  const [rows, [{ n: newLeads }], [{ n: openRefs }]] = await Promise.all([
    listAllPlots(),
    db.select({ n: count() }).from(schema.lead).where(eq(schema.lead.status, "New")),
    db.select({ n: count() }).from(schema.referral).where(ne(schema.referral.status, "Done")),
  ]);
  const stageChecks = await stageChecksFor(rows.filter((r) => r.plot.purpose === "build").map((r) => r.plot.id), false);
  const now = today();
  const all = rows.map((r) => ({ ...r, due: nextCheck(r.plot), b: r.plot.purpose === "build" ? buildState(r.plot, stageChecks.get(r.plot.id) ?? [], now) : null }));
  const needle = q.trim().toLowerCase();
  const shown = all
    .filter((r) => !needle || [r.plot.name, r.plot.location, r.ownerName, r.ownerEmail, r.plot.titleNo, r.plot.surveyNo].join(" ").toLowerCase().includes(needle))
    .filter((r) => (f === "due" ? r.due.due : f === "build" ? r.b : f === "stalled" ? r.b?.stalled : f === "sat" ? r.plot.satFlag : f ? r.plot.status === f : true))
    .sort((a, b) => Number(Boolean(b.plot.satFlag)) - Number(Boolean(a.plot.satFlag)) || ORDER[a.plot.status] - ORDER[b.plot.status] || a.due.dueIn - b.due.dueIn);
  const kpis = [
    ["Plots watched", all.length, ""],
    ["Alerts", all.filter((r) => r.plot.status === "alert").length, "al"],
    ["Checks due", all.filter((r) => r.due.due).length, ""],
    ["Satellite flags", all.filter((r) => r.plot.satFlag).length, "al"],
    ["Stalled builds", all.filter((r) => r.b?.stalled).length, "al"],
    ["New leads", newLeads, ""],
  ] as const;

  return (
    <>
      <div className="pagehead">
        <h1>Monitoring</h1>
        <div className="row">
          {openRefs > 0 && <span className="small muted">{openRefs} open lawyer/surveyor request{openRefs > 1 ? "s" : ""}</span>}
          <Link href="/ops/plots/new" className="btn pri">Add plot</Link>
        </div>
      </div>
      <div className="kpis">
        {kpis.map(([l, n, c]) => <div key={l} className={`kpi ${n && c ? c : ""}`}><b>{n}</b><span>{l}</span></div>)}
      </div>

      {all.some((r) => r.plot.boundary.length) && (
        <MapView href="/ops/plots" plots={all.filter((r) => r.plot.boundary.length).map((r) => ({ id: r.plot.id, name: r.plot.name, boundary: r.plot.boundary, status: r.plot.status }))} />
      )}

      <form className="row" style={{ margin: "20px 0 8px" }} role="search">
        <input name="q" defaultValue={q} placeholder="Search plot, client, title or survey no." aria-label="Search plots" style={{ flex: "1 1 260px", width: "auto" }} />
        <select name="f" defaultValue={f} aria-label="Filter" style={{ width: "auto" }}>
          <option value="">All plots</option><option value="due">Check due</option><option value="alert">Alerts</option><option value="watch">Watch</option><option value="none">Never checked</option><option value="clear">Clear</option><option value="sat">Satellite flags</option><option value="build">Building projects</option><option value="stalled">Stalled builds</option>
        </select>
        <button className="btn">Filter</button>
      </form>

      <div className="scroll">
        <table>
          <thead><tr><th>Plot</th><th>Client</th><th>Status</th><th>Last check</th><th>Next check</th></tr></thead>
          <tbody>
            {shown.map(({ plot: p, ownerName, ownerEmail, due, b }) => (
              <tr key={p.id}>
                <td><Link href={`/ops/plots/${p.id}`}><b>{p.name}</b></Link><br /><span className="tiny muted">{p.location}</span>
                  {p.satFlag && <><br /><span className="chip sat">{p.satFlag.startsWith("Radar:") ? p.satFlag : `Satellite: ${p.satFlag}`}</span></>}
                  {b && <><br /><span className="kpi-chip">Building</span> <span className="tiny">{b.prog.current?.label ?? "Not started"} · {b.pct}%</span>{b.stalled && <b className="tiny err"> · Stalled</b>}</>}</td>
                <td className="small">{ownerName}<br /><span className="muted">{ownerEmail}</span></td>
                <td><span className={`chip ${p.status}`}>{LEVEL[p.status]}</span></td>
                <td className="small">{p.lastCheckedOn ? fmt(p.lastCheckedOn) : "Never"}</td>
                <td className="small">{due.due ? <b className="err">Due now</b> : `${fmt(due.next)} (${due.dueIn}d)`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="muted">{all.length ? "No plots match." : "No plots yet. Add one, or wait for clients to add theirs."}</p>}
      </div>
    </>
  );
}
