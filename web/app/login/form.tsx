"use client";
import Link from "next/link";
import { useActionState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { cookieRules, emailProblem, signInErrors, type FormState } from "../auth/rules";
import { EmailField, Fault, PasswordField, Submit, useFaultFocus } from "./fields";

/**
 * Signs in from the browser, not through our server. Supabase limits tries per address, and behind our
 * server every visitor has the same one, so a stranger with wrong passwords could lock the operator out.
 * Both values are public by design.
 */
const signInTo = (url: string, publishableKey: string) => async (_: FormState, form: FormData): Promise<FormState> => {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!url || !publishableKey) return { email, errors: { form: "Supabase is not set up yet. Fill in .env and restart the dashboard." } };
  const errors = { email: emailProblem(email), password: password ? undefined : "Enter your password." };
  if (errors.email || errors.password) return { email, errors };
  const supabase = createBrowserClient(url, publishableKey, { cookieOptions: cookieRules(location.host) });
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { email, errors: signInErrors(error) };
  location.assign("/"); // a full load, so the server sees the new session
  return new Promise(() => {}); // the button stays busy until the page has changed
};

/** The notice says why a link or GitHub failed. The next try replaces it. */
export function LoginForm({ notice, url, publishableKey }: { notice: string | null; url: string; publishableKey: string }) {
  const [state, action] = useActionState(signInTo(url, publishableKey), { email: "", errors: { form: notice ?? undefined } });
  return (
    <form ref={useFaultFocus(state)} action={action} className="auth-form" noValidate>
      <Fault state={state} />
      <EmailField state={state} />
      <PasswordField state={state} />
      <Link href="/auth/forgot" className="auth-forgot">Forgot your password?</Link>
      <Submit busy="Signing in…">Sign in</Submit>
    </form>
  );
}
