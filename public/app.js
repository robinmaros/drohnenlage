'use strict';
(() => {
/* ================= Konstanten & Hilfsfunktionen ================= */
const CGN = { lat: 50.8659, lng: 7.1427 }; // Flughafen Köln/Bonn
const KINDS = {
  drone:   { label: 'Drohne',   emoji: '🛸', color: '#ef4444' },
  suspect: { label: 'Verdacht', emoji: '❓', color: '#f59e0b' },
  team:    { label: 'Posten',   emoji: '🚩', color: '#22c55e' },
  info:    { label: 'Info',     emoji: 'ℹ️', color: '#3b82f6' },
};
const BEARING_LEN = 12000; // Länge der Peillinie in m
const FIX_WINDOW = 5 * 60e3; // Peilungen der letzten 5 min werden gekreuzt

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
const norm = h => ((h % 360) + 360) % 360;
const angDiff = (a, b) => ((a - b + 540) % 360) - 180;
function dist(a, b) {
  const R = 6371e3, p1 = rad(a.lat), p2 = rad(b.lat), dp = p2 - p1, dl = rad(b.lng - a.lng);
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function brg(a, b) {
  const p1 = rad(a.lat), p2 = rad(b.lat), dl = rad(b.lng - a.lng);
  return norm(deg(Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl))));
}
function dest(p, b, d) {
  const R = 6371e3, dd = d / R, t = rad(b), p1 = rad(p.lat), l1 = rad(p.lng);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(dd) + Math.cos(p1) * Math.sin(dd) * Math.cos(t));
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(dd) * Math.cos(p1), Math.cos(dd) - Math.sin(p1) * Math.sin(p2));
  return { lat: deg(p2), lng: ((deg(l2) + 540) % 360) - 180 };
}
const fmtDist = m => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 2 : 1).replace('.', ',')} km`;
const CARD = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
const card = h => CARD[Math.round(norm(h) / 45) % 8];
const fmtH = h => `${String(Math.round(norm(h)) % 360).padStart(3, '0')}° ${card(h)}`;
const fmtTime = ts => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const now = () => Date.now() + S.skew;
function ago(ts) {
  const s = Math.max(0, Math.round((now() - ts) / 1000));
  return s < 60 ? `vor ${s} s` : s < 3600 ? `vor ${Math.round(s / 60)} min` : `vor ${Math.round(s / 3600)} h`;
}
function colorFor(id) { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return `hsl(${h % 360} 80% 55%)`; }
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem(k, JSON.stringify(v)); },
};
const clientId = store.get('clientId') || (() => {
  const v = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
  store.set('clientId', v); return v;
})();

/* ================= Zustand ================= */
const S = {
  joined: false, me: { id: null, isOwner: false, name: '' }, room: null, skew: 0,
  pos: null, compassH: null, compassTs: 0, tilt: 0,
  users: new Map(), pings: new Map(), bearings: new Map(), rings: [], localRings: [],
  follow: true, pickMode: null, pingKind: 'drone', pingAt: null, target: null,
  unread: 0, sound: store.get('sound', true),
};

/* ================= Toast, Ton ================= */
function toast(text, alert) {
  const el = document.createElement('div');
  el.className = 'toast' + (alert ? ' alert' : '');
  el.textContent = text;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), alert ? 6000 : 3200);
}
let audio;
function unlockAudio() { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {} }
function alarm() {
  if (!S.sound) return;
  try { navigator.vibrate && navigator.vibrate([300, 120, 300, 120, 300]); } catch {}
  if (!audio) return;
  const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  o.type = 'square'; g.gain.value = 0.12; o.connect(g).connect(audio.destination);
  [880, 660, 880, 660].forEach((f, i) => o.frequency.setValueAtTime(f, t + i * 0.18));
  o.start(t); o.stop(t + 0.72);
}

/* ================= Karte ================= */
const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([CGN.lat, CGN.lng], 13);
const base = {
  'Karte (OpenStreetMap)': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap-Mitwirkende' }),
  'Satellit (Esri)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Bilder © Esri, Maxar, Earthstar Geographics' }),
  'Topografisch': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap-Mitwirkende, SRTM | © OpenTopoMap (CC-BY-SA)' }),
};
base[store.get('layer', 'Karte (OpenStreetMap)')]?.addTo(map) || base['Karte (OpenStreetMap)'].addTo(map);
map.on('baselayerchange', e => store.set('layer', e.name));
L.control.layers(base, null, { position: 'topright' }).addTo(map);
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

const lyr = {
  rings: L.layerGroup().addTo(map), bearings: L.layerGroup().addTo(map), fixes: L.layerGroup().addTo(map),
  pings: L.layerGroup().addTo(map), users: L.layerGroup().addTo(map), target: L.layerGroup().addTo(map),
};
const markers = { users: new Map(), pings: new Map(), bearings: new Map() };
let selfMarker = null, selfAcc = null;

map.on('dragstart', () => { if (S.follow) { S.follow = false; $('#mFollow').checked = false; } });

/* ---------- Nutzer-Marker mit Blickrichtungskegel ---------- */
function userIcon(name, color, heading, cls) {
  const cone = heading == null ? '' :
    `<svg class="cone" viewBox="0 0 100 100" style="transform:rotate(${heading}deg)">
       <defs><radialGradient id="g${cls}${Math.round(heading)}" cx="50" cy="50" r="48" gradientUnits="userSpaceOnUse">
         <stop offset="0" stop-color="${color}" stop-opacity=".75"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>
       <path d="M50 50 L33.6 4.9 A48 48 0 0 1 66.4 4.9 Z" fill="url(#g${cls}${Math.round(heading)})"/>
       <line x1="50" y1="50" x2="50" y2="2" stroke="${color}" stroke-width="1.5" stroke-dasharray="3 2"/></svg>`;
  return L.divIcon({
    className: '', iconSize: [120, 120], iconAnchor: [60, 60],
    html: `<div class="um ${cls}">${cone}<div class="dot" style="background:${color}"></div><div class="lbl">${esc(name)}</div></div>`,
  });
}

function renderUser(u) {
  if (u.id === S.me.id) return;
  let m = markers.users.get(u.id);
  if (u.lat == null) { if (m) { lyr.users.removeLayer(m.marker); markers.users.delete(u.id); } return; }
  const stale = !u.online || now() - u.ts > 90e3;
  const key = `${u.name}|${u.heading == null ? 'x' : Math.round(u.heading / 2)}|${stale}`;
  if (!m) {
    const marker = L.marker([u.lat, u.lng], { zIndexOffset: 500 }).addTo(lyr.users);
    marker.bindPopup(() => userPopup(S.users.get(u.id)));
    m = { marker, key: '' }; markers.users.set(u.id, m);
  }
  m.marker.setLatLng([u.lat, u.lng]);
  if (m.key !== key) { m.marker.setIcon(userIcon(u.name, colorFor(u.id), u.heading, stale ? 'stale' : '')); m.key = key; }
}
function userPopup(u) {
  if (!u) return '';
  const rel = S.pos && u.lat != null ? `<br>${fmtDist(dist(S.pos, u))} entfernt, Richtung ${fmtH(brg(S.pos, u))}` : '';
  return `<b>${esc(u.name)}</b><br>Blickrichtung: ${u.heading == null ? 'unbekannt' : fmtH(u.heading)}${rel}
    <br><span class="muted">Genauigkeit ±${Math.round(u.acc || 0)} m · ${u.ts ? ago(u.ts) : '–'}${u.online ? '' : ' · offline'}</span>`;
}

let selfKey = '';
function renderSelf() {
  if (!S.pos) return;
  const h = heading();
  const key = `${S.me.name}|${h == null ? 'x' : Math.round(h / 2)}`;
  if (!selfMarker) {
    selfAcc = L.circle([S.pos.lat, S.pos.lng], { radius: S.pos.acc || 0, color: '#3b82f6', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(lyr.users);
    selfMarker = L.marker([S.pos.lat, S.pos.lng], { zIndexOffset: 1000 }).addTo(lyr.users);
    selfMarker.bindPopup(() => `<b>Du (${esc(S.me.name)})</b><br>Blickrichtung: ${h == null ? 'unbekannt' : fmtH(heading())}<br>
      <span class="muted">${S.pos.lat.toFixed(5)}, ${S.pos.lng.toFixed(5)} · ±${Math.round(S.pos.acc)} m</span>`);
  }
  selfMarker.setLatLng([S.pos.lat, S.pos.lng]);
  selfAcc.setLatLng([S.pos.lat, S.pos.lng]).setRadius(S.pos.acc || 0);
  if (key !== selfKey) { selfMarker.setIcon(userIcon(S.me.name || 'Ich', '#2563eb', h, 'self')); selfKey = key; }
}

/* ---------- Pings ---------- */
function pingIcon(p) {
  const k = KINDS[p.kind] || KINDS.info;
  return L.divIcon({ className: '', iconSize: [38, 38], iconAnchor: [19, 44], popupAnchor: [0, -40],
    html: `<div class="pm ${p.kind}" style="background:${k.color}"><span>${k.emoji}</span></div>` });
}
function pingPopup(p) {
  const k = KINDS[p.kind] || KINDS.info;
  const rel = S.pos ? `<br>📏 ${fmtDist(dist(S.pos, p))} · Richtung ${fmtH(brg(S.pos, p))}` : '';
  const canDel = p.by === S.me.id || S.me.isOwner;
  return `<b>${k.emoji} ${k.label}</b>${p.note ? `<br>${esc(p.note)}` : ''}
    <br><span class="muted">${esc(p.name)} · ${fmtTime(p.ts)} (${ago(p.ts)})</span>${rel}
    <div class="pp-actions"><button data-act="target" data-id="${p.id}">🎯 Ziel</button>
    ${canDel ? `<button data-act="del-ping" data-id="${p.id}">🗑 Löschen</button>` : ''}</div>`;
}
function addPing(p, fresh) {
  S.pings.set(p.id, p);
  const m = L.marker([p.lat, p.lng], { icon: pingIcon(p), zIndexOffset: p.kind === 'drone' ? 800 : 300 }).addTo(lyr.pings);
  m.bindPopup(() => pingPopup(S.pings.get(p.id)));
  markers.pings.set(p.id, m);
  if (fresh && p.kind === 'drone') {
    if (p.by !== S.me.id) { toast(`🛸 Drohnensichtung von ${p.name}${S.pos ? ' – ' + fmtDist(dist(S.pos, p)) : ''}`, true); alarm(); }
    renderRings();
  }
}
function delPing(id) {
  const m = markers.pings.get(id);
  if (m) lyr.pings.removeLayer(m);
  markers.pings.delete(id); S.pings.delete(id);
  if (S.target === id) setTarget(null);
  renderRings();
}

/* ---------- Peilungen + Kreuzpeilung ---------- */
function addBearing(b, fresh) {
  S.bearings.set(b.id, b);
  const color = b.by === S.me.id ? '#2563eb' : colorFor(b.by);
  const end = dest(b, b.heading, BEARING_LEN);
  const g = L.featureGroup([
    L.polyline([[b.lat, b.lng], [end.lat, end.lng]], { color, weight: 3, dashArray: '10 6', opacity: 0.9 }),
    L.circleMarker([b.lat, b.lng], { radius: 6, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }),
  ]).addTo(lyr.bearings);
  g.bindPopup(() => {
    const x = S.bearings.get(b.id); if (!x) return '';
    const canDel = x.by === S.me.id || S.me.isOwner;
    return `<b>🧭 Peilung ${fmtH(x.heading)}</b>${x.elev != null ? `<br>Erhebungswinkel ca. ${Math.round(x.elev)}°` : ''}${x.note ? `<br>${esc(x.note)}` : ''}
      <br><span class="muted">${esc(x.name)} · ${fmtTime(x.ts)} (${ago(x.ts)})</span>
      ${canDel ? `<div class="pp-actions"><button data-act="del-bearing" data-id="${x.id}">🗑 Löschen</button></div>` : ''}`;
  });
  markers.bearings.set(b.id, g);
  if (fresh && b.by !== S.me.id) toast(`🧭 ${b.name} peilt ${fmtH(b.heading)}`);
  renderFixes();
}
function delBearing(id) {
  const g = markers.bearings.get(id);
  if (g) lyr.bearings.removeLayer(g);
  markers.bearings.delete(id); S.bearings.delete(id);
  renderFixes();
}
// Schnittpunkte von Peillinien verschiedener Personen -> geschätzte Drohnenposition
function renderFixes() {
  lyr.fixes.clearLayers();
  const t = now();
  const list = [...S.bearings.values()].filter(b => t - b.ts < FIX_WINDOW);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.by === b.by) continue;
    const lat0 = (a.lat + b.lat) / 2, kx = 111320 * Math.cos(rad(lat0)), ky = 110540;
    const p1 = { x: 0, y: 0 }, p2 = { x: (b.lng - a.lng) * kx, y: (b.lat - a.lat) * ky };
    const d1 = { x: Math.sin(rad(a.heading)), y: Math.cos(rad(a.heading)) }, d2 = { x: Math.sin(rad(b.heading)), y: Math.cos(rad(b.heading)) };
    const cr = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(cr) < Math.sin(rad(8))) continue; // zu spitzer Winkel -> ungenau
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const t1 = (dx * d2.y - dy * d2.x) / cr, t2 = (dx * d1.y - dy * d1.x) / cr;
    if (t1 <= 0 || t2 <= 0 || t1 > BEARING_LEN || t2 > BEARING_LEN) continue;
    const ll = { lat: a.lat + (t1 * d1.y) / ky, lng: a.lng + (t1 * d1.x) / kx };
    L.marker([ll.lat, ll.lng], { icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: '<div class="fix">✖</div>' }), zIndexOffset: 900 })
      .bindPopup(`<b>✖ Kreuzpeilung</b><br>Geschätzte Position aus Peilungen von ${esc(a.name)} und ${esc(b.name)}
        ${S.pos ? `<br>📏 ${fmtDist(dist(S.pos, ll))} · Richtung ${fmtH(brg(S.pos, ll))}` : ''}
        <div class="pp-actions"><button data-act="fix-ping" data-lat="${ll.lat}" data-lng="${ll.lng}">🛸 Als Drohne melden</button></div>`)
      .addTo(lyr.fixes);
  }
}
setInterval(renderFixes, 30e3);

/* ---------- Kilometerringe ---------- */
function latestDrone() {
  let best = null;
  for (const p of S.pings.values()) if (p.kind === 'drone' && (!best || p.ts > best.ts)) best = p;
  return best;
}
function ringCenter(g) {
  if (g.center.mode === 'drone') { const d = latestDrone(); return d ? { lat: d.lat, lng: d.lng } : null; }
  return g.center;
}
function renderRings() {
  lyr.rings.clearLayers();
  for (const g of [...S.rings, ...S.localRings]) {
    const c = ringCenter(g);
    if (!c) continue;
    L.circleMarker([c.lat, c.lng], { radius: 4, color: g.color, fillOpacity: 1, interactive: false }).addTo(lyr.rings);
    for (const r of g.radii) {
      L.circle([c.lat, c.lng], { radius: r * 1000, color: g.color, weight: 2, fill: false, opacity: 0.85, dashArray: g.local ? '6 6' : null, interactive: false }).addTo(lyr.rings);
      for (const b of [0, 180]) {
        const p = dest(c, b, r * 1000);
        L.marker([p.lat, p.lng], { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="rl">${String(r).replace('.', ',')} km</span>` }) }).addTo(lyr.rings);
      }
    }
  }
  renderRingList();
}

