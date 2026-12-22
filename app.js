import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import { getDatabase, ref, get, set, update, onValue, serverTimestamp, remove } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";

/*
  SETUP: Replace the placeholder object below with the Web App config
  from Firebase Console > Project settings > Your apps > Web app.
*/
const firebaseConfig = {
  apiKey: "AIzaSyBHKrEeKpc1OXHq1mJ8SGNntcycHmL2-ms",
  authDomain: "bike-ride-safety.firebaseapp.com",
  databaseURL: "https://bike-ride-safety-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "bike-ride-safety",
  appId: "1:94458871321:web:4ad3fe918e047081717488"
};

const $ = (id) => document.getElementById(id);
const state = { user:null, code:"", name:"", leaderUid:"", isLeader:false, watchId:null, map:null, markers:new Map(), unsubscribe:null, lastAlert:false };
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

function setStatus(text){ $("connection").textContent = text; }
function cleanCode(v){ return v.trim().toUpperCase().replace(/[^A-Z0-9-]/g,"").slice(0,20); }
function distanceMeters(a,b){
  const rad = n => n*Math.PI/180, R=6371000;
  const dLat=rad(b.lat-a.lat), dLng=rad(b.lng-a.lng);
  const x=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLng/2)**2;
  return 2*R*Math.asin(Math.sqrt(x));
}
function initMap(){
  if(state.map) return;
  state.map = L.map("map").setView([19.076,72.8777],10);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(state.map);
}
function markerFor(uid,rider){
  if(!rider.lat || !rider.lng) return;
  const label = `${rider.name || "Rider"}${uid===state.leaderUid?" (Leader)":""}`;
  if(state.markers.has(uid)){
    state.markers.get(uid).setLatLng([rider.lat,rider.lng]).bindPopup(label);
  } else {
    const marker=L.marker([rider.lat,rider.lng]).addTo(state.map).bindPopup(label);
    state.markers.set(uid,marker);
  }
}
function showAlert(message){
  $("alertBox").textContent=message;
  $("alertBox").classList.remove("hidden");
  if("vibrate" in navigator) navigator.vibrate([250,120,250]);
  if(Notification.permission==="granted") new Notification("Bike Ride Safety",{body:message});
}
function clearAlert(){ $("alertBox").classList.add("hidden"); $("alertBox").textContent=""; }


async function enterRide(create) {
  const name = $("name").value.trim();
  const code = cleanCode($("group").value);

  if (!name || !code) {
    alert("Enter your name and group code.");
    return;
  }

  if (firebaseConfig.apiKey.startsWith("PASTE_")) {
    alert("Firebase setup is incomplete.");
    return;
  }

  const ageValue = $("age").value.trim();
  const age = ageValue ? Number(ageValue) : null;

  if (age !== null &&
      (!Number.isInteger(age) || age < 16 || age > 99)) {
    alert("Enter a valid age (16–99), or leave it blank.");
    return;
  }

  const profile = {
    name,
    age,
    bloodGroup: $("bloodGroup").value || "",
    bike: $("bike").value.trim()
  };

  try {
    const credential = await signInAnonymously(auth);
    state.user = credential.user;
    state.name = name;
    state.code = code;

    // Read ONLY leaderUid, not the entire ride.
    const leaderRef = ref(db, `rides/${code}/leaderUid`);
    const leaderSnap = await get(leaderRef);

    if (create) {
      if (leaderSnap.exists()) {
        alert("This group code already exists. Choose another code.");
        return;
      }

      state.leaderUid = state.user.uid;
      state.isLeader = true;

      await set(leaderRef, state.user.uid);

    } else {
      if (!leaderSnap.exists()) {
        alert("Ride code not found. Ask your Leader to create it first.");
        return;
      }

      state.leaderUid = leaderSnap.val();
      state.isLeader = state.user.uid === state.leaderUid;
    }

    // Register rider as a group member.
    await set(
      ref(db, `rides/${code}/members/${state.user.uid}`),
      {
        ...profile,
        joinedAt: serverTimestamp()
      }
    );

    $("setup").classList.add("hidden");
    $("ridePanel").classList.remove("hidden");

    $("rideTitle").textContent = `Ride ${code}`;
    $("roleText").textContent = state.isLeader
      ? "You are the Leader"
      : "Following the Leader";

    setStatus("Connected");

    initMap();
    setTimeout(() => state.map.invalidateSize(), 150);

    listenToRiders();
    startGps();

    if (Notification.permission === "default") {
      await Notification.requestPermission();
    }

  } catch (err) {
    console.error("Ride entry error:", err);
    alert("Could not join: " + err.message);
  }
}

