"use client";
import { useState } from "react";
import { upload } from "@vercel/blob/client";
import { recordDocument, deleteDocument } from "@/actions/docs";

type Doc = { id: string; kind: string; fileName: string; size: number | null; createdAt: string };
const KINDS = ["Certificate of Occupancy", "Governor's Consent", "Deed of Assignment", "Survey plan", "Receipt", "Photo", "Site photo", "Other"] as const;
const todayISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());

const kb = (n: number | null) => (n == null ? "" : n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.ceil(n / 1e3) + " KB");

export function DocumentVault({ plotId, docs, enabled, build = false }: { plotId: string; docs: Doc[]; enabled: boolean; build?: boolean }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]>(build ? "Site photo" : "Survey plan");
  const [takenOn, setTakenOn] = useState(todayISO());
  const [caption, setCaption] = useState("");
  const photo = kind === "Site photo";
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > 25 * 1024 * 1024) { setError("Files must be 25 MB or smaller."); return; }
    setBusy(`Uploading ${file.name}… 0%`);
    try {
      const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80);
      const blob = await upload(`docs/${plotId}/${safe}`, file, {
        access: "private",
        handleUploadUrl: "/api/documents/upload",
        onUploadProgress: (p) => setBusy(`Uploading ${file.name}… ${Math.round(p.percentage)}%`),
      });
      const r = await recordDocument({ plotId, kind, fileName: file.name, pathname: blob.pathname, url: blob.url, size: file.size, contentType: file.type || undefined, ...(photo ? { takenOn, caption } : {}) });
      if (!r.ok) setError(r.error ?? "Could not save the document");
      else window.location.reload();
    } catch (e) {
      setError((e as Error).message || "Upload failed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      {docs.length ? (
        <div className="scroll">
          <table>
            <thead><tr><th>Document</th><th>Type</th><th>Added</th><th /></tr></thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td><a href={`/api/documents/${d.id}`} target="_blank" rel="noopener">{d.fileName}</a> <span className="tiny muted">{kb(d.size)}</span></td>
                  <td>{d.kind}</td>
                  <td className="small">{new Date(d.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                  <td><button className="btn sm ghost danger" type="button" onClick={async () => {
                    if (!window.confirm(`Delete ${d.fileName}? This cannot be undone.`)) return;
                    const r = await deleteDocument(d.id);
                    if (r.ok) window.location.reload(); else setError(r.error ?? "Could not delete");
                  }}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="muted">No documents yet. Keep a copy of your title, survey plan and receipts here, safe and private.</p>}

      {enabled ? (
        <div className="row" style={{ marginTop: 14, alignItems: "end" }}>
          <div style={{ flex: "1 1 200px" }}>
            <label htmlFor="dockind">Document type</label>
            <select id="dockind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
          </div>
          {photo && <>
            <div style={{ flex: "0 1 170px" }}><label htmlFor="takenon">Photo taken on</label><input id="takenon" type="date" value={takenOn} max={todayISO()} onChange={(e) => setTakenOn(e.target.value)} /></div>
            <div style={{ flex: "1 1 220px" }}><label htmlFor="caption">What it shows</label><input id="caption" value={caption} maxLength={300} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. First-floor decking being cast" /></div>
          </>}
          <label className="btn pri" style={{ margin: 0, color: "var(--acc-ink)" }}>
            {busy ? "Uploading…" : "Upload file"}
            <input type="file" accept={photo ? "image/jpeg,image/png,image/webp,image/heic" : "application/pdf,image/jpeg,image/png,image/webp,image/heic"} hidden disabled={!!busy} onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
        </div>
      ) : <p className="note">Document uploads switch on once private storage is connected.</p>}
      {busy && <p className="small muted" role="status">{busy}</p>}
      {error && <p className="err" role="alert">{error}</p>}
      <p className="tiny muted">PDF or photos, up to 25 MB. Only you and our monitoring team can open these files.{build ? " Site photos appear on the building timeline under the date they were taken." : ""}</p>
    </div>
  );
}
