// HTML for /p/:id, built by hand so every byte that reaches the browser is visible here.

// Inside a text node, only & and < can start markup. > is escaped by convention.
// Quotes are deliberately left alone: they're harmless in text, and leaving them
// means a paste like `it's "fine"` appears verbatim in the HTML source.
export function escapeText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Defense in depth: even if escaping were somehow wrong, the browser refuses to run any script.
export const HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
} as const;

const STYLE = `body{font-family:system-ui,sans-serif;max-width:900px;margin:2rem auto;padding:0 1rem}
pre{white-space:pre-wrap;word-wrap:break-word;background:#f5f5f5;padding:1rem;border-radius:6px}
.meta{color:#666;font-size:.9rem}a{color:#0366d6}`;

function layout(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeText(title)}</title><style>${STYLE}</style></head>
<body>${body}</body></html>`;
}

export function pastePage(p: { content: string; remainingViews: number | null; expiresAt: string | null }) {
  const meta = [
    p.remainingViews === null ? null : `Views remaining: ${p.remainingViews}`,
    p.expiresAt === null ? null : `Expires: ${p.expiresAt}`,
  ].filter(Boolean).join(" · ");

  // The "\n" right after <pre> matters: the HTML parser drops ONE newline
  // directly after <pre>. Adding our own means it drops ours, and a paste that
  // starts with a blank line keeps it.
  return layout(
    "Paste",
    `<h1>Paste</h1>${meta ? `<p class="meta">${escapeText(meta)}</p>` : ""}
<pre>\n${escapeText(p.content)}</pre>
<p><a href="/">Create a new paste</a></p>`,
  );
}

export function notFoundPage() {
  return layout(
    "Paste unavailable",
    `<h1>Paste unavailable</h1>
<p>This paste doesn't exist, has expired, or has reached its view limit.</p>
<p><a href="/">Create a new paste</a></p>`,
  );
}