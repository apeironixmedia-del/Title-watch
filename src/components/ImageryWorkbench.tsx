"use client";
import { useEffect, useRef, useState } from "react";
import { BUILD_FINDINGS, type Stage } from "@/lib/build";
import { useRouter } from "next/navigation";
import type * as Leaflet from "leaflet";
import { findVersions, versionLabel, fmtDay } from "@/lib/imagery";
import { saveVersions, logCheck } from "@/actions/ops";
import { loadLeaflet, baseLayer, shape, fitTo } from "./map/leaflet";

type V = { releaseNum: number; releaseDate: string | null; capturedDate: string | null; source: string | null; resolution: string | null };

export const FINDINGS = ["No visible change", "Vegetation cleared", "Sand-filling", "Fence or wall", "Foundation / blocks on site", "New building", "Road or track cut", "Signboard or ownership mark", "Flooding / erosion", "Image unclear (cloud, old image)", "Other"];
const levelFor = (f: string) => (f === FINDINGS[0] ? "clear" : /unclear|Other|Flood/.test(f) ? "watch" : "alert");

/** Operator tool: search the satellite archive for a plot, compare two dates side by side and log a check. */
type BuildInfo = { stages: Stage[]; current: string | null };

export function ImageryWorkbench({ plotId, boundary, versions, build }: { plotId: string; boundary: [number, number][]; versions: V[]; build?: BuildInfo }) {
  const findings = build ? BUILD_FINDINGS.map(([f]) => f) : FINDINGS;
  const levelOf = (f: string) => (build ? BUILD_FINDINGS.find(([x]) => x === f)?.[1] ?? "watch" : levelFor(f));
  const router = useRouter();
  const sorted = [...versions].sort((a, b) => (b.capturedDate ?? b.releaseDate ?? "").localeCompare(a.capturedDate ?? a.releaseDate ?? ""));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // Until the operator picks, compare the two most recent distinct images (props can arrive after the first search).
  const [selA, setA] = useState<number | null>(null);
  const [selB, setB] = useState<number | null>(null);
  const a = selA ?? sorted[1]?.releaseNum ?? sorted[0]?.releaseNum ?? null;
  const b = selB ?? sorted[0]?.releaseNum ?? null;
  const [finding, setFinding] = useState(build ? BUILD_FINDINGS[0][0] : FINDINGS[0]);
  const [stage, setStage] = useState<string>(build?.current ?? "");
  const [level, setLevel] = useState<"clear" | "watch" | "alert">("clear");
  const [note, setNote] = useState("");
  const [visible, setVisible] = useState(true);
  const [notify, setNotify] = useState(true);
  const [withImagery, setWithImagery] = useState(true);

  const elA = useRef<HTMLDivElement>(null), elB = useRef<HTMLDivElement>(null);
  const maps = useRef<{ A?: Leaflet.Map; B?: Leaflet.Map; lA?: Leaflet.TileLayer; lB?: Leaflet.TileLayer; L?: typeof Leaflet }>({});

  useEffect(() => {
    if (!sorted.length) return;
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !elA.current || !elB.current) return;
      const A = L.map(elA.current, { scrollWheelZoom: false, attributionControl: false });
      const B = L.map(elB.current, { scrollWheelZoom: false });
      for (const m of [A, B]) shape(L, boundary, "#ff4d3d", { fill: false }).addTo(m);
      fitTo(A, L, boundary, 1.5);
      B.setView(A.getCenter(), A.getZoom(), { animate: false });
      let syncing = false;
      const sync = (x: Leaflet.Map, y: Leaflet.Map) => x.on("move", () => { if (syncing) return; syncing = true; y.setView(x.getCenter(), x.getZoom(), { animate: false }); syncing = false; });
      sync(A, B); sync(B, A);
      maps.current = { A, B, L };
      setLayers();
    });
    return () => { cancelled = true; maps.current.A?.remove(); maps.current.B?.remove(); maps.current = {}; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versions.length]);

  function setLayers() {
    const m = maps.current;
    if (!m.L || !m.A || !m.B) return;
    m.lA?.remove(); m.lB?.remove();
    if (a) m.lA = baseLayer(m.L, a).addTo(m.A);
    if (b) m.lB = baseLayer(m.L, b).addTo(m.B);
    m.lA?.bringToBack(); m.lB?.bringToBack();
  }
  useEffect(setLayers, [a, b]);

  async function search() {
    if (!boundary.length) return;
    const lat = boundary.reduce((s, p) => s + p[0], 0) / boundary.length;
    const lng = boundary.reduce((s, p) => s + p[1], 0) / boundary.length;
    setMsg(null);
    setBusy("Searching the archive…");
    try {
      const found = await findVersions(lat, lng, (n) => setBusy(`Found ${n} image${n > 1 ? "s" : ""}…`));
      const r = await saveVersions(plotId, found);
      setMsg(found.length ? `${found.length} images in the archive, ${r.added ?? 0} new since the last search.` : "No archive images for this spot.");
      router.refresh();
    } catch {
      setMsg("Could not reach the imagery archive. Check the connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const va = sorted.find((v) => v.releaseNum === a), vb = sorted.find((v) => v.releaseNum === b);
    setBusy("Saving check…");
    const r = await logCheck({
      plotId, finding, level, note, visibleToOwner: visible, notifyOwner: visible && notify,
      stage: build ? stage || null : null,
      afterImageDate: withImagery && vb ? vb.capturedDate ?? vb.releaseDate ?? null : null,
      ...(withImagery && va && vb ? { beforeRelease: a, afterRelease: b, beforeLabel: versionLabel(va), afterLabel: versionLabel(vb) } : {}),
    }).catch(() => ({ ok: false, error: "Could not save" }));
    setBusy(null);
    if (!r.ok) { setMsg(r.error ?? "Could not save"); return; }
    setNote(""); setFinding(findings[0]); setLevel("clear");
    setMsg(visible && notify ? "Check logged and the owner has been emailed (if email is set up)." : "Check logged.");
    router.refresh();
  }

  return (
    <div className="stack">
      <div className="row between">
        <p className="small muted" style={{ margin: 0 }}>Each row is a distinct satellite image of this exact spot. Dates are when the picture was taken.</p>
        <button className="btn pri sm" type="button" onClick={search} disabled={!!busy || !boundary.length}>{sorted.length ? "Look for new images" : "Search the archive"}</button>
      </div>
      {busy && <p className="small" role="status">{busy}</p>}
      {msg && <p className="small okmsg" role="status">{msg}</p>}

      {sorted.length > 0 && (
        <>
          <div className="scroll">
            <table className="vers">
              <thead><tr><th>Taken</th><th>Source</th><th>Before</th><th>After</th></tr></thead>
              <tbody>{sorted.map((v) => (
                <tr key={v.releaseNum}>
                  <td><b>{v.capturedDate ? fmtDay(v.capturedDate) : "Date unknown"}</b><br /><span className="tiny muted">archive release {fmtDay(v.releaseDate)}</span></td>
                  <td className="small">{v.source || "-"}{v.resolution ? ` · ${v.resolution} m` : ""}</td>
                  <td><input type="radio" name="va" style={{ width: "auto" }} checked={a === v.releaseNum} onChange={() => setA(v.releaseNum)} aria-label={`Before: ${versionLabel(v)}`} /></td>
                  <td><input type="radio" name="vb" style={{ width: "auto" }} checked={b === v.releaseNum} onChange={() => setB(v.releaseNum)} aria-label={`After: ${versionLabel(v)}`} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="compare">
            <div className="pane"><div ref={elA} style={{ position: "absolute", inset: 0 }} /><div className="lab"><b>Before</b><span className="tiny">{versionLabel(sorted.find((v) => v.releaseNum === a) ?? sorted[0])}</span></div></div>
            <div className="pane"><div ref={elB} style={{ position: "absolute", inset: 0 }} /><div className="lab"><b>After</b><span className="tiny">{versionLabel(sorted.find((v) => v.releaseNum === b) ?? sorted[0])}</span></div></div>
          </div>
        </>
      )}

      <form className="card" onSubmit={submit}>
        <h3 style={{ fontSize: 19 }}>Log a check</h3>
        <div className="grid2">
          <div><label htmlFor="cf">What you see</label>
            <select id="cf" value={finding} onChange={(e) => { setFinding(e.target.value); setLevel(levelOf(e.target.value)); }}>{findings.map((f) => <option key={f}>{f}</option>)}</select></div>
          <div><label htmlFor="cl">Status</label>
            <select id="cl" value={level} onChange={(e) => setLevel(e.target.value as "clear")}><option value="clear">Clear: no change</option><option value="watch">Watch: minor or unclear</option><option value="alert">{build ? "Alert: stalled or problem" : "Alert: likely encroachment"}</option></select></div>
        </div>
        {build && (
          <>
            <label htmlFor="cs">Building stage seen on the newer image</label>
            <select id="cs" value={stage} onChange={(e) => setStage(e.target.value)}>
              <option value="">Not sure / can&apos;t tell</option>
              {build.stages.map((s) => <option key={s.key} value={s.key}>{s.label}{s.fromSpace ? "" : " (needs site photos)"}</option>)}
            </select>
            <p className="tiny muted">Pick the furthest stage you can actually see. Progress never goes backwards on the owner&apos;s page, so a cloudy image won&apos;t undo earlier stages.</p>
          </>
        )}
        <label htmlFor="cn">Notes for the owner</label>
        <input id="cn" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. new fence along the north boundary" />
        <div className="row" style={{ marginTop: 12 }}>
          {sorted.length > 0 && <label className="small row" style={{ margin: 0 }}><input type="checkbox" style={{ width: "auto" }} checked={withImagery} onChange={(e) => setWithImagery(e.target.checked)} /> Attach the two images compared</label>}
          <label className="small row" style={{ margin: 0 }}><input type="checkbox" style={{ width: "auto" }} checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Show to owner</label>
          <label className="small row" style={{ margin: 0 }}><input type="checkbox" style={{ width: "auto" }} checked={notify} disabled={!visible} onChange={(e) => setNotify(e.target.checked)} /> Email the owner</label>
        </div>
        <button className="btn pri" style={{ marginTop: 14 }} disabled={!!busy}>Log check</button>
      </form>
    </div>
  );
}
