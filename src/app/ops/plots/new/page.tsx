import { Suspense } from "react";
import { requireStaff } from "@/lib/session";
import { PlotForm } from "@/components/PlotForm";
import { Loading } from "@/components/Shell";

export const metadata = { title: "Add plot" };

export default function Page({ searchParams }: { searchParams: Promise<{ build?: string }> }) {
  return (
    <>
      <h1>Add a plot</h1>
      <p className="muted">Assign it to a client by their account email, or keep it under your account while you set it up.</p>
      <Suspense fallback={<Loading />}>
        <Form searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Form({ searchParams }: { searchParams: Promise<{ build?: string }> }) {
  await requireStaff();
  const { build } = await searchParams;
  return <PlotForm staff returnTo="/ops/plots" initial={build ? { purpose: "build" } : undefined} />;
}
