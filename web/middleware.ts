import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = new Set(["/login", "/welcome", "/how-it-works", "/security", "/research", "/about", "/privacy", "/terms", "/intro-gate.js"]);

const SUPABASE = process.env.SUPABASE_URL ?? "";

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

  let signedIn = false;
  if (SUPABASE) {
    const supabase = createServerClient(SUPABASE, process.env.SUPABASE_PUBLISHABLE_KEY ?? "", {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies) => {
          cookies.forEach(({ name, value }) => request.cookies.set(name, value));
          inbound.set("cookie", request.cookies.toString());
          response = NextResponse.next({ request: { headers: inbound } });
          cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    signedIn = Boolean(data.user);
  }

  const path = request.nextUrl.pathname;
  // The public site and its gate script are open to everyone; a signed-out visit to "/" lands on /welcome.
  const open = PUBLIC.has(path) || path.startsWith("/api/");
  if (!signedIn && !open) {
    const target = NextResponse.redirect(new URL(path === "/" ? "/welcome" : "/login", request.url));
    response.cookies.getAll().forEach((c) => target.cookies.set(c));
    response = target;
  } else if (signedIn && path === "/login") {
    const target = NextResponse.redirect(new URL("/", request.url));
    response.cookies.getAll().forEach((c) => target.cookies.set(c));
    response = target;
  }
  response.headers.set("content-security-policy", csp);
  if (request.nextUrl.protocol === "https:") {
    response.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"] };
