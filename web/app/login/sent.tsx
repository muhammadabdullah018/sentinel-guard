"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";

/** The same answer for every address: it must not tell a stranger who has an account. */
export function Sent({ email, children }: { email: string; children: React.ReactNode }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <>
      <h1 ref={title} tabIndex={-1} className="auth-title">Check your inbox<b className="dot">.</b><span className="auth-address">{email}</span></h1>
      <p>{children}</p>
      <p className="note">Nothing after ten minutes? Look in the spam folder. Sending is limited, so wait an hour before you try again.</p>
      <Link href="/login" className="btn btn-line auth-wide">Back to sign in</Link>
    </>
  );
}
