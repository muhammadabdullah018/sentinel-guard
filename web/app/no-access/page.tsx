import type { Metadata } from "next";
import { configured, serverSupabase } from "@/lib/server";
import { signOut } from "../login/actions";
import { LoginFrame } from "../login/frame";

export const metadata: Metadata = { title: "No access yet" };

export default async function NoAccess() {
  const email = configured ? (await (await serverSupabase()).auth.getUser()).data.user?.email : null;
  return (
    <LoginFrame>
      <h1 className="login-title">No access yet<span className="signal-dot">.</span></h1>
      <p className="login-lede">You are signed in, but this account has no access to the dashboard. The project owner must add it; after that, sign out and sign in again.</p>
      {email && <p className="login-account">Signed in as <strong>{email}</strong></p>}
      <form action={signOut}>
        <button className="btn btn-ink login-submit">Sign out</button>
      </form>
    </LoginFrame>
  );
}
