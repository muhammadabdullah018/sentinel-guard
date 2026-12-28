import Link from "next/link";
import { AuthFrame, AuthTitle } from "../login/frame";

export default function NotFound() {
  return (
    <AuthFrame view="corner">
      <AuthTitle more="Nothing is kept at this address.">Page not found</AuthTitle>
      <p>The address may have a typing mistake, or the page has moved.</p>
      <Link href="/welcome" className="btn btn-solid auth-wide">Go to the start page</Link>
      <Link href="/how-it-works" className="btn btn-line auth-wide">See how it works</Link>
    </AuthFrame>
  );
}
