import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAgentMissionGoal } from "../worker.js";

test("normalizes House Party mission input and bounds its length",()=>{
 assert.equal(normalizeAgentMissionGoal("  Build   a safe plan\nfor my devices  "),"Build a safe plan for my devices");
 assert.equal(normalizeAgentMissionGoal(null),"");
 assert.equal(normalizeAgentMissionGoal("x".repeat(1200)).length,1000);
});
