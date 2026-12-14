import { stagesFor, progressFrom, progressPct, claimVerdict, isStalled, stageLabel, BUILD_VERDICT } from "@/lib/build";
import type { Plot, Check, Doc } from "@/lib/db/schema";
import { naira } from "@/lib/brand";
import { fmt } from "./Shell";
import { ClaimForm } from "./ClaimForm";

const monthsBetween = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / (30 * 864e5)));

export function buildState(p: Plot, checks: Pick<Check, "checkedOn" | "stage" | "afterImageDate">[], today: string) {
  const stages = stagesFor(p.storeys);
  const prog = progressFrom(stages, checks);
  return {
    stages, prog,
    pct: progressPct(stages, prog.current?.key),
    stalled: isStalled(p, prog, today),
    overdue: Boolean(p.buildTargetEnd && p.buildTargetEnd < today && prog.current?.key !== "complete"),
    verdict: claimVerdict(stages, p.claimedStage, p.claimedOn, prog),
  };
}

/** Stage-by-stage progress, stall warning and the contractor-claim check for a build plot. */
export function BuildProgress({ plot: p, checks, today, editable = false, compact = false }: {
  plot: Plot; checks: Check[]; today: string; editable?: boolean; compact?: boolean;
}) {
  const s = buildState(p, checks, today);
  const seen = new Map(s.prog.history.map((h) => [h.key, h.firstSeen]));
  const claimedIdx = s.stages.findIndex((x) => x.key === p.claimedStage);

  return (
    <section className="stack" aria-label="Building progress">
      <div>
        <div className="row between" style={{ alignItems: "baseline" }}>
          <h2 style={{ fontSize: compact ? 20 : 24 }}>Building progress</h2>
          <b>{s.pct}%</b>
        </div>
        <div className="progress" role="progressbar" aria-valuenow={s.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Share of building stages reached" style={{ marginTop: 10 }}>
          <span style={{ width: `${s.pct}%` }} />
        </div>
        <p className="small" style={{ margin: "10px 0 0" }}>
          {s.prog.current ? <>Latest stage seen: <b>{s.prog.current.label}</b>{s.prog.reachedOn ? `, first seen on an image from ${fmt(s.prog.reachedOn)}` : ""}.</> : "No building work confirmed yet."}
        </p>
        <p className="tiny muted" style={{ margin: "4px 0 0" }}>
          {[p.buildStart && `Started ${fmt(p.buildStart)}`, p.buildTargetEnd && `expected ${fmt(p.buildTargetEnd)}`, p.contractorName && `contractor: ${p.contractorName}`].filter(Boolean).join(" · ")}
        </p>
      </div>

      {s.stalled && (
        <div className="stall" role="alert">
          <b>Work may have stopped.</b>{" "}
          {s.prog.reachedOn
            ? `No new stage has been seen since ${fmt(s.prog.reachedOn)} (about ${monthsBetween(s.prog.reachedOn, today)} months).`
            : `No building work has been seen since the start date (${fmt(p.buildStart)}).`}{" "}
          Speak to your contractor, or request a site visit.
        </div>
      )}
      {s.overdue && !s.stalled && <p className="note">The expected completion date ({fmt(p.buildTargetEnd)}) has passed.</p>}

      {!compact && (
        <ol className="stages">
          {s.stages.map((st, i) => {
            const cls = [i < s.prog.currentIndex ? "done" : i === s.prog.currentIndex ? "now done" : "", i === claimedIdx && i > s.prog.currentIndex ? "claimed" : ""].join(" ").trim();
            return (
              <li key={st.key} className={cls || undefined}>
                <span>{st.label}{!st.fromSpace && <span className="tiny muted"> · {i < s.prog.currentIndex && !seen.get(st.key) ? "assumed from later stages" : "not visible from space; needs site photos"}</span>}</span>
                <span className="tiny muted">{seen.get(st.key) ? fmt(seen.get(st.key)) : i === claimedIdx ? "contractor's claim" : ""}</span>
              </li>
            );
          })}
        </ol>
      )}

      <div className={`claim ${s.verdict.tone}`}>
        <h3>{p.claimedStage ? `Contractor says: ${stageLabel(s.stages, p.claimedStage)}` : "Check your contractor's claims"}</h3>
        {p.claimedStage && (
          <p className="small muted" style={{ marginBottom: 6 }}>
            Recorded {fmt(p.claimedOn)}{p.claimedAmount ? ` · payment requested ${naira(p.claimedAmount)}` : ""}
          </p>
        )}
        <p><b>{s.verdict.title}.</b> {s.verdict.text}</p>
      </div>
      {editable && <ClaimForm plotId={p.id} stages={s.stages.map(({ key, label }) => ({ key, label }))} current={p.claimedStage} />}
      <p className="tiny muted">Stages come from satellite images and dated site photos. They show what is visible, not the quality of materials or workmanship. This is not a structural inspection.</p>
    </section>
  );
}

type TimelineItem =
  | { kind: "check"; date: string; c: Check }
  | { kind: "photos"; date: string; photos: Doc[] };

/** Checks and site photos on one dated timeline, newest first. */
export function BuildTimeline({ plot: p, checks, photos }: { plot: Plot; checks: Check[]; photos: Doc[] }) {
  const stages = stagesFor(p.storeys);
  const byDay = new Map<string, Doc[]>();
  for (const ph of photos) {
    const d = ph.takenOn ?? ph.createdAt.toISOString().slice(0, 10);
    byDay.set(d, [...(byDay.get(d) ?? []), ph]);
  }
  const items: TimelineItem[] = [
    ...checks.map((c) => ({ kind: "check" as const, date: c.checkedOn, c })),
    ...[...byDay].map(([date, list]) => ({ kind: "photos" as const, date, photos: list })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  if (!items.length) return <p className="muted">No checks or site photos yet. Your timeline fills in as we check the plot and photos are added.</p>;
  return (
    <ol className="timeline">
      {items.map((it) => it.kind === "check" ? (
        <li key={`c-${it.c.id}`}>
          <p className="small muted" style={{ margin: 0 }}>{fmt(it.date)} · satellite check</p>
          <p style={{ margin: "2px 0 0" }}>
            <span className={`chip ${it.c.level}`}>{BUILD_VERDICT[it.c.level]}</span>{" "}
            {it.c.stage && <b>{stageLabel(stages, it.c.stage)}. </b>}{it.c.finding}{it.c.note ? `. ${it.c.note}` : ""}
          </p>
          {it.c.beforeLabel && <p className="tiny muted" style={{ margin: "2px 0 0" }}>Compared {it.c.beforeLabel} with {it.c.afterLabel}.</p>}
        </li>
      ) : (
        <li key={`p-${it.date}`} className="photo">
          <p className="small muted" style={{ margin: 0 }}>{fmt(it.date)} · {it.photos.length} site photo{it.photos.length > 1 ? "s" : ""}</p>
          <div className="photos">
            {it.photos.map((ph) => (
              <a key={ph.id} href={`/api/documents/${ph.id}`} target="_blank" rel="noopener" title={ph.caption ?? ph.fileName}>
                {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-checked file; not for the image optimiser */}
                <img src={`/api/documents/${ph.id}`} alt={ph.caption || `Site photo from ${fmt(it.date)}`} loading="lazy" />
              </a>
            ))}
          </div>
          {it.photos.some((ph) => ph.caption) && <p className="tiny muted" style={{ margin: "6px 0 0" }}>{it.photos.map((ph) => ph.caption).filter(Boolean).join(" · ")}</p>}
        </li>
      ))}
    </ol>
  );
}
