"use client";
import "leaflet/dist/leaflet.css";
import type * as Leaflet from "leaflet";
import { LIVE_TILES, LABEL_TILES, ATTRIBUTION, releaseTiles } from "@/lib/imagery";

export type L = typeof Leaflet;
let promise: Promise<L> | null = null;

/** Leaflet touches `window`, so it is loaded only in the browser. */
export function loadLeaflet(): Promise<L> {
  promise ??= import("leaflet").then((m) => (m.default ?? m) as unknown as L);
  return promise;
}

export const STATUS_COLOR: Record<string, string> = { clear: "#2fbf71", watch: "#f2b705", alert: "#ff4d3d", none: "#ffffff" };

export function baseLayer(L: L, release?: number | null) {
  return L.tileLayer(release ? releaseTiles(release) : LIVE_TILES, { maxNativeZoom: 19, maxZoom: 21, attribution: ATTRIBUTION });
}

export function labelLayer(L: L) {
  return L.tileLayer(LABEL_TILES, { maxNativeZoom: 19, maxZoom: 21, opacity: 0.85 });
}

export function shape(L: L, pts: [number, number][], color: string, opts: { fill?: boolean; weight?: number } = {}) {
  return pts.length >= 3
    ? L.polygon(pts, { color, weight: opts.weight ?? 2, fill: opts.fill ?? true, fillOpacity: 0.08 })
    : L.circleMarker(pts[0], { radius: 9, color, weight: 3, fill: opts.fill ?? true, fillOpacity: 0.3 });
}

export function fitTo(map: Leaflet.Map, L: L, pts: [number, number][], pad = 1.2) {
  if (!pts.length) return;
  if (pts.length >= 3) map.fitBounds(L.latLngBounds(pts).pad(pad), { maxZoom: 19 });
  else map.setView(pts[0], 18);
}
