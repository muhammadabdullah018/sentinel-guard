import type { Metadata, Viewport } from "next";
import { AuthFrame, AuthTitle } from "../../login/frame";
import { ForgotForm } from "./form";

export const metadata: Metadata = { title: "Reset your password" };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

export default function Forgot() {
  return (
    <AuthFrame view="corner">
      <ForgotForm title={<AuthTitle more="Enter your email. We send you a link to choose a new password.">Reset your password</AuthTitle>} />
    </AuthFrame>
  );
}
