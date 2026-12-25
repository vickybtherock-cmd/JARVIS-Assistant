import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTaskPlan } from "../worker.js";

test("accepts only supported, bounded safe steps",()=>{
 const plan=normalizeTaskPlan(JSON.stringify({goal:"Research and open maps",steps:[
  {action:"search",title:"Research",command:"Search web for Bengaluru weather"},
  {action:"map",title:"Map",command:"Show map of Cubbon Park"},
  {action:"unsupported",title:"No",command:"Do something"}
 ]}));
 assert.equal(plan.steps.length,2);
 assert.equal(plan.requires_approval,true);
 assert.equal(plan.status,"ready_for_approval");
});

test("rejects side-effect commands and limits plans to five steps",()=>{
 const steps=Array.from({length:8},(_,i)=>({action:"chat",title:"Step",command:i===0?"Send a message to Rahul":"Explain step "+i}));
 const plan=normalizeTaskPlan(JSON.stringify({steps}));
 assert.equal(plan.steps.length,4);
});

test("malformed or unsupported plans require clarification",()=>{
 assert.equal(normalizeTaskPlan("not json").status,"needs_clarification");
 const plan=normalizeTaskPlan(JSON.stringify({steps:[{action:"delete",command:"delete files"},{action:"chat",command:"Pay bill"}]}));
 assert.equal(plan.steps.length,0);
});