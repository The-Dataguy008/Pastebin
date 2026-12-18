// The single source of "now" for expiry logic. Never use DB now() or a bare Date.now() elsewhere.
export function nowMs(headers: Headers): number {
  if (process.env.TEST_MODE === "1") {
    const raw = headers.get("x-test-now-ms")?.trim();
    // Digits only: rejects "", "abc", "-5", "1e12", "12.5".
    if (raw && /^\d+$/.test(raw)) {
      const n = Number(raw);
      if (Number.isSafeInteger(n)) return n;
    }
    // Header missing or malformed: fall back to real time, the same as "absent" in the spec.
  }
  return Date.now();
}