import test from "node:test";
import assert from "node:assert/strict";
import { normalizeDiagnosticEvent } from "../worker.js";

test("normalizes browser error metadata and restricts event types", () => {
  const event = normalizeDiagnosticEvent({
    type: "unhandledrejection",
    message: "Request failed",
    source: "https://example.com/app.js?token=private",
    line: 42
  });
  assert.equal(event.type, "unhandledrejection");
  assert.equal(event.message, "Request failed");
  assert.equal(event.source, "https://example.com/app.js");
  assert.equal(event.line, 42);
});

test("redacts credentials and URLs from diagnostic messages", () => {
  const event = normalizeDiagnosticEvent({
    type: "unexpected",
    message: "token=abc123 password:hello Bearer secret-token https://private.example/path"
  });
  assert.equal(event.type, "error");
  assert.doesNotMatch(event.message, /abc123|hello|secret-token|private\.example/);
  assert.match(event.message, /REDACTED/);
});

test("limits diagnostic fields and rejects invalid line numbers", () => {
  const event = normalizeDiagnosticEvent({
    type: "resource",
    message: "x".repeat(800),
    source: "y".repeat(300),
    line: -1
  });
  assert.equal(event.message.length, 500);
  assert.equal(event.source.length, 180);
  assert.equal(event.line, null);
});
