import { LoginForm } from "@/components/AuthForms";

export const metadata = { title: "Log in" };

export default function Page() {
  return (
    <div className="authpage">
      <div className="authcard">
        <h1>Log in</h1>
        <p className="muted" style={{ marginTop: 0 }}>Welcome back. See your plots and reports.</p>
        <LoginForm />
      </div>
    </div>
  );
}
