(() => {
"use strict";
const $=id=>document.getElementById(id);
const state={map:null,marker:null,accuracy:null,route:null,destinationMarker:null,watchId:null,destination:null,destinationName:"",lastFix:null,previousFix:null,lastSpeed:0,heading:null,lastReroute:0,lastSpokenStep:-1,routeSteps:[],routePending:false,active:false,follow:true,mode:"car",fullscreen:false,originalParent:null,placeholder:null,tileFallback:false};
const MODE={car:{label:"Car",note:"Road route estimate from the routing service; live traffic is not included."},motorcycle:{label:"Motorcycle",note:"Bike route time comes from the road-routing service, not your live GPS speed."},walking:{label:"Walking",note:"Pedestrian route and estimated walking time."},transit:{label:"Public transport",note:"For current public transport timings, open Google Maps."}};
const status=m=>{if($("navStatus"))$("navStatus").textContent=m;};
const dist=m=>m>=1000?(m/1000).toFixed(1)+" km":Math.round(m)+" m";
const duration=s=>{let n=Math.max(1,Math.round(s/60)),h=Math.floor(n/60),m=n%60;return h?h+" hr "+(m?m+" min":""):n+" min";};
const clock=d=>new Intl.DateTimeFormat("en-IN",{hour:"numeric",minute:"2-digit",hour12:true}).format(d);
const speak=m=>{if(!("speechSynthesis"in window))return;window.speechSynthesis.cancel();let u=new SpeechSynthesisUtterance(m);u.lang="en-IN";window.speechSynthesis.speak(u);};
const coords=p=>[+p.latitude,+p.longitude];
const hav=(a,b)=>{let r=x=>x*Math.PI/180,dl=r(b[0]-a[0]),dn=r(b[1]-a[1]),h=Math.sin(dl/2)**2+Math.cos(r(a[0]))*Math.cos(r(b[0]))*Math.sin(dn/2)**2;return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));};
function ensureMap(){
 if(state.map){setTimeout(()=>state.map.invalidateSize(),150);return;}
 if(!window.L){status("Map library could not load. Check internet and reload.");return;}
 state.map=L.map("jarvisLiveMap",{zoomControl:true,rotate:true,rotateControl:true,touchRotate:true,bearing:0,pitch:0}).setView([12.9716,77.5946],12);
 // Key-free public street tiles: no Google/MapTiler token or billing key is required.
 const street=L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; OpenStreetMap contributors',crossOrigin:true});
 const voyager=L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",{subdomains:"abcd",maxZoom:20,attribution:'&copy; OpenStreetMap contributors &copy; CARTO',crossOrigin:true});
 let tileFallbackTimer=setTimeout(()=>{if(!state.tileFallback&&state.map&&!state.map.hasLayer(street)){return;}},9000);
 street.on("tileload",()=>{clearTimeout(tileFallbackTimer);});
 street.on("tileerror",()=>{if(state.tileFallback)return;state.tileFallback=true;clearTimeout(tileFallbackTimer);if(state.map.hasLayer(street))state.map.removeLayer(street);voyager.addTo(state.map);status("Street tiles unavailable; switched to alternate key-free map.");});
 voyager.on("tileerror",()=>status("Map tiles are temporarily unavailable. Check internet and reload; no API key is needed."));
 street.addTo(state.map);
 state.marker=L.marker([12.9716,77.5946],{icon:L.divIcon({className:"jarvis-position-icon",html:'<div class="nav-arrow">▲</div>',iconSize:[38,38],iconAnchor:[19,19]})}).addTo(state.map);
 state.accuracy=L.circle([12.9716,77.5946],{radius:35,color:"#36d9ff",weight:1,fillOpacity:.08}).addTo(state.map);
 $("jarvisLiveMap").addEventListener("click",()=>{if(!state.fullscreen)openFullscreen();});
}
async function geocode(q){let r=await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q="+encodeURIComponent(q),{headers:{Accept:"application/json"}});if(!r.ok)throw Error("Place search is unavailable.");let a=await r.json();if(!a.length)throw Error("Destination not found. Try a fuller place name.");return{latitude:+a[0].lat,longitude:+a[0].lon,label:a[0].display_name};}
function decode6(s){let i=0,lat=0,lng=0,out=[];while(i<s.length){let v=0,sh=0,b;do{b=s.charCodeAt(i++)-63;v|=(b&31)<<sh;sh+=5;}while(b>=32&&i<s.length);lat+=(v&1)?~(v>>1):(v>>1);v=0;sh=0;do{b=s.charCodeAt(i++)-63;v|=(b&31)<<sh;sh+=5;}while(b>=32&&i<s.length);lng+=(v&1)?~(v>>1):(v>>1);out.push([lat/1e6,lng/1e6]);}return out;}
async function fetchRoute(a,b,mode){
 if(mode==="walking"){let body={locations:[{lat:a.latitude,lon:a.longitude},{lat:b.latitude,lon:b.longitude}],costing:"pedestrian",units:"kilometers",directions_options:{units:"kilometers"}};let r=await fetch("https://valhalla1.openstreetmap.de/route?json="+encodeURIComponent(JSON.stringify(body)));if(!r.ok)throw Error("Walking route service unavailable. Try Google Maps.");let d=await r.json(),leg=d.trip?.legs?.[0],sum=d.trip?.summary;if(!leg||!sum)throw Error("No pedestrian route found.");return{points:decode6(leg.shape),distance:+sum.length*1000,duration:+sum.time,steps:leg.maneuvers||[],provider:"OpenStreetMap pedestrian routing"};}
 let u="https://router.project-osrm.org/route/v1/driving/"+a.longitude+","+a.latitude+";"+b.longitude+","+b.latitude+"?overview=full&geometries=geojson&steps=true&alternatives=true",r=await fetch(u);if(!r.ok)throw Error("Road route service unavailable.");let d=await r.json();if(d.code!=="Ok"||!d.routes?.length)throw Error("No road route found.");let x=d.routes[0];return{points:x.geometry.coordinates.map(p=>[p[1],p[0]]),distance:x.distance,duration:x.duration,steps:(x.legs||[]).flatMap(l=>l.steps||[]),provider:"OSRM road routing"};
}
function mode(){return $("navVehicle")?.value||"car";}
function updateMode(){state.mode=mode();$("navModeNote").textContent=MODE[state.mode].note;$("navVehicleMetric").textContent=MODE[state.mode].label.toUpperCase();$("navMapMode").textContent=MODE[state.mode].label.toUpperCase()+" • "+(state.active?"GPS ACTIVE":"GPS STANDBY");}
async function routeTo(end,origin=null){
 if(!state.lastFix&&!origin)throw Error("Waiting for GPS. Allow location permission first.");
 if(state.routePending)return;state.routePending=true;
 try{let start=origin||state.lastFix,m=state.mode;if(m==="transit"){updateGoogle();openMaps();return;}let x=await fetchRoute(start,end,m);if(!x.points.length)throw Error("Route geometry unavailable.");
 if(state.route)state.map.removeLayer(state.route);state.route=L.polyline(x.points,{color:"#19cfff",weight:8,opacity:.94,lineCap:"round",lineJoin:"round"}).addTo(state.map);state.routeSteps=x.steps;state.destination=end;
 const secs=Math.max(60,+x.duration||0);
 state.map.fitBounds(state.route.getBounds(),{padding:state.fullscreen?[55,55]:[35,35]});
 $("navDistance").textContent=dist(x.distance);$("navEta").textContent=duration(secs)+" • "+clock(new Date(Date.now()+secs*1000));
 $("navNextTurn").textContent=instruction(x.steps[0])||"Continue on highlighted route";
 $("navTripDetail").innerHTML="<strong>ROUTE DETAILS</strong><br>Vehicle: "+MODE[m].label+"<br>Routing estimate: "+duration(secs)+"<br>Distance: "+dist(x.distance)+"<br>Route source: "+x.provider+"<br><strong>Live traffic:</strong> Not included.";
 state.lastSpokenStep=-1;status("Route ready • "+state.destinationName+" • "+dist(x.distance)+" • "+duration(secs));updateGoogle();
 }finally{state.routePending=false;}
}
function updateGoogle(){let a=$("navGoogleMaps");if(!a||!state.destination)return;let u=new URL("https://www.google.com/maps/dir/");u.searchParams.set("api","1");u.searchParams.set("destination",state.destination.latitude+","+state.destination.longitude);u.searchParams.set("travelmode",state.mode==="walking"?"walking":state.mode==="transit"?"transit":"driving");if(state.lastFix)u.searchParams.set("origin",state.lastFix.latitude+","+state.lastFix.longitude);a.href=u.toString();}
function instruction(s){if(!s)return"";if(s.instruction)return s.instruction;let m=s.maneuver||{},d=String(m.modifier||"").replace(/_/g," "),street=s.name?" onto "+s.name:"";if(m.type==="arrive")return"You have arrived.";if(m.type==="depart")return"Start driving"+street+".";return(d?"Turn "+d:"Continue")+street+".";}
function updateTurn(p){if(!state.routeSteps.length)return;let ix=-1,best=Infinity;state.routeSteps.forEach((s,i)=>{let l=s.maneuver?.location;if(!l)return;let d=hav([p.latitude,p.longitude],[l[1],l[0]]);if(d<best){best=d;ix=i;}});if(ix<0)return;$("navNextTurn").textContent=instruction(state.routeSteps[ix])+(best<100?" • approaching":"");if(best<75&&ix!==state.lastSpokenStep){state.lastSpokenStep=ix;speak(instruction(state.routeSteps[ix]));}}
function liveSpeed(pos,p){
 let speed=Number(pos.coords.speed);
 if(Number.isFinite(speed)&&speed>=0){state.lastSpeed=speed*3.6;return state.lastSpeed;}
 const prev=state.previousFix,now=pos.timestamp||Date.now();
 if(prev){const seconds=(now-prev.time)/1000,meters=hav([prev.latitude,prev.longitude],[p.latitude,p.longitude]);if(seconds>=1&&seconds<=12&&meters/seconds<55&&p.accuracy_m<45)state.lastSpeed=meters/seconds*3.6;}
 return state.lastSpeed;
}
function onPosition(pos){
 let p={latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy_m:pos.coords.accuracy};const now=pos.timestamp||Date.now();state.lastFix=p;window.jarvisCurrentLocation=p;
 const speed=liveSpeed(pos,p);state.previousFix={...p,time:now};
 ensureMap();let pt=coords(p);state.marker.setLatLng(pt);state.accuracy.setLatLng(pt).setRadius(Math.max(8,Math.min(100,+p.accuracy_m||25)));
 $("navGpsAccuracy").textContent="GPS ±"+Math.round(p.accuracy_m||0)+" m";$("navSpeed").textContent=speed.toFixed(1)+" km/h";$("navFullscreenSpeed").textContent="GPS "+speed.toFixed(1)+" km/h";
 if(state.follow)state.map.setView(pt,Math.max(state.map.getZoom(),16),{animate:true});
 updateGoogle();
 if(state.destination&&!state.route)routeTo(state.destination).catch(e=>status(e.message));
 else if(state.destination&&state.route){updateTurn(p);let pts=state.route.getLatLngs().flat(),near=Infinity;for(let i=0;i<pts.length;i+=Math.max(1,Math.floor(pts.length/120)))near=Math.min(near,hav(pt,[pts[i].lat,pts[i].lng]));if(near>65&&Date.now()-state.lastReroute>12000){state.lastReroute=Date.now();status("Off route • recalculating...");routeTo(state.destination).then(()=>speak("Route updated.")).catch(e=>status(e.message));}}
 if(!state.active)status("GPS connected • "+$("navGpsAccuracy").textContent);$("navMapMode").textContent=MODE[state.mode].label.toUpperCase()+" • GPS ACTIVE";
}
function gpsError(e){status(({1:"Location permission denied. Allow location in Chrome.",2:"GPS unavailable. Turn on phone location and internet.",3:"GPS timed out. Try outdoors."})[e.code]||"Could not read GPS.");}
function startGps(){if(!navigator.geolocation){status("This browser does not support GPS.");return;}if(state.watchId!==null)navigator.geolocation.clearWatch(state.watchId);status("Waiting for high-accuracy GPS...");state.watchId=navigator.geolocation.watchPosition(onPosition,gpsError,{enableHighAccuracy:true,maximumAge:1000,timeout:20000});state.active=true;}
async function startDestination(q,from=null){ensureMap();showNavigation();let val=(q||$("navDestination").value||"").trim();if(!val){status("Enter a destination first.");return;}$("navDestination").value=val;state.destinationName=val;updateMode();let end=await geocode(val);state.destination=end;if(state.destinationMarker)state.map.removeLayer(state.destinationMarker);state.destinationMarker=L.marker(coords(end)).addTo(state.map).bindPopup(end.label);if(state.mode==="transit"){updateGoogle();openMaps();return;}startGps();status("Destination found • waiting for GPS fix...");if(from){let start=await geocode(from);await routeTo(end,start);}else if(state.lastFix)await routeTo(end);else state.map.setView(coords(end),14);}
function showNavigation(){if(typeof window.showTab==="function")window.showTab("navigation");refreshMap();}
function refreshMap(){ensureMap();setTimeout(()=>state.map?.invalidateSize(),150);}
function stop(){if(state.watchId!==null)navigator.geolocation.clearWatch(state.watchId);state.watchId=null;state.active=false;$("navMapMode").textContent=MODE[state.mode].label.toUpperCase()+" • GPS STOPPED";status("Navigation stopped. GPS tracking is off.");}
function follow(){state.follow=!state.follow;$("navFollow").textContent=state.follow?"AUTO-FOLLOW: ON":"AUTO-FOLLOW: OFF";$("navFullscreenFollow").textContent=state.follow?"◎ FOLLOW: ON":"◎ FOLLOW: OFF";if(state.follow&&state.lastFix)state.map.setView(coords(state.lastFix),17,{animate:true});}
function locate(){if(state.lastFix)state.map.setView(coords(state.lastFix),17,{animate:true});else startGps();}
function openMaps(){if(!state.destination){status("Choose a destination first.");return;}updateGoogle();window.open($("navGoogleMaps").href,"_blank","noopener");}
function heading(e){let h=Number(e.webkitCompassHeading??(e.alpha===null?NaN:360-e.alpha));if(!Number.isFinite(h))return;state.heading=h;let a=document.querySelector("#jarvisLiveMap .nav-arrow");if(a)a.style.transform="rotate("+h+"deg)";if(state.map?.setBearing)state.map.setBearing(-h,{animate:true,duration:.35});$("navHeading").textContent="HEADING "+Math.round(h)+"° • HEADING-UP";}
function compass(){let req=window.DeviceOrientationEvent?.requestPermission;if(typeof req==="function")req.call(DeviceOrientationEvent).then(v=>v==="granted"?window.addEventListener("deviceorientation",heading,true):status("Compass permission denied.")).catch(()=>status("Compass unavailable."));else window.addEventListener("deviceorientationabsolute"in window?"deviceorientationabsolute":"deviceorientation",heading,true);}
function openFullscreen(){if(state.fullscreen)return;const map=$("jarvisLiveMap"),host=$("jarvisMapFullscreen");if(!map||!host)return;state.originalParent=map.parentNode;state.placeholder=document.createComment("JARVIS map position");state.originalParent.insertBefore(state.placeholder,map);host.appendChild(map);host.classList.add("active");document.body.classList.add("jarvis-map-fullscreen");state.fullscreen=true;setTimeout(()=>{state.map?.invalidateSize(true);if(state.follow&&state.lastFix)state.map.setView(coords(state.lastFix),17,{animate:false});},180);}
function closeFullscreen(){if(!state.fullscreen)return;const map=$("jarvisLiveMap"),host=$("jarvisMapFullscreen");if(state.placeholder?.parentNode)state.placeholder.parentNode.insertBefore(map,state.placeholder);state.placeholder?.remove();host.classList.remove("active");document.body.classList.remove("jarvis-map-fullscreen");state.fullscreen=false;setTimeout(()=>state.map?.invalidateSize(true),180);}
function init(){ensureMap();$("navStart").addEventListener("click",()=>startDestination($("navDestination").value).catch(e=>status(e.message)));$("navStop").addEventListener("click",stop);$("navFollow").addEventListener("click",follow);$("navLocate").addEventListener("click",locate);$("navCompass").addEventListener("click",compass);$("navTraffic").addEventListener("click",openMaps);$("navVehicle").addEventListener("change",()=>{updateMode();if(state.destination&&state.lastFix)routeTo(state.destination).catch(e=>status(e.message));});$("navZoomIn").addEventListener("click",()=>state.map?.zoomIn());$("navZoomOut").addEventListener("click",()=>state.map?.zoomOut());$("navNorth").addEventListener("click",()=>{state.map?.setBearing?.(0,{animate:true});$("navHeading").textContent="NORTH UP";});$("navDestination").addEventListener("keydown",e=>{if(e.key==="Enter")startDestination($("navDestination").value).catch(x=>status(x.message));});$("navFullscreenOpen").addEventListener("click",openFullscreen);$("navFullscreenClose").addEventListener("click",closeFullscreen);$("navFullscreenFollow").addEventListener("click",follow);$("navFullscreenLocate").addEventListener("click",locate);$("navFullscreenNorth").addEventListener("click",()=>{state.map?.setBearing?.(0,{animate:true});$("navHeading").textContent="NORTH UP";});document.addEventListener("keydown",e=>{if(e.key==="Escape")closeFullscreen();});updateMode();}
window.JarvisNavigation={init,startDestination,showNavigation,refreshMap,stop,openFullscreen,closeFullscreen};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();