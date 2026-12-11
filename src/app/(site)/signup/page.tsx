import { SignupForm } from "@/components/AuthForms";

export const metadata = { title: "Create your account" };

export default function Page() {
  return (
    <div className="authpage">
      <div className="authcard">
        <h1>Create your account</h1>
        <p className="muted" style={{ marginTop: 0 }}>Add your plots and get your first check free.</p>
        <SignupForm />
      </div>
    </div>
  );
}
