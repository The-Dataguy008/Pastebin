import { consumeView } from "@/lib/db";
import { isValidId, json } from "@/lib/http";
import { nowMs } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOT_FOUND = { error: "paste not found" } as const;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidId(id)) return json(NOT_FOUND, 404);

  try {
    const paste = await consumeView(id, nowMs(req.headers));
    // Missing, expired and out-of-views all look the same: no information leaks
    // about which one it was, and the spec requires 404 for all three.
    if (!paste) return json(NOT_FOUND, 404);

    return json({
      content: paste.content,
      remaining_views: paste.remainingViews,
      expires_at: paste.expiresAt,
    });
  } catch (err) {
    console.error("consumeView failed", err);
    return json({ error: "internal error" }, 500);
  }
}

// If HEAD isn't exported, Next answers HEAD by running GET, which would use up a
// view for a request that returns no body (uptime checkers, link unfurlers).
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}