"use client";
import { useFormState, useFormStatus } from "react-dom";
import { signIn } from "./actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-ink login-submit" disabled={pending} aria-busy={pending}>
      {pending ? "Signing in…" : "Sign in"}
    </button>
  );
}

export function LoginForm() {
  const [error, action] = useFormState(signIn, null);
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