/* ================= GPS ================= */
let firstFix = true;
function startGeo() {
  if (!('geolocation' in navigator)) return toast('Dieses Gerät bietet kein GPS an.');
  navigator.geolocation.watchPosition(p => {
    const c = p.coords;
    S.pos = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, speed: c.speed, gpsH: c.heading };
    renderSelf();
    if (firstFix) { map.setView([S.pos.lat, S.pos.lng], Math.max(map.getZoom(), 14)); firstFix = false; }
    else if (S.follow) map.panTo([S.pos.lat, S.pos.lng], { animate: true });
    updateTarget();
    schedulePos();
  }, e => {
    const msg = { 1: 'Standortzugriff verweigert. Bitte in den Einstellungen erlauben.', 2: 'Standort nicht verfügbar.', 3: 'GPS-Zeitüberschreitung.' }[e.code] || e.message;
    toast('📍 ' + msg);
  }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
}

/* ================= Kompass ================= */
let compassOn = false;
function compassNeedsPermission() {
  return typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
}
async function enableCompass() {
  if (compassOn) return true;
  try {
    if (compassNeedsPermission()) {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') toast('Kompass-Zugriff nicht erlaubt – ggf. in den Browser-Einstellungen freigeben.');
    }
  } catch (e) { console.warn('Kompass-Berechtigung:', e); }
  if ('ondeviceorientationabsolute' in window) window.addEventListener('deviceorientationabsolute', onOrient, true);
  else window.addEventListener('deviceorientation', onOrient, true);
  compassOn = true;
  setTimeout(() => { if (!S.compassTs) toast('Kein Kompass-Signal. Das Gerät hat evtl. keinen Magnetsensor.'); }, 4000);
  return true;
}
// Richtung, in die die Rückkamera zeigt (für aufrecht gehaltenes Handy)
function cameraHeading(a, b, g) {
  const x = rad(b || 0), y = rad(g || 0), z = rad(a || 0);
  const cX = Math.cos(x), cY = Math.cos(y), cZ = Math.cos(z), sX = Math.sin(x), sY = Math.sin(y), sZ = Math.sin(z);
  const vx = -cZ * sY - sZ * sX * cY, vy = -sZ * sY + cZ * sX * cY;
  return norm(deg(Math.atan2(vx, vy)));
}
function onOrient(e) {
  let h = null;
  const so = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (window.orientation || 0);
  if (e.beta != null && e.gamma != null) {
    S.tilt = deg(Math.acos(Math.max(-1, Math.min(1, Math.cos(rad(e.beta)) * Math.cos(rad(e.gamma))))));
  }
  if (typeof e.webkitCompassHeading === 'number' && !isNaN(e.webkitCompassHeading)) {
    h = norm(e.webkitCompassHeading + so); // iOS liefert bereits Kompasskurs
  } else if (e.alpha != null && (e.absolute || e.type === 'deviceorientationabsolute')) {
    h = S.tilt > 50 ? cameraHeading(e.alpha, e.beta, e.gamma) : norm(360 - e.alpha + so);
  }
  if (h == null) return;
  S.compassH = S.compassH == null ? h : norm(S.compassH + angDiff(h, S.compassH) * 0.2); // Glättung
  S.compassTs = Date.now();
  requestDraw();
  if (lastSentH == null || Math.abs(angDiff(S.compassH, lastSentH)) > 4) schedulePos();
}
// Effektive Blickrichtung: Kompass, sonst GPS-Kurs bei Bewegung
function heading() {
  if (S.compassH != null && Date.now() - S.compassTs < 4000) return S.compassH;
  if (S.pos && S.pos.gpsH != null && !isNaN(S.pos.gpsH) && (S.pos.speed || 0) > 1.5) return S.pos.gpsH;
  return null;
}
// Ticks der Kompassrose
(() => {
  const g = $('#rose .ticks');
  let html = '';
  for (let a = 0; a < 360; a += 15) {
    const major = a % 90 === 0, r1 = major ? 36 : 40, r2 = 45;
    if (major) continue;
    const s = Math.sin(rad(a)), c = Math.cos(rad(a));
    html += `<line class="${a % 45 === 0 ? 'major' : ''}" x1="${50 + r1 * s}" y1="${50 - r1 * c}" x2="${50 + r2 * s}" y2="${50 - r2 * c}"/>`;
  }
  g.innerHTML = html;
})();
let drawQueued = false, lastRoseH = null;
function requestDraw() { if (!drawQueued) { drawQueued = true; requestAnimationFrame(draw); } }
function draw() {
  drawQueued = false;
  const h = heading();
  if (h != null) {
    // kürzeste Drehung, damit die Rose nicht bei 359°->0° einmal herumwirbelt
    lastRoseH = lastRoseH == null ? h : lastRoseH + angDiff(h, norm(lastRoseH));
    $('#rose').style.transform = `rotate(${-lastRoseH}deg)`;
    $('#headingText').innerHTML = `<b>${String(Math.round(h) % 360).padStart(3, '0')}°</b><small>${card(h)}</small>`;
    $('#aimHeading').textContent = fmtH(h);
  }
  renderSelf();
  updateTarget();
}

