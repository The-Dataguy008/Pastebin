"use client";

import { useState, type FormEvent } from "react";
import { buildCreateBody } from "@/lib/form";

type Status =
  | { kind: "idle" }
  | { kind: "ok"; url: string }
  | { kind: "error"; message: string };

export default function Home() {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); // runs only after the browser's own checks (required, min, step) pass
    const form = e.currentTarget;
    const fd = new FormData(form);
    const built = buildCreateBody({
      content: String(fd.get("content") ?? ""),
      ttl: String(fd.get("ttl") ?? ""),
      views: String(fd.get("views") ?? ""),
    });
    if (!built.ok) return setStatus({ kind: "error", message: built.error });

    setSubmitting(true);
    setCopied(false);
    try {
      const res = await fetch("/api/pastes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(built.body),
      });
      // A response from outside our code (e.g. Vercel's 413 page for huge
      // bodies) may not be JSON. Don't let parsing it crash the UI.
      const data = await res.json().catch(() => null);
      if (!res.ok || typeof data?.url !== "string") {
        setStatus({ kind: "error", message: data?.error ?? `Request failed (HTTP ${res.status}).` });
      } else {
        setStatus({ kind: "ok", url: data.url });
        form.reset();
      }
    } catch {
      setStatus({ kind: "error", message: "Couldn't reach the server. Check your connection and try again." });
    } finally {
      setSubmitting(false);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard can be blocked (e.g. over http). The link is still visible to copy by hand.
    }
  }

  return (
    <main style={s.main}>
      <h1>Pastebin-Lite</h1>
      <form onSubmit={onSubmit} style={s.form}>
        <label style={s.label}>
          Content
          <textarea name="content" required rows={12} style={s.textarea} placeholder="Paste text here…" />
        </label>

        <div style={s.row}>
          <label style={s.label}>
            Expires after (seconds)
            <input name="ttl" type="number" min={1} step={1} inputMode="numeric" placeholder="Never" style={s.input} />
          </label>
          <label style={s.label}>
            Max views
            <input name="views" type="number" min={1} step={1} inputMode="numeric" placeholder="Unlimited" style={s.input} />
          </label>
        </div>

        <button type="submit" disabled={submitting} style={s.button}>
          {submitting ? "Creating…" : "Create paste"}
        </button>
      </form>

      {status.kind === "error" && (
        <p role="alert" style={s.error}>{status.message}</p>
      )}
      {status.kind === "ok" && (
        <div role="status" style={s.success}>
          <p style={{ margin: 0 }}>Paste created. Share this link:</p>
          <p style={{ margin: ".5rem 0", wordBreak: "break-all" }}>
            {/* Plain link, no prefetch: opening the paste may use up a view. */}
            <a href={status.url}>{status.url}</a>
          </p>
          <button type="button" onClick={() => copy(status.url)} style={s.small}>
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}
    </main>
  );
}

const s = {
  main: { fontFamily: "system-ui, sans-serif", maxWidth: 800, margin: "2rem auto", padding: "0 1rem" },
  form: { display: "flex", flexDirection: "column", gap: "1rem" },
  row: { display: "flex", gap: "1rem", flexWrap: "wrap" },
  label: { display: "flex", flexDirection: "column", gap: ".35rem", fontWeight: 600, flex: 1 },
  textarea: { fontFamily: "ui-monospace, monospace", fontSize: 14, padding: ".75rem", fontWeight: 400 },
  input: { padding: ".5rem", fontSize: 14, fontWeight: 400 },
  button: { padding: ".7rem 1.2rem", fontSize: 15, cursor: "pointer", alignSelf: "flex-start" },
  small: { padding: ".35rem .8rem", cursor: "pointer" },
  error: { color: "#b00020", background: "#fdecee", padding: ".75rem 1rem", borderRadius: 6 },
  success: { background: "#e8f5e9", padding: ".75rem 1rem", borderRadius: 6, marginTop: "1rem" },
} satisfies Record<string, React.CSSProperties>;