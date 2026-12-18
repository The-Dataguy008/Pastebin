// Validation for POST /api/pastes. Pure function, no I/O, so it can be tested directly.

export const LIMITS = {
  MAX_CONTENT_BYTES: 1_000_000, // under Vercel's 4.5 MB request-body cap, so WE answer with JSON
  MAX_VIEWS: 2_147_483_647, // Postgres INTEGER max (matches the schema)
  MAX_TTL_SECONDS: 100 * 365 * 24 * 3600, // keeps now + ttl*1000 far inside Number.MAX_SAFE_INTEGER
} as const;

export type CreateInput = {
  content: string;
  ttlSeconds: number | null;
  maxViews: number | null;
};

export type Result =
  | { ok: true; value: CreateInput }
  | { ok: false; status: 400 | 413; error: string };

const fail = (error: string, status: 400 | 413 = 400): Result => ({ ok: false, status, error });

function optionalPositiveInt(
  body: Record<string, unknown>,
  key: string,
  max: number,
): { ok: true; value: number | null } | { ok: false; error: string } {
  // Missing key and explicit null both mean "not provided". Many clients
  // serialize an unset optional field as null, so rejecting null would fail real clients.
  if (!(key in body) || body[key] === null) return { ok: true, value: null };
  const v = body[key];
  // typeof first: rejects "60", true, [], {}. isInteger then rejects 1.5.
  // JSON can't encode NaN or Infinity, so those never arrive.
  if (typeof v !== "number" || !Number.isInteger(v)) {
    return { ok: false, error: `${key} must be an integer` };
  }
  if (v < 1) return { ok: false, error: `${key} must be >= 1` };
  if (v > max) return { ok: false, error: `${key} must be <= ${max}` };
  return { ok: true, value: v };
}

export function validateCreate(body: unknown): Result {
  // Valid JSON is not necessarily an object: null, [], "x", and 5 all parse.
  // Without this check, reading body.content on null throws and you get a 500.
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail("body must be a JSON object");
  }
  const b = body as Record<string, unknown>;

  const content = b.content;
  if (typeof content !== "string") return fail("content is required and must be a string");
  if (content.trim().length === 0) return fail("content must not be empty");

  // Postgres TEXT cannot hold U+0000. JSON can ("\u0000"), so without this check
  // the INSERT fails with a 500 instead of a 4xx.
  if (content.includes("\u0000")) return fail("content must not contain NUL characters");

  // A lone UTF-16 surrogate ("\ud800") is valid in JSON and in a JS string, but it
  // isn't valid Unicode and can't be encoded as UTF-8 for the database.
  if (!content.isWellFormed()) return fail("content must be valid Unicode text");

  if (Buffer.byteLength(content, "utf8") > LIMITS.MAX_CONTENT_BYTES) {
    return fail(`content exceeds ${LIMITS.MAX_CONTENT_BYTES} bytes`, 413);
  }

  const ttl = optionalPositiveInt(b, "ttl_seconds", LIMITS.MAX_TTL_SECONDS);
  if (!ttl.ok) return fail(ttl.error);
  const mv = optionalPositiveInt(b, "max_views", LIMITS.MAX_VIEWS);
  if (!mv.ok) return fail(mv.error);

  // content is stored EXACTLY as received. trim() is used only for the
  // emptiness check: leading and trailing whitespace and newlines are part of the paste.
  return { ok: true, value: { content, ttlSeconds: ttl.value, maxViews: mv.value } };
}