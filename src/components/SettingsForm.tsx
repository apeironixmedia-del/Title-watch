"use client";
import { useActionState } from "react";
import { saveSettings } from "@/actions/ops";

export function SettingsForm({ values }: { values: Record<string, string> }) {
  const [state, action, pending] = useActionState(saveSettings, { ok: false });
  return (
    <form action={action} className="card" style={{ maxWidth: 720 }}>
      <h3 style={{ fontSize: 19 }}>Partners</h3>
      <p className="small muted">Requests for title searches go to the lawyer; charting and boundary work go to the surveyor.</p>
      <div className="grid2">
        <div><label htmlFor="lawyerName">Partner lawyer or firm</label><input id="lawyerName" name="lawyerName" defaultValue={values.lawyerName} /></div>
        <div><label htmlFor="lawyerPhone">Lawyer WhatsApp</label><input id="lawyerPhone" name="lawyerPhone" inputMode="tel" defaultValue={values.lawyerPhone} /></div>
        <div><label htmlFor="surveyorName">Partner surveyor (SURCON)</label><input id="surveyorName" name="surveyorName" defaultValue={values.surveyorName} /></div>
        <div><label htmlFor="surveyorPhone">Surveyor WhatsApp</label><input id="surveyorPhone" name="surveyorPhone" inputMode="tel" defaultValue={values.surveyorPhone} /></div>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn pri" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        {state.ok && !pending && <span className="okmsg">Saved</span>}
      </div>
    </form>
  );
}
