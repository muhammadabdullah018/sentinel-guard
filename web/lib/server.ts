import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const configured = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY);

export function serverSupabase() {
  const jar = cookies();
  return createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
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
