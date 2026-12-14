/**
 * Construction stages for "build" plots and the rules that compare what a contractor
 * claims with what the satellite images (or site photos) show. Pure functions, safe on
 * client and server.
 */

export type Stage = {
  key: string;
  label: string;
  /** Can this stage normally be confirmed from above on satellite imagery? */
  fromSpace: boolean;
};

const ORD = ["Ground", "First", "Second", "Third", "Fourth", "Fifth"];

/** Typical Nigerian block-and-concrete build, from bare land to completion. */
export function stagesFor(storeys: number): Stage[] {
  const n = Math.min(Math.max(Math.round(storeys) || 1, 1), 6);
  const list: Stage[] = [
    { key: "clearing", label: "Site cleared or sand-filled", fromSpace: true },
    { key: "setting_out", label: "Setting out (pegs and profile boards)", fromSpace: false },
    { key: "foundation", label: "Foundation trenches and footings", fromSpace: true },
    { key: "dpc", label: "Damp-proof course and ground-floor slab", fromSpace: true },
    { key: "walls_0", label: n > 1 ? "Ground-floor blockwork" : "Blockwork to roof level", fromSpace: true },
  ];
  for (let i = 1; i < n; i++) {
    list.push({ key: `deck_${i}`, label: `Decking: ${ORD[i].toLowerCase()}-floor slab`, fromSpace: true });
    list.push({ key: `walls_${i}`, label: `${ORD[i]}-floor blockwork`, fromSpace: true });
  }
  list.push(
    { key: "roof", label: "Roofing", fromSpace: true },
    { key: "finishing", label: "Plastering, windows and finishes", fromSpace: false },
    { key: "complete", label: "Completed, with fence and external works", fromSpace: true },
  );
  return list;
}

export const STOREY_OPTIONS: [number, string][] = [
  [1, "Bungalow (ground floor only)"],
  [2, "Duplex or 1 upper floor"],
  [3, "2 upper floors"],
  [4, "3 upper floors"],
  [5, "4 upper floors"],
  [6, "5 upper floors"],
];

export const stageIndex = (stages: Stage[], key: string | null | undefined) =>
  key ? stages.findIndex((s) => s.key === key) : -1;

export const stageLabel = (stages: Stage[], key: string | null | undefined) =>
  stages.find((s) => s.key === key)?.label ?? (key ? "Unknown stage" : "Not started");

/** Share of stages reached, 0–100. */
export function progressPct(stages: Stage[], key: string | null | undefined) {
  const i = stageIndex(stages, key);
  return i < 0 ? 0 : Math.round(((i + 1) / stages.length) * 100);
}

type StageCheck = { checkedOn: string; stage: string | null; afterImageDate?: string | null };

/**
 * Walks owner-visible checks (any order) and returns the furthest stage seen, when it
 * was first seen, and when progress was last recorded. A later check that reports an
 * earlier stage (e.g. a cloudy image) never moves progress backwards.
 */
export function progressFrom(stages: Stage[], checks: StageCheck[]) {
  const asc = [...checks].filter((c) => c.stage).sort((a, b) => a.checkedOn.localeCompare(b.checkedOn));
  let best = -1;
  let reachedOn: string | null = null;
  const history: { key: string; label: string; firstSeen: string }[] = [];
  for (const c of asc) {
    const i = stageIndex(stages, c.stage);
    if (i > best) {
      best = i;
      reachedOn = c.afterImageDate || c.checkedOn;
      history.push({ key: stages[i].key, label: stages[i].label, firstSeen: reachedOn });
    }
  }
  const current = best >= 0 ? stages[best] : null;
  const lastCheck = asc.at(-1) ?? null;
  return { current, currentIndex: best, reachedOn, history, lastImageDate: lastCheck?.afterImageDate ?? null };
}

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** True when no new stage has been seen for longer than the plot's stall window. */
export function isStalled(p: { stallMonths: number; buildStart?: string | null }, prog: { reachedOn: string | null; current: Stage | null }, today: string) {
  if (prog.current?.key === "complete") return false;
  const since = prog.reachedOn ?? p.buildStart ?? null;
  if (!since) return false;
  return days(since, today) > p.stallMonths * 30;
}

const dayText = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export type ClaimVerdict = { tone: "ok" | "behind" | "pending" | "none"; title: string; text: string };

/** Compares the contractor's claimed stage with the furthest stage our checks have confirmed. */
export function claimVerdict(
  stages: Stage[],
  claimedKey: string | null | undefined,
  claimedOn: string | null | undefined,
  prog: { current: Stage | null; currentIndex: number; lastImageDate: string | null },
): ClaimVerdict {
  const ci = stageIndex(stages, claimedKey);
  if (ci < 0) return { tone: "none", title: "No contractor claim recorded", text: "When your contractor says a stage is done, or asks for the next payment, record it here and we'll check it against the images." };
  const claimed = stages[ci];
  if (prog.currentIndex >= ci) {
    return { tone: "ok", title: "The images support the claim", text: `Our latest check shows ${prog.current!.label.toLowerCase()}, which is at or beyond "${claimed.label}".` };
  }
  if (!claimed.fromSpace) {
    return { tone: "pending", title: "Can't be confirmed from space", text: `"${claimed.label}" isn't visible on satellite images. Ask for dated site photos, or request a site visit before you pay.` };
  }
  if (claimedOn && (!prog.lastImageDate || prog.lastImageDate < claimedOn)) {
    return { tone: "pending", title: "Waiting for a newer image", text: `The newest satellite image we have${prog.lastImageDate ? ` (taken ${dayText(prog.lastImageDate)})` : ""} is older than the claim${prog.current ? `, and it shows ${prog.current.label.toLowerCase()}` : ""}. We'll confirm when a newer image comes in. If payment is due now, ask for dated site photos or request a site visit.` };
  }
  return {
    tone: "behind",
    title: "Not visible yet",
    text: `The contractor says "${claimed.label}", but our latest images show ${prog.current ? prog.current.label.toLowerCase() : "no building work"}. Ask for dated site photos or request a site visit before releasing payment.`,
  };
}

/** Finding choices for checks on build plots, with the status each implies. */
export const BUILD_FINDINGS: [string, "clear" | "watch" | "alert"][] = [
  ["Progress since the last image", "clear"],
  ["No visible progress since the last image", "watch"],
  ["Work appears to have stopped", "alert"],
  ["Building or materials outside the boundary", "alert"],
  ["Image unclear (cloud, old image)", "watch"],
  ["Other", "watch"],
];

export const BUILD_VERDICT: Record<string, string> = {
  clear: "Work is progressing",
  watch: "Progress to keep an eye on",
  alert: "Your building project needs attention",
  none: "Waiting for the first progress check",
};