/* ================= Position senden ================= */
let lastSent = 0, lastSentH = null, sendTimer = null;
function schedulePos() {
  if (sendTimer) return;
  sendTimer = setTimeout(() => { sendTimer = null; sendPos(); }, Math.max(0, 1000 - (Date.now() - lastSent)));
}
function sendPos() {
  if (!S.joined || !S.pos) return;
  const h = heading();
  if (send({ t: 'pos', lat: S.pos.lat, lng: S.pos.lng, acc: S.pos.acc, heading: h })) { lastSent = Date.now(); lastSentH = h; }
}
setInterval(() => { if (Date.now() - lastSent > 8000) sendPos(); }, 4000);

/* ================= Firebase-Anbindung ================= */
const CFG = window.FIREBASE_CONFIG || {};
const configured = !!(CFG.apiKey && CFG.databaseURL);
const PING_TTL = 4 * 3600e3, BEARING_TTL = 15 * 60e3, USER_GONE = 30 * 60e3;
let fb = null, fbReady = null, joinReq = null;
const R = { key: null, unsub: [], joinedAt: 0 };

async function sha256(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
// Speicherort des Raums = Hash aus Code + Passwort -> ohne Passwort nicht auffindbar
const roomKey = (code, pw) => sha256(code.toUpperCase() + '|' + pw);
const randStr = (n, A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') => [...crypto.getRandomValues(new Uint8Array(n))].map(x => A[x % A.length]).join('');

function fbInit() {
  if (fbReady) return fbReady;
  fbReady = (async () => {
    const app = FB.initializeApp(CFG);
    const auth = FB.getAuth(app), db = FB.getDatabase(app);
    if (CFG.emulator) {
      FB.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      FB.connectDatabaseEmulator(db, '127.0.0.1', 9000);
    }
    const cred = await FB.signInAnonymously(auth);
    fb = { auth, db, uid: cred.user.uid };
    FB.onValue(FB.ref(db, '.info/connected'), s => { setConn(!!s.val()); if (s.val() && R.key) presence(); });
    FB.onValue(FB.ref(db, '.info/serverTimeOffset'), s => { S.skew = s.val() || 0; });
    return fb;
  })();
  fbReady.catch(() => { fbReady = null; });
  return fbReady;
}
const rref = p => FB.ref(fb.db, `rooms/${R.key}${p ? '/' + p : ''}`);
function presence() {
  const u = rref('users/' + fb.uid);
  FB.onDisconnect(u).update({ online: false, offlineAt: FB.serverTimestamp() });
  FB.update(u, { name: S.me.name, online: true }).catch(() => {});
}
function sysChat(text) {
  FB.push(rref('chat'), { text, sys: true, by: fb.uid, name: S.me.name, ts: FB.serverTimestamp() }).catch(() => {});
}

async function fbJoin(req) {
  if (!configured) throw new Error('Die App ist noch nicht eingerichtet: Firebase-Daten fehlen in config.js.');
  await fbInit();
  let code = (req.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), ownerKey = req.ownerKey;
  if (req.t === 'create') {
    for (let i = 0; ; i++) {
      code = randStr(6); ownerKey = randStr(20, 'abcdefghijkmnpqrstuvwxyz23456789');
      const key = await roomKey(code, req.password);
      try {
        await FB.update(FB.ref(fb.db), {
          [`rooms/${key}/meta`]: { name: req.roomName || 'Einsatz', code, owner: fb.uid, createdAt: FB.serverTimestamp() },
          [`ownerSecrets/${key}`]: ownerKey,
          [`admins/${key}/${fb.uid}`]: ownerKey,
        });
        break;
      } catch (e) { if (i > 3) throw e; }
    }
    onMsg({ t: 'created', code, ownerKey });
  }
  const key = await roomKey(code, req.password);
  let meta = null;
  try { meta = (await FB.get(FB.ref(fb.db, `rooms/${key}/meta`))).val(); } catch {}
  if (!meta) throw new Error('Raum nicht gefunden oder Passwort falsch.');
  if (ownerKey) {
    try { await FB.set(FB.ref(fb.db, `admins/${key}/${fb.uid}`), ownerKey); }
    catch { if (req.ownerKeyTyped) toast('⚠️ Der Besitzer-Schlüssel ist falsch.'); }
  }
  let isOwner = false;
  try { isOwner = (await FB.get(FB.ref(fb.db, `admins/${key}/${fb.uid}`))).exists(); } catch {}
  if (isOwner && ownerKey) { const k = store.get('ownerKeys', {}); k[meta.code] = ownerKey; store.set('ownerKeys', k); }

  R.unsub.forEach(f => f()); R.unsub = [];
  R.key = key; R.joinedAt = Date.now() + S.skew;
  S.me.name = req.name;
  let known = false;
  try { known = (await FB.get(rref('users/' + fb.uid))).exists(); } catch {}
  presence();
  if (!known) sysChat(`${req.name} ist beigetreten`);

  onMsg({ t: 'joined', you: { id: fb.uid, isOwner }, room: { code: meta.code, name: meta.name, rings: [], pings: [], bearings: [], chat: [] }, users: [] });

  // Live-Abos
  const fresh = ts => ts > R.joinedAt - 1000;
  const on = (fn, q, cb) => R.unsub.push(fn(q, cb));
  const usr = s => { const v = s.val() || {}; return { id: s.key, name: v.name || '?', lat: v.lat ?? null, lng: v.lng ?? null, acc: v.acc ?? null, heading: v.heading ?? null, ts: v.ts || 0, online: !!v.online, offlineAt: v.offlineAt || 0 }; };
  const userEvt = s => { const u = usr(s); if (!u.online && now() - u.offlineAt > USER_GONE) return onMsg({ t: 'user:left', id: u.id }); onMsg({ t: 'user', user: u }); };
  on(FB.onChildAdded, rref('users'), userEvt);
  on(FB.onChildChanged, rref('users'), userEvt);
  on(FB.onChildRemoved, rref('users'), s => onMsg({ t: 'user:left', id: s.key }));
  on(FB.onChildAdded, rref('pings'), s => { const p = { id: s.key, ...s.val() }; if (now() - p.ts < PING_TTL) onMsg({ t: 'ping:add', ping: p, fresh: fresh(p.ts) }); });
  on(FB.onChildRemoved, rref('pings'), s => onMsg({ t: 'ping:del', id: s.key }));
  on(FB.onChildAdded, rref('bearings'), s => { const b = { id: s.key, ...s.val() }; if (now() - b.ts < BEARING_TTL) onMsg({ t: 'bearing:add', bearing: b, fresh: fresh(b.ts) }); });
  on(FB.onChildRemoved, rref('bearings'), s => onMsg({ t: 'bearing:del', id: s.key }));
  on(FB.onChildAdded, FB.query(rref('chat'), FB.limitToLast(200)), s => { const m = { id: s.key, ...s.val() }; onMsg({ t: 'chat', msg: m, fresh: fresh(m.ts) }); });
  on(FB.onValue, rref('rings'), s => { let r = []; try { r = JSON.parse(s.val() || '[]'); } catch {} onMsg({ t: 'rings', rings: Array.isArray(r) ? r : [] }); });
}

// Abgelaufene Pings/Peilungen ausblenden; eigene (bzw. als Besitzer alle) auch aus der Datenbank löschen
setInterval(() => {
  if (!R.key) return;
  for (const [col, map_, ttl, del] of [['pings', S.pings, PING_TTL, delPing], ['bearings', S.bearings, BEARING_TTL, delBearing]]) {
    for (const x of [...map_.values()]) if (now() - x.ts > ttl) {
      del(x.id);
      if (x.by === fb.uid || S.me.isOwner) FB.remove(rref(`${col}/${x.id}`)).catch(() => {});
    }
  }
}, 30e3);

function send(m) {
  if (!fb || !R.key) return false;
  const uid = fb.uid, name = S.me.name, ts = FB.serverTimestamp();
  const fail = e => toast('⚠️ Nicht möglich: ' + (/permission/i.test(e.message) ? 'keine Berechtigung' : e.message));
  switch (m.t) {
    case 'pos':
      FB.update(rref('users/' + uid), { name, online: true, lat: m.lat, lng: m.lng, acc: m.acc ?? null, heading: m.heading ?? null, ts }).catch(() => {});
      break;
    case 'ping:add':
      FB.push(rref('pings'), { lat: m.lat, lng: m.lng, kind: m.kind, note: m.note || '', by: uid, name, ts }).catch(fail);
      if (m.kind === 'drone') sysChat(`🛸 ${name} meldet eine Drohnensichtung${m.note ? ': ' + m.note : ''}`);
      break;
    case 'ping:del': FB.remove(rref('pings/' + m.id)).catch(fail); break;
    case 'bearing:add':
      FB.push(rref('bearings'), { lat: m.lat, lng: m.lng, heading: m.heading, elev: m.elev ?? null, note: m.note || '', by: uid, name, ts }).catch(fail);
      sysChat(`🧭 ${name} peilt ${Math.round(m.heading)}°${m.note ? ': ' + m.note : ''}`);
      break;
    case 'bearing:del': FB.remove(rref('bearings/' + m.id)).catch(fail); break;
    case 'pings:clear':
      FB.update(rref(), { pings: null, bearings: null }).then(() => sysChat(`${name} hat alle Pings und Peilungen gelöscht`)).catch(fail);
      break;
    case 'chat': FB.push(rref('chat'), { text: m.text, by: uid, name, ts }).catch(fail); break;
    case 'rings:set': FB.set(rref('rings'), JSON.stringify(m.groups)).catch(fail); break;
  }
  return true;
}
async function leaveRoom() {
  if (!fb || !R.key) return;
  const u = rref('users/' + fb.uid);
  try { await FB.onDisconnect(u).cancel(); await FB.remove(u); } catch {}
}
function setConn(on) { $('#conn').classList.toggle('off', !on); }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { if (wakeWanted) requestWake(); sendPos(); }
});

