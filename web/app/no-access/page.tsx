import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { configured, serverSupabase } from "@/lib/server";
import { signOut } from "../login/actions";
import { Submit } from "../login/fields";
import { AuthFrame, AuthTitle } from "../login/frame";

export const metadata: Metadata = { title: "Waiting for approval" };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

export default async function NoAccess() {
  const email = configured ? (await (await serverSupabase()).auth.getUser()).data.user?.email : null;
  return (
    <AuthFrame view="end">
      <AuthTitle more="The project owner approves each one by hand.">Your account is waiting for approval</AuthTitle>
      {email && <p className="auth-account">Signed in as <strong>{email}</strong></p>}
      <p>There is nothing more to do now. No message is sent after the approval. Sign out, come back later and sign in again: the dashboard then opens.</p>
      <form action={signOut}><Submit busy="Signing out…">Sign out</Submit></form>
      <p className="auth-swap">Until then: <Link href="/how-it-works" className="link">how it works</Link> and <Link href="/product" className="link">what it does</Link></p>
    </AuthFrame>
  );
}
