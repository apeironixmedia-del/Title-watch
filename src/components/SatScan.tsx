import type { Plot, SatObs } from "@/lib/db/schema";
import { S2_ATTRIBUTION } from "@/lib/sentinel";
import { fmt } from "./Shell";
import { SatActions } from "./SatActions";

const pct = (n: number) => `${Math.round(n * 100)}%`;
const f2 = (n: number | null) => (n == null ? "–" : n.toFixed(2));

/** Operator view of the automatic Sentinel-2 scan: status, open flag and recent readings. */
export function SatScanCard({ plot: p, obs }: { plot: Plot; obs: SatObs[] }) {
  const lat = p.centerLat, lng = p.centerLng;
  const browser = lat != null && lng != null
    ? `https://browser.dataspace.copernicus.eu/?zoom=16&lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&datasetId=S2_L2A_CDAS`
    : null;
  return (
    <div className="card sat">
      <h3 style={{ fontSize: 19 }}>Automatic scan</h3>
      <p className="tiny muted" style={{ margin: "4px 0 10px" }}>Free Sentinel-2 images (10 m pixels), about every 5 days. Flags large changes for you to check on the sharp imagery.</p>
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
        {p.satError && <><dt>Last error</dt><dd className="err">{p.satError}</dd></>}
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
      <SatActions plotId={p.id} flagged={Boolean(p.satFlag)} browser={browser} />
      <p className="tiny muted" style={{ margin: "8px 0 0" }}>{S2_ATTRIBUTION}.</p>
    </div>
  );
}

/** One line for owners: we never show raw flags to them, a person reviews first. */
export function SatScanNote({ plot: p }: { plot: Plot }) {
  if (!p.satLastScanAt) {
    return <p className="tiny muted" style={{ margin: "10px 0 0" }}>Automatic scanning with free Sentinel-2 images starts within a day of adding the plot.</p>;
  }
  return (
    <p className="tiny muted" style={{ margin: "10px 0 0" }}>
      Also scanned automatically about every 5 days with free Sentinel-2 images (10 m detail): last scan {fmt(p.satLastScanAt)}
      {p.satLastClearOn ? `, newest cloud-free image ${fmt(p.satLastClearOn)}` : ""}. Big changes go to our team to check on sharper imagery.
    </p>
  );
}
