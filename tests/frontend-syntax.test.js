import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

test("all inline JavaScript in the JARVIS dashboard parses", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script\\s*>/gi)]
    .map(match => match[1])
    .filter(source => source.trim());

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
