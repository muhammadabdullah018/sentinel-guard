"use server";
import { redirect } from "next/navigation";
import { configured, serverSupabase } from "@/lib/server";

export async function signOut() {
  if (configured) await (await serverSupabase()).auth.signOut({ scope: "local" });
  redirect("/login");
}
