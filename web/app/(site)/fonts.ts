import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Newsreader } from "next/font/google";

// Newsreader (Production Type, OFL) is the open-licence match for the reference serif, which is a paid
// font. Geist carries text and Geist Mono the figures. next/font serves all three from this site.
const serif = Newsreader({ subsets: ["latin"], axes: ["opsz"], variable: "--font-serif", display: "swap" });

export const siteFonts = [serif.variable, GeistSans.variable, GeistMono.variable].join(" ");
