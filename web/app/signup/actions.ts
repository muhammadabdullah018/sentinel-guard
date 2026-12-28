"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { configured, serverSupabase } from "@/lib/server";
import { accountErrors, emailProblem, isQuiet, originOf, passwordProblem, UNSET, type FormState } from "../auth/rules";

/** Answers "sent" for a new address and for a known one, so nobody can test who has an account. */
export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const errors = { email: emailProblem(email), password: passwordProblem(password, email) };
  if (errors.email || errors.password) return { email, errors };
  const origin = originOf((await headers()).get("host"));
  if (!configured) return { email, errors: { form: UNSET } };
  if (!origin) return { email, errors: accountErrors({}) };
  const { data, error } = await (await serverSupabase()).auth.signUp({
    email, password, options: { emailRedirectTo: `${origin}/auth/confirm` },
  });
  if (error && !isQuiet(error)) return { email, errors: accountErrors(error) };
  if (error) console.warn(`sign-up: no email was sent (${error.code})`); // never the address
  if (data.session) redirect("/"); // only if "Confirm email" is switched off in Supabase
  return { email, errors: {}, sent: true };
}
