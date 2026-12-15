import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { getPlotFor, checksFor, documentsFor, referralsFor, nextCheck, sitePhotosFor, today } from "@/lib/data";
import { BuildProgress, BuildTimeline } from "@/components/BuildProgress";
import { SatScanNote } from "@/components/SatScan";
import { BUILD_VERDICT } from "@/lib/build";
import { MapView } from "@/components/map/MapView";
import { DocumentVault } from "@/components/DocumentVault";
import { RequestHelp } from "@/components/Small";
import { Loading, LEVEL, VERDICT, fmt } from "@/components/Shell";
import { areaText } from "@/lib/geo";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading label="Loading plot…" />}>
      <PlotPage params={params} />
    </Suspense>
  );
}

async function PlotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUser();
  const p = await getPlotFor(u, id);
  const build = p.purpose === "build";
  const [checks, docs, refs, photos] = await Promise.all([checksFor(p.id, true), documentsFor(p.id), referralsFor(p.id), build ? sitePhotosFor(p.id) : Promise.resolve([])]);
  const last = checks[0];
  const n = nextCheck(p);

  return (
    <>
      <div className="pagehead">
        <div>
          <p className="small muted" style={{ margin: 0 }}><Link href="/app">My plots</Link> / {p.name}</p>
          <h1 style={{ marginTop: 6 }}>{p.name}</h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>{p.location || "Location not set"} · {areaText(p.areaM2)}</p>
        </div>
        <div className="row">
          <Link href={`/report/${p.id}`} className="btn pri">Open report</Link>
          <Link href={`/app/plots/${p.id}/edit`} className="btn">Edit details</Link>
        </div>
      </div>

      <div className="twocol">
        <div className="stack">
          {p.boundary.length ? <MapView plots={[{ id: p.id, name: p.name, boundary: p.boundary, status: p.status }]} /> : (
            <div className="card"><p>We don&apos;t have the location of this plot yet. <Link href={`/app/plots/${p.id}/edit`}>Add the survey coordinates or drop a pin</Link>.</p></div>
          )}
          <p className="tiny muted">Current satellite image. The outline is approximate; only a registered surveyor can confirm boundaries on the ground.</p>
        </div>
        <div className="stack">
          <p className={`verdict ${p.status}`}>{(build ? BUILD_VERDICT : VERDICT)[p.status]}</p>
          {last ? (
            <div className="card">
              <p style={{ margin: 0 }}><b>Last check, {fmt(last.checkedOn)}:</b> {last.finding}{last.note ? `. ${last.note}` : ""}</p>
              {last.beforeLabel && <p className="small muted" style={{ margin: "6px 0 0" }}>Compared {last.beforeLabel} with {last.afterLabel}.</p>}
            </div>
          ) : <p className="muted">Our team will run the first check soon. You&apos;ll get the report by email.</p>}
          <dl className="kv">
            <dt>Next check</dt><dd>{fmt(n.next)}</dd>
            <dt>Title</dt><dd>{[p.titleType, p.titleNo].filter(Boolean).join(" · ") || "Not given"}</dd>
            <dt>Survey plan</dt><dd>{p.surveyNo || "Not given"}</dd>
          </dl>
          {(p.boundary.length > 0 || p.centerLat != null) && <SatScanNote plot={p} />}
        </div>
      </div>

      {build && (
        <div className="twocol" style={{ marginTop: 36 }}>
          <BuildProgress plot={p} checks={checks} today={today()} editable />
          <section>
            <h2 style={{ fontSize: 24, marginBottom: 14 }}>Timeline</h2>
            <BuildTimeline plot={p} checks={checks} photos={photos} />
          </section>
        </div>
      )}

      {!build && <h2 style={{ fontSize: 24, marginTop: 36 }}>Check history</h2>}
      {build ? null : checks.length ? (
        <div className="scroll"><table>
          <thead><tr><th>Date</th><th>Status</th><th>What we saw</th></tr></thead>
          <tbody>{checks.map((c) => (
            <tr key={c.id}><td>{fmt(c.checkedOn)}</td><td><span className={`chip ${c.level}`}>{LEVEL[c.level]}</span></td><td>{c.finding}{c.note ? `. ${c.note}` : ""}</td></tr>
          ))}</tbody>
        </table></div>
      ) : <p className="muted">No checks yet.</p>}

      <div className="twocol" style={{ marginTop: 36 }}>
        <section>
          <h2 style={{ fontSize: 24, marginBottom: 12 }}>Documents</h2>
          <DocumentVault plotId={p.id} build={build} enabled={Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL)}
            docs={docs.map((d) => ({ id: d.id, kind: d.kind, fileName: d.fileName, size: d.size, createdAt: d.createdAt.toISOString() }))} />
        </section>
        <section className="card">
          <h2 style={{ fontSize: 22 }}>{build ? "Need someone on site?" : "Need a lawyer or surveyor?"}</h2>
          <p className="small muted">{build
            ? "Satellites can't see inside walls or check materials. We can send someone to photograph the work, or arrange a surveyor or lawyer."
            : "We work with property lawyers and SURCON-registered surveyors. Ask and we'll arrange it."}</p>
          <RequestHelp plotId={p.id} build={build} />
          {refs.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <p className="small"><b>Your requests</b></p>
              {refs.map((r) => <p key={r.id} className="small" style={{ margin: "4px 0" }}>{r.kind}: <b>{r.status}</b> <span className="muted">({fmt(r.createdAt)})</span></p>)}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
