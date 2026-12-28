import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { configured, serverSupabase } from "@/lib/server";
import { AuthFrame, AuthTitle } from "../../login/frame";
import { ResetForm } from "./form";

export const metadata: Metadata = { title: "Choose a new password" };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

/** The link in the email signs the visitor in and leads here. Without that session there is nothing to change. */
export default async function Reset() {
  const user = configured ? (await (await serverSupabase()).auth.getUser()).data.user : null;
  if (!user) redirect("/login?error=link_expired");
  return (
    <AuthFrame view="corner">
      <AuthTitle more={<span className="auth-address">For {user.email}</span>}>Choose a new password</AuthTitle>
      <ResetForm email={user.email ?? ""} />
    </AuthFrame>
  );
}
