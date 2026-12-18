// Idempotent schema setup. Runs as part of `npm run build` (so Vercel applies it
// on every deploy) and `npm run dev`. Safe to run any number of times.
import nextEnv from "@next/env";
import { neon } from "@neondatabase/serverless";

// Loads .env.local etc. for local runs. On Vercel the real env vars are already
// set, and loadEnvConfig never overrides variables that already exist.
nextEnv.loadEnvConfig(process.cwd());

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] DATABASE_URL is not set");
  process.exit(1);
}

const sql = neon(url);

try {
  // One transaction. The advisory lock means two builds hitting the same DB at
  // once (e.g. preview + production) take turns. Without it, two concurrent
  // CREATE TABLE IF NOT EXISTS can both pass the "exists?" check and one fails
  // on a catalog unique-constraint error.
  await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(727274)`,
    sql`
      CREATE TABLE IF NOT EXISTS pastes (
        id             TEXT    PRIMARY KEY,
        content        TEXT    NOT NULL CHECK (length(content) > 0),
        created_at_ms  BIGINT  NOT NULL,
        expires_at_ms  BIGINT,
        max_views      INTEGER CHECK (max_views IS NULL OR max_views >= 1),
        view_count     INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
        CONSTRAINT views_within_limit
          CHECK (max_views IS NULL OR view_count <= max_views)
      )
    `,
  ]);
  console.log("[migrate] schema ready");
} catch (err) {
  console.error("[migrate] failed:", err);
  process.exit(1); // Fail the build loudly instead of deploying a broken app.
}