"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { createReferral, setReferralStatus, deleteCheck, setCheckFrequency } from "@/actions/ops";
import { setLeadStatus } from "@/actions/leads";
import { setUserRole } from "@/actions/ops";
import { deletePlot } from "@/actions/plots";

export function SignOut() {
  return (
    <button className="btn" type="button" onClick={async () => { await authClient.signOut(); window.location.href = "/"; }}>
      Log out
    </button>
  );
}

const KINDS = ["Title search at the Land Registry", "Legal opinion before purchase", "Charting at the Surveyor-General", "Boundary re-establishment / site survey", "Site visit"];

export function RequestHelp({ plotId }: { plotId: string }) {
  const [kind, setKind] = useState(KINDS[0]);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  if (state === "done") return <p className="okmsg" role="status">Request sent. We&apos;ll contact you to arrange it.</p>;
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      setState("busy");
      const r = await createReferral(plotId, kind, note).catch(() => ({ ok: false }));
      setState(r.ok ? "done" : "error");
    }}>
      <label htmlFor="rk">What do you need?</label>
      <select id="rk" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
      <label htmlFor="rn">Note (optional)</label>
      <input id="rn" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I plan to sell next year" />
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" disabled={state === "busy"}>Send request</button>
        {state === "error" && <span className="err">Could not send. Try again.</span>}
      </div>
    </form>
  );
}

export function StatusSelect({ id, value, options, kind }: { id: string; value: string; options: string[]; kind: "referral" | "lead" | "role" }) {
  const [v, setV] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  return (
    <span>
      <select aria-label="Status" value={v} style={{ width: "auto", padding: "6px 8px" }} onChange={async (e) => {
        const next = e.target.value;
        const prev = v;
        setV(next); setErr(null);
        const r = kind === "referral" ? await setReferralStatus(id, next) : kind === "lead" ? (await setLeadStatus(id, next), { ok: true }) : await setUserRole(id, next);
        if (r && "ok" in r && !r.ok) { setV(prev); setErr(("error" in r && r.error) || "Not saved"); }
      }}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
      {err && <span className="err tiny"> {err}</span>}
    </span>
  );
}

export function DeleteCheckButton({ id }: { id: string }) {
  return (
    <button type="button" className="btn sm ghost danger" onClick={async () => {
      if (!window.confirm("Remove this check? The plot status will follow the previous check.")) return;
      await deleteCheck(id);
      window.location.reload();
    }}>Remove</button>
  );
}

export function FrequencySelect({ plotId, value }: { plotId: string; value: number }) {
  const [v, setV] = useState(String(value));
  return (
    <select aria-label="Check frequency" value={v} style={{ width: "auto", padding: "6px 8px" }} onChange={async (e) => { setV(e.target.value); await setCheckFrequency(plotId, Number(e.target.value)); }}>
      <option value="7">Every week</option><option value="14">Every 2 weeks</option><option value="30">Every month</option><option value="90">Every 3 months</option>
    </select>
  );
}

export function DeletePlotButton({ id, name }: { id: string; name: string }) {
  return (
    <button type="button" className="btn danger" onClick={async () => {
      if (!window.confirm(`Delete ${name} with all its checks, images and documents? This cannot be undone.`)) return;
      const r = await deletePlot(id);
      if (r.ok) window.location.href = "/ops"; else window.alert(r.error);
    }}>Delete plot</button>
  );
}

export function PrintButton() {
  return <button type="button" className="btn" onClick={() => window.print()}>Print / save as PDF</button>;
}
