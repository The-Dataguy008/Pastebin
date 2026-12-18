// Turns raw form strings into the POST /api/pastes body. Pure, so it's tested directly.
// The server stays the authority on validity. These checks only give instant feedback,
// and they must never let through anything the server would treat differently.

export type FormFields = { content: string; ttl: string; views: string };
export type Built = { ok: true; body: Record<string, unknown> } | { ok: false; error: string };

export function buildCreateBody(f: FormFields): Built {
  if (f.content.trim() === "") return { ok: false, error: "Paste content can't be empty." };

  // content goes out exactly as typed: no trimming, no newline normalization.
  const body: Record<string, unknown> = { content: f.content };

  const optional: [key: string, raw: string, label: string][] = [
    ["ttl_seconds", f.ttl, "Expiry (seconds)"],
    ["max_views", f.views, "Max views"],
  ];
  for (const [key, raw, label] of optional) {
    const t = raw.trim();
    if (t === "") continue; // blank = no limit, so the key is omitted entirely
    const n = Number(t);
    // Without this check, "abc" becomes NaN, and JSON.stringify(NaN) is null,
    // which the server reads as "no limit". The user would silently get an
    // unlimited paste, so reject it here.
    if (!Number.isInteger(n) || n < 1) {
      return { ok: false, error: `${label} must be a whole number of at least 1.` };
    }
    body[key] = n;
  }
  return { ok: true, body };
}