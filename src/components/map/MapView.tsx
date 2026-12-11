"use client";
import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import { loadLeaflet, baseLayer, labelLayer, shape, fitTo, STATUS_COLOR } from "./leaflet";

export type MapPlot = { id: string; name: string; boundary: [number, number][]; status: string };

/** Read-only satellite map of one or more plots. */
export function MapView({
  plots, release = null, interactive = true, labels = true, className = "mapbox", href,
}: {
  plots: MapPlot[];
  release?: number | null;
  interactive?: boolean;
  labels?: boolean;
  className?: string;
  /** When set, clicking a plot opens `${href}/${id}`. */
  href?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(plots.map((p) => [p.id, p.boundary, p.status])) + release;

  useEffect(() => {
    let map: Leaflet.Map | undefined;
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !el.current) return;
      map = L.map(el.current, {
        zoomControl: interactive, attributionControl: interactive, dragging: interactive,
        scrollWheelZoom: false, doubleClickZoom: interactive, touchZoom: interactive, keyboard: interactive,
      }).setView([6.5, 3.6], 10);
      baseLayer(L, release).addTo(map);
      if (labels && !release) labelLayer(L).addTo(map);
      const all: [number, number][] = [];
      for (const p of plots) {
        if (!p.boundary?.length) continue;
        all.push(...p.boundary);
        const s = shape(L, p.boundary, STATUS_COLOR[p.status] ?? "#fff").addTo(map);
        if (interactive) s.bindTooltip(p.name);
        if (href) s.on("click", () => { window.location.href = `${href}/${p.id}`; });
      }
      if (plots.length === 1) fitTo(map, L, all);
      else if (all.length) map.fitBounds(L.latLngBounds(all).pad(0.25), { maxZoom: 17 });
    });
    return () => { cancelled = true; map?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, interactive, labels, href]);

  return <div ref={el} className={className} role="img" aria-label={`Satellite map of ${plots.map((p) => p.name).join(", ")}`} />;
}
