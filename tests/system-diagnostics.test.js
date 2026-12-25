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
  assert.equal(event.source, "[URL]");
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

import { normalizeRepairDiagnosis } from "../worker.js";
test("repair diagnosis always requires human approval", () => {
 const result = normalizeRepairDiagnosis(JSON.stringify({ summary:"Repeated network failure", likely_cause:"API unavailable", recommended_steps:["Check Worker deployment"], risk:"low" }));
 assert.equal(result.risk,"low"); assert.equal(result.requires_human_approval,true); assert.equal(result.automatic_code_changes_allowed,false); assert.equal(result.recommended_steps.length,1);
});
test("malformed diagnosis fails safely", () => {
 const result = normalizeRepairDiagnosis("not JSON"); assert.equal(result.risk,"high"); assert.equal(result.requires_human_approval,true); assert.deepEqual(result.recommended_steps,[]);
});


import { validateNearbyLocation } from "../worker.js";

test("nearby search requires accurate GPS coordinates", () => {
  assert.equal(validateNearbyLocation(null), null);
  assert.equal(validateNearbyLocation({ latitude: 19.076, longitude: 72.8777 }), null);
  assert.equal(validateNearbyLocation({ latitude: 19.076, longitude: 72.8777, accuracy_m: 12000 }), null);
  assert.equal(validateNearbyLocation({ latitude: 200, longitude: 77.5, accuracy_m: 20 }), null);
  assert.deepEqual(
    validateNearbyLocation({ latitude: 12.9716, longitude: 77.5946, accuracy_m: 45 }),
    { latitude: 12.9716, longitude: 77.5946 }
  );
});


import { restoreChronologicalOrder } from "../worker.js";
test("conversation history returns the latest descending rows in chronological order", () => {
 const rows = [{id:30},{id:20},{id:10}];
 assert.deepEqual(restoreChronologicalOrder(rows).map(row => row.id), [10,20,30]);
 assert.deepEqual(restoreChronologicalOrder(null), []);
});


import { normalizeArchiveSearchQuery } from "../worker.js";
test("archive search query is normalized and bounded", () => {
 assert.equal(normalizeArchiveSearchQuery("  JARVIS   hotel   plan  "), "JARVIS hotel plan");
 assert.equal(normalizeArchiveSearchQuery("x".repeat(200)).length, 120);
 assert.equal(normalizeArchiveSearchQuery("   "), "");
});
