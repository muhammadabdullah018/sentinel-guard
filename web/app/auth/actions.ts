"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { configured, serverSupabase } from "@/lib/server";
import { accountErrors, emailProblem, isQuiet, originOf, passwordProblem, UNSET, type FormState } from "./rules";

/** Asks for a link to choose a new password. The answer never says whether the address has an account. */
export async function forgot(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim();
  const problem = emailProblem(email);
  if (problem) return { email, errors: { email: problem } };
  const origin = originOf((await headers()).get("host"));
  if (!configured) return { email, errors: { form: UNSET } };
  if (!origin) return { email, errors: accountErrors({}) };
  const { error } = await (await serverSupabase()).auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm` });
  if (error && !isQuiet(error)) return { email, errors: accountErrors(error) };
  if (error) console.warn(`password reset: no email was sent (${error.code})`); // never the address
  return { email, errors: {}, sent: true };
}

/** The link from the email has signed the visitor in. Supabase checks that session again here. */
export async function choosePassword(_: FormState, form: FormData): Promise<FormState> {
  const supabase = configured ? await serverSupabase() : null;
  const user = (await supabase?.auth.getUser())?.data.user;
  if (!supabase || !user) redirect("/login?error=link_expired");
  const email = user.email ?? "";
  const password = String(form.get("password") ?? "");
  const problem = passwordProblem(password, email);
  if (problem) return { email, errors: { password: problem } };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { email, errors: accountErrors(error) };
  redirect("/");
}
