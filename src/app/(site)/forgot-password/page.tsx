import { ForgotForm } from "@/components/AuthForms";

export const metadata = { title: "Reset your password" };

export default function Page() {
  return (
    <div className="authpage">
      <div className="authcard">
        <h1>Reset your password</h1>
        <p className="muted" style={{ marginTop: 0 }}>We will email you a link to set a new password.</p>
        <ForgotForm />
      </div>
    </div>
  );
}
