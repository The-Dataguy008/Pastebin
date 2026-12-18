import { pingDb } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DB_TIMEOUT_MS = 3000;

export async function GET() {
  // The spec says "must return 200" AND "should reflect DB access". So the
  // status stays 200 and the DB state goes in the body. A 503 when the DB is
  // unreachable would break the "must" to satisfy the "should".
  const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), DB_TIMEOUT_MS));
  const dbOk = await Promise.race([pingDb(), timeout]);
  return json({ ok: dbOk });
}