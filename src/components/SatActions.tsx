"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dismissSatFlag, scanSatNow } from "@/actions/ops";

export function SatActions({ plotId, flagged, browser }: { plotId: string; flagged: boolean; browser: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string; summary?: string }>, busy: string) => {
    setMsg({ text: busy });
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { text: r.summary ?? "Done." } : { text: r.error ?? "Something went wrong.", bad: true });
      router.refresh();
    });
  };
  return (
    <>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn sm" disabled={pending} onClick={() => run(() => scanSatNow(plotId), "Reading new images… this can take a minute the first time.")}>Scan now</button>
        {flagged && <button type="button" className="btn sm ghost" disabled={pending} onClick={() => run(() => dismissSatFlag(plotId), "Dismissing…")}>Dismiss flag</button>}
        {browser && <a className="small" href={browser} target="_blank" rel="noreferrer">Open in Copernicus Browser</a>}
      </div>
      {msg && <p className={msg.bad ? "small err" : "small muted"} role="status" style={{ margin: "8px 0 0" }}>{msg.text}</p>}
    </>
  );
}
