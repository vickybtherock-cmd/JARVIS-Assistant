import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedOrigin } from "../worker.js";

test("accepts only the configured JARVIS web origins", () => {
  assert.equal(isAllowedOrigin("https://vickybtherock-cmd.github.io"), true);
  assert.equal(isAllowedOrigin("https://jarvis-assistant-test.vickybtherock.workers.dev"), true);
  assert.equal(isAllowedOrigin("https://attacker.example"), false);
  assert.equal(isAllowedOrigin("null"), false);
  assert.equal(isAllowedOrigin(""), false);
});
