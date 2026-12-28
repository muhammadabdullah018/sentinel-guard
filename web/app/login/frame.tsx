import Link from "next/link";
import { Mark } from "@/components/site/mark";
import { MetalStill, type StillView } from "@/components/site/metal/still";
import { siteFonts } from "../(site)/fonts";
import "../(site)/base.css";
import "../(site)/auth.css";

/**
 * Every account page: the form on white, and the metal behind a cut at the angle of the slot. The orange
 * thread runs down that cut and follows the form (auth.css does this with :has, so it needs no script).
 */
export function AuthFrame({ view, children }: { view: StillView; children: React.ReactNode }) {
  return (
    <div data-world="site" className={`site auth ${siteFonts}`}>
      <a href="#main" className="skip-link">Skip to the page</a>
      <div className="auth-metal" aria-hidden="true">
        <div className="auth-plate"><MetalStill view={view} priority sizes="(max-width: 899px) 100vw, 60vw" /></div>
        <div className="auth-cut"><i /><b /></div>
      </div>
      <header className="auth-top">
        <Link href="/welcome" className="auth-brand" aria-label="Sentinel-Guard, back to the site"><Mark /><span>Sentinel-Guard</span></Link>
      </header>
      <main id="main" className="auth-main"><div className="auth-card">{children}</div></main>
      <footer className="auth-foot">
        <Link href="/welcome">Back to the site</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </div>
  );
}

/** Black says it, grey explains it. The full stop is the orange dot of the story. */
export function AuthTitle({ children, more }: { children: React.ReactNode; more: React.ReactNode }) {
  return <h1 className="auth-title">{children}<b className="dot">.</b><span>{more}</span></h1>;
}

/** Only where Supabase has GitHub switched on. */
export function GitHubLink() {
  return (
    <>
      <p className="auth-or">or</p>
      {/* A plain link: Next's Link would start the sign-in by loading it early. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/auth/github" className="btn btn-line auth-wide">
        <svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor" aria-hidden="true">
          <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
        </svg>
        Continue with GitHub
      </a>
    </>
  );
}
