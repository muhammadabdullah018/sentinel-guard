import type { Metadata } from "next";
import { headers } from "next/headers";
import { fontClasses } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Sentinel-Guard", template: "%s · Sentinel-Guard" },
  description: "Checks messages and links for phishing.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  headers(); // render per request, so every page gets its own script nonce
  return (
    <html lang="en" dir="ltr" className={fontClasses}>
      <body>{children}</body>
    </html>
  );
}
