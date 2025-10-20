/* Config */
const APP_KEY = "rays.windows.v1";
const HEARTBEAT_MS = 120;        // détection move/resize + ping
const CLEANUP_DEAD_MS = 1500;    // TTL d’un onglet inactif
const CHAN = new BroadcastChannel("rays-chan");

/* Tab identity */
const myId = crypto.randomUUID();
const state = {
  id: myId,
  x: 0, y: 0, w: 0, h: 0,
  ts: Date.now()
};

/* Position helpers */
function readPos() {
    /* Global screen coordinates + inner size */
  state.x = window.screenX || window.screenLeft || 0;
  state.y = window.screenY || window.screenTop  || 0;
  state.w = window.innerWidth;
  state.h = window.innerHeight;
  state.ts = Date.now();
}

function saveAll(map) { localStorage.setItem(APP_KEY, JSON.stringify(map)); }
function loadAll() {
  try { return JSON.parse(localStorage.getItem(APP_KEY) || "{}"); }
  catch { return {}; }
}

/* Shared database */
function upsertSelf() {
  const all = loadAll();
  all[myId] = {...state};
  saveAll(all);
  CHAN.postMessage({type:"upsert", data: all[myId]});
}

function removeSelf() {
  const all = loadAll();
  delete all[myId];
  saveAll(all);
  CHAN.postMessage({type:"remove", id: myId});
}

/* Cleanup dead tabs */
function sweepDead() {
  const all = loadAll();
  const now = Date.now();
  let changed = false;
  for (const [id, s] of Object.entries(all)) {
    if (now - s.ts > CLEANUP_DEAD_MS) { delete all[id]; changed = true; }
  }
  if (changed) saveAll(all);
}

/* Drawing the rays */
const canvas = document.getElementById("fx");
const ctx = canvas.getContext("2d", {alpha:true});
function fitCanvas() {
  const dpr = devicePixelRatio || 1;
  canvas.width  = Math.floor(innerWidth  * dpr);
  canvas.height = Math.floor(innerHeight * dpr);
  canvas.style.width  = "100%";
  canvas.style.height = "100%";
  ctx.setTransform(dpr,0,0,dpr,0,0);
}
fitCanvas();
addEventListener("resize", fitCanvas);

/* Noise for lightning effect */
function jitterLine(x1,y1,x2,y2,segments=18,ampl=8) {
  const pts = [[x1,y1]];
  for (let i=1;i<segments;i++) {
    const t = i/segments;
    const x = x1 + (x2-x1)*t + (Math.random()*2-1)*ampl*(1-Math.abs(0.5-t)*2);
    const y = y1 + (y2-y1)*t + (Math.random()*2-1)*ampl*(1-Math.abs(0.5-t)*2);
    pts.push([x,y]);
  }
  pts.push([x2,y2]);
  return pts;
}

function draw() {
  ctx.clearRect(0,0,innerWidth,innerHeight);
  const all = loadAll();

  // local center of MY window in my viewport
  const myCenter = [innerWidth/2, innerHeight/2];

  // MY screen position -> point on screen
  const myScreen = [state.x + innerWidth/2, state.y + innerHeight/2];

  // place the "me" dot
  const meDot = document.getElementById("me");
  meDot.style.left = (myCenter[0]-14) + "px";
  meDot.style.top  = (myCenter[1]-14) + "px";

  // lines toward other windows
  for (const [id,s] of Object.entries(all)) {
    if (id === myId) continue;

    // convert the center of the other window into local coordinates for THIS tab
    const otherScreen = [s.x + s.w/2, s.y + s.h/2];
    const dx = otherScreen[0] - myScreen[0];
    const dy = otherScreen[1] - myScreen[1];
    const otherLocal = [myCenter[0] + dx, myCenter[1] + dy];

    // draw lightning
    const pts = jitterLine(myCenter[0], myCenter[1], otherLocal[0], otherLocal[1]);
    ctx.lineWidth = 2;
    ctx.globalCompositeOperation = "lighter";
    // halo
    ctx.beginPath();
    pts.forEach(([x,y],i)=> i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.strokeStyle = "rgba(127,211,255,0.35)";
    ctx.stroke();
    // core
    ctx.beginPath();
    pts.forEach(([x,y],i)=> i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    ctx.strokeStyle = "rgba(180,240,255,0.9)";
    ctx.stroke();

    // dot of the other window
    ctx.beginPath();
    ctx.arc(otherLocal[0], otherLocal[1], 10, 0, Math.PI*2);
    ctx.fillStyle = "#ffffff";
    ctx.shadowBlur = 20; ctx.shadowColor = "#7fd3ff";
    ctx.fill(); ctx.shadowBlur = 0;
  }
  requestAnimationFrame(draw);
}

/* Real-time sync */
CHAN.onmessage = (ev)=>{
  // nothing to do here, we just reload from localStorage each frame
  // the even only wakes up background tabs
};

/* Heartbeat loop: detect movements and publish */
let last = {x:-1,y:-1,w:-1,h:-1};
setInterval(()=>{
  sweepDead();
  readPos();
  if (state.x!==last.x || state.y!==last.y || state.w!==last.w || state.h!==last.h) {
    last = {x:state.x,y:state.y,w:state.w,h:state.h};
    upsertSelf();
  } else {
    // ping to refresh TTL
    const all = loadAll();
    if (all[myId]) { all[myId].ts = Date.now(); saveAll(all); }
  }
}, HEARTBEAT_MS);

/* Lifecycle */
readPos();
upsertSelf();
addEventListener("beforeunload", removeSelf);

draw();