function onMsg(m) {
  switch (m.t) {
    case 'error':
      toast('⚠️ ' + m.msg);
      break;
    case 'created': {
      const keys = store.get('ownerKeys', {}); keys[m.code] = m.ownerKey; store.set('ownerKeys', keys);
      setTimeout(() => { openSheet('sheetMenu'); toast('Raum erstellt. Notiere dir den Besitzer-Schlüssel im Menü!', true); }, 600);
      break;
    }
    case 'joined': onJoined(m); break;
    case 'user': S.users.set(m.user.id, m.user); renderUser(m.user); renderCount(); refreshUsers(); break;
    case 'user:left': {
      S.users.delete(m.id);
      const mk = markers.users.get(m.id); if (mk) { lyr.users.removeLayer(mk.marker); markers.users.delete(m.id); }
      renderCount(); refreshUsers(); break;
    }
    case 'ping:add': if (!S.pings.has(m.ping.id)) addPing(m.ping, m.fresh !== false); break;
    case 'ping:del': delPing(m.id); break;
    case 'bearing:add': if (!S.bearings.has(m.bearing.id)) addBearing(m.bearing, m.fresh !== false); break;
    case 'bearing:del': delBearing(m.id); break;
    case 'pings:cleared':
      [...S.pings.keys()].forEach(delPing); [...S.bearings.keys()].forEach(delBearing); break;
    case 'rings': S.rings = m.rings; renderRings(); break;
    case 'chat': addChat(m.msg, m.fresh !== false); break;
  }
}

