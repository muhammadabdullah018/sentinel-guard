"use client";
import { useActionState } from "react";
import { EmailField, Fault, PasswordField, Submit, useFaultFocus } from "../login/fields";
import { Sent } from "../login/sent";
import { signUp } from "./actions";

/** The page around the form is replaced by the answer, so the children (title, GitHub, terms) go with it. */
export function SignUpForm({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  const [state, action] = useActionState(signUp, { email: "", errors: {} });
  const form = useFaultFocus(state);
  if (state.sent) {
    return (
      <Sent email={state.email}>
        If this address has no account yet, a message with a link is on its way. Open the link in this browser.
        If you already have an account, nothing is sent: sign in as usual.
      </Sent>
    );
  }
  return (
    <>
      {title}
      <form ref={form} action={action} className="auth-form" noValidate>
        <Fault state={state} />
        <EmailField state={state} />
        <PasswordField state={state} fresh />
        <Submit busy="Creating the account…">Create account</Submit>
      </form>
      {children}
    </>
  );
}
