"use client";
import { useFormState, useFormStatus } from "react-dom";
import { signIn } from "./actions";

function Submit() {
  const { pending } = useFormStatus();
  return <button className="button button-primary mt-2 w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>;
}

export function LoginForm() {
  const [error, action] = useFormState(signIn, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-small font-bold">Email
        <input className="field font-normal" type="email" name="email" autoComplete="username" required />
      </label>
      <label className="flex flex-col gap-1 text-small font-bold">Password
        <input className="field font-normal" type="password" name="password" autoComplete="current-password" required />
      </label>
      <p role="alert" className="text-small text-malicious empty:hidden">{error}</p>
      <Submit />
    </form>
  );
}
