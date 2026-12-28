"use client";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { PASSWORD_MIN, passwordHint, type FormState } from "../auth/rules";

/** After an answer with a fault, the keyboard and the screen reader go to it. */
export function useFaultFocus(state: FormState) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>("[aria-invalid='true'], .auth-fault")?.focus();
  }, [state]);
  return form;
}

export function Fault({ state }: { state: FormState }) {
  return state.errors.form ? <p className="auth-fault" tabIndex={-1}>{state.errors.form}</p> : null;
}

export function EmailField({ state }: { state: FormState }) {
  const error = state.errors.email;
  return (
    <div className="auth-field">
      <label htmlFor="email">Email</label>
      <input
        id="email" name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required
        defaultValue={state.email} aria-invalid={error ? true : undefined} aria-describedby={error ? "email-error" : undefined}
      />
      {error && <p id="email-error" className="auth-error">{error}</p>}
    </div>
  );
}

/** "fresh" is a password being chosen: it keeps its text after a fault and shows how long it still must be. */
export function PasswordField({ state, label = "Password", fresh }: { state: FormState; label?: string; fresh?: boolean }) {
  const [shown, setShown] = useState(false);
  const [value, setValue] = useState("");
  const error = state.errors.password;
  const about = [error && "password-error", fresh && "password-hint"].filter(Boolean).join(" ");
  return (
    <div className="auth-field">
      <label htmlFor="password">{label}</label>
      <div className="auth-secret">
        <input
          id="password" name="password" type={shown ? "text" : "password"} autoComplete={fresh ? "new-password" : "current-password"}
          autoCapitalize="none" spellCheck={false} required aria-invalid={error ? true : undefined} aria-describedby={about || undefined}
          {...(fresh && { value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value) })}
        />
        <button type="button" className="auth-show" aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>
          {shown ? "Hide" : "Show"}
        </button>
      </div>
      {error && <p id="password-error" className="auth-error">{error}</p>}
      {fresh && (
        <>
          <span className="auth-length" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min([...value].length / PASSWORD_MIN, 1)})` }} /></span>
          <p id="password-hint" className="auth-hint">{passwordHint(value)}</p>
        </>
      )}
    </div>
  );
}

export function Submit({ children, busy }: { children: string; busy: string }) {
  const { pending } = useFormStatus();
  return <button className="btn btn-solid auth-wide" disabled={pending} aria-busy={pending}>{pending ? busy : children}</button>;
}
