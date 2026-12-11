import { Suspense } from "react";
import { requireStaff } from "@/lib/session";
import { PlotForm } from "@/components/PlotForm";
import { Loading } from "@/components/Shell";

export const metadata = { title: "Add plot" };

export default function Page() {
  return (
    <>
      <h1>Add a plot</h1>
      <p className="muted">Assign it to a client by their account email, or keep it under your account while you set it up.</p>
      <Suspense fallback={<Loading />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  await requireStaff();
  return <PlotForm staff returnTo="/ops/plots" />;
}