function listenToRiders(){
  const ridersRef=ref(db,`rides/${state.code}/locations`);
  state.unsubscribe=onValue(ridersRef,snap=>{
    const riders=snap.val()||{}, leader=riders[state.leaderUid];
    $("riderCount").textContent=Object.keys(riders).length;
    $("riderList").innerHTML="";
    Object.entries(riders).forEach(([uid,r])=>{
      markerFor(uid,r);
      const li=document.createElement("li");
      const name=document.createElement("span");name.textContent=(r.name||"Rider")+(uid===state.leaderUid?" · Leader":"")+(r.bike?` · ${r.bike}`:"");
      const info=document.createElement("small");info.textContent=r.lat?"GPS updated":"Waiting for GPS";
      li.append(name,info);$("riderList").append(li);
    });
    if(!leader || !state.user) return;
    if(state.isLeader){
      let far=null,farDist=0;
      Object.entries(riders).forEach(([uid,r])=>{
        if(uid===state.leaderUid || !r.lat) return;
        const d=distanceMeters(leader,r);if(d>2000 && d>farDist){far={uid,r};farDist=d;}
      });
      if(far){
        $("leaderDistance").textContent=(farDist/1000).toFixed(2)+" km";
        if(!state.lastAlert) showAlert(`${far.r.name||"A rider"} is ${(farDist/1000).toFixed(2)} km away from you.`);
        state.lastAlert=true;
      }else{state.lastAlert=false;clearAlert();$("leaderDistance").textContent="Within 2 km";}
    }else{
      const me=riders[state.user.uid];
      if(me?.lat && leader.lat){
        const d=distanceMeters(me,leader);$("leaderDistance").textContent=(d/1000).toFixed(2)+" km";
        if(d>2000){if(!state.lastAlert)showAlert(`You are ${(d/1000).toFixed(2)} km away from the Leader.`);state.lastAlert=true;}
        else{state.lastAlert=false;clearAlert();}
      }
    }
  },err=>{setStatus("Database error");console.error(err);});
}
function startGps(){
  if(!("geolocation" in navigator)){alert("This browser does not support GPS location.");return;}
  if(state.watchId!==null)navigator.geolocation.clearWatch(state.watchId);
  $("gpsState").textContent="Requesting";
  state.watchId=navigator.geolocation.watchPosition(async pos=>{
    const {latitude:lat,longitude:lng,accuracy}=pos.coords;
    $("gpsState").textContent=`±${Math.round(accuracy)}m`;
    try{await set(ref(db,`rides/${state.code}/locations/${state.user.uid}`),{name:state.name,lat,lng,accuracy,updatedAt:serverTimestamp()});}
    catch(e){setStatus("Upload error");console.error(e);}
  },err=>{
    $("gpsState").textContent="Unavailable";
    alert("GPS error: "+err.message+" Make sure Location permission is allowed and use HTTPS.");
  },{enableHighAccuracy:true,maximumAge:3000,timeout:15000});
}
async function leaveRide(){
  if(state.watchId!==null)navigator.geolocation.clearWatch(state.watchId);
  if(state.unsubscribe)state.unsubscribe();
  if(state.user && state.code){
    await remove(ref(db,`rides/${state.code}/locations/${state.user.uid}`));
    await remove(ref(db,`rides/${state.code}/members/${state.user.uid}`));
  }
  location.reload();
}

$("createBtn").addEventListener("click",()=>enterRide(true));
$("joinBtn").addEventListener("click",()=>enterRide(false));
$("leaveBtn").addEventListener("click",leaveRide);
$("sosBtn").addEventListener("click",async()=>{
  if(!state.user)return;
  await set(ref(db,`rides/${state.code}/sos/${state.user.uid}`),{name:state.name,createdAt:serverTimestamp()});
  alert("SOS signal sent to the ride database. Ask your group to keep the app open and check the SOS status.");
});
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(console.warn));


// Theme preference: saved locally in this browser only.
const savedTheme=localStorage.getItem("ride-theme")||"dark";
if(savedTheme==="light") document.body.classList.add("light");
$("themeBtn").textContent=savedTheme==="light"?"🌙":"☀️";
$("themeBtn").addEventListener("click",()=>{
  const light=document.body.classList.toggle("light");
  localStorage.setItem("ride-theme",light?"light":"dark");
  $("themeBtn").textContent=light?"🌙":"☀️";
  $("themeBtn").setAttribute("aria-label",light?"Switch to dark theme":"Switch to light theme");
  if(state.map) setTimeout(()=>state.map.invalidateSize(),100);
});
$("shareBtn").addEventListener("click",async()=>{
  const shareText=`Join my Bike Ride Safety group. Group code: ${state.code}`;
  try{
    if(navigator.share) await navigator.share({title:"Bike Ride Safety",text:shareText});
    else if(navigator.clipboard){await navigator.clipboard.writeText(shareText);alert("Ride code copied. Share it with your friends.");}
    else alert(shareText);
  }catch(e){if(e.name!=="AbortError") alert(shareText);}
});
