import Link from "next/link";
import { Mark } from "@/components/site/mark";
import { siteFonts } from "../(site)/fonts";
import "../(site)/site.css";

/** Sign-in wears the public site's paper look; the dashboard behind it keeps its own. */
export function LoginFrame({ children }: { children: React.ReactNode }) {
  return (
    <div data-world="site" className={`site login ${siteFonts}`}>
      <section className="login-side" aria-hidden="true">
        <Link href="/welcome" className="site-brand" tabIndex={-1}>
          <Mark className="site-brand-mark" />
          <span>Sentinel-Guard</span>
        </Link>
        <p className="login-quote">Every scam has a tell<span className="signal-dot">.</span></p>
        <p className="login-foot">Messages and links, in English, Urdu, Roman Urdu and Arabic.</p>
      </section>
      <main className="login-main">
        <div className="login-card">
          <Link href="/welcome" className="login-back">Back to the site</Link>
          {children}
        </div>
      </main>
    </div>
  );
}
