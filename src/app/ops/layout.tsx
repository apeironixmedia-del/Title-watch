import { Shell } from "@/components/Shell";

export default function OpsLayout({ children }: { children: React.ReactNode }) {
  return (
    <Shell links={[
      { href: "/ops", label: "Dashboard", section: "Monitoring" },
      { href: "/ops/plots/new", label: "Add plot" },
      { href: "/ops/leads", label: "Leads", section: "Clients" },
      { href: "/ops/clients", label: "Clients and team" },
      { href: "/ops/settings", label: "Settings", section: "Setup" },
    ]}>
      {children}
    </Shell>
  );
}
