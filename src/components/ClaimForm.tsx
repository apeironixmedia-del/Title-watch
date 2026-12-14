"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { setContractorClaim } from "@/actions/plots";

const todayISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());

/** Lets the owner (or staff) record the stage the contractor says is done, and any payment requested. */
export function ClaimForm({ plotId, stages, current }: { plotId: string; stages: { key: string; label: string }[]; current: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState(current ?? stages[0]?.key ?? "");
  const [on, setOn] = useState(todayISO());
  const [amount, setAmount] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(clear = false) {
    setBusy(true); setMsg(null);
    const n = amount.replace(/[^\d]/g, "");
    const r = await setContractorClaim({ plotId, stage: clear ? "" : stage, claimedOn: on, amount: n ? Number(n) : null })
      .catch(() => ({ ok: false, error: "Could not save. Check your connection." }));
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.error ?? "Could not save" }); return; }
    setMsg({ ok: true, text: clear ? "Claim cleared." : "Saved. Our team has been told and will check it against the latest images." });
    setOpen(false);
    router.refresh();
  }

  if (!open) return (
    <div className="row">
      <button type="button" className="btn" onClick={() => setOpen(true)}>{current ? "Update contractor's claim" : "Record what your contractor says"}</button>
      {current && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => save(true)}>Clear claim</button>}
      {msg && <span className={msg.ok ? "okmsg" : "err"} role="status">{msg.text}</span>}
    </div>
  );
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label htmlFor="cstage">The contractor says this stage is done</label>
      <select id="cstage" value={stage} onChange={(e) => setStage(e.target.value)}>{stages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
      <div className="grid2">
        <div><label htmlFor="con">Date they said it</label><input id="con" type="date" value={on} max={todayISO()} onChange={(e) => setOn(e.target.value)} /></div>
        <div><label htmlFor="camt">Payment they are asking for (₦, optional)</label><input id="camt" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 4,500,000" /></div>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn pri" disabled={busy}>{busy ? "Saving…" : "Save and check it"}</button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {msg && !msg.ok && <p className="err" role="alert">{msg.text}</p>}
    </form>
  );
}
