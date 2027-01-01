import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const js = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

test("HTML references existing local assets", () => {
  assert.match(html, /href=["']styles\.css["']/);
  assert.match(html, /src=["']inventory-core\.js["']/);
  assert.match(html, /src=["']app\.js["']/);
  assert.match(html, /href=["']manifest\.webmanifest["']/);
  assert.ok(existsSync(new URL("../styles.css", import.meta.url)));
  assert.ok(existsSync(new URL("../inventory-core.js", import.meta.url)));
  assert.ok(existsSync(new URL("../app.js", import.meta.url)));
  assert.ok(existsSync(new URL("../manifest.webmanifest", import.meta.url)));
  assert.ok(existsSync(new URL("../service-worker.js", import.meta.url)));
});

test("HTML document declares Persian and right-to-left layout", () => {
  assert.match(html, /<html[^>]*lang=["']fa["']/i);
  assert.match(html, /<html[^>]*dir=["']rtl["']/i);
});

test("HTML contains no duplicate element IDs", () => {
  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size, "Duplicate HTML id found");
});

test("every literal DOM ID used by the app exists in HTML", () => {
  const ids = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]));
  const references = [...js.matchAll(/\$\(["']([^"']+)["']\)/g)].map((match) => match[1]);
  const missing = [...new Set(references)].filter((id) => !ids.has(id));
  assert.deepEqual(missing, [], "JavaScript references missing HTML IDs");
});

test("stylesheet is present and non-empty", () => {
  assert.ok(css.trim().length > 0);
});
