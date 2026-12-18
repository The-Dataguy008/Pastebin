import { NextResponse } from "next/server";

// Every API response goes through here: always JSON, and never cached.
// A cached GET /api/pastes/:id would be served without reaching the view counter.
export function json(data: unknown, status = 200, extra?: Record<string, string>) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...extra },
  });
}

// Anything that can't be a nanoid can't exist, so callers can 404 without a DB round trip.
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const isValidId = (id: string) => ID_RE.test(id);

// Origin taken from the request itself, so the same code is correct on
// localhost, *.vercel.app, preview URLs and custom domains. Nothing is hardcoded.
export function requestOrigin(req: Request): string {
  const h = req.headers;
  // Proxy headers can be comma-separated lists ("https, http"). The first value is the client-facing one.
  const first = (v: string | null) => v?.split(",")[0]?.trim() || null;
  const fallback = new URL(req.url);
  const host = first(h.get("x-forwarded-host")) ?? first(h.get("host")) ?? fallback.host;
  const proto = first(h.get("x-forwarded-proto")) ?? fallback.protocol.replace(":", "");
  return `${proto}://${host}`;
}