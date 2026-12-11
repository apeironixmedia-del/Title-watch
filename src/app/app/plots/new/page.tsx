import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { PlotForm } from "@/components/PlotForm";
import { Loading } from "@/components/Shell";

export const metadata = { title: "Add a plot" };

export default function Page() {
  return (
    <>
      <h1>Add a plot</h1>
      <p className="muted">The beacon coordinates on your survey plan give the most accurate boundary. No plan to hand? Drop a pin and send the plan later.</p>
      <Suspense fallback={<Loading />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  await requireUser();
  return <PlotForm returnTo="/app/plots" />;
}