function onJoined(m) {
  const firstJoin = !S.joined;
  S.joined = true;
  S.me.id = m.you.id; S.me.isOwner = m.you.isOwner;
  S.room = { code: m.room.code, name: m.room.name };
  // Rejoin bei Verbindungsabbruch ohne erneute Eingabe
  joinReq = { ...joinReq, t: 'join', code: m.room.code, ownerKey: store.get('ownerKeys', {})[m.room.code] };
  delete joinReq.roomName; delete joinReq.ownerKeyTyped;
  $('#menuOwnerKey').textContent = joinReq.ownerKey || '';
  store.set('session', { code: m.room.code, password: joinReq.password, name: joinReq.name });
  history.replaceState(null, '', `?room=${m.room.code}`);

  for (const l of Object.values(lyr)) if (l !== lyr.users) l.clearLayers();
  markers.pings.clear(); markers.bearings.clear(); S.pings.clear(); S.bearings.clear();
  for (const mk of markers.users.values()) lyr.users.removeLayer(mk.marker);
  markers.users.clear(); S.users.clear();

  m.room.pings.forEach(p => addPing(p, false));
  m.room.bearings.forEach(b => addBearing(b, false));
  S.rings = m.room.rings;
  S.localRings = store.get('localRings:' + m.room.code, []);
  renderRings();
  m.users.forEach(u => { S.users.set(u.id, u); renderUser(u); });
  $('#chatList').innerHTML = ''; S.unread = 0; updateBadge();
  m.room.chat.forEach(c => addChat(c, false));

  $('#roomName').textContent = m.room.name;
  $('#menuTitle').textContent = m.room.name;
  $('#menuCode').textContent = m.room.code;
  $('#ownerTag').classList.toggle('hidden', !S.me.isOwner);
  $('#mClear').classList.toggle('hidden', !S.me.isOwner);
  $('#ownerKeyRow').classList.toggle('hidden', !S.me.isOwner);
  renderCount();
  $('#join').classList.add('hidden');
  sendPos();
  if (firstJoin) { startGeo(); toast(`Raum „${m.room.name}“ beigetreten`); }
}
function renderCount() { $('#userCount').textContent = [...S.users.values()].filter(u => u.online).length; }
setInterval(() => { for (const u of S.users.values()) renderUser(u); }, 15e3); // offline-Status auffrischen

