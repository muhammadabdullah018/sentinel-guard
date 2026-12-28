// Talking to the service, and turning its answers into plain words. No page access in here.
export const SERVICE = "http://localhost:8000"; // the default, used until the options hold another address
const SECONDS = 90; // a free host needs about a minute to wake up

/** The origin of a typed address, or null if the key must not be sent there: https, or plain http on this computer with a port. */
export function serviceOrigin(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  // Chrome would read a * in the site name as a wildcard and grant more than one site.
  if (url.username || url.password || url.hostname.includes("*")) return null;
  const local = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname) && url.port;
  return url.protocol === "https:" || local ? url.origin : null;
}

export const LINK_REASONS = {
  entropy: "The link looks random", length: "The length of the link", special_count: "The number of symbols in the link",
  special_ratio: "How much of the link is symbols", ip_host: "A number is used in place of a site name",
  subdomains: "Extra names in front of the real site", tld_risk: "The ending of the site name is often abused",
  https: "How the link connects (http or https)", domain_age: "The site name has a throwaway look", host_dots: "The number of dots in the site name",
  host_hyphens: "Hyphens in the site name", digit_ratio: "How much of the link is digits", path_length: "The length of the part after the site name",
  path_segments: "The number of folders in the link", query_params: "Values added at the end of the link", at_sign: "An @ hides the real site",
  punycode: "Look-alike letters in the site name", port: "An unusual port number", keywords: "Words common in phishing links",
  shortener: "A shortener hides where the link goes",
};

export const LANGUAGES = { en: "English", ur: "Urdu", roman_ur: "Roman Urdu", ar: "Arabic", other: "Not recognised" };

export function defang(text) {
  return text.replace(/(https?:\/\/|\bwww\.)[^\s<>"]+/gi, (link) => {
    const [, scheme, host, rest] = /^(\w+:\/\/)?([^/?#]*)(.*)$/s.exec(link);
    const dots = (s) => s.replace(/(?<!\[)\./g, "[.]");
    // The second and third step reach links hidden inside the link.
    return ((scheme ?? "") + dots(host) + rest)
      .replace(/http(?=s?:\/\/)/gi, "hxxp")
      .replace(/(?:hxxps?:\/\/|www)[^/?#\s]+/gi, dots);
  });
}

export const readable = (reason) => reason.replace(/<NUM>/g, "a number").replace(/<URL>/g, "a link").replace(/<EMAIL>/g, "an email address");

const isScore = (x) => typeof x === "number" && x >= 0 && x <= 1;
const isWords = (x) => Array.isArray(x) && x.every((words) => typeof words === "string");
const isResult = (body) => ["Safe", "Suspicious", "Malicious"].includes(body?.verdict) && isScore(body.composite_score) && isScore(body.nlp_score)
  && (body.url_score === null || isScore(body.url_score)) && isWords(body.indicators?.text) && isWords(body.indicators?.url);

/** Returns { result } or { problem }. A failure never carries a verdict. */
export async function scan(text, { service = SERVICE, key }, fetcher = fetch) {
  if (!text.trim()) return { problem: "Select some text first." };
  if (!key) return { problem: "Add your API key in the options first.", options: true };
  let answer;
  try {
    answer = await fetcher(`${service}/scan`, {
      method: "POST", headers: { "content-type": "application/json", "x-api-key": key }, body: JSON.stringify({ message: text }), signal: AbortSignal.timeout(SECONDS * 1000),
      redirect: "error", // a redirect would carry the key and the text to another address
    });
  } catch (error) {
    if (error.name === "TimeoutError") return { problem: `No answer after ${SECONDS} seconds, so there is no verdict. The service may still be waking up. Wait a minute and scan the text again.` };
    if (service.startsWith("http:")) return { problem: `The service at ${service} does not answer, so there is no verdict. Start it on this computer and scan the text again.`, options: true };
    return { problem: `The service at ${service} does not answer, so there is no verdict. Check your connection. If that is fine, save the address again in the options.`, options: true };
  }
  const body = await answer.json().catch(() => null);
  if (answer.ok && isResult(body)) return { result: body };
  if (answer.status === 401) return { problem: "The API key was not accepted. Copy the current one from System Config.", options: true };
  const wait = answer.headers.get("retry-after");
  const message = typeof body?.message === "string" ? body.message : "The service gave an answer that could not be read.";
  return { problem: wait ? `${message} Wait ${wait} seconds.` : `${message} There is no verdict for this text.` };
}
