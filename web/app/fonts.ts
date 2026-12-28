import { Archivo, JetBrains_Mono, Noto_Naskh_Arabic, Noto_Nastaliq_Urdu } from "next/font/google";
import localFont from "next/font/local";

// next/font downloads these at build time and serves them from our own address.
const display = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-display", display: "swap" });
const evidence = JetBrains_Mono({ subsets: ["latin"], variable: "--font-evidence", display: "swap" });
const urdu = Noto_Nastaliq_Urdu({ subsets: ["arabic"], variable: "--font-urdu", display: "swap", preload: false });
const arabic = Noto_Naskh_Arabic({ subsets: ["arabic"], variable: "--font-arabic", display: "swap", preload: false });
const text = localFont({
  src: "../node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2",
  variable: "--font-text",
  weight: "200 800",
  display: "swap",
});

export const fontClasses = [display, text, evidence, urdu, arabic].map((f) => f.variable).join(" ");
