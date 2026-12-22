
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import { getDatabase, ref, get, set, onValue, remove, push, query, limitToLast, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBHKrEeKpc1OXHq1mJ8SGNntcycHmL2-ms",
  authDomain: "bike-ride-safety.firebaseapp.com",
  databaseURL: "https://bike-ride-safety-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "bike-ride-safety",
  appId: "1:94458871321:web:4ad3fe918e047081717488"
};

const $ = id => document.getElementById(id);
const SESSION_KEY = "bike-ride-safety-session-v1";
const COLORS = ["#f0a23b","#3998f5","#a477f2","#2cbd86","#ed6c55","#e2c94f","#35b9c7","#e879b5","#91bd54","#8b9cf0"];

const state = {
  user:null, code:"", name:"", leaderUid:"", isLeader:false,
  watchId:null, map:null, markers:new Map(),
  unsubscribe:null, chatUnsubscribe:null,
  lastAlert:false, selectedUid:null, latestRiders:{},
  chatOpen:false, unread:0, seenChatIds:new Set(),
  lastGpsWrite:0, lastChatAt:0
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

function setStatus(text){ $("connection").textContent = text; }

function cleanCode(v){
  return v.trim().toUpperCase().replace(/[^A-Z0-9-]/g,"").slice(0,20);
}

function distanceMeters(a,b){
  const rad=n=>n*Math.PI/180;
  const R=6371000;
  const dLat=rad(b.lat-a.lat);
  const dLng=rad(b.lng-a.lng);
  const x=Math.sin(dLat/2)**2+
    Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.sqrt(x));
}

function colorFor(uid){
  let hash=0;
  for(let i=0;i<uid.length;i++) hash=(hash*31+uid.charCodeAt(i))|0;
  return COLORS[Math.abs(hash)%COLORS.length];
}

