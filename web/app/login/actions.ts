"use server";
import { redirect } from "next/navigation";
import { configured, serverSupabase } from "@/lib/server";

export async function signIn(_: string | null, form: FormData): Promise<string | null> {
  if (!configured) return "Supabase is not set up yet. Fill in .env and restart the dashboard.";
  const { error } = await (await serverSupabase()).auth.signInWithPassword({
    email: String(form.get("email") ?? ""),
    password: String(form.get("password") ?? ""),
  });
  if (error) {
    if (error.status === 429) return "Too many tries. Wait a few minutes and try again.";
    return error.status === 400
      ? "That email and password do not match. Check both and try again."
      : "The sign-in service did not answer. Check the internet connection and try again.";
  }
  redirect("/");
}

export async function signOut() {
  if (configured) await (await serverSupabase()).auth.signOut({ scope: "local" });
  redirect("/login");
}
