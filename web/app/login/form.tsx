"use client";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { signIn } from "./actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-ink login-submit" disabled={pending} aria-busy={pending}>
      {pending ? "Signing in…" : "Sign in"}
    </button>
  );
}

/** The notice says why sign-in with GitHub failed. The next try replaces it. */
export function LoginForm({ notice }: { notice: string | null }) {
  const [error, action] = useActionState(signIn, notice);
  return (
    <form action={action} className="login-form">
      <label className="login-label">
        Email
        <input className="login-field" type="email" name="email" autoComplete="username" required />
      </label>
      <label className="login-label">
        Password
        <input className="login-field" type="password" name="password" autoComplete="current-password" required />
      </label>
      <p role="alert" className="login-error">{error}</p>
      <Submit />
    </form>
  );
}
