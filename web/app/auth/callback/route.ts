import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { configured, serverSupabase } from "@/lib/server";
import { failureOf, type Failure } from "../rules";

/** GitHub and Supabase send the browser back here. It leads to "/" or to the sign-in page, never elsewhere. */
export async function GET({ nextUrl: { searchParams } }: NextRequest) {
  const code = searchParams.get("code");
  let failure: Failure | null = null;
  if (code && configured) {
    const { error } = await (await serverSupabase()).auth.exchangeCodeForSession(code);
    // A 4xx is about this code or its cookie. Anything else is the service or the connection.
    if (error) failure = error.status && error.status < 500 ? "github_expired" : "github_failed";
  } else {
    failure = failureOf(searchParams);
  }
  redirect(failure ? `/login?error=${failure}` : "/");
}
