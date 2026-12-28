import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { cookieRules, signUpStateOf, type SignUpState } from "@/app/auth/rules";

export { orgOf } from "@/app/auth/rules";

export const configured = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY);
if (!configured) console.warn("Accounts are off: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY have no value. Fill in .env and restart.");

export async function serverSupabase(): Promise<SupabaseClient> {
  const jar = await cookies();
  return createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: cookieRules((await headers()).get("host")),
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (all) => {
        try {
          all.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {
          // Server components cannot set cookies. The middleware refreshes them.
        }
      },
    },
  });
}

/** The public settings of the sign-in service, or null if it gave no answer. */
async function authSettings() {
  if (!configured) return null;
  try {
    const answer = await fetch(new URL("/auth/v1/settings", process.env.SUPABASE_URL), {
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY! },
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 300 },
    });
    return { status: answer.status, settings: answer.ok ? await answer.json() : undefined };
  } catch {
    return null;
  }
}

/** Is GitHub sign-in switched on in Supabase? Any problem, or the local stand-in, counts as no. */
export const githubOn = async (): Promise<boolean> => (await authSettings())?.settings?.external?.github === true;

export const signUpState = async (): Promise<SignUpState> => (configured ? signUpStateOf(await authSettings()) : "unset");
