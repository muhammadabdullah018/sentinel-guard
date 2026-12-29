import type { Verdict } from "./types";

export const LANGUAGES: Record<string, string> = {
  en: "English", ur: "Urdu", roman_ur: "Roman Urdu", ar: "Arabic", other: "Not recognised",
};

/** Attributes that make a message show in its own script and direction. */
export function script(language: string) {
  const lang = { ur: "ur", ar: "ar", roman_ur: "ur-Latn" }[language] ?? "en";
  return { lang, dir: lang === "ur" || lang === "ar" ? ("rtl" as const) : ("ltr" as const) };
}

/** Before a scan the language is unknown, so guess from the letters only. */
export function scriptOf(text: string) {
  const letters = text.match(/[\u0600-\u06ff]/g)?.length ?? 0;
  if (!letters || letters < text.length / 4) return script("en");
  return script(/[\u0679\u0688\u0691\u06ba\u06be\u06c1\u06cc\u06d2\u06a9\u06af\u067e\u0686]/.test(text) ? "ur" : "ar");
}

export const score = (value: number) => value.toFixed(4);
export const percent = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`;

export const tone: Record<Verdict, { text: string; tint: string; fill: string }> = {
  Safe: { text: "text-safe", tint: "bg-safe-tint", fill: "bg-safe" },
  Suspicious: { text: "text-suspicious", tint: "bg-suspicious-tint", fill: "bg-suspicious" },
  Malicious: { text: "text-malicious", tint: "bg-malicious-tint", fill: "bg-malicious" },
};

/** Every time on the screen is Pakistan time. The database and the CSV file keep UTC. */
const ZONE = "Asia/Karachi";
const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: ZONE });
const day = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: ZONE });
export const timeOf = (iso: string) => clock.format(new Date(iso));
export const dayOf = (iso: string) => day.format(new Date(iso));
export const PAKISTAN = 5 * 3_600_000; // ahead of UTC, all year
/** The day in Pakistan as 2026-12-29, to compare with a date field. */
export const dateOf = (iso: string) => new Date(Date.parse(iso) + PAKISTAN).toISOString().slice(0, 10);

/** What each link feature means, in the words of a person and not of the model. */
export const LINK_REASONS: Record<string, string> = {
  entropy: "The link looks random",
  length: "The length of the link",
  special_count: "The number of symbols in the link",
  special_ratio: "How much of the link is symbols",
  ip_host: "A number is used in place of a site name",
  subdomains: "Extra names in front of the real site",
  tld_risk: "The ending of the site name is often abused",
  https: "How the link connects (http or https)",
  domain_age: "The site name has a throwaway look",
  host_dots: "The number of dots in the site name",
  host_hyphens: "Hyphens in the site name",
  digit_ratio: "How much of the link is digits",
  path_length: "The length of the part after the site name",
  path_segments: "The number of folders in the link",
  query_params: "Values added at the end of the link",
  at_sign: "An @ hides the real site",
  punycode: "Look-alike letters in the site name",
  port: "An unusual port number",
  keywords: "Words common in phishing links",
  shortener: "A shortener hides where the link goes",
};
