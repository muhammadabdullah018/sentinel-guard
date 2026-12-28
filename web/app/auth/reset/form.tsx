"use client";
import { useActionState } from "react";
import { Fault, PasswordField, Submit, useFaultFocus } from "../../login/fields";
import { choosePassword } from "../actions";

export function ResetForm({ email }: { email: string }) {
  const [state, action] = useActionState(choosePassword, { email, errors: {} });
  return (
    <form ref={useFaultFocus(state)} action={action} className="auth-form" noValidate>
      {/* Password managers need to know which account the new password belongs to. */}
      <input type="text" name="email" autoComplete="username" value={email} readOnly hidden />
      <Fault state={state} />
      <PasswordField state={state} label="New password" fresh />
      <Submit busy="Saving…">Save the password</Submit>
    </form>
  );
}
