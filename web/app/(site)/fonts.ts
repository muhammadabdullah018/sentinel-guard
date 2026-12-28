import localFont from "next/font/local";

// Montserrat is the face in the client's reference picture; Hanken Grotesk is easier to read in paragraphs.
// Both are open fonts, served from this site. Montserrat has no Arabic letters, so Urdu and Arabic use Noto Naskh.
const siteDisplay = localFont({
  src: "../../node_modules/@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2",
  weight: "100 900", variable: "--font-display", display: "swap",
});
const siteText = localFont({
  src: "../../node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2",
  weight: "100 900", variable: "--font-text", display: "swap",
});
const siteNaskh = localFont({
  src: "../../node_modules/@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff2",
  weight: "400", variable: "--font-naskh", display: "swap", preload: false,
});

export const siteFonts = [siteDisplay.variable, siteText.variable, siteNaskh.variable].join(" ");
