/** Who may see what, and where sign-in may lead. Plain functions, so the tests can read them without Next. */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The organisation the project owner gave this account. Users cannot change app_metadata themselves. */
export function orgOf(user: { app_metadata?: Record<string, unknown> } | null | undefined): string | null {
  const id = user?.app_metadata?.org_id;
  return typeof id === "string" && UUID.test(id) ? id : null;
}

/** The account behind the one-click button. Everybody can use it, so it may look and scan, but not change or take anything. */
export const ONE_CLICK_EMAIL = "dashboard@sentinel-guard.invalid"; // .invalid: no mailbox exists, so nobody can reset the password by mail
const NOT_VIEW_ONLY = new Set(["PUT settings", "GET keys/active", "POST keys/regenerate"]);
export const mayCall = (user: { app_metadata?: Record<string, unknown> } | null, call: string): boolean =>
  user?.app_metadata?.view_only !== true || !NOT_VIEW_ONLY.has(call);

/** The organisation written in an access token, or null. Only to compare: the token is not checked here. */
export function orgInToken(token: string | undefined): string | null {
  try {
    const part = token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return orgOf(JSON.parse(atob(part)));
  } catch {
    return null;
  }
}

/** The public site and its gate script. */
const PUBLIC = new Set(["/welcome", "/how-it-works", "/product", "/security", "/research", "/about", "/privacy", "/terms", "/intro-gate.js"]);

/** "guest" is signed in, but the project owner has not given the account an organisation. */
export type Visitor = "signed-out" | "guest" | "operator";

/** The dashboard pages. A test compares this list with the folders of app/(desk). */
const DESK = /^\/(config|lab|live|log|mail|reports)(?![\w-])/i;
/** No page of ours, so the "not found" page answers. An address with any unusual sign is treated as a dashboard page. */
const nowhere = (path: string) => /^(\/[\w.-]+)+$/.test(path) && !DESK.test(path) && path !== "/no-access";

/** Open to signed-out visitors only: someone with an account has no use for them. */
const ENTRY = new Set(["/login", "/signup"]);