/* ================= Beitreten ================= */
let joinTab = 'join';
$$('.tab').forEach(b => b.onclick = () => {
  joinTab = b.dataset.tab;
  $$('.tab').forEach(x => x.classList.toggle('active', x === b));
  $$('[data-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== joinTab));
  $('#jGo').textContent = joinTab === 'join' ? 'Beitreten' : 'Raum erstellen';
});
$('#jGo').onclick = () => {
  unlockAudio(); enableCompass();
  const name = $('#jName').value.trim(), pw = $('#jPw').value;
  const err = t => { $('#jErr').textContent = t; $('#jErr').classList.remove('hidden'); };
  if (!name) return err('Bitte einen Namen eingeben.');
  if (pw.length < 4) return err('Das Passwort muss mindestens 4 Zeichen haben.');
  $('#jErr').classList.add('hidden');
  S.me.name = name; store.set('name', name);
  if (joinTab === 'create') joinReq = { t: 'create', roomName: $('#jRoomName').value.trim(), password: pw, name, clientId };
  else {
    const code = $('#jCode').value.trim().toUpperCase();
    if (!code) return err('Bitte den Raum-Code eingeben.');
    const typed = $('#jOwner').value.trim();
    joinReq = { t: 'join', code, password: pw, name, clientId, ownerKey: typed || store.get('ownerKeys', {})[code], ownerKeyTyped: !!typed };
  }
  doJoin(joinReq, true);
};
(() => {
  const sess = store.get('session', null), qs = new URLSearchParams(location.search).get('room');
  $('#jName').value = store.get('name', '');
  if (qs) $('#jCode').value = qs.toUpperCase();
  if (sess && (!qs || qs.toUpperCase() === sess.code)) {
    $('#jCode').value = sess.code; $('#jPw').value = sess.password || '';
    // automatisch wieder beitreten
    S.me.name = sess.name;
    joinReq = { t: 'join', code: sess.code, password: sess.password, name: sess.name, clientId, ownerKey: store.get('ownerKeys', {})[sess.code] };
    doJoin(joinReq, false);
  }
})();
async function doJoin(req, interactive) {
  const btn = $('#jGo');
  btn.disabled = true; btn.dataset.label ||= btn.textContent; btn.textContent = 'Verbinde…';
  try { await fbJoin(req); }
  catch (e) {
    console.warn(e);
    $('#join').classList.remove('hidden');
    $('#jErr').textContent = /network|offline|unavailable/i.test(e.message) ? 'Keine Internetverbindung – bitte erneut versuchen.' : e.message;
    $('#jErr').classList.remove('hidden');
    if (!interactive && /nicht gefunden/.test(e.message)) store.set('session', null);
  } finally { btn.disabled = false; btn.textContent = joinTab === 'join' ? 'Beitreten' : 'Raum erstellen'; }
}

/* ================= Sheets ================= */
function openSheet(id) {
  $$('.sheet').forEach(s => s.classList.toggle('open', s.id === id && !s.classList.contains('open')));
  if (id === 'sheetChat' && $('#sheetChat').classList.contains('open')) { S.unread = 0; updateBadge(); scrollChat(); }
  if (id === 'sheetUsers') refreshUsers(true);
}
const closeSheets = () => $$('.sheet').forEach(s => s.classList.remove('open'));
$$('.sheet .close').forEach(b => b.onclick = closeSheets);

/* ---------- Ping setzen ---------- */
$('.kinds').innerHTML = Object.entries(KINDS).map(([k, v]) =>
  `<button class="kind ${k === S.pingKind ? 'sel' : ''}" data-kind="${k}" style="--k:${v.color}"><span>${v.emoji}</span>${v.label}</button>`).join('');
$$('.kind').forEach(b => b.onclick = () => { S.pingKind = b.dataset.kind; $$('.kind').forEach(x => x.classList.toggle('sel', x === b)); });
function openPingSheet(at) {
  S.pingAt = at || null;
  $('#pingHere').classList.toggle('hidden', !at);
  $('#pingNote').value = '';
  $$('.sheet').forEach(s => s.classList.remove('open'));
  $('#sheetPing').classList.add('open');
}
function placePing(ll) {
  send({ t: 'ping:add', lat: ll.lat, lng: ll.lng, kind: S.pingKind, note: $('#pingNote').value.trim() });
  closeSheets(); setBanner(null); S.pickMode = null;
  toast(`${KINDS[S.pingKind].emoji} ${KINDS[S.pingKind].label}-Ping gesetzt`);
}
$('#fabPing').onclick = () => openPingSheet(null);
$('#pingHere').onclick = () => S.pingAt && placePing(S.pingAt);
$('#pingMyPos').onclick = () => S.pos ? placePing(S.pos) : toast('Noch keine GPS-Position.');
$('#pingPick').onclick = () => { closeSheets(); S.pickMode = 'ping'; setBanner('Tippe auf die Karte, um den Ping zu setzen'); };

map.on('click', e => {
  if (S.pickMode === 'ping') placePing(e.latlng);
  else if (S.pickMode === 'ring') { S.pickMode = null; setBanner(null); addRing({ lat: e.latlng.lat, lng: e.latlng.lng }); }
});
// Langes Drücken -> Ping an dieser Stelle (eigene Erkennung, funktioniert auch auf iOS)
(() => {
  let timer = null, start = null;
  const el = map.getContainer();
  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { clearTimeout(timer); return; }
    const t = e.touches[0]; start = { x: t.clientX, y: t.clientY };
    timer = setTimeout(() => {
      const r = el.getBoundingClientRect();
      const ll = map.containerPointToLatLng([start.x - r.left, start.y - r.top]);
      try { navigator.vibrate && navigator.vibrate(30); } catch {}
      openPingSheet(ll);
    }, 650);
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (start && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10) clearTimeout(timer);
  }, { passive: true });
  ['touchend', 'touchcancel'].forEach(ev => el.addEventListener(ev, () => clearTimeout(timer), { passive: true }));
  map.on('contextmenu', e => { if (!('ontouchstart' in window)) openPingSheet(e.latlng); });
})();

