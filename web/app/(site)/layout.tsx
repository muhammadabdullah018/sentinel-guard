import type { Metadata, Viewport } from "next";
import { SmoothScroll } from "@/components/smooth-scroll";
import { SiteFooter } from "@/components/site/footer";
import { Loader } from "@/components/site/loader";
import { SiteNav } from "@/components/site/nav";
import { Reveals } from "@/components/site/reveals";
import { ScrollSync } from "@/components/site/scroll-sync";
import { PageWipe } from "@/components/site/transition";
import { siteFonts } from "./fonts";
import "./base.css";
import "./metal.css";
import "./home.css";
import "./pages.css";

export const metadata: Metadata = {
  openGraph: { type: "website", siteName: "Sentinel-Guard", images: [{ url: "/metal/hero.webp", width: 2400, height: 1200, alt: "A brushed metal bar in the shape of the Sentinel-Guard mark" }] },
};
export const viewport: Viewport = { themeColor: "#E6E7E9" }; // the silver of the hero

/** The public site: every page shares the silver world, the navigation, the footer and one opening. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-world="site" className={`site ${siteFonts}`} suppressHydrationWarning>
      {/* The gate script writes data-intro on this div before React starts, hence suppressHydrationWarning. */}
      {/* A plain file, so it runs before the opening paints and needs no inline script. */}
      {/* eslint-disable-next-line @next/next/no-sync-scripts */}
      <script src="/intro-gate.js" />
      <noscript>
        <style>{".opening{display:none}"}</style>
      </noscript>
      <Loader />
      <SmoothScroll />
      <ScrollSync />
      <a href="#main" className="skip-link">Skip to the page</a>
      <SiteNav />
      <main id="main" tabIndex={-1}>{children}</main>
      <SiteFooter />
      <Reveals />
      <PageWipe />
    </div>
  );
}
