import { Suspense } from "react";
import { requireUser, isStaff } from "@/lib/session";
import { getPlotFor } from "@/lib/data";
import { PlotForm } from "@/components/PlotForm";
import { Loading } from "@/components/Shell";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <h1>Edit plot</h1>
      <Suspense fallback={<Loading />}>
        <Edit params={params} />
      </Suspense>
    </>
  );
}

async function Edit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUser();
  const p = await getPlotFor(u, id);
  return <PlotForm initial={p} staff={isStaff(u)} returnTo="/app/plots" />;
}
