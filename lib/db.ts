import "server-only";
import { neon } from "@neondatabase/serverless";

// No module-level client and no mutable state. neon() only builds a function
// that sends each query as one HTTP request, so creating it on every call costs
// almost nothing. Reading DATABASE_URL lazily also means importing this module
// during `next build` can't crash the build.
function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return neon(url);
}

// The driver returns BIGINT (int8) columns as strings, because int8 can be
// larger than JS's safe-integer range. Our ms timestamps fit, so convert here.
const toNum = (v: unknown): number | null =>
  v === null || v === undefined ? null : Number(v);

export type NewPaste = {
  id: string;
  content: string;
  createdAtMs: number;
  expiresAtMs: number | null;
  maxViews: number | null;
};

export async function insertPaste(p: NewPaste): Promise<void> {
  const sql = db();
  await sql`
    INSERT INTO pastes (id, content, created_at_ms, expires_at_ms, max_views)
    VALUES (${p.id}, ${p.content}, ${p.createdAtMs}, ${p.expiresAtMs}, ${p.maxViews})
  `;
}

export type ViewedPaste = {
  content: string;
  remainingViews: number | null; // null = unlimited
  expiresAt: string | null; // ISO 8601, null = no TTL
};

/**
 * Checks availability and counts one view in a single statement.
 * Returns null when the paste is missing, expired, or out of views. The caller
 * maps all three to 404 without needing to know which one it was.
 *
 * Why concurrent requests can't both get the last view: an UPDATE row-locks the
 * row it matches. A second UPDATE on the same row waits until the first commits,
 * then re-checks its WHERE clause against the new row (Postgres calls this the
 * EvalPlanQual recheck, and it happens under the default READ COMMITTED level).
 * With max_views = 1, the loser sees view_count = 1, fails `view_count <
 * max_views`, updates 0 rows, and gets null.
 */
export async function consumeView(
  id: string,
  nowMs: number,
): Promise<ViewedPaste | null> {
  const sql = db();
  const rows = await sql`
    UPDATE pastes
       SET view_count = view_count + 1
     WHERE id = ${id}
       AND (expires_at_ms IS NULL OR expires_at_ms > ${nowMs})
       AND (max_views     IS NULL OR view_count < max_views)
    RETURNING content, expires_at_ms, max_views, view_count
  `;
  if (rows.length === 0) return null;

  const r = rows[0];
  const maxViews = toNum(r.max_views);
  const expiresAtMs = toNum(r.expires_at_ms);
  return {
    content: r.content as string,
    remainingViews: maxViews === null ? null : maxViews - Number(r.view_count),
    expiresAt: expiresAtMs === null ? null : new Date(expiresAtMs).toISOString(),
  };
}

/** For /api/healthz: proves the DB is reachable and the table exists. */
export async function pingDb(): Promise<boolean> {
  try {
    const sql = db();
    await sql`SELECT 1 FROM pastes LIMIT 1`;
    return true;
  } catch {
    return false;
  }
}