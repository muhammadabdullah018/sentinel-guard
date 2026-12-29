"use server";
import { redirect } from "next/navigation";
import { configured, orgOf, serverSupabase } from "@/lib/server";
import { ONE_CLICK_EMAIL } from "../auth/rules";

export async function signOut() {
  if (configured) await (await serverSupabase()).auth.signOut({ scope: "local" });
  redirect("/login");
}

/** The one-click button. The password is a setting of the host, so it never reaches the browser. */
export async function openDashboard() {
  const password = process.env.ONE_CLICK_PASSWORD;
  if (!configured || !password) redirect("/login");
  const supabase = await serverSupabase();
  if (orgOf((await supabase.auth.getUser()).data.user)) redirect("/"); // keep somebody who is signed in with their own account
  // shortcut: Supabase limits tries per address, and all visitors share ours. Enough for a demonstration, not for many visitors at once.
  const { error } = await supabase.auth.signInWithPassword({ email: ONE_CLICK_EMAIL, password });
  redirect(error ? "/login?error=one_click_failed" : "/");
}
