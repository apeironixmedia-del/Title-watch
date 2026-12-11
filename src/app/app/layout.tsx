import { Shell } from "@/components/Shell";

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <Shell links={[
      { href: "/app", label: "My plots" },
      { href: "/app/plots/new", label: "Add a plot" },
      { href: "/app/account", label: "Account" },
    ]}>
      {children}
    </Shell>
  );
}
