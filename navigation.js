(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const state = { map:null, marker:null, accuracy:null, route:null, watchId:null, destination:null, destinationName:"", lastFix:null, heading:null, lastReroute:0, lastSpokenStep:-1, routeSteps:[], routePending:false, active:false, follow:true };
  const status = message => { const node=$("navStatus"); if(node) node.textContent=message; };
  const fmtDistance = metres => metres >= 1000 ? (metres/1000).toFixed(1)+" km" : Math.round(metres)+" m";
  const speak = message => { if(!("speechSynthesis" in window)) return; window.speechSynthesis.cancel(); const utterance=new SpeechSynthesisUtterance(message); utterance.lang="en-IN"; window.speechSynthesis.speak(utterance); };
  const coords = p => [Number(p.latitude),Number(p.longitude)];
  const haversine = (a,b) => { const rad=x=>x*Math.PI/180, dLat=rad(b[0]-a[0]), dLon=rad(b[1]-a[1]); const h=Math.sin(dLat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dLon/2)**2; return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h)); };
  function ensureMap() {
    if(state.map) { setTimeout(()=>state.map.invalidateSize(),120); return; }
    if(!window.L) { status("Map library could not load. Check internet and reload."); return; }
    state.map=L.map("jarvisLiveMap",{zoomControl:true,rotate:true,rotateControl:true,touchRotate:true,bearing:0,pitch:0}).setView([12.9716,77.5946],12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'}).addTo(state.map);
    state.marker=L.marker([12.9716,77.5946],{icon:L.divIcon({className:"jarvis-position-icon",html:'<div class="nav-arrow">▲</div>',iconSize:[34,34],iconAnchor:[17,17]})}).addTo(state.map);
    state.accuracy=L.circle([12.9716,77.5946],{radius:35,color:"#36d9ff",weight:1,fillOpacity:.08}).addTo(state.map);
  }
  async function geocode(query) {
    const response=await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q="+encodeURIComponent(query),{headers:{"Accept":"application/json"}});
    if(!response.ok) throw new Error("Place search is unavailable right now.");
    const results=await response.json();
    if(!results.length) throw new Error("Destination not found. Try a more complete place name.");
    return {latitude:Number(results[0].lat),longitude:Number(results[0].lon),label:results[0].display_name};
  }
  async function routeTo(destination, explicitStart=null) {
    if(!state.lastFix && !explicitStart) throw new Error("Waiting for your GPS location. Allow location permission first.");
    if(state.routePending) return;
    state.routePending=true;
    try {
    const start=explicitStart || state.lastFix, end=destination;
    const url="https://router.project-osrm.org/route/v1/driving/"+start.longitude+","+start.latitude+";"+end.longitude+","+end.latitude+"?overview=full&geometries=geojson&steps=true";
    const response=await fetch(url);
    if(!response.ok) throw new Error("Route service is unavailable. Try again in a moment.");
    const data=await response.json();
    if(data.code!=="Ok" || !data.routes?.length) throw new Error("No driving route was found.");
    const route=data.routes[0];
    if(state.route) state.map.removeLayer(state.route);
    state.route=L.geoJSON(route.geometry,{style:{color:"#19bfff",weight:7,opacity:.88,lineCap:"round"}}).addTo(state.map);
    state.routeSteps=(route.legs||[]).flatMap(leg=>leg.steps||[]);
    state.destination=end;
    state.map.fitBounds(state.route.getBounds(),{padding:[35,35]});
    $("navDistance").textContent=fmtDistance(route.distance);
    $("navEta").textContent=Math.max(1,Math.round(route.duration/60))+" min";
    $("navNextTurn").textContent=instructionFor(state.routeSteps[0]) || "Continue on the highlighted route";
    state.lastSpokenStep=-1;
    status("Route ready • "+(state.destinationName||"Destination")+" • GPS follow is active");
    updateGoogleMapsLink();
    } finally { state.routePending=false; }
  }
  function updateGoogleMapsLink() {
    const link=$("navGoogleMaps");
    if(!link || !state.destination) return;
    const url=new URL("https://www.google.com/maps/dir/");
    url.searchParams.set("api","1");
    url.searchParams.set("destination",state.destination.latitude+","+state.destination.longitude);
    url.searchParams.set("travelmode","driving");
    if(state.lastFix) url.searchParams.set("origin",state.lastFix.latitude+","+state.lastFix.longitude);
    link.href=url.toString();
  }
  function instructionFor(step) {
    const maneuver=step?.maneuver||{};
    const modifier=String(maneuver.modifier||"").replace(/_/g," ");
    const street=step?.name ? " onto "+step.name : "";
    if(maneuver.type==="arrive") return "You have arrived at your destination.";
    if(maneuver.type==="depart") return "Start driving"+street+".";
    if(maneuver.type==="roundabout" || maneuver.type==="rotary") return "At the roundabout, take the "+(modifier||"next")+" exit"+street+".";
    if(maneuver.type==="turn" || maneuver.type==="continue" || maneuver.type==="new name" || maneuver.type==="fork" || maneuver.type==="merge" || maneuver.type==="on ramp" || maneuver.type==="off ramp") return (modifier ? "Turn "+modifier : "Continue")+street+".";
    if(maneuver.type==="end of road") return "At the end of the road, turn "+(modifier||"ahead")+street+".";
    return "Continue"+street+".";
  }
  function updateManeuver(position) {
    if(!state.routeSteps.length) return;
    let nearest=-1, best=Infinity;
    state.routeSteps.forEach((step,index)=>{ const loc=step.maneuver?.location; if(!loc) return; const d=haversine([position.latitude,position.longitude],[loc[1],loc[0]]); if(d<best){best=d;nearest=index;} });
    if(nearest<0) return;
    const step=state.routeSteps[nearest], remaining=Math.max(0,step.distance||0);
    $("navNextTurn").textContent=instructionFor(step)+(best<100?" • approaching":"");
    if(best<75 && nearest!==state.lastSpokenStep) { state.lastSpokenStep=nearest; const instruction=step.maneuver?.instruction; if(instruction) speak(instruction); }
  }
  async function onPosition(position) {
    const p={latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy_m:position.coords.accuracy};
    state.lastFix=p; window.jarvisCurrentLocation=p;
    ensureMap();
    const point=coords(p);
    state.marker.setLatLng(point);
    state.accuracy.setLatLng(point).setRadius(Math.max(8,Math.min(100,Number(p.accuracy_m)||25)));
    $("navGpsAccuracy").textContent="GPS ±"+Math.round(p.accuracy_m||0)+" m";
    if(state.follow) state.map.setView(point,Math.max(state.map.getZoom(),16),{animate:true});
    updateGoogleMapsLink();
    if(state.destination && !state.route) {
      try { await routeTo(state.destination); } catch(error) { status(error.message); }
    } else if(state.destination && state.route) {
      updateManeuver(p);
      const routePoints=state.route.getLatLngs().flat();
      let nearest=Infinity;
      for(let i=0;i<routePoints.length;i+=Math.max(1,Math.floor(routePoints.length/120))) nearest=Math.min(nearest,haversine(point,[routePoints[i].lat,routePoints[i].lng]));
      if(nearest>65 && Date.now()-state.lastReroute>12000) {
        state.lastReroute=Date.now();
        status("Off route • recalculating route...");
        try { await routeTo(state.destination); speak("Route updated."); } catch(error) { status(error.message); }
      }
    }
    if(!state.active) status("GPS connected • "+$("navGpsAccuracy").textContent);
  }
  function onPositionError(error) {
    const messages={1:"Location permission denied. Allow location for this site in Chrome.",2:"GPS location unavailable. Turn on phone location and internet.",3:"GPS timed out. Move outdoors and retry."};
    status(messages[error.code]||"Could not read GPS location.");
  }
  function startGps() {
    if(!navigator.geolocation) { status("This browser does not support GPS."); return; }
    if(state.watchId!==null) navigator.geolocation.clearWatch(state.watchId);
    status("Waiting for high-accuracy GPS fix...");
    state.watchId=navigator.geolocation.watchPosition(onPosition,onPositionError,{enableHighAccuracy:true,maximumAge:1000,timeout:20000});
    state.active=true;
  }
  async function startDestination(query, originQuery=null) {
    ensureMap();
    showNavigation();
    const input=$("navDestination");
    if(input && query) input.value=query;
    const value=(query||input?.value||"").trim();
    if(!value) { status("Enter a destination first."); return; }
    state.destinationName=value;
    startGps();
    status("Finding destination: "+value+" ...");
    try {
      const destination=await geocode(value);
      const explicitOrigin=originQuery ? await geocode(originQuery) : null;
      state.destinationName=value;
      const marker=L.marker(coords(destination)).addTo(state.map).bindPopup(destination.label);
      if(state.destinationMarker) state.map.removeLayer(state.destinationMarker);
      state.destinationMarker=marker;
      if(explicitOrigin) {
        await routeTo(destination,explicitOrigin);
        state.map.fitBounds(L.latLngBounds([coords(explicitOrigin),coords(destination)]),{padding:[35,35]});
      } else if(state.lastFix) await routeTo(destination);
      else { state.destination=destination; state.map.setView(coords(destination),14); status("Destination found. Waiting for GPS to calculate route."); }
    } catch(error) { status(error.message); }
  }
  function refreshMap() {
    ensureMap();
    setTimeout(()=>{if(state.map) state.map.invalidateSize();},120);
  }
  function showNavigation() {
    if(typeof window.showTab==="function") window.showTab("navigation");
    refreshMap();
  }
  function stop() {
    if(state.watchId!==null) navigator.geolocation.clearWatch(state.watchId);
    state.watchId=null; state.active=false; status("Navigation stopped. GPS tracking is off.");
  }
  function toggleFollow() {
    state.follow=!state.follow;
    $("navFollow").textContent=state.follow?"AUTO-FOLLOW: ON":"AUTO-FOLLOW: OFF";
    if(state.follow && state.lastFix) state.map.setView(coords(state.lastFix),17,{animate:true});
  }
  function locate() { if(state.lastFix) state.map.setView(coords(state.lastFix),17,{animate:true}); else startGps(); }
  function openTrafficNavigation() {
    if(!state.destination) { status("Choose a destination first."); return; }
    updateGoogleMapsLink();
    window.open($("navGoogleMaps").href,"_blank","noopener");
  }
  function onHeading(event) {
    const heading=Number(event.webkitCompassHeading ?? (event.alpha===null?NaN:360-event.alpha));
    if(!Number.isFinite(heading)) return;
    state.heading=heading;
    const arrow=document.querySelector("#jarvisLiveMap .nav-arrow");
    if(arrow) arrow.style.transform="rotate("+heading+"deg)";
    if(state.map && typeof state.map.setBearing==="function") {
      state.map.setBearing(-heading,{animate:true,duration:0.35});
      state.map.setPitch(24);
    }
    $("navHeading").textContent="HEADING "+Math.round(heading)+"° • HEADING-UP";
  }
  function enableCompass() {
    const request=window.DeviceOrientationEvent?.requestPermission;
    if(typeof request==="function") request.call(DeviceOrientationEvent).then(result=>{if(result==="granted") window.addEventListener("deviceorientation",onHeading,true); else status("Compass permission was not granted.");}).catch(()=>status("Compass is unavailable."));
    else window.addEventListener("deviceorientationabsolute" in window?"deviceorientationabsolute":"deviceorientation",onHeading,true);
  }
  function init() {
    ensureMap();
    $("navStart").addEventListener("click",()=>startDestination($("navDestination").value));
    $("navStop").addEventListener("click",stop);
    $("navFollow").addEventListener("click",toggleFollow);
    $("navLocate").addEventListener("click",locate);
    $("navCompass").addEventListener("click",enableCompass);
    $("navTraffic").addEventListener("click",openTrafficNavigation);
    $("navDestination").addEventListener("keydown",event=>{if(event.key==="Enter") startDestination($("navDestination").value);});
  }
  window.JarvisNavigation={init,startDestination,showNavigation,refreshMap,stop};
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",init); else init();
})();