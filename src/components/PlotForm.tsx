"use client";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { savePlot } from "@/actions/plots";
import { CRS, parseCoords, parseLatLng, areaM2, areaText, type LatLng } from "@/lib/geo";
import { STOREY_OPTIONS } from "@/lib/build";
import { loadLeaflet, baseLayer, labelLayer, fitTo, type L } from "./map/leaflet";

type Initial = {
  id?: string; name?: string; location?: string | null; titleType?: string | null; titleNo?: string | null;
  surveyNo?: string | null; notes?: string | null; crs?: string | null; rawCoords?: string | null;
  boundary?: LatLng[]; checkEveryDays?: number;
  purpose?: string; storeys?: number; contractorName?: string | null; contractorPhone?: string | null;
  buildStart?: string | null; buildTargetEnd?: string | null;
};

const TITLE_TYPES = ["Certificate of Occupancy (C of O)", "Governor's Consent", "Deed of Assignment", "Registered Conveyance", "Excision / Gazette", "Survey plan only", "Other / not sure"];

export function PlotForm({ initial = {}, staff = false, returnTo }: { initial?: Initial; staff?: boolean; returnTo: string }) {
  const [mode, setMode] = useState<"survey" | "draw" | "pin">(initial.rawCoords || !initial.boundary?.length ? "survey" : "draw");
  const [pts, setPts] = useState<LatLng[]>(initial.boundary ?? []);
  const [coords, setCoords] = useState(initial.rawCoords ?? "");
  const [crs, setCrs] = useState(initial.crs || "wb");
  const [order, setOrder] = useState<"auto" | "en" | "ne">("auto");
  const [unit, setUnit] = useState<"m" | "ft">("m");
  const [coordMsg, setCoordMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [goto, setGoto] = useState("");
  const [purpose, setPurpose] = useState<"protect" | "build">(initial.purpose === "build" ? "build" : "protect");

  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<{ map: Leaflet.Map; L: L; layer: Leaflet.LayerGroup } | null>(null);
  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !el.current) return;
      const map = L.map(el.current, { scrollWheelZoom: false }).setView([6.5, 3.6], 10);
      baseLayer(L).addTo(map);
      labelLayer(L).addTo(map);
      const layer = L.layerGroup().addTo(map);
      mapRef.current = { map, L, layer };
      map.on("click", (e: Leaflet.LeafletMouseEvent) => {
        const m = modeRef.current;
        if (m === "survey") return;
        if (map.getZoom() < 15) { setCoordMsg({ text: "Zoom in to street level before clicking.", bad: true }); return; }
        const p: LatLng = [+e.latlng.lat.toFixed(7), +e.latlng.lng.toFixed(7)];
        setPts((prev) => (m === "pin" ? [p] : [...prev, p]));
        setCoordMsg(null);
      });
      if (initial.boundary?.length) fitTo(map, L, initial.boundary);
      draw(initial.boundary ?? []);
    });
    return () => { cancelled = true; mapRef.current?.map.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw(list: LatLng[]) {
    const r = mapRef.current;
    if (!r) return;
    r.layer.clearLayers();
    if (list.length >= 2) r.L.polygon(list, { color: "#ff6a2b", weight: 2, dashArray: "6 4", fillOpacity: 0.12 }).addTo(r.layer);
    for (const p of list) r.L.marker(p, { icon: r.L.divIcon({ className: "vtx", iconSize: [12, 12] }), keyboard: false }).addTo(r.layer);
  }
  useEffect(() => { draw(pts); }, [pts]);

  function preview() {
    const res = parseCoords(coords, crs, order, unit);
    if (res.ambiguous) {
      const f = (q: LatLng) => q.map((n) => n.toFixed(4)).join(", ");
      setCoordMsg({ bad: true, text: `Both column orders land in Nigeria: Easting first gives ${f(res.ambiguous.en)}, Northing first gives ${f(res.ambiguous.ne)}. Pick the column order (check the headings of the beacon table).` });
      return null;
    }
    if (!res.pts.length) { setCoordMsg({ bad: true, text: "No coordinates found. Put each beacon on its own line." }); return null; }
    if (res.bad.length) { setCoordMsg({ bad: true, text: `Couldn't read ${res.bad.length} line(s): ${res.bad.slice(0, 2).join(" | ")}` }); return null; }
    const outside = res.pts.filter((p) => !(p[0] > 3.5 && p[0] < 14.2 && p[1] > 2.5 && p[1] < 15)).length;
    if (outside) { setCoordMsg({ bad: true, text: `${outside} beacon(s) land outside Nigeria. Check the coordinate system, column order or units.` }); return null; }
    setPts(res.pts);
    const r = mapRef.current;
    if (r) fitTo(r.map, r.L, res.pts);
    setCoordMsg({ bad: false, text: `${res.pts.length} beacons placed. ${areaText(areaM2(res.pts))}. Check the outline sits on the right land.` });
    return res.pts;
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    let boundary = pts;
    if (mode === "survey" && coords.trim()) {
      const p = preview();
      if (!p) return;
      boundary = p;
    }
    const f = new FormData(e.currentTarget);
    setPending(true);
    const r = await savePlot({
      id: initial.id,
      name: String(f.get("name")), location: String(f.get("location") ?? ""), titleType: String(f.get("titleType") ?? ""),
      titleNo: String(f.get("titleNo") ?? ""), surveyNo: String(f.get("surveyNo") ?? ""), notes: String(f.get("notes") ?? ""),
      crs: mode === "survey" ? crs : "", rawCoords: mode === "survey" ? coords : "", boundary,
      checkEveryDays: Number(f.get("checkEveryDays") ?? 30), ownerEmail: String(f.get("ownerEmail") ?? ""),
      purpose, storeys: Number(f.get("storeys") ?? 1),
      contractorName: String(f.get("contractorName") ?? ""), contractorPhone: String(f.get("contractorPhone") ?? ""),
      buildStart: String(f.get("buildStart") ?? ""), buildTargetEnd: String(f.get("buildTargetEnd") ?? ""),
    }).catch(() => ({ ok: false, error: "Could not save. Check your connection." } as { ok: boolean; error?: string; id?: string }));
    setPending(false);
    if (!r.ok) { setError(r.error ?? "Could not save"); return; }
    window.location.href = `${returnTo}/${r.id}`;
  }

  return (
    <form onSubmit={submit} className="twocol">
      <div className="stack">
        <fieldset className="card purpose">
          <legend>What do you want us to do with this plot?</legend>
          <label className={purpose === "protect" ? "opt on" : "opt"}>
            <input type="radio" name="purpose" value="protect" checked={purpose === "protect"} onChange={() => setPurpose("protect")} />
            <span><b>Protect my land</b><br /><span className="small muted">Alert me if anyone clears, fences or builds on it.</span></span>
          </label>
          <label className={purpose === "build" ? "opt on" : "opt"}>
            <input type="radio" name="purpose" value="build" checked={purpose === "build"} onChange={() => setPurpose("build")} />
            <span><b>Track my building project</b><br /><span className="small muted">Follow construction stage by stage and check what the contractor says is done.</span></span>
          </label>
          {purpose === "build" && (
            <div className="grid2" style={{ marginTop: 6 }}>
              <div><label htmlFor="storeys">What are you building?</label>
                <select id="storeys" name="storeys" defaultValue={String(initial.storeys ?? 1)}>{STOREY_OPTIONS.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></div>
              <div><label htmlFor="contractorName">Contractor or site engineer</label><input id="contractorName" name="contractorName" defaultValue={initial.contractorName ?? ""} placeholder="Name or company" /></div>
              <div><label htmlFor="contractorPhone">Contractor&apos;s phone</label><input id="contractorPhone" name="contractorPhone" inputMode="tel" defaultValue={initial.contractorPhone ?? ""} placeholder="0803 000 0000" /></div>
              <div><label htmlFor="buildStart">Work started (or will start)</label><input id="buildStart" name="buildStart" type="date" defaultValue={initial.buildStart ?? ""} /></div>
              <div><label htmlFor="buildTargetEnd">Expected completion</label><input id="buildTargetEnd" name="buildTargetEnd" type="date" defaultValue={initial.buildTargetEnd ?? ""} /></div>
            </div>
          )}
        </fieldset>
        <div className="card">
          <div className="grid2">
            <div><label htmlFor="name">Plot name</label><input id="name" name="name" required defaultValue={initial.name} placeholder="e.g. Ibeju-Lekki plot 2" /></div>
            <div><label htmlFor="location">State and area</label><input id="location" name="location" defaultValue={initial.location ?? ""} placeholder="Lagos, Ibeju-Lekki" /></div>
            <div><label htmlFor="titleType">Title document</label>
              <select id="titleType" name="titleType" defaultValue={initial.titleType ?? TITLE_TYPES[0]}>{TITLE_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
            <div><label htmlFor="titleNo">Title / registration no.</label><input id="titleNo" name="titleNo" defaultValue={initial.titleNo ?? ""} /></div>
            <div><label htmlFor="surveyNo">Survey plan no.</label><input id="surveyNo" name="surveyNo" defaultValue={initial.surveyNo ?? ""} placeholder="e.g. LS/D/LA 1234" /></div>
            {staff && (
              <div><label htmlFor="checkEveryDays">Check every</label>
                <select id="checkEveryDays" name="checkEveryDays" defaultValue={String(initial.checkEveryDays ?? 30)}>
                  <option value="7">Week</option><option value="14">2 weeks</option><option value="30">Month</option><option value="90">3 months</option>
                </select></div>
            )}
            {staff && !initial.id && (
              <div><label htmlFor="ownerEmail">Client&apos;s account email</label><input id="ownerEmail" name="ownerEmail" type="email" placeholder="Leave empty to keep it under your account" /></div>
            )}
          </div>
          <label htmlFor="notes">Notes</label>
          <input id="notes" name="notes" defaultValue={initial.notes ?? ""} placeholder="Anything known about the land, neighbours, disputes" />
        </div>

        <div className="card">
          <div className="tabs" role="tablist" style={{ marginTop: 0 }}>
            {([["survey", "Survey plan coordinates"], ["draw", "Draw on the map"], ["pin", "Drop a pin"]] as const).map(([k, l]) => (
              <a key={k} href="#" role="tab" aria-selected={mode === k} className={mode === k ? "on" : ""} onClick={(e) => { e.preventDefault(); setMode(k); setCoordMsg(null); }}>{l}</a>
            ))}
          </div>
          {mode === "survey" ? (
            <>
              <label htmlFor="crs">Coordinate system on the plan</label>
              <select id="crs" value={crs} onChange={(e) => setCrs(e.target.value)}>{Object.entries(CRS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
              <div className="grid2">
                <div><label htmlFor="order">Column order</label>
                  <select id="order" value={order} onChange={(e) => setOrder(e.target.value as "auto")}><option value="auto">Detect automatically</option><option value="en">Easting, Northing</option><option value="ne">Northing, Easting</option></select></div>
                <div><label htmlFor="unit">Units</label>
                  <select id="unit" value={unit} onChange={(e) => setUnit(e.target.value as "m")}><option value="m">Metres</option><option value="ft">Feet (older plans)</option></select></div>
              </div>
              <label htmlFor="coords">Beacon coordinates, one beacon per line</label>
              <textarea id="coords" className="mono" value={coords} onChange={(e) => setCoords(e.target.value)}
                placeholder={"SC/LA 1234   111582.17   268487.34\nSC/LA 1235   111612.40   268489.02\nSC/LA 1236   111610.88   268464.10\nSC/LA 1237   111580.65   268462.44"} />
              <p className="tiny muted">Copy the beacon table from the survey plan. Beacon numbers are ignored; the last two numbers on each line are used. The coordinate system is printed in the plan&apos;s notes.</p>
              <button type="button" className="btn sm" onClick={preview}>Show on map</button>
            </>
          ) : (
            <p className="small muted">{mode === "draw" ? "Zoom in on the plot, then click each corner in order." : "Zoom in and click the middle of the plot."} You can jump to a place with coordinates or a Google Maps link.</p>
          )}
          {coordMsg && <p className={coordMsg.bad ? "err" : "okmsg"} role="status">{coordMsg.text}</p>}
        </div>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="row">
          <button className="btn pri" disabled={pending}>{pending ? "Saving…" : initial.id ? "Save changes" : "Add plot"}</button>
          <a className="btn ghost" href={initial.id ? `${returnTo}/${initial.id}` : returnTo}>Cancel</a>
        </div>
      </div>

      <div>
        <div className="mapbox tall">
          <div ref={el} style={{ position: "absolute", inset: 0 }} />
          <div className="mapbar">
            <input value={goto} onChange={(e) => setGoto(e.target.value)} placeholder="Go to: 6.47, 3.62 or a Maps link" aria-label="Go to coordinates" />
            <button type="button" className="btn sm" onClick={() => { const ll = parseLatLng(goto); const r = mapRef.current; if (ll && r) r.map.setView(ll, 18); else setCoordMsg({ bad: true, text: "Paste latitude, longitude or a Google Maps link with coordinates." }); }}>Go</button>
            {mode !== "survey" && <>
              <button type="button" className="btn sm" onClick={() => setPts((p) => p.slice(0, -1))}>Undo</button>
              <button type="button" className="btn sm ghost" onClick={() => setPts([])}>Clear</button>
            </>}
          </div>
        </div>
        <p className="small muted">{pts.length ? areaText(areaM2(pts)) : "No location yet."} Boundaries are approximate; only a registered surveyor can confirm them.</p>
      </div>
    </form>
  );
}
