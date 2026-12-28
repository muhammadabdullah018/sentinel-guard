import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { cookieRules } from "@/app/auth/rules";

export { orgOf } from "@/app/auth/rules";

export const configured = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY);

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

/** Is GitHub sign-in switched on in Supabase? Any problem, or the local stand-in, counts as no. */
export async function githubOn(): Promise<boolean> {
  if (!configured) return false;
  try {
    const answer = await fetch(new URL("/auth/v1/settings", process.env.SUPABASE_URL), {
      headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY! },
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 300 },
    });
    return answer.ok && (await answer.json()).external?.github === true;
  } catch {
    return false;
  }
}
