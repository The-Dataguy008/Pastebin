import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCreateBody } from "../lib/form.ts";

const f = (content: string, ttl = "", views = "") => buildCreateBody({ content, ttl, views });

test("empty / whitespace content rejected", () => {
  assert.equal(f("").ok, false);
  assert.equal(f("  \n\t").ok, false);
});

test("blank optional fields are omitted, not sent as null", () => {
  const r = f("hi");
  assert.deepEqual(r.ok && r.body, { content: "hi" });
});

test("content sent exactly as typed", () => {
  const c = "\n  x\r\n";
  const r = f(c);
  assert.equal(r.ok && r.body.content, c);
});

test("valid numbers become integers", () => {
  const r = f("hi", " 60 ", "5");
  assert.deepEqual(r.ok && r.body, { content: "hi", ttl_seconds: 60, max_views: 5 });
});

test("bad numbers never silently become 'unlimited'", () => {
  for (const bad of ["0", "-1", "1.5", "abc", "1e", "NaN", "Infinity"]) {
    assert.equal(f("hi", bad).ok, false, `ttl=${bad}`);
    assert.equal(f("hi", "", bad).ok, false, `views=${bad}`);
  }
});

test("body round-trips through the server validator", async () => {
  const { validateCreate } = await import("../lib/validate.ts");
  const r = f("hi", "60", "2");
  assert.ok(r.ok);
  assert.equal(validateCreate(JSON.parse(JSON.stringify(r.body))).ok, true);
});