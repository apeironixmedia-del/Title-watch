import Link from "next/link";
import { Suspense } from "react";
import { brand } from "@/lib/brand";
import { getUser, isStaff } from "@/lib/session";
import { Mark } from "./Mark";

export function Logo() {
  const [a, b] = brand.shortName.match(/[A-Z][a-z]+/g) ?? [brand.shortName, ""];
  return (
    <Link href="/" className="logo" aria-label={`${brand.name} home`}>
      <Mark />{a}<span>{b}</span>
    </Link>
  );
}

async function AccountLinks() {
  const u = await getUser();
  if (!u) return <LoggedOut />;
  return <Link href={isStaff(u) ? "/ops" : "/app"} className="btn pri sm">{isStaff(u) ? "Operator console" : "My plots"}</Link>;
}

function LoggedOut() {
  return (
    <>
      <Link href="/login">Log in</Link>
      <Link href="/signup" className="btn pri sm">Get started</Link>
    </>
  );
}

export function SiteHeader({ marketing = true }: { marketing?: boolean }) {
  return (
    <header className="top">
      <div className="wrap">
        <Logo />
        <nav aria-label="Main">
          {marketing && (
            <>
              <Link className="mk" href="/#how">How it works</Link>
              <Link className="mk" href="/#building">Building</Link>
              <Link className="mk" href="/#pricing">Pricing</Link>
              <Link className="mk" href="/#faq">FAQ</Link>
            </>
          )}
          <Suspense fallback={marketing ? <LoggedOut /> : null}>
            <AccountLinks />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site">
      <div className="wrap">
        <div className="cols">
          <div>
            <Logo />
            <p>Satellite monitoring for land and property in Nigeria. An early warning service, not a legal opinion or an official survey.</p>
          </div>
          <div>
            <p><b>Product</b></p>
            <p><Link className="mk" href="/#how">How it works</Link><br /><Link className="mk" href="/#pricing">Pricing</Link><br /><Link href="/signup">Create account</Link></p>
          </div>
          <div>
            <p><b>Company</b></p>
            <p><Link href="/privacy">Privacy</Link><br /><Link href="/terms">Terms</Link>{brand.email ? <><br /><a href={`mailto:${brand.email}`}>{brand.email}</a></> : null}</p>
          </div>
        </div>
        <p className="tiny">Satellite imagery © Esri, Maxar, Earthstar Geographics and the GIS user community.</p>
      </div>
    </footer>
  );
}
