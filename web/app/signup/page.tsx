import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { githubOn, signUpState } from "@/lib/server";
import { AuthFrame, AuthTitle, GitHubLink } from "../login/frame";
import { SignUpForm } from "./form";

export const metadata: Metadata = { title: "Create an account" };
export const viewport: Viewport = { themeColor: "#FFFFFF" };

const NOT_OPEN = {
  closed: ["New accounts are closed", "Only for the moment.", "Accounts that already exist work as before, and the public pages are open to everyone."],
  hosted: ["Accounts are made online", "This is the local copy, on one computer.", "The local copy has one operator account and cannot send email. New accounts are made in the hosted version of Sentinel-Guard."],
  unknown: ["Sign-up is not reachable", "The account service did not answer.", "Load this page again in a minute. The public pages work as before."],
  unset: ["Accounts are not available", "This server has none at the moment.", "The public pages still work: they explain every check and show the measured results."],
};

export default async function SignUp() {
  const [state, github] = await Promise.all([signUpState(), githubOn()]);
  if (state !== "open") {
    const [title, more, text] = NOT_OPEN[state];
    return (
      <AuthFrame view="face">
        <AuthTitle more={more}>{title}</AuthTitle>
        <p>{text}</p>
        {state !== "unset" && <Link href="/login" className="btn btn-solid auth-wide">Go to sign in</Link>}
        <Link href="/how-it-works" className={`btn ${state === "unset" ? "btn-solid" : "btn-line"} auth-wide`}>See how it works</Link>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame view="face">
      <SignUpForm title={<AuthTitle more="The project team then approves it by hand.">Create an account</AuthTitle>}>
        {github && <GitHubLink />}
        <p className="note">By creating an account you agree to the <Link href="/terms" className="link">terms of use</Link>. The <Link href="/privacy" className="link">privacy page</Link> says what is stored.</p>
        <p className="auth-swap">Already have one? <Link href="/login" className="link">Sign in</Link></p>
      </SignUpForm>
    </AuthFrame>
  );
}
