import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "parse5";
import { pastePage, escapeText } from "../lib/html.ts";

// Walk the parsed DOM like a browser would and return <pre>'s text.
function preText(html: string): string {
  const find = (n: any): any => n.nodeName === "pre" ? n : (n.childNodes ?? []).map(find).find(Boolean);
  const text = (n: any): string => n.nodeName === "#text" ? n.value : (n.childNodes ?? []).map(text).join("");
  return text(find(parse(html)));
}
const hasElement = (html: string, tag: string) => JSON.stringify(parse(html), (k, v) => k === "parentNode" ? undefined : v).includes(`"nodeName":"${tag}"`);

const cases = [
  "hello world",
  "\nstarts with newline",
  "\n\ntwo leading newlines",
  "<script>alert(1)</script>",
  "</pre><script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  "a & b &amp; &lt; c",
  `it's "quoted"`,
  "  leading spaces\r\nCRLF\ttab\n",
  "😀 é 日本語",
];

test("browser sees exactly the original content", () => {
  // Per the HTML spec, every parser (browsers included) turns CRLF/CR into LF before parsing.
  const asBrowserSees = (c: string) => c.replace(/\r\n?/g, "\n");
  for (const c of cases) assert.equal(preText(pastePage({ content: c, remainingViews: null, expiresAt: null })), asBrowserSees(c), JSON.stringify(c));
});

test("no injected elements", () => {
  for (const c of cases) {
    const html = pastePage({ content: c, remainingViews: null, expiresAt: null });
    assert.ok(!hasElement(html, "script") && !hasElement(html, "img"), c);
  }
});

test("plain text and quotes appear verbatim in the raw HTML", () => {
  for (const c of ["hello world", "  leading spaces\r\nCRLF\ttab\n", "😀 é 日本語"]) assert.ok(pastePage({ content: c, remainingViews: null, expiresAt: null }).includes(c), c);
  assert.ok(pastePage({ content: `it's "quoted"`, remainingViews: 1, expiresAt: null }).includes(`it's "quoted"`));
  assert.equal(escapeText("<a>&"), "&lt;a&gt;&amp;");
});