import Link from "next/link";
import { Suspense } from "react";
import { requireUser, isStaff } from "@/lib/session";
import { getPlotFor, checksFor, nextCheck } from "@/lib/data";
import { SiteHeader } from "@/components/SiteHeader";
import { MapView } from "@/components/map/MapView";
import { ReportPair } from "@/components/map/ReportPair";
import { PrintButton } from "@/components/Small";
import { Loading, LEVEL, VERDICT, fmt } from "@/components/Shell";
import { areaText } from "@/lib/geo";
import { brand } from "@/lib/brand";
import { ATTRIBUTION } from "@/lib/imagery";

export const metadata = { title: "Land report" };

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <SiteHeader marketing={false} />
      <Suspense fallback={<div className="report"><Loading label="Preparing report…" /></div>}>
        <Report params={params} />
      </Suspense>
    </>
  );
}

async function Report({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUser();
  const p = await getPlotFor(u, id);
  const checks = await checksFor(p.id, true);
  const last = checks[0];
  const n = nextCheck(p);
  const back = isStaff(u) ? `/ops/plots/${p.id}` : `/app/plots/${p.id}`;

  return (
    <article className="report">
      <div className="row between noprint" style={{ marginBottom: 14 }}>
        <Link href={back} className="btn">Back</Link>
        <PrintButton />
      </div>
      <p className="small muted">{brand.name} · Land monitoring report · {fmt(new Date())}</p>
      <h1>{p.name}</h1>
      <p className="muted" style={{ margin: 0 }}>{p.location || ""}</p>
      <p className={`verdict ${p.status}`} style={{ marginTop: 18 }}>{VERDICT[p.status]}</p>
      {last && <p><b>Latest check, {fmt(last.checkedOn)}:</b> {last.finding}{last.note ? `. ${last.note}` : ""}</p>}

      {last?.beforeRelease && last.afterRelease && p.boundary.length ? (
        <ReportPair id={p.id} name={p.name} boundary={p.boundary} before={last.beforeRelease} after={last.afterRelease}
          beforeLabel={last.beforeLabel ?? ""} afterLabel={last.afterLabel ?? ""} />
      ) : p.boundary.length ? (
        <div style={{ margin: "16px 0" }}><MapView plots={[{ id: p.id, name: p.name, boundary: p.boundary, status: p.status }]} interactive={false} /></div>
      ) : null}

      <table style={{ marginTop: 12 }}>
        <tbody>
          <tr><th>Size</th><td>{areaText(p.areaM2)}</td></tr>
          <tr><th>Title</th><td>{[p.titleType, p.titleNo].filter(Boolean).join(" · ") || "Not given"}</td></tr>
          <tr><th>Survey plan</th><td>{p.surveyNo || "Not given"}</td></tr>
          <tr><th>Next check</th><td>{fmt(n.next)}</td></tr>
        </tbody>
      </table>

      {checks.length > 1 && (
        <>
          <h2 style={{ fontSize: 22, marginTop: 28 }}>History</h2>
          <table><thead><tr><th>Date</th><th>Status</th><th>Finding</th></tr></thead>
            <tbody>{checks.map((c) => <tr key={c.id}><td>{fmt(c.checkedOn)}</td><td>{LEVEL[c.level]}</td><td>{c.finding}{c.note ? `. ${c.note}` : ""}</td></tr>)}</tbody>
          </table>
        </>
      )}
      <p className="note" style={{ marginTop: 28 }}>This report compares satellite images of the plot. It is an early warning, not a legal opinion on title or an official survey. For title searches or boundary confirmation, we can connect you with a qualified lawyer or a SURCON-registered surveyor.{brand.whatsapp ? ` Questions: WhatsApp ${brand.whatsapp}.` : ""}</p>
      <p className="tiny muted">{ATTRIBUTION}</p>
    </article>
  );
}