/* ---------- Banner / Ziel ---------- */
function setBanner(text, cls) {
  const b = $('#banner');
  if (!text) { b.classList.add('hidden'); return; }
  b.className = cls || '';
  $('#bannerText').innerHTML = text;
}
$('#bannerClose').onclick = () => { S.pickMode = null; setTarget(null); setBanner(null); };
function setTarget(id) {
  S.target = id;
  lyr.target.clearLayers();
  if (!id) { setBanner(null); return; }
  map.closePopup();
  updateTarget();
}
function updateTarget() {
  if (!S.target) return;
  const p = S.pings.get(S.target);
  if (!p) return setTarget(null);
  lyr.target.clearLayers();
  if (!S.pos) { setBanner('🎯 Ziel gesetzt – warte auf GPS…', 'target'); return; }
  L.polyline([[S.pos.lat, S.pos.lng], [p.lat, p.lng]], { color: '#60a5fa', weight: 3, dashArray: '2 8', interactive: false }).addTo(lyr.target);
  const b = brg(S.pos, p), h = heading();
  const arrow = h == null ? '' : `<span class="arrow" style="transform:rotate(${angDiff(b, h)}deg)">⬆</span> `;
  setBanner(`${arrow}🎯 ${KINDS[p.kind]?.emoji || ''} ${fmtDist(dist(S.pos, p))} · ${fmtH(b)}`, 'target');
}

/* ---------- Popup-Aktionen ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, id } = b.dataset;
  if (act === 'del-ping') { send({ t: 'ping:del', id }); map.closePopup(); }
  if (act === 'del-bearing') { send({ t: 'bearing:del', id }); map.closePopup(); }
  if (act === 'target') setTarget(id);
  if (act === 'fix-ping') { S.pingKind = 'drone'; $('#pingNote').value = 'aus Kreuzpeilung'; send({ t: 'ping:add', lat: +b.dataset.lat, lng: +b.dataset.lng, kind: 'drone', note: 'aus Kreuzpeilung' }); map.closePopup(); }
  if (act === 'del-ring') delRing(id, b.dataset.local === '1');
  if (act === 'goto-user') { const u = S.users.get(id); if (u && u.lat != null) { closeSheets(); S.follow = false; $('#mFollow').checked = false; map.setView([u.lat, u.lng], 16); } }
});

/* ---------- Peil-Modus ---------- */
let camStream = null;
$('#fabAim').onclick = async () => {
  await enableCompass();
  $('#aim').classList.remove('hidden');
  $('#aimNote').value = '';
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    $('#aimVideo').srcObject = camStream;
  } catch { $('#aimSub').textContent = 'Kamera nicht verfügbar – Handy in Blickrichtung halten'; }
};
function closeAim() {
  $('#aim').classList.add('hidden');
  if (camStream) { camStream.getTracks().forEach(t => t.stop()); camStream = null; }
  $('#aimVideo').srcObject = null;
}
$('#aimCancel').onclick = closeAim;
$('#aimSend').onclick = () => {
  const h = heading();
  if (!S.pos) return toast('Noch keine GPS-Position.');
  if (h == null) return toast('Keine Blickrichtung – Kompass antippen bzw. Zugriff erlauben.');
  const elev = S.tilt ? Math.round(S.tilt - 90) : null; // >0 = nach oben
  send({ t: 'bearing:add', lat: S.pos.lat, lng: S.pos.lng, heading: h, elev: elev != null && elev > -45 ? elev : null, note: $('#aimNote').value.trim() });
  closeAim();
  toast(`🧭 Peilung ${fmtH(h)} gesendet`);
};

/* ---------- Kompass / Zentrieren ---------- */
$('#compass').onclick = async () => {
  if (!compassOn) { if (await enableCompass()) toast('Kompass aktiv. Für gute Werte Handy in einer 8 bewegen (Kalibrierung).'); }
  else map.setView(S.pos ? [S.pos.lat, S.pos.lng] : [CGN.lat, CGN.lng]);
};
$('#fabCenter').onclick = () => {
  if (!S.pos) return toast('Noch keine GPS-Position.');
  S.follow = true; $('#mFollow').checked = true;
  map.setView([S.pos.lat, S.pos.lng], Math.max(map.getZoom(), 15));
};

/* ---------- Ringe ---------- */
$('#fabRings').onclick = () => {
  $('#rSharedWrap').classList.toggle('hidden', !S.me.isOwner);
  $('#rHint').textContent = S.me.isOwner
    ? 'Als Raumbesitzer legst du feste Ringe für alle fest. Ohne Haken sind sie nur für dich sichtbar.'
    : 'Diese Ringe sind nur für dich sichtbar. Feste Ringe für alle legt der Raumbesitzer fest.';
  openSheet('sheetRings');
};
$('#rMode').onchange = () => {
  const auto = $('#rMode').value === 'auto';
  $('#rAuto').classList.toggle('hidden', !auto); $('#rManual').classList.toggle('hidden', auto);
};
$('#rAdd').onclick = () => {
  const c = $('#rCenter').value;
  if (c === 'pick') { closeSheets(); S.pickMode = 'ring'; setBanner('Tippe auf die Karte für den Ring-Mittelpunkt'); return; }
  if (c === 'me' && !S.pos) return toast('Noch keine GPS-Position.');
  const center = c === 'cgn' ? CGN : c === 'me' ? { lat: S.pos.lat, lng: S.pos.lng } : c === 'drone' ? 'drone' : map.getCenter();
  addRing(center);
};
function addRing(center) {
  let radii;
  if ($('#rMode').value === 'auto') {
    const n = Math.min(30, Math.max(1, parseInt($('#rCount').value) || 5)), step = Math.max(0.05, parseFloat(String($('#rStep').value).replace(',', '.')) || 1);
    radii = Array.from({ length: n }, (_, i) => Math.round((i + 1) * step * 1000) / 1000);
  } else {
    const raw = $('#rList').value.trim();
    // "0,5; 1; 2" oder "0.5, 1, 2" oder "0,5 1 2"
    const parts = raw.includes('.') || raw.includes(';') === false && /,\s/.test(raw) ? raw.split(/[;,\s]+/) : raw.split(/[;\s]+/);
    radii = parts.map(x => parseFloat(x.replace(',', '.'))).filter(r => r > 0 && r <= 100);
    if (!radii.length) return toast('Bitte Radien eingeben, z. B. 0.5, 1, 2, 5');
  }
  const g = {
    id: Math.random().toString(36).slice(2, 10), name: $('#rName').value.trim() || ({ drone: 'Letzte Drohne' }[center] || ''),
    color: $('#rColor').value,
    center: center === 'drone' ? { mode: 'drone' } : { mode: 'fixed', lat: center.lat, lng: center.lng }, radii,
  };
  if (S.me.isOwner && $('#rShared').checked) send({ t: 'rings:set', groups: [...S.rings, g] });
  else { g.local = true; S.localRings.push(g); store.set('localRings:' + S.room.code, S.localRings); renderRings(); }
  closeSheets();
  if (g.center.mode === 'fixed') map.fitBounds(L.latLng(g.center.lat, g.center.lng).toBounds(Math.max(...radii) * 2000), { padding: [20, 20] });
  if (g.center.mode === 'drone' && !latestDrone()) toast('Ringe erscheinen, sobald eine Drohnensichtung gemeldet wird.');
}
function delRing(id, local) {
  if (local) { S.localRings = S.localRings.filter(g => g.id !== id); store.set('localRings:' + S.room.code, S.localRings); renderRings(); }
  else send({ t: 'rings:set', groups: S.rings.filter(g => g.id !== id) });
}
function renderRingList() {
  const row = (g, local) => {
    const canDel = local || S.me.isOwner;
    const where = g.center.mode === 'drone' ? 'um neueste Drohnensichtung' : `${g.center.lat.toFixed(4)}, ${g.center.lng.toFixed(4)}`;
    return `<div class="list-item"><span class="sw" style="background:${g.color}"></span>
      <div class="grow"><b>${esc(g.name || 'Ringe')}</b> <span class="tag" style="background:${local ? '#64748b' : '#f59e0b'}">${local ? 'nur ich' : 'für alle'}</span>
      <div class="muted tiny">${g.radii.map(r => String(r).replace('.', ',')).join(' · ')} km – ${where}</div></div>
      ${canDel ? `<button class="x" data-act="del-ring" data-id="${g.id}" data-local="${local ? 1 : 0}">🗑</button>` : ''}</div>`;
  };
  $('#ringList').innerHTML = S.rings.map(g => row(g, false)).join('') + S.localRings.map(g => row(g, true)).join('');
}

