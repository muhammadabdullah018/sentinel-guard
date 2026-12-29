import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieRules, detour, orgInToken, orgOf, type Visitor } from "./app/auth/rules";

const SUPABASE = process.env.SUPABASE_URL ?? "";
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? "";

function policy(nonce: string) {
  const dev = process.env.NODE_ENV === "development";
  const live = SUPABASE ? `${SUPABASE} ${SUPABASE.replace(/^http/, "ws")}` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${dev ? " 'unsafe-eval'" : ""}`, // eval: only for Next's development reload
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' ${live}`.trim(),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export async function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = policy(nonce);
  const inbound = new Headers(request.headers);
  inbound.set("content-security-policy", csp); // Next reads the nonce from here
  let response = NextResponse.next({ request: { headers: inbound } });

  let visitor: Visitor = "signed-out";
  if (SUPABASE && KEY) {
    const supabase = createServerClient(SUPABASE, KEY, {
      cookieOptions: cookieRules(request.headers.get("host")),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies, noStore) => {
          cookies.forEach(({ name, value }) => request.cookies.set(name, value));
          inbound.set("cookie", request.cookies.toString());
          response = NextResponse.next({ request: { headers: inbound } });
          cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(noStore).forEach(([name, value]) => response.headers.set(name, value)); // no cache may keep a session
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    const org = orgOf(data.user);
    if (data.user) visitor = org ? "operator" : "guest";
    if (org) {
      // Access may have been given after sign-in. The live feed goes by the token, so it needs a new one.
      const { data: { session } } = await supabase.auth.getSession();
      if (session && orgInToken(session.access_token) !== org) await supabase.auth.refreshSession();
    }
  }

  const elsewhere = detour(request.nextUrl.pathname, visitor);
  if (elsewhere) {
    const target = NextResponse.redirect(new URL(elsewhere, request.url));
    response.cookies.getAll().forEach((c) => target.cookies.set(c));
    response = target;
  }
  response.headers.set("content-security-policy", csp);
  if (request.nextUrl.protocol === "https:") {
    response.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  }
  return response;
}

// Node.js, because Vercel Services does not run Edge code.
// Files, not pages: they need no session, so they never wait for Supabase. Fonts are inside _next/static.
export const config = { runtime: "nodejs", matcher: ["/((?!_next/static|_next/image|metal/|intro-gate.js|favicon.ico|icon.svg).*)"] };
