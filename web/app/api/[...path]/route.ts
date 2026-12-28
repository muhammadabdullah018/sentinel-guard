import { NextResponse, type NextRequest } from "next/server";
import { configured, serverSupabase } from "@/lib/server";

const API = process.env.SENTINEL_API ?? "http://127.0.0.1:8000";

// Everything the browser may ask for, and how the API is told who is asking.
const ROUTES: Record<string, "key" | "operator"> = {
  "POST scan": "key",
  "GET events": "key",
  "GET events/export": "key",
  "GET settings": "operator",
  "PUT settings": "operator",
  "GET keys/active": "operator",
  "POST keys/regenerate": "operator",
  "GET usage": "operator",
  "GET lab/report": "operator",
  "POST lab/evade": "operator",
};

const MAX_BODY = 256 * 1024;

/** Origin "null" or a broken header is refused, not an error. */
function sameOrigin(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");
    return Boolean(origin) && new URL(origin!).host === request.headers.get("host");
  } catch {
    return false;
  }
}

const fail = (status: number, error_code: string, message: string) => NextResponse.json({ error_code, message }, { status });

async function forward(request: NextRequest, { params }: { params: { path: string[] } }) {
  const path = params.path.join("/");
  const kind = ROUTES[`${request.method} ${path}`];
  if (!kind) return fail(404, "not_found", "There is nothing at this address.");
  // Another website must not be able to act with the operator's cookies.
  if (request.method !== "GET" && !sameOrigin(request)) {
    return fail(403, "wrong_origin", "This request did not come from the dashboard.");
  }
  // Stop large bodies here, before they are read into memory. The API checks the size again.
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (request.method !== "GET" && (!Number.isFinite(declared) || declared > MAX_BODY)) {
    return fail(413, "body_too_large", "The request is larger than 256 KB.");
  }
  if (!configured) return fail(503, "not_configured", "Supabase is not set up yet. Fill in .env and restart.");
  const supabase = serverSupabase();
  const { data: user } = await supabase.auth.getUser();
  const { data } = await supabase.auth.getSession();
  if (!user.user || !data.session) return fail(401, "not_signed_in", "Sign in again.");
  const bearer = { authorization: `Bearer ${data.session.access_token}` };

  try {
    let access: Record<string, string> = bearer;
    if (kind === "key") {
      // The browser never sees this key.
      const answer = await fetch(`${API}/keys/active`, { headers: bearer, cache: "no-store", signal: AbortSignal.timeout(20_000) });
      if (!answer.ok) return relay(answer);
      access = { "x-api-key": (await answer.json()).key };
    }
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    const answer = await fetch(`${API}/${path}${request.nextUrl.search}`, {
      method: request.method,
      headers: { ...access, ...(hasBody ? { "content-type": request.headers.get("content-type") ?? "" } : {}) },
      body: hasBody ? await readLimited(request) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(path === "events/export" ? 180_000 : 20_000),
    });
    return relay(answer);
  } catch (error) {
    if (error instanceof TooLarge) return fail(413, "body_too_large", "The request is larger than 256 KB.");
    return fail(503, "api_unreachable", "The scoring service is not running. Start it and try again.");
  }
}

/** A body sent without its size, read only up to the limit. */
async function readLimited(request: NextRequest) {
  const reader = request.body?.getReader();
  const parts: BlobPart[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = reader ? await reader.read() : { done: true, value: undefined };
    if (done || !value) break;
    size += value.length;
    if (size > MAX_BODY) {
      await reader!.cancel();
      throw new TooLarge();
    }
    parts.push(value as Uint8Array<ArrayBuffer>);
  }
  return new Blob(parts);
}

class TooLarge extends Error {}

function relay(answer: Response) {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const name of ["content-type", "content-disposition", "retry-after", "x-total-count"]) {
    const value = answer.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new NextResponse(answer.body, { status: answer.status, headers });
}

export { forward as GET, forward as POST, forward as PUT };
