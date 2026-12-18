import { consumeView } from "@/lib/db";
import { HTML_HEADERS, notFoundPage, pastePage } from "@/lib/html";
import { isValidId } from "@/lib/http";
import { nowMs } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response(notFoundPage(), { status: 404, headers: HTML_HEADERS });

// A route handler, not page.tsx. That guarantees exactly one consumeView per
// request (no generateMetadata or prefetch running a second one) and a real 404
// status (with streaming, notFound() can arrive after a 200 has already been sent).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidId(id)) return notFound();

  try {
    const paste = await consumeView(id, nowMs(req.headers)); // HTML views count too
    if (!paste) return notFound();
    return new Response(pastePage(paste), { status: 200, headers: HTML_HEADERS });
  } catch (err) {
    console.error("consumeView failed", err);
    return new Response("Internal error", { status: 500, headers: { ...HTML_HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
  }
}

// Same reason as the API route: without this, HEAD runs GET and uses up a view.
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}