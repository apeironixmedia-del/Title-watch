import { Suspense } from "react";
import { requireStaff } from "@/lib/session";
import { getSettings } from "@/lib/data";
import { SettingsForm } from "@/components/SettingsForm";
import { Loading } from "@/components/Shell";
import { emailEnabled } from "@/lib/email";

export const metadata = { title: "Settings" };

export default function Page() {
  return (
    <>
      <h1>Settings</h1>
      <Suspense fallback={<Loading />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  await requireStaff();
  const values = await getSettings();
  const services = [
    ["Database", true, "Connected"],
    ["Email (Resend)", emailEnabled, emailEnabled ? "Reports and alerts are emailed" : "Add RESEND_API_KEY and EMAIL_FROM to send emails"],
    ["Document storage (Vercel Blob)", Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL), "Private store for owners' documents"],
    ["Payments (Paystack)", Boolean(process.env.PAYSTACK_SECRET_KEY), process.env.PAYSTACK_SECRET_KEY ? "Connected" : "Coming next: add your Paystack keys"],
  ] as const;
  return (
    <div className="stack" style={{ marginTop: 18 }}>
      <SettingsForm values={values} />
      <div className="card" style={{ maxWidth: 720 }}>
        <h3 style={{ fontSize: 19, marginBottom: 8 }}>Services</h3>
        <table><tbody>
          {services.map(([n, on, d]) => (
            <tr key={n}><td><b>{n}</b></td><td><span className={`chip ${on ? "clear" : "none"}`}>{on ? "On" : "Off"}</span></td><td className="small muted">{d}</td></tr>
          ))}
        </tbody></table>
      </div>
    </div>
  );
}