/** Where this visitor must go instead, or null if the page is open to them. */
export function detour(path: string, visitor: Visitor): string | null {
  // /api answers 401 and 403 by itself.
  if (PUBLIC.has(path) || path.startsWith("/auth/") || path.startsWith("/api/")) return null;
  if (!ENTRY.has(path) && nowhere(path)) return null;
  if (visitor === "operator") return ENTRY.has(path) || path === "/no-access" ? "/" : null;
  if (visitor === "guest") return path === "/no-access" ? null : "/no-access";
  if (ENTRY.has(path)) return null;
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

/**
 * The scoring API, or null if the address is not safe: the operator's token travels with every call.
 * `inside` is set by Vercel itself (the binding in vercel.json). It is an address on Vercel's own network that
 * nobody can type in by mistake, so it is used as it is.
 */
export function apiBase(value: string | undefined, inside?: string): string | null {
  if (inside) return inside.replace(/\/+$/, "");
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
  link_expired: "That link has expired, was used before, or was opened in another browser. Try to sign in, or ask for a new link.",
  link_failed: "The sign-in service did not answer, so the link was not checked. Open it again in a few minutes.",
  one_click_failed: "The dashboard could not be opened with one click. Try again in a minute, or use your email and password.",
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

/** The links in our emails: a new account, or a forgotten password. */
export type MailLink = "email" | "signup" | "recovery";
export const mailLinkOf = (type: string | null): MailLink | null =>
  type === "email" || type === "signup" || type === "recovery" ? type : null;

/** Why a link from an email did not work. A 4xx is about the link itself, anything else is the service. */
export const linkFailureOf = (status: number | undefined): Failure => (status && status < 500 ? "link_expired" : "link_failed");

/** May a visitor make an account? "hosted" means this sign-in service is the local stand-in, which has no settings address. */
export type SignUpState = "open" | "closed" | "hosted" | "unknown" | "unset";
export function signUpStateOf(answer: { status: number; settings?: { disable_signup?: unknown; external?: { email?: unknown } } } | null): SignUpState {
  if (answer?.status === 404) return "hosted";
  if (answer?.status !== 200 || typeof answer.settings?.disable_signup !== "boolean") return "unknown";
  return !answer.settings.disable_signup && answer.settings.external?.email !== false ? "open" : "closed";
}

/** What a form shows after an answer from the server. "sent" is the neutral answer. */
export type FormErrors = { email?: string; password?: string; form?: string };
export type FormState = { email: string; errors: FormErrors; sent?: boolean };

export function emailProblem(email: string): string | undefined {
  if (!email) return "Enter your email address.";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : "Write the address like name@example.com.";
}

export const PASSWORD_MIN = 12;
const PASSWORD_MAX_BYTES = 72; // Supabase stores passwords with bcrypt, which reads no further

export function passwordProblem(password: string, email = ""): string | undefined {
  if (!password) return "Choose a password.";
  if ([...password].length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) return "This password is too long. Use a shorter one.";
  if (email && password.toLowerCase() === email.toLowerCase()) return "Do not use your email address as the password.";
  return new Set(password).size < 5 ? "This repeats the same few characters. Mix in others." : undefined;
}

/** A plain hint while typing. It measures length and variety only, and says nothing more than that. */
export function passwordHint(password: string, email = ""): string {
  if (!password) return `At least ${PASSWORD_MIN} characters. Three or four unrelated words work well.`;
  const missing = PASSWORD_MIN - [...password].length;
  if (missing > 0) return missing === 1 ? "One more character." : `${missing} more characters.`;
  return passwordProblem(password, email) ?? (password.length < 16 ? "Long enough. One more word makes it harder to guess." : "Long enough, and varied.");
}

type AuthFault = { status?: number; code?: string };
const TOO_MANY = "Too many tries. Wait a few minutes and try again.";
const NO_ANSWER = "The sign-in service did not answer. Check the internet connection and try again.";
const NO_REPLY = "The account service did not answer. Try again in a few minutes."; // our server asked it, not the visitor's connection
/** This server has no account service. The reason is for the server log only. */
export const UNSET = "Accounts are not available on this server at the moment. The public pages still work.";

export function signInErrors({ status, code }: AuthFault): FormErrors {
  if (status === 429) return { form: TOO_MANY };
  // Supabase says this only after the right password, so it tells a stranger nothing.
  if (code === "email_not_confirmed") return { form: "Confirm your email address first: open the link we sent you. Create the account again if you need a new link." };
  return { form: status === 400 ? "That email and password do not match. Check both and try again." : NO_ANSWER };
}

/** These answers differ between a known and an unknown address, so the visitor gets the neutral one. */
const QUIET = new Set(["user_already_exists", "email_exists", "user_not_found", "over_email_send_rate_limit", "email_address_not_authorized"]);
export const isQuiet = ({ code }: AuthFault) => code !== undefined && QUIET.has(code);

const FAULTS = new Map<string, FormErrors>([
  ["weak_password", { password: "This password is too easy to guess. Choose a longer or less common one." }],
  ["same_password", { password: "This is your present password. Choose a different one." }],
  ["email_address_invalid", { email: "This address cannot be used. Check it, or use another one." }],
  ["signup_disabled", { form: "New accounts are closed at the moment." }],
  ["email_provider_disabled", { form: "New accounts are closed at the moment." }],
  ["reauthentication_needed", { form: "This sign-in is too old to change the password. Ask for a new link." }],
]);

/** Sign-up, a reset request and a new password: the fault in our own words, never the text of the service. */
export const accountErrors = ({ status, code }: AuthFault): FormErrors =>
  FAULTS.get(code ?? "") ?? { form: status === 429 ? TOO_MANY : NO_REPLY };
