(() => {
 "use strict";
 const APPS = {
  youtube:{aliases:["youtube","you tube","yt"],packageName:"com.google.android.youtube",url:"https://www.youtube.com/"},
  chrome:{aliases:["chrome","google chrome","browser"],packageName:"com.android.chrome",url:"https://www.google.com/"},
  maps:{aliases:["maps","google maps","map"],packageName:"com.google.android.apps.maps",url:"https://maps.google.com/"},
  whatsapp:{aliases:["whatsapp","whats app","wa"],packageName:"com.whatsapp",url:"https://www.whatsapp.com/"},
  instagram:{aliases:["instagram","insta"],packageName:"com.instagram.android",url:"https://www.instagram.com/"},
  gmail:{aliases:["gmail","google mail"],packageName:"com.google.android.gm",url:"https://mail.google.com/"},
  messages:{aliases:["messages","message","sms"],packageName:"com.google.android.apps.messaging",url:"https://messages.google.com/"},
  phone:{aliases:["phone","dialer","call app"],packageName:"com.google.android.dialer",url:"https://support.google.com/phoneapp/"},
  playstore:{aliases:["play store","playstore","google play"],packageName:"com.android.vending",url:"https://play.google.com/store"},
  camera:{aliases:["camera"],packageName:"com.android.camera",url:"https://support.google.com/camera/"},
  settings:{aliases:["settings","phone settings"],packageName:"com.android.settings",url:"https://support.google.com/android/"},
  photos:{aliases:["google photos","photos"],packageName:"com.google.android.apps.photos",url:"https://photos.google.com/"},
  calendar:{aliases:["calendar","google calendar"],packageName:"com.google.android.calendar",url:"https://calendar.google.com/"},
  drive:{aliases:["drive","google drive"],packageName:"com.google.android.apps.docs",url:"https://drive.google.com/"},
  telegram:{aliases:["telegram"],packageName:"org.telegram.messenger",url:"https://web.telegram.org/"},
  spotify:{aliases:["spotify"],packageName:"com.spotify.music",url:"https://open.spotify.com/"}
 };
 const entries=Object.entries(APPS).flatMap(([id,app])=>app.aliases.map(alias=>({id,alias}))).sort((a,b)=>b.alias.length-a.alias.length);
 function normalize(value){return String(value||"").toLowerCase().normalize("NFKC").replace(/[’']/g,"").replace(/[^a-z0-9\u0900-\u097f]+/g," ").trim().replace(/\s+/g," ");}
 function parseAppLaunchCommand(message){
  const text=normalize(message).replace(/^(?:(?:hey )?jarvis )/i,"").replace(/^(?:please |can you |could you )/i,"").replace(/[.!?।]+$/g,"").trim();
  let target=text.replace(/^(?:open|launch|start|kholo|khol do|chalao|chala do|shuru karo|shuru kar do)\s+/i,"").replace(/\s+(?:open|launch|start|kholo|khol do|chalao|chala do|shuru karo|shuru kar do)$/i,"").trim();
  target=target.replace(/^(?:the |my )/,"").replace(/ app$/,"").trim();
  const match=entries.find(item=>target===normalize(item.alias));
  return match?{id:match.id,alias:match.alias,...APPS[match.id]}:null;
 }
 function buildAndroidIntentUrl(app){
  if(!app||!app.packageName||!app.url)throw new Error("Unsupported app target.");
  const fallback=encodeURIComponent(app.url);
  const webUrl=app.url.startsWith("https://")?app.url:"https://www.google.com/";
  return "intent://"+webUrl.replace(/^https:\/\//i,"")+"#Intent;scheme=https;package="+app.packageName+";S.browser_fallback_url="+fallback+";end";
 }
 const api={parseAppLaunchCommand,buildAndroidIntentUrl,supportedApps:Object.keys(APPS)};
 globalThis.JarvisAppLauncher=api;
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
})();