"use client";
import Link from "next/link";
import { useActionState } from "react";
import { EmailField, Fault, Submit, useFaultFocus } from "../../login/fields";
import { Sent } from "../../login/sent";
import { forgot } from "../actions";

export function ForgotForm({ title }: { title: React.ReactNode }) {
  const [state, action] = useActionState(forgot, { email: "", errors: {} });
  const form = useFaultFocus(state);
  if (state.sent) return <Sent email={state.email}>If this address has an account, a message with a link is on its way. Open the link in this browser. It works once.</Sent>;
  return (
    <>
      {title}
      <form ref={form} action={action} className="auth-form" noValidate>
        <Fault state={state} />
        <EmailField state={state} />
        <Submit busy="Sending…">Send the link</Submit>
      </form>
      <p className="auth-swap">Remembered it? <Link href="/login" className="link">Sign in</Link></p>
    </>
  );
}
