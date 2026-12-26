import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
const {shouldUseAgentTeam}=require("../agent-router.js");

test("routes complex natural-language missions to specialist agents",()=>{
 assert.equal(shouldUseAgentTeam("Jarvis, plan my week and organize my priorities"),true);
 assert.equal(shouldUseAgentTeam("Compare these options and prepare a complete workflow"),true);
 assert.equal(shouldUseAgentTeam("hello"),false);
 assert.equal(shouldUseAgentTeam("what time is it"),false);
});
