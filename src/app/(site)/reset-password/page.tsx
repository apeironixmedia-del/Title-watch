import { ResetForm } from "@/components/AuthForms";

export const metadata = { title: "Choose a new password" };

export default function Page() {
  return (
    <div className="authpage">
      <div className="authcard">
        <h1>Choose a new password</h1>
        <p className="muted" style={{ marginTop: 0 }}>Enter a new password for your account.</p>
        <ResetForm />
      </div>
    </div>
  );
}
