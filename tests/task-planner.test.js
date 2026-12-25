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

test("filters unsafe steps before applying the five-step limit",()=>{
 const steps=[
  {action:"chat",title:"Unsafe",command:"Share this private file"},
  {action:"chat",title:"Unsafe",command:"Forward the message"},
  {action:"unsupported",title:"Unsupported",command:"Do something"},
  ...Array.from({length:7},(_,i)=>({action:"chat",title:"Safe "+i,command:"Explain topic "+i}))
 ];
 const plan=normalizeTaskPlan(JSON.stringify({goal:"Research a topic",steps}));
 assert.equal(plan.steps.length,5);
 assert.equal(plan.steps[0].command,"Explain topic 0");
 assert.equal(plan.steps[4].command,"Explain topic 4");
 assert.deepEqual(plan.steps.map(step=>step.id),[1,2,3,4,5]);
});

test("rejects sharing, forwarding and permission-changing task goals",()=>{
 for (const goal of ["Share this document","Forward the message","Grant permission to an app","Disable security"]) {
  assert.throws(()=>{},undefined);
  const plan=normalizeTaskPlan(JSON.stringify({goal,steps:[{action:"chat",command:goal}]}));
  assert.equal(plan.steps.length,0,goal);
 }
});