function safeText(value){
  return String(value??"").replace(/[&<>"']/g,c=>({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

function formatTime(value){
  if(!value)return "just now";
  return new Date(value).toLocaleTimeString([],{
    hour:"2-digit",minute:"2-digit"
  });
}

function saveSession(){
  localStorage.setItem(SESSION_KEY,JSON.stringify({
    code:state.code,name:state.name,
    leaderUid:state.leaderUid,isLeader:state.isLeader
  }));
}

function clearSession(){
  localStorage.removeItem(SESSION_KEY);
}

function initMap(){
  if(state.map)return;
  state.map=L.map("map",{zoomControl:true}).setView([19.076,72.8777],10);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{
    maxZoom:19,
    attribution:"© OpenStreetMap"
  }).addTo(state.map);
}

function markerFor(uid,rider){
  if(typeof rider.lat!=="number"||typeof rider.lng!=="number")return;

  const color=colorFor(uid);
  const name=rider.name||"Rider";
  const isLeader=uid===state.leaderUid;

  const html=`<div class="pin-wrap">
    <div class="pin-dot" style="background:${color}">
      <span>${isLeader?"★":"●"}</span>
    </div>
    <div class="pin-label">${safeText(name)}${isLeader?" · Leader":""}</div>
  </div>`;

  const icon=L.divIcon({
    className:"rider-pin",
    html,
    iconSize:[90,52],
    iconAnchor:[14,25],
    popupAnchor:[0,-24]
  });

  const popup=`<strong>${safeText(name)}${isLeader?" · Leader":""}</strong><br>
    ${safeText(rider.bike||"Bike not specified")}<br>
    <small>GPS accuracy: ±${Math.round(rider.accuracy||0)} m</small>`;

  if(state.markers.has(uid)){
    state.markers.get(uid)
      .setLatLng([rider.lat,rider.lng])
      .setIcon(icon)
      .setPopupContent(popup);
  }else{
    state.markers.set(uid,
      L.marker([rider.lat,rider.lng],{icon})
        .addTo(state.map).bindPopup(popup)
    );
  }
}

function locateRider(uid){
  const rider=state.latestRiders[uid];
  if(!rider||typeof rider.lat!=="number")return;

  state.selectedUid=uid;
  state.map.flyTo(
    [rider.lat,rider.lng],
    Math.max(state.map.getZoom(),15),
    {duration:.7}
  );

  const marker=state.markers.get(uid);
  if(marker)marker.openPopup();
  renderRiderList();
}

function showAlert(message){
  $("alertBox").textContent=message;
  $("alertBox").classList.remove("hidden");

  if("vibrate" in navigator)navigator.vibrate([250,120,250]);

  if(Notification.permission==="granted"){
    new Notification("Bike Ride Safety",{body:message});
  }
}

function clearAlert(){
  $("alertBox").classList.add("hidden");
  $("alertBox").textContent="";
}

function activateRide(){
  $("setup").classList.add("hidden");
  $("ridePanel").classList.remove("hidden");
  $("rideTitle").textContent=`Ride ${state.code}`;
  $("roleText").textContent=state.isLeader
    ?"★ You are the Leader":"Following the Leader";
  $("chatGroupLabel").textContent=`Ride ${state.code}`;

  setStatus("Connected");
  initMap();
  setTimeout(()=>state.map.invalidateSize(),180);

  listenToRiders();
  listenToChat();
  startGps();
}

async function enterRide(create){
  const name=$("name").value.trim();
  const code=cleanCode($("group").value);

  if(!name||!code){
    alert("Enter your name and group code.");
    return;
  }

  const ageValue=$("age").value.trim();
  const age=ageValue?Number(ageValue):null;

  if(age!==null&&(!Number.isInteger(age)||age<16||age>99)){
    alert("Enter a valid age (16–99), or leave it blank.");
    return;
  }

  const profile={
    name,
    age,
    bloodGroup:$("bloodGroup").value||"",
    bike:$("bike").value.trim()
  };

  try{
    setStatus("Connecting…");

    const credential=auth.currentUser
      ?{user:auth.currentUser}
      :await signInAnonymously(auth);

    state.user=credential.user;
    state.name=name;
    state.code=code;

    const leaderRef=ref(db,`rides/${code}/leaderUid`);
    const leaderSnap=await get(leaderRef);

    if(create){
      if(leaderSnap.exists()){
        alert("This group code already exists. Choose another code.");
        setStatus("Not joined");
        return;
      }

      state.leaderUid=state.user.uid;
      state.isLeader=true;
      await set(leaderRef,state.user.uid);

    }else{
      if(!leaderSnap.exists()){
        alert("Ride code not found. Ask your Leader to create it first.");
        setStatus("Not joined");
        return;
      }

      state.leaderUid=leaderSnap.val();
      state.isLeader=state.user.uid===state.leaderUid;
    }

    await set(
      ref(db,`rides/${code}/members/${state.user.uid}`),
      {...profile,joinedAt:serverTimestamp()}
    );

    saveSession();
    activateRide();

    if(Notification.permission==="default"){
      await Notification.requestPermission();
    }

  }catch(err){
    console.error("Ride entry error:",err);
    setStatus("Connection error");
    alert("Could not join: "+err.message);
  }
}

function renderRiderList(){
  const list=$("riderList");
  list.innerHTML="";

  const entries=Object.entries(state.latestRiders);

  $("riderCount").textContent=entries.length;
  $("riderCountChip").textContent=entries.length;
  $("riderSubtext").textContent=entries.length
    ?"Tap a rider card to focus their location"
    :"Waiting for rider GPS";

  entries.sort(([a],[b])=>
    a===state.leaderUid?-1:b===state.leaderUid?1:0
  );

  entries.forEach(([uid,r])=>{
    const color=colorFor(uid);
    const li=document.createElement("li");

    li.style.setProperty("--rider-color",color);
    li.classList.toggle("selected",state.selectedUid===uid);
    li.setAttribute("role","button");
    li.setAttribute("tabindex","0");

    const main=document.createElement("div");
    main.className="rider-main";

    const swatch=document.createElement("span");
    swatch.className="rider-swatch";

    const text=document.createElement("div");
    text.style.minWidth="0";

    const name=document.createElement("div");
    name.className="rider-name";
    name.textContent=(r.name||"Rider")+
      (uid===state.leaderUid?" · Leader":"");

    const meta=document.createElement("small");
    meta.className="rider-meta";
    meta.textContent=r.bike||"Bike not specified";

    text.append(name,meta);
    main.append(swatch,text);

    const right=document.createElement("div");
    right.className="rider-right";

    const age=document.createElement("strong");
    age.textContent=typeof r.lat==="number"
      ?`±${Math.round(r.accuracy||0)} m`
      :"No GPS";

    const status=document.createElement("small");
    status.textContent=r.updatedAt
      ?`Updated ${formatTime(r.updatedAt)}`
      :"Waiting for GPS";

    const tag=document.createElement("div");
    tag.className="locate-tag";
    tag.textContent="TAP TO LOCATE ↗";

    right.append(age,status,tag);
    li.append(main,right);

    li.addEventListener("click",()=>locateRider(uid));
    li.addEventListener("keydown",e=>{
      if(e.key==="Enter"||e.key===" "){
        e.preventDefault();
        locateRider(uid);
      }
    });

    list.append(li);
  });
}

function listenToRiders(){
  if(state.unsubscribe)state.unsubscribe();

  const ridersRef=ref(db,`rides/${state.code}/locations`);

  state.unsubscribe=onValue(ridersRef,snap=>{
    state.latestRiders=snap.val()||{};

    Object.entries(state.latestRiders).forEach(([uid,r])=>{
      markerFor(uid,r);
    });

    for(const [uid,marker] of state.markers){
      if(!state.latestRiders[uid]){
        state.map.removeLayer(marker);
        state.markers.delete(uid);
      }
    }

    renderRiderList();

    const leader=state.latestRiders[state.leaderUid];
    if(!leader||!state.user)return;

    if(state.isLeader){
      let far=null,farDist=0;

      Object.entries(state.latestRiders).forEach(([uid,r])=>{
        if(uid===state.leaderUid||typeof r.lat!=="number")return;

        const d=distanceMeters(leader,r);

        if(d>2000&&d>farDist){
          far={r};
          farDist=d;
        }
      });

      if(far){
        $("leaderDistance").textContent=
          (farDist/1000).toFixed(2)+" km";

        if(!state.lastAlert){
          showAlert(
            `${far.r.name||"A rider"} is ${(farDist/1000).toFixed(2)} km away from you.`
          );
        }

        state.lastAlert=true;

      }else{
        state.lastAlert=false;
        clearAlert();
        $("leaderDistance").textContent="Within 2 km";
      }

    }else{
      const me=state.latestRiders[state.user.uid];

      if(me&&typeof me.lat==="number"&&typeof leader.lat==="number"){
        const d=distanceMeters(me,leader);

        $("leaderDistance").textContent=(d/1000).toFixed(2)+" km";

        if(d>2000){
          if(!state.lastAlert){
            showAlert(
              `You are ${(d/1000).toFixed(2)} km away from the Leader.`
            );
          }
          state.lastAlert=true;
        }else{
          state.lastAlert=false;
          clearAlert();
        }
      }
    }

  },err=>{
    setStatus("Database error");
    console.error("Location listener:",err);
  });
}

function startGps(){
  if(!navigator.geolocation){
    alert("This browser does not support GPS location.");
    return;
  }

  if(state.watchId!==null){
    navigator.geolocation.clearWatch(state.watchId);
  }

  $("gpsState").textContent="Requesting";

  state.watchId=navigator.geolocation.watchPosition(async pos=>{
    const {latitude:lat,longitude:lng,accuracy}=pos.coords;

    $("gpsState").textContent=`±${Math.round(accuracy)}m`;

    const now=Date.now();
    if(now-state.lastGpsWrite<2500)return;
    state.lastGpsWrite=now;

    try{
      await set(
        ref(db,`rides/${state.code}/locations/${state.user.uid}`),
        {
          name:state.name,
          lat,lng,accuracy,
          updatedAt:Date.now(),
          bike:$("bike").value.trim()
        }
      );
    }catch(e){
      setStatus("Upload error");
      console.error("GPS upload:",e);
    }

  },err=>{
    $("gpsState").textContent="Unavailable";
    alert("GPS error: "+err.message+
      " Allow Location permission and use HTTPS.");
  },{
    enableHighAccuracy:true,
    maximumAge:1000,
    timeout:20000
  });
}

function listenToChat(){
  if(state.chatUnsubscribe)state.chatUnsubscribe();

  const messagesRef=query(
    ref(db,`rides/${state.code}/chat`),
    limitToLast(100)
  );

  state.chatUnsubscribe=onValue(messagesRef,snap=>{
    const messages=snap.val()||{};
    const container=$("chatMessages");

    const wasNearBottom=
      container.scrollHeight-container.scrollTop-
      container.clientHeight<70;

    container.innerHTML="";

    const ordered=Object.entries(messages).sort(
      (a,b)=>(a[1].createdAt||0)-(b[1].createdAt||0)
    );

    if(!ordered.length){
      const empty=document.createElement("div");
      empty.className="chat-empty";
      empty.textContent="No messages yet. Say hello to your group!";
      container.append(empty);
      return;
    }

    ordered.forEach(([id,msg])=>{
      if(!state.seenChatIds.has(id)){
        if(msg.senderUid!==state.user.uid&&!state.chatOpen){
          state.unread++;
        }
        state.seenChatIds.add(id);
      }

      const bubble=document.createElement("div");
      bubble.className="chat-message"+
        (msg.senderUid===state.user.uid?" mine":"");

      const sender=document.createElement("div");
      sender.className="sender";
      sender.textContent=msg.senderUid===state.user.uid
        ?"You":(msg.senderName||"Rider");

      const body=document.createElement("div");
      body.className="body";
      body.textContent=msg.text||"";

      const time=document.createElement("time");
      time.textContent=formatTime(msg.createdAt);

      bubble.append(sender,body,time);
      container.append(bubble);
    });

    if(wasNearBottom||state.chatOpen){
      container.scrollTop=container.scrollHeight;
    }

    updateUnread();

  },err=>{
    console.error("Chat listener:",err);
  });
}

function updateUnread(){
  const badge=$("unreadCount");
  badge.textContent=state.unread>99?"99+":String(state.unread);
  badge.classList.toggle("hidden",state.unread===0);
}

function toggleChat(open){
  state.chatOpen=open;
  $("chatPanel").classList.toggle("hidden",!open);

  if(open){
    state.unread=0;
    updateUnread();

    setTimeout(()=>{
      $("chatMessages").scrollTop=$("chatMessages").scrollHeight;
      $("chatInput").focus();
    },50);
  }
}

async function sendChat(event){
  event.preventDefault();

  const text=$("chatInput").value.trim();
  if(!text||!state.user)return;

  if(Date.now()-state.lastChatAt<700)return;
  state.lastChatAt=Date.now();

  const sendBtn=$("chatSend");
  sendBtn.disabled=true;

  try{
    const chatRef=push(ref(db,`rides/${state.code}/chat`));

    await set(chatRef,{
      senderUid:state.user.uid,
      senderName:state.name,
      text,
      createdAt:Date.now()
    });

    $("chatInput").value="";

  }catch(err){
    console.error("Chat send:",err);
    alert("Message not sent: "+err.message);
  }finally{
    sendBtn.disabled=false;
  }
}

async function restorePreviousRide(user){
  const saved=localStorage.getItem(SESSION_KEY);
  if(!saved||!user)return;

  $("restoreHint").classList.remove("hidden");

  try{
    const session=JSON.parse(saved);
    const code=cleanCode(session.code);

    if(!code)throw new Error("Invalid saved session");

    const [leaderSnap,memberSnap]=await Promise.all([
      get(ref(db,`rides/${code}/leaderUid`)),
      get(ref(db,`rides/${code}/members/${user.uid}`))
    ]);

    if(!leaderSnap.exists()||!memberSnap.exists()){
      throw new Error("Your membership is no longer active");
    }

    const member=memberSnap.val();

    state.user=user;
    state.code=code;
    state.name=member.name||session.name||"Rider";
    state.leaderUid=leaderSnap.val();
    state.isLeader=user.uid===state.leaderUid;

    $("name").value=state.name;
    $("group").value=code;
    $("age").value=member.age??"";
    $("bloodGroup").value=member.bloodGroup||"";
    $("bike").value=member.bike||"";

    saveSession();
    activateRide();

  }catch(err){
    console.info("Saved ride could not be restored:",err.message);
    clearSession();
    setStatus("Not joined");
  }finally{
    $("restoreHint").classList.add("hidden");
  }
}

async function leaveRide(){
  if(!confirm("Leave this ride on this device?"))return;

  if(state.watchId!==null){
    navigator.geolocation.clearWatch(state.watchId);
  }

  if(state.unsubscribe)state.unsubscribe();
  if(state.chatUnsubscribe)state.chatUnsubscribe();

  if(state.user&&state.code){
    try{
      await remove(ref(db,`rides/${state.code}/locations/${state.user.uid}`));
      await remove(ref(db,`rides/${state.code}/members/${state.user.uid}`));
    }catch(e){
      console.warn("Leave cleanup:",e);
    }
  }

  clearSession();
  location.reload();
}

$("createBtn").addEventListener("click",()=>enterRide(true));
$("joinBtn").addEventListener("click",()=>enterRide(false));
$("leaveBtn").addEventListener("click",leaveRide);

$("sosBtn").addEventListener("click",async()=>{
  if(!state.user)return;

  try{
    await set(
      ref(db,`rides/${state.code}/sos/${state.user.uid}`),
      {name:state.name,createdAt:Date.now()}
    );

    alert("SOS signal sent to the ride database. Ask your group to check the SOS status.");

  }catch(e){
    alert("SOS could not be sent: "+e.message);
  }
});

$("chatToggle").addEventListener("click",()=>toggleChat(true));
$("chatClose").addEventListener("click",()=>toggleChat(false));
$("chatForm").addEventListener("submit",sendChat);

if("serviceWorker" in navigator){
  window.addEventListener("load",()=>{
    navigator.serviceWorker.register("./sw.js").catch(console.warn);
  });
}

const savedTheme=localStorage.getItem("ride-theme")||"dark";

if(savedTheme==="light"){
  document.body.classList.add("light");
}

$("themeBtn").textContent=savedTheme==="light"?"🌙":"☀️";

$("themeBtn").addEventListener("click",()=>{
  const light=document.body.classList.toggle("light");

  localStorage.setItem("ride-theme",light?"light":"dark");

  $("themeBtn").textContent=light?"🌙":"☀️";
  $("themeBtn").setAttribute(
    "aria-label",
    light?"Switch to dark theme":"Switch to light theme"
  );

  if(state.map){
    setTimeout(()=>state.map.invalidateSize(),100);
  }
});

$("shareBtn").addEventListener("click",async()=>{
  const shareText=
    `Join my Bike Ride Safety group. Group code: ${state.code}`;

  try{
    if(navigator.share){
      await navigator.share({
        title:"Bike Ride Safety",
        text:shareText
      });
    }else if(navigator.clipboard){
      await navigator.clipboard.writeText(shareText);
      alert("Ride code copied. Share it with your friends.");
    }else{
      alert(shareText);
    }
  }catch(e){
    if(e.name!=="AbortError")alert(shareText);
  }
});

onAuthStateChanged(auth,user=>{
  if(user)restorePreviousRide(user);
});