/* ---------- Chat ---------- */
function addChat(c, fresh) {
  const el = document.createElement('div');
  const mine = c.by && c.by === S.me.id;
  el.className = 'msg' + (c.sys ? ' sys' : mine ? ' me' : '');
  el.innerHTML = c.sys ? `${esc(c.text)} <span class="tm">${fmtTime(c.ts)}</span>`
    : `<div><span class="who" style="color:${mine ? '#fff' : colorFor(c.by)}">${esc(c.name)}</span><span class="tm">${fmtTime(c.ts)}</span></div>${esc(c.text)}`;
  $('#chatList').append(el);
  const open = $('#sheetChat').classList.contains('open');
  if (open) scrollChat();
  else if (fresh && !mine) {
    S.unread++; updateBadge();
    if (!c.sys) toast(`💬 ${c.name}: ${c.text.slice(0, 80)}`);
  }
}
const scrollChat = () => { const l = $('#chatList'); l.scrollTop = l.scrollHeight; };
function updateBadge() { const b = $('#chatBadge'); b.textContent = S.unread > 99 ? '99+' : S.unread; b.classList.toggle('hidden', !S.unread); }
$('#fabChat').onclick = () => openSheet('sheetChat');
$('#chatForm').onsubmit = e => {
  e.preventDefault();
  const t = $('#chatInput').value.trim();
  if (t && send({ t: 'chat', text: t })) $('#chatInput').value = '';
};

/* ---------- Teilnehmerliste ---------- */
function refreshUsers(force) {
  if (!force && !$('#sheetUsers').classList.contains('open')) return;
  const list = [...S.users.values()].sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name));
  $('#userList').innerHTML = list.map(u => {
    const self = u.id === S.me.id;
    const rel = !self && S.pos && u.lat != null ? `${fmtDist(dist(S.pos, u))} · ${fmtH(brg(S.pos, u))}` : self ? 'du' : 'keine Position';
    return `<div class="list-item" data-act="goto-user" data-id="${u.id}"><span class="sw" style="background:${self ? '#2563eb' : colorFor(u.id)};opacity:${u.online ? 1 : .4}"></span>
      <div class="grow"><b>${esc(u.name)}</b>${u.online ? '' : ' <span class="muted tiny">(offline)</span>'}
      <div class="muted tiny">${rel}${u.heading != null ? ` · blickt ${fmtH(u.heading)}` : ''}${u.ts ? ' · ' + ago(u.ts) : ''}</div></div></div>`;
  }).join('');
}
$('#usersBtn').onclick = () => openSheet('sheetUsers');
setInterval(() => refreshUsers(false), 3000);

/* ---------- Menü ---------- */
$('#menuBtn').onclick = () => openSheet('sheetMenu');
$('#mShare').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${S.room.code}`;
  const text = `Tritt dem Raum „${S.room.name}“ in der Drohnenlage-App bei. Code: ${S.room.code} (Passwort bekommst du separat)`;
  try {
    if (navigator.share) await navigator.share({ title: 'Drohnenlage', text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Link kopiert'); }
  } catch {}
};
$('#mFollow').onchange = e => { S.follow = e.target.checked; if (S.follow && S.pos) map.panTo([S.pos.lat, S.pos.lng]); };
$('#mSound').checked = S.sound;
$('#mSound').onchange = e => { S.sound = e.target.checked; store.set('sound', S.sound); if (S.sound) { unlockAudio(); alarm(); } };
$('#mClear').onclick = () => { if (confirm('Wirklich alle Pings und Peilungen für alle löschen?')) send({ t: 'pings:clear' }); };
$('#mLeave').onclick = () => {
  if (!confirm('Raum verlassen? Dein Standort wird dann nicht mehr geteilt.')) return;
  store.set('session', null);
  leaveRoom().finally(() => { location.href = location.pathname; });
};
// Bildschirm anlassen (Wake Lock)
let wakeLock = null, wakeWanted = store.get('wake', true);
async function requestWake() {
  try { if ('wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); } } catch {}
}
$('#mWake').checked = wakeWanted;
$('#mWake').onchange = e => {
  wakeWanted = e.target.checked; store.set('wake', wakeWanted);
  if (wakeWanted) requestWake(); else if (wakeLock) { wakeLock.release(); wakeLock = null; }
};
document.addEventListener('click', function once() { if (wakeWanted) requestWake(); unlockAudio(); document.removeEventListener('click', once); });

/* ================= Start ================= */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
setConn(false);
if (!configured) { $('#jErr').textContent = 'Die App ist noch nicht eingerichtet: In config.js fehlen die Firebase-Daten (siehe Anleitung).'; $('#jErr').classList.remove('hidden'); }
})();
