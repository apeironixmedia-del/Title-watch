"use client";
import { useActionState } from "react";
import { submitLead, type LeadState } from "@/actions/leads";

export function LeadForm() {
  const [state, action, pending] = useActionState<LeadState, FormData>(submitLead, { ok: false });
  if (state.ok) {
    return (
      <div className="card" role="status">
        <h3 style={{ fontSize: 24 }}>Thank you. We&apos;ll be in touch within one working day.</h3>
        <p className="muted">Keep your survey plan close: the beacon coordinates on it are all we need to map your land.</p>
      </div>
    );
  }
  return (
    <form action={action} className="card" noValidate>
      <div className="grid2">
        <div><label htmlFor="l-name">Your name</label><input id="l-name" name="name" required autoComplete="name" /></div>
        <div><label htmlFor="l-phone">Phone or WhatsApp</label><input id="l-phone" name="phone" required inputMode="tel" autoComplete="tel" placeholder="0803 000 0000" /></div>
        <div><label htmlFor="l-email">Email (optional)</label><input id="l-email" name="email" type="email" autoComplete="email" /></div>
        <div><label htmlFor="l-plots">Number of plots</label><input id="l-plots" name="plots" type="number" min={1} defaultValue={1} /></div>
      </div>
      <label htmlFor="l-loc">Where is the land?</label>
      <input id="l-loc" name="location" placeholder="e.g. Ibeju-Lekki, Lagos; Lugbe, Abuja" />
      <label htmlFor="l-msg">Anything we should know? (optional)</label>
      <textarea id="l-msg" name="message" rows={3} style={{ minHeight: 80 }} />
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: -9999 }} />
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn pri" disabled={pending}>{pending ? "Sending…" : "Request my free check"}</button>
        <span className="tiny muted">We only use your details to contact you about your land.</span>
      </div>
    </form>
  );
}
