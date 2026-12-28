/** Who may see what, and where sign-in may lead. Plain functions, so the tests can read them without Next. */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The organisation the project owner gave this account. Users cannot change app_metadata themselves. */
export function orgOf(user: { app_metadata?: Record<string, unknown> } | null | undefined): string | null {
  const id = user?.app_metadata?.org_id;
  return typeof id === "string" && UUID.test(id) ? id : null;
}

/** The public site and its gate script. */
const PUBLIC = new Set(["/welcome", "/how-it-works", "/security", "/research", "/about", "/privacy", "/terms", "/intro-gate.js"]);

/** "guest" is signed in, but the project owner has not given the account an organisation. */
export type Visitor = "signed-out" | "guest" | "operator";

/** Where this visitor must go instead, or null if the page is open to them. */
export function detour(path: string, visitor: Visitor): string | null {
  // /api answers 401 and 403 by itself.
  if (PUBLIC.has(path) || path.startsWith("/auth/") || path.startsWith("/api/")) return null;
  if (visitor === "operator") return path === "/login" || path === "/no-access" ? "/" : null;
  if (visitor === "guest") return path === "/no-access" ? null : "/no-access";
  if (path === "/login") return null;
  return path === "/" ? "/welcome" : "/login"; // a signed-out visit to "/" lands on the public site
}

const LOCAL = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

/**
 * This site's own address, from the Host header. Next's request.url names the address the server
 * listens on (127.0.0.1), and a cookie set on localhost would be lost on the way back.
 */
export function originOf(host: string | null): string | null {
  if (!host || !/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return null;
  return `${LOCAL.test(host) ? "http" : "https"}://${host}`;
}

/** Not HttpOnly: the live feed reads the session in the browser. Plain http is for this laptop only. */
export const cookieRules = (host: string | null) => ({ sameSite: "lax" as const, secure: !LOCAL.test(host ?? "") });

/** The scoring API, or null if the address is not safe: the operator's token travels with every call. */
export function apiBase(value: string | undefined): string | null {
  const address = (value || "http://127.0.0.1:8000").replace(/\/+$/, "");
  const local = address.startsWith("http://") && LOCAL.test(address.slice("http://".length));
  return local || address.startsWith("https://") ? address : null;
}

const FAILURES = {
  github_off: "Sign-in with GitHub is not available. Use your email and password.",
  github_cancelled: "Sign-in with GitHub was cancelled. Try again, or use your email and password.",
  github_unknown: "This GitHub account is not registered here. Ask the project owner to add it.",
  github_expired: "The sign-in took too long or was started in another browser. Try again.",
  github_failed: "Sign-in with GitHub did not work. Try again, or use your email and password.",
};
export type Failure = keyof typeof FAILURES;

/** Only our own sentences are shown. Anything else in the address is ignored. */
export const failureText = (code: unknown): string | null =>
  typeof code === "string" && Object.hasOwn(FAILURES, code) ? FAILURES[code as Failure] : null;

/** What Supabase put in the callback address, as one of our own codes. */
export function failureOf(answer: URLSearchParams): Failure {
  if (answer.get("error_code") === "signup_disabled") return "github_unknown";
  return answer.get("error") === "access_denied" ? "github_cancelled" : "github_failed";
}
