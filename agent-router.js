(function(root){
 "use strict";
 function shouldUseAgentTeam(message){
  const text=String(message||"").toLowerCase().trim();
  if(!text) return false;
  return /\\b(plan|planning|organize|organise|schedule|manage|prepare|coordinate|research|compare|evaluate|design|build|create|develop|implement|troubleshoot|diagnose|analyze|analyse|strategy|project|multiple|several|step by step|complete workflow|poora|pura|saara|saare|ek saath|milkar|compare karke|planning karo|plan bana|taiyar karo)\\b/i.test(text)
   && text.length >= 18;
 }
 root.JarvisAgentRouter=Object.freeze({shouldUseAgentTeam});
 if(typeof module!=="undefined"&&module.exports) module.exports={shouldUseAgentTeam};
})(typeof window!=="undefined"?window:globalThis);
