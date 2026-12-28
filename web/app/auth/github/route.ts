import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { githubOn, serverSupabase } from "@/lib/server";
import { originOf } from "../rules";

/** Starts GitHub sign-in. A link leads here, not a form: "form-action 'self'" would block the way to GitHub. */
export async function GET(request: NextRequest) {
  const origin = originOf(request.headers.get("host"));
  if (!origin || !(await githubOn())) redirect("/login?error=github_off");
  const { data } = await (await serverSupabase()).auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: `${origin}/auth/callback` },
  });
  redirect(data.url ?? "/login?error=github_failed");
}
