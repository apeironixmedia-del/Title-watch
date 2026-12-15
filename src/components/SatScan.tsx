import type { Plot, RadarObs, SatObs } from "@/lib/db/schema";
import { S1_ATTRIBUTION } from "@/lib/sentinel1";
import { trackName } from "@/lib/radarChange";
import { fmt } from "./Shell";
import { SatActions } from "./SatActions";

const pct = (n: number) => `${Math.round(n * 100)}%`;
const f2 = (n: number | null) => (n == null ? "–" : n.toFixed(2));
const f1 = (n: number | null) => (n == null ? "–" : n.toFixed(1));

/** Operator view of the automatic scans (Sentinel-2 optical, Sentinel-1 radar): status, open flag and recent readings. */
export function SatScanCard({ plot: p, obs, radar = [] }: { plot: Plot; obs: SatObs[]; radar?: RadarObs[] }) {
  const lat = p.centerLat, lng = p.centerLng;
  const browser = lat != null && lng != null
    ? `https://browser.dataspace.copernicus.eu/?zoom=16&lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&datasetId=S2_L2A_CDAS`
    : null;
  return (
    <div className="card sat">
      <h3 style={{ fontSize: 19 }}>Automatic scan</h3>
      <p className="tiny muted" style={{ margin: "4px 0 10px" }}>Free Sentinel-2 images (10 m pixels, about every 5 days, blocked by cloud) and Sentinel-1 radar (sees through cloud, every few days, grainier). Flags large changes for you to check on the sharp imagery.</p>
      {p.satFlag && (
        <div className="satflag" role="alert">
          <b>{p.satFlag}</b>
          <p className="small" style={{ margin: "4px 0 0" }}>{p.satFlagDetail}</p>
          <p className="tiny muted" style={{ margin: "6px 0 0" }}>Raised {fmt(p.satFlagOn)}. Logging a check, or dismissing, makes this the new normal for future scans.</p>
        </div>
      )}
      <dl className="kv small" style={{ marginTop: 8 }}>
        <dt>Last scan</dt><dd>{p.satLastScanAt ? fmt(p.satLastScanAt) : "Not yet"}</dd>
        <dt>Clear image</dt><dd>{p.satLastClearOn ? `Newest ${fmt(p.satLastClearOn)}` : "None yet"}</dd>
        <dt>Radar image</dt><dd>{p.radarLastOn ? `Newest ${fmt(p.radarLastOn)}` : "None yet"}</dd>
        {p.satError && <><dt>Last error</dt><dd className="err">{p.satError}</dd></>}
        {p.radarError && <><dt>Radar error</dt><dd className="err">{p.radarError}</dd></>}
      </dl>
      {obs.length > 0 && (
        <div className="scroll" style={{ marginTop: 10 }}>
          <table className="small sattable">
            <thead><tr><th>Image</th><th title="Vegetation index, plot / land around it">Vegetation</th><th title="Red reflectance: rises with sand or bare earth">Brightness</th><th>Water</th></tr></thead>
            <tbody>
              {obs.map((o) => (
                <tr key={o.id}>
                  <td>{fmt(o.observedOn)}</td>
                  <td>{f2(o.ndvi)} <span className="muted">/ {f2(o.ringNdvi)}</span></td>
                  <td>{f2(o.red)} <span className="muted">/ {f2(o.ringRed)}</span></td>
                  <td>{pct(o.water)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tiny muted" style={{ margin: "4px 0 0" }}>Plot / land around it. Vegetation: about 0.6+ is thick green, near 0 is bare ground or roofs.</p>
        </div>
      )}
      {radar.length > 0 && (
        <div className="scroll" style={{ marginTop: 10 }}>
          <table className="small sattable">
            <thead><tr><th>Radar</th><th title="Which pass: morning and evening passes see the plot from opposite sides">Track</th><th title="VV backscatter in dB, plot / land around it: rises sharply with walls and roofs">VV</th><th title="VH backscatter in dB, plot / land around it: mostly from vegetation">VH</th></tr></thead>
            <tbody>
              {radar.map((o) => (
                <tr key={o.id}>
                  <td>{fmt(o.observedOn)}</td>
                  <td>{trackName(o.pass, o.incidence)}</td>
                  <td>{f1(o.vv)} <span className="muted">/ {f1(o.ringVv)}</span></td>
                  <td>{f1(o.vh)} <span className="muted">/ {f1(o.ringVh)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tiny muted" style={{ margin: "4px 0 0" }}>Decibels, plot / land around it. Compare rows of the same track only. Around −6 VV is vegetation, −20 or lower is water, above 0 is dense buildings. Single readings jump by 1–2 dB.</p>
        </div>
      )}
      <SatActions plotId={p.id} flagged={Boolean(p.satFlag)} browser={browser} />
      <p className="tiny muted" style={{ margin: "8px 0 0" }}>{S1_ATTRIBUTION}.</p>
    </div>
  );
}

/** One line for owners: we never show raw flags to them, a person reviews first. */
export function SatScanNote({ plot: p }: { plot: Plot }) {
  if (!p.satLastScanAt) {
    return <p className="tiny muted" style={{ margin: "10px 0 0" }}>Automatic scanning with free Sentinel-2 images and Sentinel-1 radar starts within a day of adding the plot.</p>;
  }
  return (
    <p className="tiny muted" style={{ margin: "10px 0 0" }}>
      Also scanned automatically with free Sentinel-2 images (10 m detail, about every 5 days) and Sentinel-1 radar, which sees through cloud: last scan {fmt(p.satLastScanAt)}
      {p.satLastClearOn ? `, newest cloud-free image ${fmt(p.satLastClearOn)}` : ""}{p.radarLastOn ? `, newest radar image ${fmt(p.radarLastOn)}` : ""}. Big changes go to our team to check on sharper imagery.
    </p>
  );
}
