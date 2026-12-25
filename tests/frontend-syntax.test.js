import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

test("all inline JavaScript in the JARVIS dashboard parses", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const scripts = [];
  let cursor = 0;

  while (true) {
    const openingTag = html.indexOf("<script", cursor);
    if (openingTag === -1) break;
    const openingEnd = html.indexOf(">", openingTag);
    if (openingEnd === -1) break;
    const closingTag = html.indexOf("</script>", openingEnd + 1);
    if (closingTag === -1) break;
    const source = html.slice(openingEnd + 1, closingTag);
    if (source.trim()) scripts.push(source);
    cursor = closingTag + "</script>".length;
  }

  assert.ok(scripts.length > 0, "Expected at least one inline script in index.html");

  scripts.forEach((source, index) => {
    const result = spawnSync(process.execPath, ["--check"], {
      input: source,
      encoding: "utf8"
    });

    assert.equal(
      result.status,
      0,
      `Inline script ${index + 1} has a syntax error:\\n${result.stderr || result.stdout}`
    );
  });
});

test("all inline click handlers point to existing functions and element IDs are unique", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const declared = new Set(
    [...html.matchAll(/(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g)]
      .map(match => match[1])
  );
  const handlers = [...html.matchAll(/\bonclick=["']([^"']+)["']/gi)]
    .map(match => match[1]);
  assert.ok(handlers.length > 0, "Expected inline click handlers");

  for (const handler of handlers) {
    const name = handler.match(/^\s*([A-Za-z_$][\w$]*)\s*\(/)?.[1];
    assert.ok(name && declared.has(name), "Click handler has no matching function: " + handler);
  }

  const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, "HTML element IDs must be unique");
});


test("chat UI preserves server-generated titles and ignores stale chat responses", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("async function sendMessage()");
  const end = html.indexOf("\\nasync function saveMemory()", start);
  assert.ok(start >= 0 && end > start, "sendMessage function must exist");
  const source = html.slice(start, end);
  assert.doesNotMatch(source, /title\\s*:\\s*message\\.slice\\(0,\\s*60\\)/, "UI must not overwrite the server-normalized first-message title");
  assert.match(source, /chatRequestId\\s*!==\\s*threadLoadRequestId/, "chat responses must be ignored after switching threads");
  assert.match(source, /catch\\(e\\)\\s*\\{[\\s\\S]*chatRequestId\\s*!==\\s*threadLoadRequestId/, "stale chat errors must not appear in the active thread");
});
