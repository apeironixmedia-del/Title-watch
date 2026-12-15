import Link from "next/link";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { requireStaff } from "@/lib/session";
import { getPlotFor, checksFor, versionsFor, documentsFor, referralsFor, nextCheck, getSettings, today } from "@/lib/data";
import { BuildProgress } from "@/components/BuildProgress";
import { SatScanCard } from "@/components/SatScan";
import { radarObsFor, satObsFor } from "@/lib/satScan";
import { stagesFor, progressFrom, stageLabel } from "@/lib/build";
import { db, schema } from "@/lib/db";
import { ImageryWorkbench } from "@/components/ImageryWorkbench";
import { DocumentVault } from "@/components/DocumentVault";
import { DeleteCheckButton, FrequencySelect, StatusSelect, DeletePlotButton } from "@/components/Small";
import { Loading, LEVEL, fmt } from "@/components/Shell";
import { areaText, centroid } from "@/lib/geo";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading label="Loading plot…" />}>
      <Workspace params={params} />
    </Suspense>
  );
}

function wa(phone: string | null | undefined, text: string) {
  let d = String(phone ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("0")) d = "234" + d.slice(1);
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

async function Workspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireStaff();
  const p = await getPlotFor(u, id);
  const [owner, checks, versions, docs, refs, settings, sat, radar] = await Promise.all([
    db.query.user.findFirst({ where: eq(schema.user.id, p.ownerId) }),
    checksFor(p.id, false), versionsFor(p.id), documentsFor(p.id), referralsFor(p.id), getSettings(), satObsFor(p.id, 8), radarObsFor(p.id, 8),
  ]);
  const n = nextCheck(p);
  const c = p.boundary.length ? centroid(p.boundary).map((x) => x.toFixed(6)).join(",") : "";
  const partnerMsg = `Request about ${p.name}${p.location ? " (" + p.location + ")" : ""}.\nTitle: ${[p.titleType, p.titleNo].filter(Boolean).join(" ") || "n/a"}\nSurvey plan: ${p.surveyNo || "n/a"}${c ? "\nLocation: https://maps.google.com/?q=" + c : ""}`;
  const last = checks[0];
  const build = p.purpose === "build";
  const stages = stagesFor(p.storeys);
  const visibleChecks = checks.filter((ch) => ch.visibleToOwner);
  const prog = progressFrom(stages, visibleChecks);
  const ownerMsg = last ? `Hello ${owner?.name ?? ""}, your ${p.purpose === "build" ? "building" : "land"} update for ${p.name}: ${LEVEL[last.level]}. ${last.stage ? stageLabel(stagesFor(p.storeys), last.stage) + ". " : ""}${last.finding}${last.note ? ". " + last.note : ""}. Full report: ` : "";

  return (
    <>
      <div className="pagehead">
        <div>
          <p className="small muted" style={{ margin: 0 }}><Link href="/ops">Monitoring</Link> / {p.name}</p>
          <h1 style={{ marginTop: 6 }}>{p.name}</h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>{p.location || "No location"} · {areaText(p.areaM2)}</p>
        </div>
        <div className="row">
          <span className={`chip ${p.status}`}>{LEVEL[p.status]}</span>
          <span className={n.due ? "err small" : "small muted"}>{n.due ? "Check due now" : `Next check ${fmt(n.next)}`}</span>
        </div>
      </div>

      <div className="twocol">
        <section>
          <h2 style={{ fontSize: 22, marginBottom: 10 }}>Imagery</h2>
          {p.boundary.length ? (
            <ImageryWorkbench plotId={p.id} boundary={p.boundary} build={build ? { stages, current: prog.current?.key ?? null } : undefined}
              versions={versions.map((v) => ({ releaseNum: v.releaseNum, releaseDate: v.releaseDate, capturedDate: v.capturedDate, source: v.source, resolution: v.resolution }))} />
          ) : <div className="card"><p>No location yet. <Link href={`/ops/plots/${p.id}/edit`}>Add the boundary</Link> to search imagery.</p></div>}
        </section>

        <aside className="stack">
          {build && (
            <div className="card">
              <BuildProgress plot={p} checks={visibleChecks} today={today()} editable compact />
              {p.contractorName || p.contractorPhone ? (
                <p className="small" style={{ marginTop: 12 }}>
                  Contractor: <b>{p.contractorName || "Not named"}</b>{p.contractorPhone ? ` · ${p.contractorPhone}` : ""}{" "}
                  {wa(p.contractorPhone, `Hello${p.contractorName ? " " + p.contractorName : ""}, this is the monitoring team for ${p.name}${p.location ? " (" + p.location + ")" : ""}. Please send dated photos of the current stage of work.`) && (
                    <a target="_blank" rel="noopener" href={wa(p.contractorPhone, `Hello${p.contractorName ? " " + p.contractorName : ""}, this is the monitoring team for ${p.name}${p.location ? " (" + p.location + ")" : ""}. Please send dated photos of the current stage of work.`)!}>Ask for site photos on WhatsApp</a>
                  )}
                </p>
              ) : null}
            </div>
          )}
          {(p.boundary.length > 0 || p.centerLat != null) && <SatScanCard plot={p} obs={sat} radar={radar} />}
          <div className="card">
            <h3 style={{ fontSize: 18, marginBottom: 10 }}>Client</h3>
            <dl className="kv">
              <dt>Name</dt><dd>{owner?.name}</dd>
              <dt>Email</dt><dd>{owner?.email}</dd>
              <dt>Phone</dt><dd>{owner?.phone || "Not given"}</dd>
            </dl>
            {last && wa(owner?.phone, ownerMsg) && (
              <a className="btn sm" style={{ marginTop: 12 }} target="_blank" rel="noopener" href={wa(owner?.phone, ownerMsg + `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/report/${p.id}`)!}>Send latest update on WhatsApp</a>
            )}
          </div>
          <div className="card">
            <h3 style={{ fontSize: 18, marginBottom: 10 }}>Plot</h3>
            <dl className="kv">
              <dt>Title</dt><dd>{[p.titleType, p.titleNo].filter(Boolean).join(" · ") || "Not given"}</dd>
              <dt>Survey plan</dt><dd>{p.surveyNo || "Not given"}</dd>
              <dt>Centre</dt><dd>{c || "-"}</dd>
              <dt>Checks</dt><dd><FrequencySelect plotId={p.id} value={p.checkEveryDays} /></dd>
              {p.notes && <><dt>Notes</dt><dd>{p.notes}</dd></>}
            </dl>
            <div className="row" style={{ marginTop: 12 }}>
              <Link className="btn sm" href={`/ops/plots/${p.id}/edit`}>Edit</Link>
              <Link className="btn sm" href={`/report/${p.id}`}>Client report</Link>
            </div>
          </div>
          <div className="card">
            <h3 style={{ fontSize: 18, marginBottom: 10 }}>Lawyer and surveyor requests</h3>
            {refs.length ? refs.map((r) => (
              <div key={r.id} style={{ borderBottom: "1px solid var(--line)", padding: "8px 0" }}>
                <b className="small">{r.kind}</b>
                <p className="tiny muted" style={{ margin: "2px 0 6px" }}>{fmt(r.createdAt)} · {r.partner}{r.note ? ` · ${r.note}` : ""}</p>
                <div className="row">
                  <StatusSelect id={r.id} value={r.status} options={["Requested", "In progress", "Done", "Cancelled"]} kind="referral" />
                  {(() => {
                    const ph = /Title|Legal/.test(r.kind) ? settings.lawyerPhone : settings.surveyorPhone;
                    const link = wa(ph, `Hello ${r.partner}, ${r.kind}.\n${partnerMsg}${r.note ? "\nNote: " + r.note : ""}`);
                    return link ? <a className="btn sm" target="_blank" rel="noopener" href={link}>WhatsApp partner</a> : null;
                  })()}
                </div>
              </div>
            )) : <p className="small muted">No requests. Owners can ask from their plot page.</p>}
          </div>
        </aside>
      </div>

      <h2 style={{ fontSize: 22, marginTop: 32 }}>Checks</h2>
      {checks.length ? (
        <div className="scroll"><table>
          <thead><tr><th>Date</th><th>Status</th>{build && <th>Stage</th>}<th>Finding</th><th>Images</th><th /></tr></thead>
          <tbody>{checks.map((ch) => (
            <tr key={ch.id}>
              <td className="small">{fmt(ch.checkedOn)}</td>
              <td><span className={`chip ${ch.level}`}>{LEVEL[ch.level]}</span>{!ch.visibleToOwner && <div className="tiny muted">internal</div>}</td>
              {build && <td className="small">{ch.stage ? stageLabel(stages, ch.stage) : "-"}</td>}
              <td>{ch.finding}{ch.note ? `. ${ch.note}` : ""}</td>
              <td className="tiny muted">{ch.beforeLabel ? `${ch.beforeLabel} → ${ch.afterLabel}` : "-"}</td>
              <td><DeleteCheckButton id={ch.id} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="muted">No checks yet.</p>}

      <h2 style={{ fontSize: 22, margin: "32px 0 12px" }}>{build ? "Documents and site photos" : "Documents"}</h2>
      <DocumentVault plotId={p.id} build={build} enabled={Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL)}
        docs={docs.map((d) => ({ id: d.id, kind: d.kind, fileName: d.fileName, size: d.size, createdAt: d.createdAt.toISOString() }))} />

      <div style={{ marginTop: 40 }}><DeletePlotButton id={p.id} name={p.name} /></div>
    </>
  );
}
