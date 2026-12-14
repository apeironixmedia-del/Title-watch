import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { PlotForm } from "@/components/PlotForm";
import { Loading } from "@/components/Shell";

export const metadata = { title: "Add a plot" };

export default function Page({ searchParams }: { searchParams: Promise<{ build?: string }> }) {
  return (
    <>
      <h1>Add a plot</h1>
      <p className="muted">The beacon coordinates on your survey plan give the most accurate boundary. No plan to hand? Drop a pin and send the plan later.</p>
      <Suspense fallback={<Loading />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: Promise<{ build?: string }> }) {
  await requireUser();
  const { build } = await searchParams;
  return <PlotForm returnTo="/app/plots" initial={build ? { purpose: "build" } : undefined} />;
}
