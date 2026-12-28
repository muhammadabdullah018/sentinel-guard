import { SmoothScroll } from "@/components/smooth-scroll";
import { SiteFooter } from "@/components/site/footer";
import { Loader } from "@/components/site/loader";
import { SiteNav } from "@/components/site/nav";
import { Reveals } from "@/components/site/reveals";
import { ScrollSync } from "@/components/site/scroll-sync";
import { siteFonts } from "./fonts";
import "./site.css";

/** The public site: every page shares the paper world, the navigation, the footer and one loader. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-world="site" className={`site ${siteFonts}`}>
      {/* A plain file, so it runs before the loader paints and needs no inline script. */}
      {/* eslint-disable-next-line @next/next/no-sync-scripts */}
      <script src="/intro-gate.js" />
      <noscript>
        <style>{".loader{display:none}"}</style>
      </noscript>
      <Loader />
      <SmoothScroll />
      <ScrollSync />
      <a href="#main" className="skip-link">Skip to the page</a>
      <SiteNav />
      <main id="main">{children}</main>
      <SiteFooter />
      <Reveals />
    </div>
  );
}
