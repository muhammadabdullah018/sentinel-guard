import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { githubOn } from "@/lib/server";
import { failureText } from "../auth/rules";
import { LoginForm } from "./form";
import { AuthFrame, AuthTitle, GitHubLink } from "./frame";
import { OneClick, oneClickOn } from "./one-click";

export const metadata: Metadata = { title: "Sign in" };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const [{ error }, github] = await Promise.all([searchParams, githubOn()]);
  return (
    <AuthFrame view="edge">
      <AuthTitle more="The dashboard is open to approved accounts.">Sign in</AuthTitle>
      {oneClickOn() && <><OneClick /><p className="auth-or">or with your own account</p></>}
      <LoginForm notice={failureText(error)} url={process.env.SUPABASE_URL ?? ""} publishableKey={process.env.SUPABASE_PUBLISHABLE_KEY ?? ""} />
      {github && <GitHubLink />}
      <p className="auth-swap">New here? <Link href="/signup" className="link">Create an account</Link>. The project team approves each one by hand.</p>
    </AuthFrame>
  );
}
