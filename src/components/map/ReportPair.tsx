"use client";
import { MapView } from "./MapView";

/** Before/after maps for the printable report. */
export function ReportPair({ id, name, boundary, before, after, beforeLabel, afterLabel }: {
  id: string; name: string; boundary: [number, number][]; before: number; after: number; beforeLabel: string; afterLabel: string;
}) {
  const plot = [{ id, name, boundary, status: "alert" }];
  return (
    <div className="pair">
      <div><MapView plots={plot} release={before} interactive={false} className="" /><p className="tiny muted">Before: {beforeLabel}</p></div>
      <div><MapView plots={plot} release={after} interactive={false} className="" /><p className="tiny muted">After: {afterLabel}</p></div>
    </div>
  );
}
