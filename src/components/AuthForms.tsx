"use client";
import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

function useSubmit() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function run(fn: () => Promise<{ error?: { message?: string } | null } | void>) {
    setError(null);
    setPending(true);
    try {
      const r = await fn();
      if (r && r.error) { setError(r.error.message || "Something went wrong. Try again."); return false; }
      return true;
    } catch {
      setError("Could not reach the server. Check your connection.");
      return false;
    } finally {
      setPending(false);
    }
  }
  return { error, pending, run };
}

export function LoginForm() {
  const { error, pending, run } = useSubmit();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const ok = await run(() => authClient.signIn.email({ email: String(f.get("email")), password: String(f.get("password")) }));
        if (ok) window.location.href = "/go";
      }}
    >
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" required autoComplete="email" />
      <label htmlFor="password">Password</label>
      <input id="password" name="password" type="password" required autoComplete="current-password" />
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn pri" style={{ width: "100%", marginTop: 18 }} disabled={pending}>{pending ? "Logging in…" : "Log in"}</button>
      <p className="small row between" style={{ marginTop: 16 }}>
        <Link href="/forgot-password">Forgot password?</Link>
        <Link href="/signup">Create an account</Link>
      </p>
    </form>
  );
}

export function SignupForm() {
  const { error, pending, run } = useSubmit();
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const ok = await run(() =>
          authClient.signUp.email({
            name: String(f.get("name")).trim(),
            email: String(f.get("email")).trim(),
            password: String(f.get("password")),
            phone: String(f.get("phone") || "").trim() || undefined,
          } as Parameters<typeof authClient.signUp.email>[0]),
        );
        if (ok) window.location.href = "/go";
      }}
    >
      <label htmlFor="name">Full name</label>
      <input id="name" name="name" required autoComplete="name" />
      <label htmlFor="phone">Phone or WhatsApp</label>
      <input id="phone" name="phone" inputMode="tel" autoComplete="tel" placeholder="0803 000 0000" />
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" required autoComplete="email" />
      <label htmlFor="password">Password (8 characters or more)</label>
      <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn pri" style={{ width: "100%", marginTop: 18 }} disabled={pending}>{pending ? "Creating account…" : "Create account"}</button>
      <p className="small" style={{ marginTop: 16 }}>Already have an account? <Link href="/login">Log in</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const { error, pending, run } = useSubmit();
  const [sent, setSent] = useState(false);
  if (sent) return <p role="status">If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.</p>;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const ok = await run(() => authClient.requestPasswordReset({ email: String(f.get("email")), redirectTo: "/reset-password" }));
        if (ok) setSent(true);
      }}
    >
      <label htmlFor="email">Email</label>
      <input id="email" name="email" type="email" required autoComplete="email" />
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn pri" style={{ width: "100%", marginTop: 18 }} disabled={pending}>Send reset link</button>
    </form>
  );
}

export function ResetForm() {
  const { error, pending, run } = useSubmit();
  const [done, setDone] = useState(false);
  if (done) return <p role="status">Password changed. <Link href="/login">Log in</Link></p>;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const token = new URLSearchParams(window.location.search).get("token") ?? "";
        const f = new FormData(e.currentTarget);
        const ok = await run(() => authClient.resetPassword({ newPassword: String(f.get("password")), token }));
        if (ok) setDone(true);
      }}
    >
      <label htmlFor="password">New password (8 characters or more)</label>
      <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn pri" style={{ width: "100%", marginTop: 18 }} disabled={pending}>Set new password</button>
    </form>
  );
}
