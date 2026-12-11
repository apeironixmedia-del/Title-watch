import Link from "next/link";
import { SiteHeader } from "./SiteHeader";

export function Shell({ links, children }: { links: { href: string; label: string; section?: string }[]; children: React.ReactNode }) {
  return (
    <>
      <SiteHeader marketing={false} />
      <div className="shell">
        <nav className="side" aria-label="Sections">
          {links.map((l) => (
            <span key={l.href} style={{ display: "contents" }}>
              {l.section && <div className="label">{l.section}</div>}
              <Link href={l.href}>{l.label}</Link>
            </span>
          ))}
        </nav>
        <main className="main">{children}</main>
      </div>
    </>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <p className="muted" role="status">{label}</p>;
}

export const LEVEL: Record<string, string> = { clear: "Clear", watch: "Watch", alert: "Alert", none: "Not checked yet" };
export const VERDICT: Record<string, string> = {
  clear: "No change seen on your land", watch: "Something to keep an eye on", alert: "Possible activity on your land", none: "Waiting for the first check",
};

export function fmt(d: string | Date | null | undefined) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d.length === 10 ? d + "T12:00:00" : d) : d;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
