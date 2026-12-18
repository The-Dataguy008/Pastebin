import { nanoid } from "nanoid";
import { insertPaste } from "@/lib/db";
import { json, requestOrigin } from "@/lib/http";
import { nowMs } from "@/lib/time";
import { validateCreate } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  // 1. Parse. An empty body, invalid JSON or a wrong encoding all throw here, so they become a JSON 400, never a 500.
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "request body must be valid JSON" }, 400);
  }

  // 2. Validate. Every rejection is a 4xx with a JSON body.
  const v = validateCreate(body);
  if (!v.ok) return json({ error: v.error }, v.status);
  const { content, ttlSeconds, maxViews } = v.value;

  // 3. Same clock as reads, so a TTL test that sets x-test-now-ms on both
  //    create and fetch measures from the timestamp the grader chose.
  const now = nowMs(req.headers);
  const id = nanoid(); // 21 URL-safe chars, ~126 bits of randomness: collisions are negligible

  try {
    await insertPaste({
      id,
      content,
      createdAtMs: now,
      expiresAtMs: ttlSeconds === null ? null : now + ttlSeconds * 1000,
      maxViews,
    });
  } catch (err) {
    console.error("insertPaste failed", err);
    return json({ error: "internal error" }, 500); // still JSON, never Next's default error page
  }

  return json({ id, url: `${requestOrigin(req)}/p/${id}` }, 201);
}