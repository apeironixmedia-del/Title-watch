import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { listPlotsForOwner, latestChecks, nextCheck, stageChecksFor, today } from "@/lib/data";
import { buildState } from "@/components/BuildProgress";
import { MapView } from "@/components/map/MapView";
import { Loading, LEVEL, fmt } from "@/components/Shell";
import { areaText } from "@/lib/geo";

export const metadata = { title: "My plots" };

export default function Page() {
  return (
    <Suspense fallback={<Loading label="Loading your plots…" />}>
      <OwnerHome />
    </Suspense>
  );
}

async function OwnerHome() {
  const u = await requireUser();
  const plots = await listPlotsForOwner(u.id);
  const ids = plots.map((p) => p.id);
  const [last, stageChecks] = await Promise.all([latestChecks(ids), stageChecksFor(plots.filter((p) => p.purpose === "build").map((p) => p.id), true)]);
  const now = today();
  const alerts = plots.filter((p) => p.status === "alert").length;

  return (
    <>
      <div className="pagehead">
        <div>
          <h1>Your land</h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>Hello {u.name.split(" ")[0]}. {plots.length ? `${plots.length} plot${plots.length > 1 ? "s" : ""} under watch.` : "Add your first plot to start monitoring."}</p>
        </div>
        <div className="row">
          <Link href="/app/plots/new?build=1" className="btn">Track a building</Link>
          <Link href="/app/plots/new" className="btn pri">Add a plot</Link>
        </div>
      </div>

      {alerts > 0 && <p className="verdict alert" role="alert">{alerts} plot{alerts > 1 ? "s need" : " needs"} your attention.</p>}

      {plots.length === 0 ? (
        <div className="card" style={{ maxWidth: 640 }}>
          <h2 style={{ fontSize: 24 }}>Start with your survey plan</h2>
          <p className="muted">Paste the beacon coordinates from the plan, or drop a pin on the map. We map the boundary, run the first satellite check and send you a report.</p>
          <Link href="/app/plots/new" className="btn pri">Add your first plot</Link>
        </div>
      ) : (
        <div className="plotgrid" style={{ marginTop: 18 }}>
          {plots.map((p) => {
            const c = last.get(p.id);
            const n = nextCheck(p);
            const b = p.purpose === "build" ? buildState(p, stageChecks.get(p.id) ?? [], now) : null;
            return (
              <Link key={p.id} href={`/app/plots/${p.id}`} className="plotcard">
                <div className="mapthumb">
                  {p.boundary.length ? <MapView plots={[{ id: p.id, name: p.name, boundary: p.boundary, status: p.status }]} interactive={false} labels={false} className="mapthumb" /> : null}
                </div>
                <div className="body">
                  <div className="row between"><span className={`chip ${p.status}`}>{LEVEL[p.status]}</span><span className="tiny muted">Next check {fmt(n.next)}</span></div>
                  <h3 style={{ marginTop: 8 }}>{p.name}</h3>
                  <p className="small muted" style={{ margin: 0 }}>{p.location || "Location not set"} · {areaText(p.areaM2)}</p>
                  {b && (
                    <div style={{ marginTop: 10 }}>
                      <div className="row between small"><span><span className="kpi-chip">Building</span> {b.prog.current?.label ?? "Not started"}</span><b>{b.pct}%</b></div>
                      <div className="progress" aria-hidden="true" style={{ marginTop: 6 }}><span style={{ width: `${b.pct}%` }} /></div>
                      {b.stalled && <p className="small err" style={{ margin: "6px 0 0" }}>No new progress seen for {p.stallMonths}+ months</p>}
                    </div>
                  )}
                  {c && <p className="small" style={{ margin: "8px 0 0" }}>{fmt(c.checkedOn)}: {c.finding}</p>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
