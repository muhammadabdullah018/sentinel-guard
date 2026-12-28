import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { configured, serverSupabase } from "@/lib/server";
import { linkFailureOf, mailLinkOf, type Failure } from "../rules";

/**
 * The links in our emails lead here. With our own email template the address carries token_hash and type
 * and works in any browser. With Supabase's standard template it carries a code, for this browser only.
 */
export async function GET({ nextUrl: { searchParams } }: NextRequest) {
  const token_hash = searchParams.get("token_hash");
  const type = mailLinkOf(searchParams.get("type"));
  const code = searchParams.get("code");
  let failure: Failure | null = null;
  let forgotten = false;
  if (configured && token_hash && type) {
    const { error } = await (await serverSupabase()).auth.verifyOtp({ token_hash, type });
    if (error) failure = linkFailureOf(error.status);
    forgotten = type === "recovery";
  } else if (configured && code) {
    const { data, error } = await (await serverSupabase()).auth.exchangeCodeForSession(code);
    if (error) failure = linkFailureOf(error.status);
    else forgotten = "redirectType" in data && data.redirectType === "recovery";
  } else {
    failure = searchParams.get("error") === "server_error" ? "link_failed" : "link_expired";
  }
  redirect(failure ? `/login?error=${failure}` : forgotten ? "/auth/reset" : "/");
}

/** Next would answer HEAD with GET, and a mail scanner that only looks would use the link up. */
export const HEAD = () => new Response(null);
