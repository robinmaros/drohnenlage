'use strict';
(() => {
/* ================= Konstanten & Hilfsfunktionen ================= */
const CGN = { lat: 50.8659, lng: 7.1427 }; // Flughafen Köln/Bonn
const KINDS = {
  drone:   { label: 'Drohne',   emoji: '🛸', color: '#ef4444' },
  pilot:   { label: 'Pilot',    emoji: '🎮', color: '#a855f7' },
  suspect: { label: 'Verdacht', emoji: '❓', color: '#f59e0b' },
  team:    { label: 'Posten',   emoji: '🚩', color: '#22c55e' },
  info:    { label: 'Info',     emoji: 'ℹ️', color: '#3b82f6' },
};
const UNITS = {
  mot:    { label: 'MOT', long: 'MOT (Fahrzeug)', emoji: '🚓', mode: 'car' },
  jammer: { label: 'Jammer-MOT', long: 'Jammer-MOT (HP 47)', emoji: '📡', mode: 'car' },
  fuss:   { label: 'Fußstreife', long: 'Fußstreife', emoji: '🚶', mode: 'foot' },
  leit:   { label: 'Leitstelle', long: 'Leitstelle', emoji: '🏢', mode: 'car' },
};
const unitOf = u => UNITS[u && u.unit] || null;
const ALERT_KINDS = ['drone', 'pilot']; // lösen Alarm aus und zeigen Uhrzeit auf der Karte
const MODES = { car: { label: 'Auto', osrm: 'routed-car', g: 'driving', a: 'd' }, foot: { label: 'Zu Fuß', osrm: 'routed-foot', g: 'walking', a: 'w' }, bike: { label: 'Fahrrad', osrm: 'routed-bike', g: 'bicycling', a: 'd' } };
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
const fmtDur = s => s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
const parseJSON = (v, d) => { try { return v ? JSON.parse(v) : d; } catch { return d; } };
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
  joined: false, me: { id: null, name: '' }, room: null, skew: 0,
  pos: null, compassH: null, compassTs: 0, tilt: 0,
  users: new Map(), pings: new Map(), bearings: new Map(), tasks: new Map(), rings: [],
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
  try { navigator.vibrate && navigator.vibrate([400, 150, 400, 150, 800]); } catch {}
  if (!audio) return;
  const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  o.type = 'square'; g.gain.value = 0.12; o.connect(g).connect(audio.destination);
  [880, 660, 880, 660].forEach((f, i) => o.frequency.setValueAtTime(f, t + i * 0.18));
  o.start(t); o.stop(t + 0.72);
}

/* ================= Karte ================= */
const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([CGN.lat, CGN.lng], 13);
const base = {
  'Karte (OpenStreetMap)': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap-Mitwirkende', className: 'street-tiles' }),
  'Satellit (Esri)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Bilder © Esri, Maxar, Earthstar Geographics' }),
  'Topografisch': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap-Mitwirkende, SRTM | © OpenTopoMap (CC-BY-SA)', className: 'street-tiles' }),
};
base[store.get('layer', 'Karte (OpenStreetMap)')]?.addTo(map) || base['Karte (OpenStreetMap)'].addTo(map);
map.on('baselayerchange', e => store.set('layer', e.name));
// Offizielle Geozonen für Drohnen (DFS/BMDV „dipul“), Lizenz CC BY-ND 4.0 – unverändert eingeblendet
const DIPUL = 'Geozonen: © DFS, BMDV (dipul.de), CC BY-ND 4.0';
const zone = layers => L.tileLayer.wms('https://uas-betrieb.de/geoservices/dipul/wms', { layers, format: 'image/png', transparent: true, version: '1.3.0', opacity: 0.6, attribution: DIPUL, maxZoom: 19 });
const overlays = {
  '🚫 Drohnen-Sperrzone Flughäfen': zone('flughaefen'),
  '🛬 Kontrollzonen': zone('kontrollzonen'),
  '⛔ Flugbeschränkungsgebiete': zone('flugbeschraenkungsgebiete'),
  '⏱ Temporäre Einschränkungen': zone('temporaere_betriebseinschraenkungen'),
};
const OV_EXTRA = {}; // wird unten um "Orte" und "Zeichnungen" ergänzt
const layerCtl = L.control.layers(base, overlays, { position: 'topright' }).addTo(map);
const ovOn = store.get('overlays', {});
for (const [n, l] of Object.entries(overlays)) if (ovOn[n]) l.addTo(map);
map.on('overlayadd overlayremove', e => { const o = store.get('overlays', {}); o[e.name] = e.type === 'overlayadd'; store.set('overlays', o); });
L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

const lyr = {
  rings: L.layerGroup().addTo(map), tasks: L.layerGroup().addTo(map), tracks: L.layerGroup().addTo(map), bearings: L.layerGroup().addTo(map), fixes: L.layerGroup().addTo(map),
  pings: L.layerGroup().addTo(map), users: L.layerGroup().addTo(map), target: L.layerGroup().addTo(map),
};
lyr.trails = L.layerGroup().addTo(map);
lyr.places = L.layerGroup(); lyr.drawings = L.layerGroup(); lyr.draft = L.layerGroup().addTo(map);
for (const [n, l] of [['📌 Orte', lyr.places], ['✏️ Zeichnungen', lyr.drawings]]) {
  layerCtl.addOverlay(l, n);
  if (store.get('overlays', {})[n] !== false) l.addTo(map); // standardmäßig an
}
const markers = { users: new Map(), pings: new Map(), bearings: new Map(), tracks: new Map(), tasks: new Map(), places: new Map(), drawings: new Map() };
let selfMarker = null, selfAcc = null;

map.on('dragstart', () => { if (S.follow) { S.follow = false; $('#mFollow').checked = false; } });

/* ---------- Nutzer-Marker mit Blickrichtungskegel ---------- */
function userIcon(name, color, heading, cls, unit) {
  const un = UNITS[unit];
  const cone = heading == null ? '' :
    `<svg class="cone" viewBox="0 0 100 100" style="transform:rotate(${heading}deg)">
       <defs><radialGradient id="g${cls}${Math.round(heading)}" cx="50" cy="50" r="48" gradientUnits="userSpaceOnUse">
         <stop offset="0" stop-color="${color}" stop-opacity=".75"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>
       <path d="M50 50 L33.6 4.9 A48 48 0 0 1 66.4 4.9 Z" fill="url(#g${cls}${Math.round(heading)})"/>
       <line x1="50" y1="50" x2="50" y2="2" stroke="${color}" stroke-width="1.5" stroke-dasharray="3 2"/></svg>`;
  return L.divIcon({
    className: 'um-icon', iconSize: [120, 120], iconAnchor: [60, 60],
    html: `<div class="um ${cls}">${cone}<div class="dot${un ? ' unit' : ''}" style="background:${un ? '#0A0F0D' : color};border-color:${un ? color : '#fff'}">${un ? un.emoji : ''}</div><div class="lbl">${esc(name)}</div></div>`,
  });
}

function renderUser(u) {
  if (u.id === S.me.id) return;
  let m = markers.users.get(u.id);
  if (u.lat == null) { if (m) { lyr.users.removeLayer(m.marker); markers.users.delete(u.id); } return; }
  const stale = !u.online || now() - u.ts > 90e3;
  const key = `${u.name}|${u.unit}|${u.heading == null ? 'x' : Math.round(u.heading / 2)}|${stale}`;
  if (!m) {
    const marker = L.marker([u.lat, u.lng], { zIndexOffset: 500 }).addTo(lyr.users);
    marker.bindPopup(() => userPopup(S.users.get(u.id)));
    m = { marker, key: '' }; markers.users.set(u.id, m);
  }
  m.marker.setLatLng([u.lat, u.lng]);
  if (m.key !== key) { m.marker.setIcon(userIcon(u.name, colorFor(u.id), u.heading, stale ? 'stale' : '', u.unit)); m.key = key; }
}
function userPopup(u) {
  if (!u) return '';
  const rel = S.pos && u.lat != null ? `<br>${fmtDist(dist(S.pos, u))} entfernt, Richtung ${fmtH(brg(S.pos, u))}` : '';
  const un = unitOf(u);
  return `<b>${un ? un.emoji + ' ' : ''}${esc(u.name)}</b>${un ? `<br><span class="muted">${un.long}</span>` : ''}<br>Blickrichtung: ${u.heading == null ? 'unbekannt' : fmtH(u.heading)}${rel}
    <br><span class="muted">Genauigkeit ±${Math.round(u.acc || 0)} m · ${u.ts ? ago(u.ts) : '–'}${u.online ? '' : ' · offline'}</span>`;
}

let selfKey = '';
function renderSelf() {
  if (!S.pos) return;
  const h = heading();
  const key = `${S.me.name}|${S.me.unit}|${h == null ? 'x' : Math.round(h / 2)}`;
  if (!selfMarker) {
    selfAcc = L.circle([S.pos.lat, S.pos.lng], { radius: S.pos.acc || 0, color: '#3b82f6', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(lyr.users);
    selfMarker = L.marker([S.pos.lat, S.pos.lng], { zIndexOffset: 1000 }).addTo(lyr.users);
    selfMarker.bindPopup(() => `<b>Du (${esc(S.me.name)})</b><br>Blickrichtung: ${h == null ? 'unbekannt' : fmtH(heading())}<br>
      <span class="muted">${S.pos.lat.toFixed(5)}, ${S.pos.lng.toFixed(5)} · ±${Math.round(S.pos.acc)} m</span>`);
  }
  selfMarker.setLatLng([S.pos.lat, S.pos.lng]);
  selfAcc.setLatLng([S.pos.lat, S.pos.lng]).setRadius(S.pos.acc || 0);
  if (key !== selfKey) { selfMarker.setIcon(userIcon(S.me.name || 'Ich', '#2563eb', h, 'self', S.me.unit)); selfKey = key; }
}

/* ---------- Pings ---------- */
const seenOf = p => p.seen || p.ts;
function pingIcon(p) {
  const k = KINDS[p.kind] || KINDS.info;
  const time = ALERT_KINDS.includes(p.kind) ? `<div class="pt">${fmtTime(seenOf(p))}</div>` : '';
  return L.divIcon({ className: '', iconSize: [38, 38], iconAnchor: [19, 44], popupAnchor: [0, -40],
    html: `<div class="pw"><div class="pm ${p.kind}" style="background:${k.color}"><span>${k.emoji}</span></div>${time}</div>` });
}
function trackLen(p) {
  const pts = [...p.track, p]; let d = 0;
  for (let i = 1; i < pts.length; i++) d += dist(pts[i - 1], pts[i]);
  return d;
}
function pingPopup(p) {
  if (!p) return '';
  const k = KINDS[p.kind] || KINDS.info;
  const rel = S.pos ? `<br>📏 ${fmtDist(dist(S.pos, p))} · Richtung ${fmtH(brg(S.pos, p))}` : '';
  const moved = p.track.length ? `<br>↗ ${p.track.length}× bewegt · Strecke ${fmtDist(trackLen(p))} · erste Sichtung ${fmtTime(p.track[0].t)}` : '';
  return `<b>${k.emoji} ${k.label}</b>${p.note ? `<br>${esc(p.note)}` : ''}
    <br>🕒 ${ALERT_KINDS.includes(p.kind) ? 'Gesichtet' : 'Gesetzt'} ${fmtTime(seenOf(p))} (${ago(seenOf(p))})${moved}
    <br><span class="muted">gemeldet von ${esc(p.name)}</span>${rel}
    <div class="pp-actions"><button data-act="target" data-id="${p.id}">🎯 Ziel</button>
    <button data-act="move-ping" data-id="${p.id}">↗ Verschieben</button></div>
    <div class="pp-actions"><button data-act="assign" data-lat="${p.lat}" data-lng="${p.lng}" data-label="${esc(k.emoji + ' ' + k.label + (p.note ? ': ' + p.note : ''))}">👤 Person hinschicken</button>
    <button data-act="del-ping" data-id="${p.id}">🗑 Löschen</button></div>`;
}
// Gestrichelte Pfeillinie: bisheriger Weg eines verschobenen Pings mit Uhrzeiten
function renderTrack(p) {
  const old = markers.tracks.get(p.id);
  if (old) { lyr.tracks.removeLayer(old); markers.tracks.delete(p.id); }
  if (!p.track.length) return;
  const color = (KINDS[p.kind] || KINDS.info).color;
  const pts = [...p.track, { lat: p.lat, lng: p.lng }];
  const g = L.featureGroup();
  L.polyline(pts.map(x => [x.lat, x.lng]), { color: '#fff', weight: 6, opacity: 0.5, interactive: false }).addTo(g);
  L.polyline(pts.map(x => [x.lat, x.lng]), { color, weight: 3, dashArray: '8 7', interactive: false }).addTo(g);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const mid = { lat: a.lat + (b.lat - a.lat) * 0.55, lng: a.lng + (b.lng - a.lng) * 0.55 };
    L.marker([mid.lat, mid.lng], { interactive: false, icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9],
      html: `<div class="ta" style="color:${color};transform:rotate(${brg(a, b)}deg)">▲</div>` }) }).addTo(g);
  }
  p.track.forEach(x => {
    L.circleMarker([x.lat, x.lng], { radius: 5, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1, interactive: false }).addTo(g);
    if (x.t) L.marker([x.lat, x.lng], { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="tt">${fmtTime(x.t)}</span>` }) }).addTo(g);
  });
  g.addTo(lyr.tracks);
  markers.tracks.set(p.id, g);
}
function addPing(p, fresh) {
  S.pings.set(p.id, p);
  const m = L.marker([p.lat, p.lng], { icon: pingIcon(p), zIndexOffset: ALERT_KINDS.includes(p.kind) ? 800 : 300 }).addTo(lyr.pings);
  m.bindPopup(() => pingPopup(S.pings.get(p.id)));
  markers.pings.set(p.id, m);
  renderTrack(p);
  if (fresh && ALERT_KINDS.includes(p.kind)) {
    const k = KINDS[p.kind];
    if (p.by !== S.me.id) { showAlarm(p); alarm(); }
    renderRings();
  }
}
/* Drohnenalarm: roter Balken zum Antippen + roter Bildschirmrand (funktioniert auch ohne Vibration, z. B. iPhone) */
let alarmTimer = 0, alarmPing = null;
function showAlarm(p) {
  const k = KINDS[p.kind] || KINDS.info, bar = $('#alarmBar');
  alarmPing = p.id;
  bar.querySelector('.a-ico').textContent = k.emoji;
  bar.querySelector('.a-t').textContent = `${k.label} gemeldet`;
  bar.querySelector('.a-s').textContent = [S.pos ? `${fmtDist(dist(S.pos, p))} ${card(brg(S.pos, p))}` : '', `von ${p.name || '?'}`, fmtTime(seenOf(p))].filter(Boolean).join(' · ');
  bar.classList.remove('hidden'); document.body.classList.add('alarming');
  const f = $('#flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  clearTimeout(alarmTimer); alarmTimer = setTimeout(hideAlarm, 20e3);
}
function hideAlarm() { $('#alarmBar').classList.add('hidden'); document.body.classList.remove('alarming'); clearTimeout(alarmTimer); }
$('#alarmBar .a-go').onclick = () => {
  const p = S.pings.get(alarmPing), m = markers.pings.get(alarmPing);
  hideAlarm();
  if (!p || !m) return;
  S.follow = false; const mf = $('#mFollow'); if (mf) mf.checked = false;
  map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 16), { duration: .6 });
  setTimeout(() => m.openPopup(), 650);
};
$('#alarmClose').onclick = hideAlarm;

/* Einsatzuhr: Zeit seit der ersten Sichtung der laufenden Lage (Lücke > 2 h = neue Lage, 3 h ohne Meldung = Uhr aus) */
function lageStart() {
  const ev = [];
  for (const p of S.pings.values()) {
    if (!ALERT_KINDS.includes(p.kind)) continue;
    ev.push((p.track && p.track[0] && p.track[0].t) || seenOf(p), seenOf(p));
  }
  if (!ev.length) return null;
  ev.sort((a, b) => a - b);
  if (now() - ev[ev.length - 1] > 3 * 3600e3) return null;
  let start = ev[ev.length - 1];
  for (let i = ev.length - 2; i >= 0; i--) { if (start - ev[i] > 2 * 3600e3) break; start = ev[i]; }
  return start;
}
function fmtClock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60, z = n => String(n).padStart(2, '0');
  return h ? `${h}:${z(m)}:${z(sec)}` : `${z(m)}:${z(sec)}`;
}
function tickClock() {
  const el = $('#clock'); if (!el) return;
  const st = S.room ? lageStart() : null;
  el.classList.toggle('hidden', !st);
  if (st) { el.textContent = '⏱ ' + fmtClock(now() - st); el.title = `Lage seit ${fmtTime(st)} (erste Sichtung)`; }
}
setInterval(tickClock, 1000);

function updPing(p, fresh) {
  const prev = S.pings.get(p.id);
  if (!prev) return addPing(p, false);
  S.pings.set(p.id, p);
  const m = markers.pings.get(p.id);
  m.setLatLng([p.lat, p.lng]).setIcon(pingIcon(p));
  if (m.isPopupOpen()) m.setPopupContent(pingPopup(p));
  renderTrack(p);
  renderRings(); updateTarget();
  const d = dist(prev, p);
  if (fresh && d > 1 && p.movedBy !== S.me.id) {
    const k = KINDS[p.kind] || KINDS.info;
    toast(`↗ ${k.emoji} ${k.label} bewegt: ${fmtDist(d)} nach ${card(brg(prev, p))}`);
    try { navigator.vibrate && navigator.vibrate(120); } catch {}
  }
}
function delPing(id) {
  const m = markers.pings.get(id);
  if (m) lyr.pings.removeLayer(m);
  const t = markers.tracks.get(id);
  if (t) { lyr.tracks.removeLayer(t); markers.tracks.delete(id); }
  markers.pings.delete(id); S.pings.delete(id);
  if (S.target === id) setTarget(null);
  renderRings();
}

/* ---------- Aufträge: Person zu einem Ort schicken (mit Straßenroute) ---------- */
// Kostenloser OSRM-Routendienst der FOSSGIS (OpenStreetMap), Ersatz: OSRM-Demo-Server (nur Auto)
async function fetchRoute(from, to, mode) {
  const m = MODES[mode] || MODES.car;
  const c = `${from.lng.toFixed(6)},${from.lat.toFixed(6)};${to.lng.toFixed(6)},${to.lat.toFixed(6)}`;
  const urls = [`https://routing.openstreetmap.de/${m.osrm}/route/v1/driving/${c}?overview=full&geometries=geojson`];
  if (m === MODES.car) urls.push(`https://router.project-osrm.org/route/v1/driving/${c}?overview=full&geometries=geojson`);
  for (const u of urls) {
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 12000);
      const j = await (await fetch(u, { signal: ctl.signal })).json();
      clearTimeout(tm);
      const r = j.code === 'Ok' && j.routes && j.routes[0];
      if (!r) continue;
      let pts = r.geometry.coordinates.map(([x, y]) => [+y.toFixed(5), +x.toFixed(5)]);
      if (pts.length > 400) { const step = pts.length / 400; pts = Array.from({ length: 400 }, (_, i) => pts[Math.floor(i * step)]).concat([pts[pts.length - 1]]); }
      return { route: JSON.stringify(pts), dist: Math.round(r.distance), dur: Math.round(r.duration) };
    } catch {}
  }
  return null;
}
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function naviUrl(t) {
  const m = MODES[t.mode] || MODES.car;
  return isIOS ? `https://maps.apple.com/?daddr=${t.lat},${t.lng}&dirflg=${m.a}`
    : `https://www.google.com/maps/dir/?api=1&destination=${t.lat},${t.lng}&travelmode=${m.g}`;
}
const userName = uid => uid === S.me.id ? S.me.name : (S.users.get(uid)?.name || 'Unbekannt');
function userPos(uid) {
  if (uid === S.me.id) return S.pos;
  const u = S.users.get(uid); return u && u.lat != null ? u : null;
}
function taskPopup(uid) {
  const t = S.tasks.get(uid); if (!t) return '';
  const mine = uid === S.me.id, m = MODES[t.mode] || MODES.car;
  return `<b>🏁 Auftrag für ${esc(userName(uid))}</b>${t.label ? `<br>${esc(t.label)}` : ''}
    <br>${t.dist != null ? `🛣 ${fmtDist(t.dist)} · ca. ${fmtDur(t.dur)} (${m.label})` : 'Route wird berechnet…'}
    <br><span class="muted">vergeben von ${esc(t.name)} · ${fmtTime(t.ts)}</span>
    <div class="pp-actions">${mine ? `<button data-act="navi">🧭 Navigation</button>` : ''}<button data-act="task-done" data-id="${uid}">✓ Beenden</button></div>`;
}
function renderTask(uid) {
  const old = markers.tasks.get(uid);
  if (old) { lyr.tasks.removeLayer(old); markers.tasks.delete(uid); }
  const t = S.tasks.get(uid);
  if (uid === S.me.id) updateTaskBar();
  if (!t) return;
  const color = uid === S.me.id ? '#2563eb' : colorFor(uid);
  const g = L.featureGroup();
  const pts = parseJSON(t.route, null);
  const showLine = uid === S.me.id || S.showRoutes;
  if (!showLine) {}
  else if (pts && pts.length > 1) {
    L.polyline(pts, { color: '#fff', weight: 9, opacity: 0.75 }).addTo(g);
    L.polyline(pts, { color, weight: 5, opacity: 0.95 }).addTo(g);
  } else {
    const from = userPos(uid);
    if (from) L.polyline([[from.lat, from.lng], [t.lat, t.lng]], { color, weight: 3, dashArray: '4 8' }).addTo(g);
  }
  L.marker([t.lat, t.lng], { zIndexOffset: 700, icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [6, 28], popupAnchor: [8, -26],
    html: `<div class="flag">🏁<span style="border-color:${color}">${esc(userName(uid))}</span></div>` }) }).addTo(g);
  g.bindPopup(() => taskPopup(uid));
  g.addTo(lyr.tasks);
  markers.tasks.set(uid, g);
}
function onTask(uid, t, fresh) {
  const prev = S.tasks.get(uid);
  S.tasks.set(uid, t);
  renderTask(uid);
  if (uid === S.me.id && fresh && (!prev || prev.ts !== t.ts) && t.by !== S.me.id) {
    toast(`🏁 Neuer Auftrag von ${t.name}: ${t.label || 'Ort auf der Karte'}`, true); alarm();
    arrived = false; lastRouteCalc = 0;
  }
  if (uid === S.me.id) maybeRoute();
}
function delTask(uid) { S.tasks.delete(uid); renderTask(uid); }

// Aufgabenleiste oben für den, der geschickt wurde
function updateTaskBar() {
  const t = S.tasks.get(S.me.id), bar = $('#taskBar');
  if (!t) { bar.classList.add('hidden'); document.documentElement.style.setProperty('--tb', '0px'); return; }
  const air = S.pos ? dist(S.pos, t) : null;
  const info = t.dist != null ? `${fmtDist(t.dist)} · ca. ${fmtDur(t.dur)}` : air != null ? `${fmtDist(air)} Luftlinie` : 'warte auf GPS…';
  $('#taskText').innerHTML = `🏁 <b>Auftrag:</b> ${esc(t.label || 'Ort auf der Karte')}<br><small>${info} · von ${esc(t.name)}</small>`;
  bar.classList.remove('hidden');
  document.documentElement.style.setProperty('--tb', bar.offsetHeight + 8 + 'px');
}
let routeBusy = false, lastRouteCalc = 0, arrived = false;
async function maybeRoute() {
  const t = S.tasks.get(S.me.id);
  if (!t || !S.pos || routeBusy) return;
  if (!arrived && dist(S.pos, t) < 40) { arrived = true; toast('🏁 Ziel erreicht!', true); send({ t: 'sys', text: `🏁 ${S.me.name} ist am Ziel angekommen` }); }
  const moved = t.from ? dist(S.pos, t.from) : Infinity;
  if (t.route && moved < 150) return;                 // Route noch aktuell
  if (Date.now() - lastRouteCalc < 20000) return;     // Routendienst schonen
  routeBusy = true; lastRouteCalc = Date.now();
  const from = { lat: S.pos.lat, lng: S.pos.lng };
  const r = await fetchRoute(from, t, t.mode);
  routeBusy = false;
  if (r && S.tasks.get(S.me.id) && S.tasks.get(S.me.id).ts === t.ts) send({ t: 'task:route', ...r, from });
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
    return `<b>🧭 Peilung ${fmtH(x.heading)}</b>${x.elev != null ? `<br>Erhebungswinkel ca. ${Math.round(x.elev)}°` : ''}${x.note ? `<br>${esc(x.note)}` : ''}
      <br><span class="muted">${esc(x.name)} · ${fmtTime(x.ts)} (${ago(x.ts)})</span>
      <div class="pp-actions"><button data-act="del-bearing" data-id="${x.id}">🗑 Löschen</button></div>`;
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
    // Höhe: Entfernung zum Schnittpunkt × tan(Erhebungswinkel) + Augenhöhe, gemittelt über beide Beobachter
    const hs = [[a, t1], [b, t2]].filter(([x]) => x.elev != null && x.elev > 0 && x.elev < 85).map(([x, d]) => d * Math.tan(rad(x.elev)) + 1.5);
    const alt = hs.length ? hs.reduce((s, v) => s + v, 0) / hs.length : null;
    L.marker([ll.lat, ll.lng], { icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: '<div class="fix">✖</div>' }), zIndexOffset: 900 })
      .bindPopup(`<b>✖ Kreuzpeilung</b><br>Geschätzte Position aus Peilungen von ${esc(a.name)} und ${esc(b.name)}
        ${alt != null ? `<br>⬆ Geschätzte Höhe: <b>ca. ${alt < 100 ? Math.round(alt / 5) * 5 : Math.round(alt / 10) * 10} m</b> <span class="muted">(grob, ±30 %)</span>` : ''}
        ${S.pos ? `<br>📏 ${fmtDist(dist(S.pos, ll))} · Richtung ${fmtH(brg(S.pos, ll))}` : ''}
        <div class="pp-actions"><button data-act="fix-ping" data-lat="${ll.lat}" data-lng="${ll.lng}" data-alt="${alt != null ? Math.round(alt) : ''}">🛸 Als Drohne melden</button>
        <button data-act="assign" data-lat="${ll.lat}" data-lng="${ll.lng}" data-label="✖ Kreuzpeilung">👤 Hinschicken</button></div>`)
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
  for (const g of S.rings) {
    const c = ringCenter(g);
    if (!c) continue;
    L.circleMarker([c.lat, c.lng], { radius: 4, color: g.color, fillOpacity: 1, interactive: false }).addTo(lyr.rings);
    for (const r of g.radii) {
      L.circle([c.lat, c.lng], { radius: r * 1000, color: g.color, weight: 2, fill: false, opacity: 0.85, interactive: false }).addTo(lyr.rings);
      for (const b of [0, 180]) {
        const p = dest(c, b, r * 1000);
        L.marker([p.lat, p.lng], { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="rl">${String(r).replace('.', ',')} km</span>` }) }).addTo(lyr.rings);
      }
    }
  }
  renderRingList();
}

/* ================= GPS ================= */
let firstFix = true, geoId = null, geoRetry = null, geoDenied = false, geoErrShown = 0, geoStarted = false;
function startGeo() {
  if (!('geolocation' in navigator)) return toast('Dieses Gerät bietet kein GPS an.');
  if (geoId != null) navigator.geolocation.clearWatch(geoId);
  clearTimeout(geoRetry);
  geoStarted = true;
  geoId = navigator.geolocation.watchPosition(p => {
    const c = p.coords;
    geoDenied = false;
    S.pos = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, speed: c.speed, gpsH: c.heading };
    renderSelf();
    if (firstFix) { map.setView([S.pos.lat, S.pos.lng], Math.max(map.getZoom(), 14)); firstFix = false; $('#sheetGps').classList.remove('open'); }
    else if (S.follow) map.panTo([S.pos.lat, S.pos.lng], { animate: true });
    updateTarget(); updateTaskBar(); maybeRoute();
    schedulePos();
  }, e => {
    if (e.code === 1) {
      geoDenied = true;
      if (geoId != null) navigator.geolocation.clearWatch(geoId);
      geoId = null;
      showGpsHelp();
      return;
    }
    // Nicht verfügbar / Zeitüberschreitung: still weiter versuchen
    if (!S.pos && Date.now() - geoErrShown > 30000) { geoErrShown = Date.now(); toast('📍 Suche GPS… (' + ({ 2: 'Standort nicht verfügbar', 3: 'Zeitüberschreitung' }[e.code] || e.message) + ')'); }
    geoRetry = setTimeout(startGeo, 5000);
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
function showGpsHelp() {
  $('#gpsIos').classList.toggle('hidden', !isIOS);
  $('#gpsAndroid').classList.toggle('hidden', isIOS);
  openSheet('sheetGps');
}
$('#gpsRetry').onclick = () => { $('#sheetGps').classList.remove('open'); geoDenied = false; startGeo(); toast('📍 GPS wird erneut angefragt…'); };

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
    if (S.tilt) { const el = Math.round(S.tilt - 90); $('#aimElev').textContent = el > -45 ? `Neigung ${el > 0 ? '+' : ''}${el}° (für Höhenschätzung)` : ''; }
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
const TASK_TTL = 12 * 3600e3;
const PING_TTL = 4 * 3600e3, BEARING_TTL = 15 * 60e3, USER_GONE = 30 * 60e3;
const RETAIN = 24 * 3600e3; // Löschfrist: ältere Einträge werden zum Löschen vorgeschlagen (nie automatisch)
let fb = null, fbReady = null, joinReq = null, autoJoin = false;
// ck = AES-Schlüssel des Raums (nur auf den Geräten, nie in der Datenbank). null = alter, unverschlüsselter Raum
const R = { key: null, unsub: [], joinedAt: 0, ck: null, gen: 0, q: Promise.resolve() };

async function sha256(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
// Groß-/Kleinschreibung und doppelte Leerzeichen im Namen spielen keine Rolle.
const normRoom = n => (n || '').trim().replace(/\s+/g, ' ').toLowerCase();
const roomKey = (name, pw) => sha256('raum:' + normRoom(name) + '|' + pw);     // unverschlüsselte Räume (alt)
const legacyKey = (code, pw) => sha256(code.toUpperCase() + '|' + pw);        // alte Räume mit Code
const randStr = (n, A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') => [...crypto.getRandomValues(new Uint8Array(n))].map(x => A[x % A.length]).join('');

/* ---------- Ende-zu-Ende-Verschlüsselung ----------
   Aus Raumname + Passwort werden per PBKDF2 (250.000 Runden) 512 Bit abgeleitet:
   die erste Hälfte ist der AES-256-GCM-Schlüssel, die zweite Hälfte der Speicherort in der Datenbank.
   Der Server sieht nur den Speicherort und verschlüsselte Inhalte – nie den Schlüssel. */
const TE = new TextEncoder(), TD = new TextDecoder();
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = u8 => [...u8].map(x => x.toString(16).padStart(2, '0')).join('');
const importAes = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']);
async function deriveRoom(name, pw) {
  const base = await crypto.subtle.importKey('raw', TE.encode(normRoom(name) + '|' + pw), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: TE.encode('drohnenlage-e2e-v2'), iterations: 250000 }, base, 512));
  return { key: 'e' + hex(bits.slice(32, 64)), ck: await importAes(bits.slice(0, 32)) };
}
async function sealWith(k, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, TE.encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return 'v1.' + b64(out);
}
async function openWith(k, s) {
  const u = unb64(String(s).slice(3));
  return JSON.parse(TD.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, k, u.slice(12))));
}
const isSealed = v => typeof v === 'string' && v.startsWith('v1.');
// Datensatz schreiben: "plain" bleibt lesbar (nur Technik: wer/wann), "secret" wird verschlüsselt
async function pack(plain, secret) { return R.ck ? { ...plain, e: await sealWith(R.ck, secret) } : { ...plain, ...secret }; }
async function unpack(v) {
  if (!v || typeof v !== 'object' || !isSealed(v.e)) return v || {};
  const { e, ...rest } = v;
  if (!R.ck) return null;
  try { return { ...rest, ...(await openWith(R.ck, e)) }; } catch { return null; }
}
// Zeichnungen/Ringe sind JSON-Texte
const packStr = async obj => R.ck ? sealWith(R.ck, obj) : JSON.stringify(obj);
async function unpackStr(v) {
  if (isSealed(v)) { if (!R.ck) return null; try { return await openWith(R.ck, v); } catch { return null; } }
  return parseJSON(v, null);
}

/* ---------- Admin-Zugriff auf verschlüsselte Räume ----------
   Der Admin hat ein ECDH-Schlüsselpaar. Der öffentliche Teil liegt in /adminPub, der private Teil
   liegt mit dem Admin-Passwort verschlüsselt in /adminKey (nur für Admins lesbar).
   Jedes Raum-Mitglied hinterlegt den Raumschlüssel für den Admin verschlüsselt in meta/adm. */
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const kidOf = jwk => sha256(jwk.x + '.' + jwk.y).then(h => h.slice(0, 16));
async function wrapForAdmin(ck) {
  let pub; try { pub = (await FB.get(FB.ref(fb.db, 'adminPub'))).val(); } catch { return null; }
  if (!pub || !pub.jwk) return null;
  const apk = await crypto.subtle.importKey('jwk', pub.jwk, ECDH, false, []);
  const eph = await crypto.subtle.generateKey(ECDH, true, ['deriveKey']);
  const wk = await crypto.subtle.deriveKey({ name: 'ECDH', public: apk }, eph.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const raw = b64(new Uint8Array(await crypto.subtle.exportKey('raw', ck)));
  const epk = await crypto.subtle.exportKey('jwk', eph.publicKey);
  return { kid: pub.kid, epk: { kty: epk.kty, crv: epk.crv, x: epk.x, y: epk.y }, e: await sealWith(wk, { k: raw }) };
}
async function ensureAdm() {
  if (!R.ck || !R.key) return;
  try {
    const pub = (await FB.get(FB.ref(fb.db, 'adminPub'))).val(); if (!pub) return;
    const kid = (await FB.get(rref('meta/adm/kid'))).val();
    if (kid !== pub.kid) { const w = await wrapForAdmin(R.ck); if (w) await FB.set(rref('meta/adm'), w); }
  } catch {}
}
async function unwrapAdmin(adm) {
  const priv = await adminPriv(); if (!priv || !adm || !adm.epk) return null;
  try {
    const epk = await crypto.subtle.importKey('jwk', adm.epk, ECDH, false, []);
    const wk = await crypto.subtle.deriveKey({ name: 'ECDH', public: epk }, priv, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    return importAes(unb64((await openWith(wk, adm.e)).k));
  } catch { return null; }
}
let admPrivKey = null;
async function adminPriv() {
  if (admPrivKey) return admPrivKey;
  const j = store.get('admPriv', null); if (!j) return null;
  try { admPrivKey = await crypto.subtle.importKey('jwk', j, ECDH, false, ['deriveKey']); } catch { admPrivKey = null; }
  return admPrivKey;
}
// Nach erfolgreichem Admin-Login: Schlüsselpaar laden oder (beim allerersten Admin-Login) erzeugen
async function ensureAdminKeys(u, pw) {
  const kref = FB.ref(fb.db, 'adminKey');
  const pass = async salt => {
    const base = await crypto.subtle.importKey('raw', TE.encode('drohnenlage-adminkey|' + u.trim().toUpperCase() + '|' + pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 250000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  };
  const cur = (await FB.get(kref)).val();
  let jwk = null;
  if (cur && cur.e) { try { jwk = await openWith(await pass(cur.salt), cur.e); } catch { jwk = null; } }
  if (!jwk) {
    if (cur && cur.e && !confirm('Der Admin-Schlüssel passt nicht zum Admin-Passwort (wurde das Passwort geändert?).\n\nNeuen Admin-Schlüssel erzeugen? Verschlüsselte Räume werden für den Admin erst wieder lesbar, wenn dort jemand beitritt.')) return;
    const kp = await crypto.subtle.generateKey(ECDH, true, ['deriveKey']);
    jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    const pj = await crypto.subtle.exportKey('jwk', kp.publicKey);
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    const pubJwk = { kty: pj.kty, crv: pj.crv, x: pj.x, y: pj.y };
    await FB.update(FB.ref(fb.db), { adminKey: { salt, e: await sealWith(await pass(salt), jwk) }, adminPub: { jwk: pubJwk, kid: await kidOf(pubJwk) } });
  }
  store.set('admPriv', jwk); admPrivKey = null;
}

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
// Eigener Teilnehmer-Datensatz (Name, Einheit, letzte Position) – verschlüsselt
const meSecret = () => ({ name: S.me.name, unit: S.me.unit || null, ...(S.me.last || {}) });
async function presence() {
  const u = rref('users/' + fb.uid);
  FB.onDisconnect(u).update({ online: false, offlineAt: FB.serverTimestamp() });
  try { await FB.update(u, await pack({ online: true }, meSecret())); } catch {}
}
async function sysChat(text) {
  try { await FB.push(rref('chat'), await pack({ sys: true, by: fb.uid, ts: FB.serverTimestamp() }, { text, name: S.me.name })); } catch {}
}

async function fbJoin(req) {
  if (!configured) throw new Error('Die App ist noch nicht eingerichtet: Firebase-Daten fehlen in config.js.');
  await fbInit();
  const room = (req.room || '').trim().replace(/\s+/g, ' ');
  if (!room) throw new Error('Bitte den Raumnamen eingeben.');
  const getMeta = async k => { try { return (await FB.get(FB.ref(fb.db, `rooms/${k}/meta`))).val(); } catch { return null; } };
  let key = null, ck = null, meta = null;
  // 1) gespeicherter Schlüssel (Wiederbeitritt / Admin)
  if (req.key) {
    meta = await getMeta(req.key);
    if (meta && meta.v === 2 && !req.ck) meta = null;
    if (meta) { key = req.key; if (req.ck) ck = await importAes(unb64(req.ck)); }
  }
  // 2) verschlüsselter Raum (Standard)
  if (!meta && req.password) {
    const d = await deriveRoom(room, req.password);
    if (req.t === 'create') {
      try {
        await FB.set(FB.ref(fb.db, `rooms/${d.key}/meta`), {
          name: '🔒', code: 'e2e', v: 2, owner: fb.uid, createdAt: FB.serverTimestamp(), e: await sealWith(d.ck, { name: room }),
        });
        onMsg({ t: 'created', name: room });
      } catch (e) {
        if (!(await getMeta(d.key))) throw e;
        onMsg({ t: 'error', msg: `Den Raum „${room}“ gibt es schon – du bist ihm beigetreten.` });
      }
    }
    meta = await getMeta(d.key);
    if (meta) { key = d.key; ck = d.ck; }
  }
  // 3) alte, unverschlüsselte Räume
  if (!meta && req.password) { const k = await roomKey(room, req.password); meta = await getMeta(k); if (meta) key = k; }
  if (!meta && req.password && /^[A-Za-z0-9]{6}$/.test(room)) { const k = await legacyKey(room, req.password); meta = await getMeta(k); if (meta) key = k; }
  if (!meta) {
    let kicked = false;
    try { kicked = (await FB.get(FB.ref(fb.db, `rooms/${req.key || (await deriveRoom(room, req.password || '')).key}/kicked/${fb.uid}`))).exists(); } catch {}
    throw new Error(kicked ? 'Du wurdest von einem Admin aus diesem Raum entfernt.' : 'Raum nicht gefunden oder Passwort falsch.');
  }
  if (meta.v === 2 && !ck) throw new Error('Raum ist verschlüsselt – bitte mit Raumname und Passwort beitreten.');
  let roomName = meta.name;
  if (ck) { try { roomName = (await openWith(ck, meta.e)).name; } catch { throw new Error('Raum nicht gefunden oder Passwort falsch.'); } }

  R.unsub.forEach(f => f()); R.unsub = [];
  const gen = ++R.gen;
  R.key = key; R.ck = ck; R.joinedAt = Date.now() + S.skew;
  R.ckB64 = ck ? b64(new Uint8Array(await crypto.subtle.exportKey('raw', ck))) : null;
  S.me.name = req.name;
  // Raumschlüssel für den Admin hinterlegen (falls noch nicht oder für einen alten Admin-Schlüssel)
  ensureAdm();
  let known = false;
  try { known = (await FB.get(rref('users/' + fb.uid))).exists(); } catch {}
  await presence();
  if (!known) sysChat(`${req.name} ist beigetreten`);

  onMsg({ t: 'joined', you: { id: fb.uid }, room: { code: roomName, name: roomName, enc: !!ck, rings: [], pings: [], bearings: [], chat: [] }, users: [] });

  // Live-Abos. Entschlüsseln ist asynchron -> Ereignisse laufen nacheinander durch eine Warteschlange,
  // damit z. B. "gelöscht" nie vor "angelegt" ankommt.
  const fresh = ts => ts > R.joinedAt - 1000;
  const q = fn => s => { R.q = R.q.then(() => gen === R.gen ? fn(s) : null).catch(e => console.warn(e)); };
  const on = (fn, ref, cb) => R.unsub.push(fn(ref, q(cb)));
  const usr = async s => { const v = await unpack(s.val()); if (!v) return null; return { id: s.key, name: v.name || '?', lat: v.lat ?? null, lng: v.lng ?? null, acc: v.acc ?? null, heading: v.heading ?? null, ts: v.ts || 0, online: !!v.online, offlineAt: v.offlineAt || 0, unit: v.unit || null }; };
  const userEvt = async s => { const u = await usr(s); if (!u) return; if (!u.online && now() - u.offlineAt > USER_GONE) return onMsg({ t: 'user:left', id: u.id }); onMsg({ t: 'user', user: u }); };
  const normPing = async s => { const v = await unpack(s.val()); return v && v.kind ? { id: s.key, ...v, track: parseJSON(v.track, []) } : null; };
  R.unsub.push(FB.onValue(FB.ref(fb.db, `rooms/${key}/kicked/${fb.uid}`), s => { if (s.exists()) forcedOut('Du wurdest von einem Admin aus dem Raum entfernt.'); }));
  R.unsub.push(FB.onValue(rref('meta'), s => { if (!s.exists()) forcedOut('Der Raum wurde von einem Admin gelöscht.'); },
    () => setTimeout(() => forcedOut('Der Raum wurde von einem Admin gelöscht oder du wurdest entfernt.'), 800)));
  on(FB.onChildAdded, rref('users'), userEvt);
  on(FB.onChildChanged, rref('users'), userEvt);
  on(FB.onChildRemoved, rref('users'), s => onMsg({ t: 'user:left', id: s.key }));
  on(FB.onChildAdded, rref('pings'), async s => { const p = await normPing(s); if (p && now() - p.ts < PING_TTL) onMsg({ t: 'ping:add', ping: p, fresh: fresh(p.ts) }); });
  on(FB.onChildChanged, rref('pings'), async s => { const p = await normPing(s); if (p) onMsg({ t: 'ping:upd', ping: p, fresh: true }); });
  on(FB.onChildRemoved, rref('pings'), s => onMsg({ t: 'ping:del', id: s.key }));
  on(FB.onChildAdded, rref('tasks'), async s => { const t = await unpack(s.val()); if (t && t.lat != null && now() - t.ts < TASK_TTL) onMsg({ t: 'task', uid: s.key, task: t, fresh: fresh(t.ts) }); });
  on(FB.onChildChanged, rref('tasks'), async s => { const t = await unpack(s.val()); if (t && t.lat != null) onMsg({ t: 'task', uid: s.key, task: t, fresh: true }); });
  on(FB.onChildRemoved, rref('tasks'), s => onMsg({ t: 'task:del', uid: s.key }));
  on(FB.onChildAdded, rref('places'), async s => { const p = await unpack(s.val()); if (p && p.lat != null) onMsg({ t: 'place', place: { id: s.key, ...p } }); });
  on(FB.onChildRemoved, rref('places'), s => onMsg({ t: 'place:del', id: s.key }));
  on(FB.onChildAdded, rref('drawings'), async s => { const d = await unpackStr(s.val()); if (d && d.pts) onMsg({ t: 'drawing', drawing: { ...d, id: s.key } }); });
  on(FB.onChildRemoved, rref('drawings'), s => onMsg({ t: 'drawing:del', id: s.key }));
  on(FB.onChildAdded, rref('bearings'), async s => { const v = await unpack(s.val()); const b = v && { id: s.key, ...v }; if (b && b.heading != null && now() - b.ts < BEARING_TTL) onMsg({ t: 'bearing:add', bearing: b, fresh: fresh(b.ts) }); });
  on(FB.onChildRemoved, rref('bearings'), s => onMsg({ t: 'bearing:del', id: s.key }));
  on(FB.onChildAdded, FB.query(rref('chat'), FB.limitToLast(200)), async s => { const v = await unpack(s.val()); if (!v || v.text == null) return; const m = { id: s.key, ...v }; onMsg({ t: 'chat', msg: m, fresh: fresh(m.ts) }); });
  // Ringe: jede Ringgruppe ist ein eigener Eintrag, damit sich gleichzeitige Änderungen nicht überschreiben
  const ringEvt = async s => { const g = await unpackStr(s.val()); if (g && g.radii) onMsg({ t: 'ring', ring: { ...g, id: s.key } }); };
  on(FB.onChildAdded, rref('ringGroups'), ringEvt);
  on(FB.onChildChanged, rref('ringGroups'), ringEvt);
  on(FB.onChildRemoved, rref('ringGroups'), s => onMsg({ t: 'ring:del', id: s.key }));
  setTimeout(checkRetention, 4000);
}

// Abgelaufene Pings/Peilungen nur auf der Karte ausblenden. Gelöscht wird ausschließlich über die
// Löschfrist-Prüfung mit Bestätigung (siehe unten) – so geht nichts ungewollt verloren.
setInterval(() => {
  if (!R.key) return;
  for (const [map_, ttl, del] of [[S.pings, PING_TTL, delPing], [S.bearings, BEARING_TTL, delBearing]]) {
    for (const x of [...map_.values()]) if (now() - x.ts > ttl) del(x.id);
  }
}, 30e3);

function send(m) {
  if (!fb || !R.key) return false;
  const quiet = m.t === 'pos' || m.t === 'task:route';
  doSend(m).catch(e => { if (!quiet) toast('⚠️ Nicht möglich: ' + (/permission/i.test(e.message) ? 'keine Berechtigung (abgemeldet oder Datenbank-Regeln nicht aktuell)' : e.message)); });
  return true;
}
async function doSend(m) {
  const uid = fb.uid, name = S.me.name, ts = FB.serverTimestamp();
  switch (m.t) {
    case 'pos':
      S.me.last = { lat: m.lat, lng: m.lng, acc: m.acc ?? null, heading: m.heading ?? null };
      return FB.update(rref('users/' + uid), await pack({ online: true, ts }, meSecret()));
    case 'unit': return FB.update(rref('users/' + uid), await pack({}, meSecret()));
    case 'ping:add':
      await FB.push(rref('pings'), await pack({ by: uid, ts }, { lat: m.lat, lng: m.lng, kind: m.kind, note: m.note || '', seen: m.seen || null, name }));
      if (m.kind === 'drone') sysChat(`🛸 ${name} meldet eine Drohnensichtung${m.seen ? ' (' + fmtTime(m.seen) + ')' : ''}${m.note ? ': ' + m.note : ''}`);
      if (m.kind === 'pilot') sysChat(`🎮 ${name} meldet den Drohnenpiloten${m.seen ? ' (' + fmtTime(m.seen) + ')' : ''}${m.note ? ': ' + m.note : ''}`);
      return;
    case 'ping:move': {
      const p = S.pings.get(m.id); if (!p) return;
      const track = [...p.track, { lat: p.lat, lng: p.lng, t: seenOf(p) }].slice(-40);
      const seenNow = Date.now() + S.skew;
      const upd = R.ck
        ? { ts, movedBy: uid, e: await sealWith(R.ck, { lat: m.lat, lng: m.lng, kind: p.kind, note: p.note || '', seen: seenNow, name: p.name, track: JSON.stringify(track), movedName: name }) }
        : { lat: m.lat, lng: m.lng, seen: seenNow, ts, track: JSON.stringify(track), movedBy: uid };
      await FB.update(rref('pings/' + m.id), upd);
      if (ALERT_KINDS.includes(p.kind)) {
        const k = KINDS[p.kind];
        sysChat(`↗ ${k.emoji} ${k.label} bewegt (${name}): ${fmtDist(dist(p, m))} nach ${card(brg(p, m))}, ${fmtTime(seenNow)}`);
      }
      return;
    }
    case 'task:set':
      await FB.set(rref('tasks/' + m.uid), await pack({ by: uid, ts }, { ...m.task, name }));
      sysChat(`🏁 ${name} schickt ${userName(m.uid)} zu: ${m.task.label || 'Ort auf der Karte'}`);
      return;
    case 'task:route': {
      if (!R.ck) return FB.update(rref('tasks/' + uid), { route: m.route, dist: m.dist, dur: m.dur, from: m.from });
      const t = S.tasks.get(uid); if (!t) return;
      const { id, by, ts: tts, movedBy, ...content } = t;
      return FB.update(rref('tasks/' + uid), { e: await sealWith(R.ck, { ...content, route: m.route, dist: m.dist, dur: m.dur, from: m.from }) });
    }
    case 'task:del': return FB.remove(rref('tasks/' + m.uid));
    case 'place:add': return FB.push(rref('places'), await pack({ by: uid, ts }, { lat: m.lat, lng: m.lng, name: m.name, byName: name }));
    case 'place:del': return FB.remove(rref('places/' + m.id));
    case 'drawing:add': return FB.push(rref('drawings'), await packStr({ ...m.drawing, by: uid, byName: name, ts: Date.now() + S.skew }));
    case 'drawing:del': return FB.remove(rref('drawings/' + m.id));
    case 'sys': return sysChat(m.text);
    case 'ping:del': return FB.remove(rref('pings/' + m.id));
    case 'bearing:add':
      await FB.push(rref('bearings'), await pack({ by: uid, ts }, { lat: m.lat, lng: m.lng, heading: m.heading, elev: m.elev ?? null, note: m.note || '', name }));
      sysChat(`🧭 ${name} peilt ${Math.round(m.heading)}°${m.note ? ': ' + m.note : ''}`);
      return;
    case 'bearing:del': return FB.remove(rref('bearings/' + m.id));
    case 'pings:clear':
      await FB.update(rref(), { pings: null, bearings: null });
      return sysChat(`${name} hat alle Pings und Peilungen gelöscht`);
    case 'chat': return FB.push(rref('chat'), await pack({ by: uid, ts }, { text: m.text, name }));
    case 'ring:add': { const { id, ...g } = m.ring; return FB.set(rref('ringGroups/' + id), await packStr(g)); }
    case 'ring:del': return FB.remove(rref('ringGroups/' + m.id));
  }
}
function forcedOut(msg) {
  if (!R.key) return;
  R.unsub.forEach(f => f()); R.unsub = []; R.key = null;
  store.set('session', null);
  sessionStorage.setItem('outMsg', msg);
  location.href = location.pathname;
}
async function leaveRoom() {
  if (!fb || !R.key) return;
  const u = rref('users/' + fb.uid);
  try { await FB.onDisconnect(u).cancel(); await FB.remove(u); } catch {}
}
function setConn(on) { $('#conn').classList.toggle('off', !on); }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { if (wakeWanted) requestWake(); if (geoStarted && !geoDenied) startGeo(); sendPos(); }
});

function onMsg(m) {
  switch (m.t) {
    case 'error':
      toast('⚠️ ' + m.msg);
      break;
    case 'created': {
      setTimeout(() => toast(`Raum „${m.name}“ erstellt. Kollegen brauchen nur Raumname und Passwort.`, true), 600);
      break;
    }
    case 'joined': onJoined(m); break;
    case 'user': S.users.set(m.user.id, m.user); renderUser(m.user); addTrail(m.user); renderCount(); refreshUsers();
      if (S.tasks.has(m.user.id) && !S.tasks.get(m.user.id).route) renderTask(m.user.id);
      break;
    case 'user:left': {
      S.users.delete(m.id);
      const mk = markers.users.get(m.id); if (mk) { lyr.users.removeLayer(mk.marker); markers.users.delete(m.id); }
      trails.delete(m.id); renderTrails();
      renderCount(); refreshUsers(); break;
    }
    case 'ping:add': if (!S.pings.has(m.ping.id)) addPing(m.ping, m.fresh !== false); break;
    case 'ping:upd': updPing(m.ping, m.fresh); break;
    case 'ping:del': delPing(m.id); break;
    case 'task': onTask(m.uid, m.task, m.fresh); break;
    case 'task:del': delTask(m.uid); break;
    case 'place': addPlace(m.place); break;
    case 'place:del': delPlace(m.id); break;
    case 'drawing': addDrawing(m.drawing); break;
    case 'drawing:del': delDrawing(m.id); break;
    case 'bearing:add': if (!S.bearings.has(m.bearing.id)) addBearing(m.bearing, m.fresh !== false); break;
    case 'bearing:del': delBearing(m.id); break;
    case 'pings:cleared':
      [...S.pings.keys()].forEach(delPing); [...S.bearings.keys()].forEach(delBearing); break;
    case 'ring': S.rings = [...S.rings.filter(g => g.id !== m.ring.id), m.ring]; renderRings(); break;
    case 'ring:del': S.rings = S.rings.filter(g => g.id !== m.id); renderRings(); break;
    case 'chat': addChat(m.msg, m.fresh !== false); break;
  }
}

function onJoined(m) {
  const firstJoin = !S.joined;
  S.joined = true;
  S.me.id = m.you.id;
  S.room = { code: m.room.code, name: m.room.name };
  // Rejoin bei Verbindungsabbruch ohne erneute Eingabe
  joinReq = { ...joinReq, t: 'join', room: m.room.code, key: R.key, ck: R.ckB64 };
  store.set('session', { room: m.room.code, key: R.key, ck: R.ckB64, password: joinReq.password || '', name: joinReq.name });
  history.replaceState(null, '', `?raum=${encodeURIComponent(m.room.name)}`);

  for (const l of Object.values(lyr)) if (l !== lyr.users) l.clearLayers();
  markers.pings.clear(); markers.bearings.clear(); markers.tracks.clear(); markers.tasks.clear(); markers.places.clear(); markers.drawings.clear();
  S.pings.clear(); S.bearings.clear(); S.tasks.clear(); updateTaskBar();
  for (const mk of markers.users.values()) lyr.users.removeLayer(mk.marker);
  markers.users.clear(); S.users.clear(); trails.clear();

  m.room.pings.forEach(p => addPing(p, false));
  m.room.bearings.forEach(b => addBearing(b, false));
  S.rings = m.room.rings;
  renderRings();
  m.users.forEach(u => { S.users.set(u.id, u); renderUser(u); addTrail(u); });
  $('#chatList').innerHTML = ''; S.unread = 0; updateBadge();
  m.room.chat.forEach(c => addChat(c, false));

  $('#roomName').textContent = (m.room.enc ? '🔒 ' : '') + m.room.name;
  $('#roomName').title = m.room.enc ? 'Ende-zu-Ende-verschlüsselt' : 'Alter Raum – NICHT verschlüsselt';
  if (!m.room.enc && firstJoin) setTimeout(() => toast('🔓 Dieser Raum ist noch unverschlüsselt (alter Raum). Für Ende-zu-Ende-Verschlüsselung bitte einen neuen Raum erstellen.', true), 2500);
  $('#menuTitle').textContent = m.room.name;
  if (S.me.unit) $('#mUnit').value = S.me.unit;
  else setTimeout(() => { openSheet('sheetMenu'); toast('Bitte wähle im Menü deine Einheit (MOT, Jammer-MOT, Fußstreife, Leitstelle).', true); }, 1200);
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
  const unit = $('#jUnit .unit-btn.sel')?.dataset.unit;
  if (!unit) return err('Bitte deine Einheit wählen.');
  S.me.name = name; store.set('name', name);
  S.me.unit = unit; store.set('unit', unit);
  const room = $('#jRoomName').value.trim();
  if (!room) return err('Bitte den Raumnamen eingeben.');
  joinReq = { t: joinTab === 'create' ? 'create' : 'join', room, password: pw, name, clientId };
  doJoin(joinReq, true);
};
(() => {
  const sp = new URLSearchParams(location.search), qs = sp.get('raum') || sp.get('room');
  const sess = store.get('session', null), sRoom = sess && (sess.room || sess.code);
  $('#jName').value = store.get('name', '');
  const out = sessionStorage.getItem('outMsg');
  if (out) { sessionStorage.removeItem('outMsg'); $('#jErr').textContent = out; $('#jErr').classList.remove('hidden'); }
  if (qs) $('#jRoomName').value = qs;
  if (sRoom && (!qs || normRoom(qs) === normRoom(sRoom))) {
    $('#jRoomName').value = sRoom; $('#jPw').value = sess.password || '';
    // automatisch wieder beitreten
    S.me.name = sess.name;
    joinReq = { t: 'join', room: sRoom, key: sess.key, ck: sess.ck || null, password: sess.password, name: sess.name, clientId };
    autoJoin = true;
  }
})();
/* ---------- Zugangssperre: Benutzername + Passwort ---------- */
// Die Prüfung macht die Datenbank: Nur der richtige Hash passt zu dem geheimen Wert "appSecret",
// der weder im Code steht noch lesbar ist.
const loginHash = (u, p) => sha256('drohnenlage-zugang|' + u.trim().toUpperCase() + '|' + p.trim().toUpperCase());
const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
async function isMember() {
  await fbInit();
  await withTimeout(FB.get(FB.ref(fb.db, 'gate')), 10000); // wirft "permission denied", wenn nicht angemeldet
  return true;
}
function showLogin(msg) {
  $('#loginWait').classList.add('hidden'); $('#loginForm').classList.remove('hidden');
  $('#login').classList.remove('hidden');
  if (msg) { $('#lErr').textContent = msg; $('#lErr').classList.remove('hidden'); }
}
async function startGate() {
  if (!configured) return showLogin('Die App ist noch nicht eingerichtet: In config.js fehlen die Firebase-Daten.');
  try { await isMember(); }
  catch (e) { return showLogin(/timeout|network|offline/i.test(e.message) ? 'Keine Verbindung zum Server. Bitte Internet prüfen.' : ''); }
  $('#login').classList.add('hidden');
  if (autoJoin) doJoin(joinReq, false);
}
$('#lGo').onclick = async () => {
  unlockAudio();
  const u = $('#lUser').value, p = $('#lPw').value, btn = $('#lGo');
  if (!u.trim() || !p.trim()) { $('#lErr').textContent = 'Bitte Benutzername und Passwort eingeben.'; $('#lErr').classList.remove('hidden'); return; }
  btn.disabled = true; btn.textContent = 'Prüfe…'; $('#lErr').classList.add('hidden');
  try {
    await fbInit();
    await withTimeout(FB.set(FB.ref(fb.db, 'members/' + fb.uid), await loginHash(u, p)), 10000);
    $('#login').classList.add('hidden'); $('#lPw').value = '';
    if (autoJoin) doJoin(joinReq, false);
  } catch (e) {
    $('#lErr').textContent = /timeout|network|offline/i.test(e.message) ? 'Keine Verbindung zum Server.' : 'Benutzername oder Passwort falsch.';
    $('#lErr').classList.remove('hidden');
  } finally { btn.disabled = false; btn.textContent = 'Anmelden'; }
};
$('#lPw').addEventListener('keydown', e => { if (e.key === 'Enter') $('#lGo').click(); });
$('#mLogout').onclick = async () => {
  if (!confirm('Abmelden? Danach sind Benutzername und Passwort wieder nötig.')) return;
  store.set('session', null);
  await leaveRoom();
  try { await FB.remove(FB.ref(fb.db, 'members/' + fb.uid)); } catch {}
  location.href = location.pathname;
};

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
// Auf großen Bildschirmen (PC) liegen Chat und Teilnehmer in einer Seitenleiste,
// können gleichzeitig offen sein und einzeln minimiert werden.
const wideMQ = matchMedia('(min-width: 1000px)');
const DOCK = ['sheetChat', 'sheetUsers'];
const dockState = Object.assign({ sheetChat: 'open', sheetUsers: 'open' }, store.get('dock', {}));
const chatVisible = () => { const c = $('#sheetChat'); return c.classList.contains('open') && !c.classList.contains('min'); };
function applyDock() {
  const wide = wideMQ.matches, dock = $('#dock');
  let any = false;
  for (const id of DOCK) {
    const el = $('#' + id), st = dockState[id] || 'closed';
    if (wide) {
      if (el.parentElement !== dock) dock.append(el);
      el.classList.add('docked');
      el.classList.toggle('open', st !== 'closed');
      el.classList.toggle('min', st === 'min');
      const mb = el.querySelector('.mini'); mb.textContent = st === 'min' ? '+' : '–'; mb.title = st === 'min' ? 'Aufklappen' : 'Minimieren';
      if (st !== 'closed') any = true;
    } else if (el.classList.contains('docked')) {
      document.body.append(el);
      el.classList.remove('docked', 'min', 'open');
    }
  }
  const allMin = DOCK.every(id => dockState[id] !== 'open');
  dock.classList.toggle('allmin', allMin);
  document.body.classList.toggle('dock-on', wide && any);
  map.invalidateSize();
  if (chatVisible()) { S.unread = 0; updateBadge(); scrollChat(); }
  refreshUsers();
}
function setDock(id, st) { dockState[id] = st; store.set('dock', dockState); applyDock(); }
function openSheet(id) {
  const el = $('#' + id);
  if (el.classList.contains('docked')) {
    setDock(id, el.classList.contains('open') && !el.classList.contains('min') ? 'closed' : 'open');
    return;
  }
  $$('.sheet').forEach(s => { if (!s.classList.contains('docked')) s.classList.toggle('open', s.id === id && !s.classList.contains('open')); });
  if (id === 'sheetChat' && chatVisible()) { S.unread = 0; updateBadge(); scrollChat(); }
  if (id === 'sheetUsers') refreshUsers(true);
}
const closeSheets = () => $$('.sheet:not(.docked)').forEach(s => s.classList.remove('open'));
$$('.sheet .close').forEach(b => b.onclick = () => {
  const sh = b.closest('.sheet');
  if (sh.classList.contains('docked')) setDock(sh.id, 'closed'); else closeSheets();
});
$$('.sheet .mini').forEach(b => b.onclick = () => {
  const sh = b.closest('.sheet');
  setDock(sh.id, sh.classList.contains('min') ? 'open' : 'min');
});
$$('.sheet > header h2').forEach(h => h.onclick = () => {
  const sh = h.closest('.sheet');
  if (sh.classList.contains('docked')) setDock(sh.id, sh.classList.contains('min') ? 'open' : 'min');
});
wideMQ.addEventListener('change', applyDock);

/* ---------- Routen & Wegspuren der anderen ---------- */
const TRAIL_MIN = 30;
const trails = new Map();
S.showRoutes = store.get('showRoutes', true);
S.showTrails = store.get('showTrails', false);
function addTrail(u) {
  if (!u || u.id === S.me.id || u.lat == null) return;
  const t = trails.get(u.id) || [], last = t[t.length - 1], ts = Date.now();
  if (last && dist({ lat: last[0], lng: last[1] }, u) < 15) return;
  t.push([u.lat, u.lng, ts]);
  while (t.length && ts - t[0][2] > TRAIL_MIN * 60e3) t.shift();
  trails.set(u.id, t);
  if (S.showTrails) renderTrails();
}
function renderTrails() {
  lyr.trails.clearLayers();
  if (!S.showTrails) return;
  const cut = Date.now() - TRAIL_MIN * 60e3;
  for (const [uid, t] of trails) {
    const pts = t.filter(p => p[2] > cut).map(p => [p[0], p[1]]);
    const u = S.users.get(uid);
    if (u && u.lat != null) pts.push([u.lat, u.lng]);
    if (pts.length < 2) continue;
    L.polyline(pts, { color: colorFor(uid), weight: 3, opacity: 0.75, dashArray: '2 7', lineCap: 'round', interactive: false }).addTo(lyr.trails);
  }
}
setInterval(() => { if (S.showTrails) renderTrails(); }, 60e3);

/* ---------- Ping setzen ---------- */
$('.kinds').innerHTML = Object.entries(KINDS).map(([k, v]) =>
  `<button class="kind ${k === S.pingKind ? 'sel' : ''}" data-kind="${k}" style="--k:${v.color}"><span>${v.emoji}</span>${v.label}</button>`).join('');
const hhmm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const showSeen = () => $('#seenWrap').classList.toggle('hidden', !ALERT_KINDS.includes(S.pingKind));
$$('.kind').forEach(b => b.onclick = () => { S.pingKind = b.dataset.kind; $$('.kind').forEach(x => x.classList.toggle('sel', x === b)); showSeen(); });
function seenFromInput() {
  const v = $('#pingSeen').value;
  if (!ALERT_KINDS.includes(S.pingKind) || !/^\d\d:\d\d$/.test(v)) return null;
  const d = new Date(Date.now() + S.skew); const [h, mi] = v.split(':').map(Number);
  d.setHours(h, mi, 0, 0);
  if (d.getTime() > Date.now() + S.skew + 5 * 60e3) d.setDate(d.getDate() - 1); // z. B. 23:50 eingegeben kurz nach Mitternacht
  return d.getTime();
}
function openPingSheet(at) {
  S.pingAt = at || null;
  $('#pingHere').classList.toggle('hidden', !at);
  $('#pingAssign').classList.toggle('hidden', !at);
  $('#pingNote').value = '';
  $('#pingSeen').value = hhmm(new Date(Date.now() + S.skew));
  showSeen();
  closeSheets();
  $('#sheetPing').classList.add('open');
}
function placePing(ll) {
  send({ t: 'ping:add', lat: ll.lat, lng: ll.lng, kind: S.pingKind, note: $('#pingNote').value.trim(), seen: seenFromInput() });
  closeSheets(); setBanner(null); S.pickMode = null;
  toast(`${KINDS[S.pingKind].emoji} ${KINDS[S.pingKind].label}-Ping gesetzt`);
}
$('#fabPing').onclick = () => openPingSheet(null);
$('#pingHere').onclick = () => S.pingAt && placePing(S.pingAt);
$('#pingMyPos').onclick = () => S.pos ? placePing(S.pos) : toast('Noch keine GPS-Position.');
$('#pingAssign').onclick = () => S.pingAt && openAssign({ lat: S.pingAt.lat, lng: S.pingAt.lng, label: $('#pingNote').value.trim() || 'Ort auf der Karte' });
$('#pingPick').onclick = () => { closeSheets(); S.pickMode = 'ping'; setBanner('Tippe auf die Karte, um den Ping zu setzen'); };

map.on('click', e => {
  if (S.pickMode === 'ping') placePing(e.latlng);
  else if (S.pickMode === 'move') {
    send({ t: 'ping:move', id: S.moveId, lat: e.latlng.lat, lng: e.latlng.lng });
    S.pickMode = null; S.moveId = null; setBanner(null);
  }
  else if (S.pickMode === 'draw') { draft.pts.push([+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)]); renderDraft(); }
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
$('#bannerClose').onclick = () => { if (S.pickMode === 'draw') endDraw(); S.pickMode = null; setTarget(null); setBanner(null); };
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
  if (act === 'fix-ping') { const note = 'aus Kreuzpeilung' + (b.dataset.alt ? `, Höhe ca. ${b.dataset.alt} m` : ''); send({ t: 'ping:add', lat: +b.dataset.lat, lng: +b.dataset.lng, kind: 'drone', note }); map.closePopup(); }
  if (act === 'del-ring') send({ t: 'ring:del', id });
  if (act === 'kick') { e.stopPropagation(); kickUser(id); return; }
  if (act === 'adm-join') adminJoin(id);
  if (act === 'adm-del') adminDelete(id);
  if (act === 'adm-unban') adminUnban(id);
  if (act === 'del-place') { map.closePopup(); send({ t: 'place:del', id }); }
  if (act === 'del-drawing') { map.closePopup(); send({ t: 'drawing:del', id }); }
  if (act === 'draw-undo') { draft.pts.pop(); renderDraft(); }
  if (act === 'draw-done') {
    const need = draft.type === 'area' ? 3 : 2;
    if (draft.pts.length >= need) { send({ t: 'drawing:add', drawing: { type: draft.type, pts: draft.pts, color: draft.color, name: draft.name } }); toast('✏️ Zeichnung gespeichert'); }
    endDraw();
  }
  if (act === 'move-ping') { map.closePopup(); S.pickMode = 'move'; S.moveId = id; setBanner('↗ Tippe auf die neue Position des Pings'); }
  if (act === 'assign') { map.closePopup(); openAssign({ lat: +b.dataset.lat, lng: +b.dataset.lng, label: b.dataset.label }); }
  if (act === 'assign-to') assignTo(id);
  if (act === 'task-done') { map.closePopup(); if (id === S.me.id) send({ t: 'sys', text: `✓ ${S.me.name} hat den Auftrag beendet` }); send({ t: 'task:del', uid: id }); }
  if (act === 'navi') { const t = S.tasks.get(S.me.id); if (t) window.open(naviUrl(t), '_blank'); }
  if (act === 'goto-user') { const u = S.users.get(id); if (u && u.lat != null) { closeSheets(); S.follow = false; $('#mFollow').checked = false; map.setView([u.lat, u.lng], 16); } }
});

/* ---------- Orte (dauerhaft, unauffällig) ---------- */
function addPlace(p) {
  if (markers.places.has(p.id)) return;
  const m = L.marker([p.lat, p.lng], { zIndexOffset: -100, icon: L.divIcon({ className: '', iconSize: [14, 14], iconAnchor: [7, 7], popupAnchor: [0, -6],
    html: `<div class="place"><i></i><span>${esc(p.name)}</span></div>` }) }).addTo(lyr.places);
  m.bindPopup(() => `<b>📌 ${esc(p.name)}</b>${S.pos ? `<br>📏 ${fmtDist(dist(S.pos, p))} · Richtung ${fmtH(brg(S.pos, p))}` : ''}
    <br><span class="muted">angelegt von ${esc(p.byName || '?')}</span>
    <div class="pp-actions"><button data-act="assign" data-lat="${p.lat}" data-lng="${p.lng}" data-label="📌 ${esc(p.name)}">👤 Hinschicken</button>
    <button data-act="del-place" data-id="${p.id}">🗑 Löschen</button></div>`);
  markers.places.set(p.id, m);
}
function delPlace(id) { const m = markers.places.get(id); if (m) lyr.places.removeLayer(m); markers.places.delete(id); }
$('#pingPlace').onclick = () => {
  const at = S.pingAt || S.pos;
  if (!at) return toast('Noch keine GPS-Position.');
  const name = $('#pingNote').value.trim() || prompt('Name des Ortes:', '');
  if (!name) return;
  send({ t: 'place:add', lat: at.lat, lng: at.lng, name: name.slice(0, 60) });
  closeSheets(); toast(`📌 Ort „${name}“ gespeichert`);
  if (!map.hasLayer(lyr.places)) lyr.places.addTo(map);
};

/* ---------- Zeichnen: Linien und Flächen ---------- */
function polyLen(pts) { let d = 0; for (let i = 1; i < pts.length; i++) d += dist({ lat: pts[i - 1][0], lng: pts[i - 1][1] }, { lat: pts[i][0], lng: pts[i][1] }); return d; }
function polyArea(pts) { // Fläche in m² (lokale Projektion)
  const lat0 = pts[0][0], kx = 111320 * Math.cos(rad(lat0)), ky = 110540; let s = 0;
  for (let i = 0; i < pts.length; i++) { const [y1, x1] = pts[i], [y2, x2] = pts[(i + 1) % pts.length]; s += (x1 * kx) * (y2 * ky) - (x2 * kx) * (y1 * ky); }
  return Math.abs(s / 2);
}
const fmtArea = m2 => m2 < 1e6 ? `${Math.round(m2 / 100) * 100} m²` : `${(m2 / 1e6).toFixed(2).replace('.', ',')} km²`;
function addDrawing(d) {
  if (markers.drawings.has(d.id)) return;
  const g = L.featureGroup();
  const shape = d.type === 'area'
    ? L.polygon(d.pts, { color: d.color, weight: 3, fillOpacity: 0.15 })
    : L.polyline(d.pts, { color: d.color, weight: 4, opacity: 0.9 });
  shape.addTo(g);
  if (d.name) {
    const c = d.type === 'area' ? shape.getBounds().getCenter() : L.latLng(d.pts[Math.floor(d.pts.length / 2)]);
    L.marker(c, { interactive: false, icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="dl" style="color:${d.color}">${esc(d.name)}</span>` }) }).addTo(g);
  }
  g.bindPopup(() => `<b>✏️ ${esc(d.name || (d.type === 'area' ? 'Fläche' : 'Linie'))}</b>
    <br>${d.type === 'area' ? 'Fläche: ' + fmtArea(polyArea(d.pts)) : 'Länge: ' + fmtDist(polyLen(d.pts))}
    <br><span class="muted">gezeichnet von ${esc(d.byName || '?')}</span>
    <div class="pp-actions"><button data-act="del-drawing" data-id="${d.id}">🗑 Löschen</button></div>`);
  g.addTo(lyr.drawings);
  markers.drawings.set(d.id, g);
}
function delDrawing(id) { const g = markers.drawings.get(id); if (g) lyr.drawings.removeLayer(g); markers.drawings.delete(id); }
const draft = { type: 'line', pts: [], color: '#22d3ee', name: '' };
function renderDraft() {
  lyr.draft.clearLayers();
  const pts = draft.pts;
  if (pts.length > 1) (draft.type === 'area' && pts.length > 2 ? L.polygon(pts, { color: draft.color, weight: 3, dashArray: '6 6', fillOpacity: 0.1 }) : L.polyline(pts, { color: draft.color, weight: 3, dashArray: '6 6' })).addTo(lyr.draft);
  pts.forEach(p => L.circleMarker(p, { radius: 5, color: '#fff', weight: 2, fillColor: draft.color, fillOpacity: 1, interactive: false }).addTo(lyr.draft));
  const need = draft.type === 'area' ? 3 : 2;
  setBanner(`✏️ ${draft.type === 'area' ? 'Fläche' : 'Linie'}: Punkte auf die Karte tippen (${pts.length})
    <button class="bb" data-act="draw-undo">↶</button><button class="bb" data-act="draw-done" ${pts.length < need ? 'disabled' : ''}>✓ Fertig</button>`);
}
$('#fabDraw').onclick = () => openSheet('sheetDraw');
$('#dStart').onclick = () => {
  draft.type = $('#dType').value; draft.color = $('#dColor').value; draft.name = $('#dName').value.trim().slice(0, 40); draft.pts = [];
  closeSheets(); S.pickMode = 'draw'; S.follow = false; $('#mFollow').checked = false; renderDraft();
  if (!map.hasLayer(lyr.drawings)) lyr.drawings.addTo(map);
};
function endDraw() { S.pickMode = null; draft.pts = []; lyr.draft.clearLayers(); setBanner(null); }

/* ---------- Einheit wählen ---------- */
$('#jUnit').innerHTML = Object.entries(UNITS).map(([k, v]) => `<button type="button" class="unit-btn" data-unit="${k}"><span>${v.emoji}</span>${v.label}</button>`).join('');
const markUnit = k => $$('#jUnit .unit-btn').forEach(b => b.classList.toggle('sel', b.dataset.unit === k));
$$('#jUnit .unit-btn').forEach(b => b.onclick = () => markUnit(b.dataset.unit));
markUnit(store.get('unit', null));
S.me.unit = store.get('unit', null);
$('#mUnit').innerHTML = '<option value="" disabled>– bitte wählen –</option>' + Object.entries(UNITS).map(([k, v]) => `<option value="${k}">${v.emoji} ${v.long}</option>`).join('');
$('#mUnit').value = S.me.unit || '';
$('#mUnit').onchange = e => {
  S.me.unit = e.target.value; store.set('unit', S.me.unit); markUnit(S.me.unit);
  send({ t: 'unit' });
  selfKey = ''; renderSelf(); toast(`Einheit: ${UNITS[S.me.unit].long}`);
};

/* ---------- Dunkle Karte ---------- */
const darkMQ = window.matchMedia('(prefers-color-scheme: dark)');
function applyDark() {
  const v = store.get('darkMap', 'auto');
  $('#mDark').value = v;
  map.getContainer().classList.toggle('dark-map', v === 'dark' || (v === 'auto' && darkMQ.matches));
}
$('#mDark').onchange = e => { store.set('darkMap', e.target.value); applyDark(); };
if (darkMQ.addEventListener) darkMQ.addEventListener('change', applyDark);
applyDark();

/* ---------- Auftrag vergeben ---------- */
function openAssign(at) {
  S.assignAt = at;
  $('#assignWhat').textContent = at.label || 'Ort auf der Karte';
  const list = [...S.users.values()].filter(u => u.online || u.id === S.me.id)
    .sort((a, b) => (a.id === S.me.id) - (b.id === S.me.id) || a.name.localeCompare(b.name));
  $('#assignList').innerHTML = list.map(u => {
    const pos = userPos(u.id);
    const d = pos ? `${fmtDist(dist(pos, at))} Luftlinie` : 'keine Position';
    const busy = S.tasks.get(u.id) ? ' · hat schon einen Auftrag' : '';
    return `<button class="list-item assign-btn" data-act="assign-to" data-id="${u.id}">
      <span class="sw" style="background:${u.id === S.me.id ? '#2563eb' : colorFor(u.id)}"></span>
      <div class="grow"><b>${unitOf(u) ? unitOf(u).emoji + ' ' : ''}${esc(u.id === S.me.id ? u.name + ' (ich)' : u.name)}</b><div class="muted tiny">${unitOf(u) ? unitOf(u).label + ' · ' : ''}${d}${busy}</div></div><span>➜</span></button>`;
  }).join('') || '<p class="muted">Niemand online.</p>';
  closeSheets();
  $('#sheetAssign').classList.add('open');
}
async function assignTo(uid) {
  const at = S.assignAt; if (!at) return;
  const sel = $('#aMode').value;
  const mode = sel === 'auto' ? (unitOf(S.users.get(uid))?.mode || 'car') : sel;
  closeSheets();
  toast(`Route für ${userName(uid)} wird berechnet…`);
  const from = userPos(uid);
  const r = from ? await fetchRoute({ lat: from.lat, lng: from.lng }, at, mode) : null;
  const task = { lat: at.lat, lng: at.lng, label: (at.label || '').slice(0, 100), mode };
  if (r) Object.assign(task, r, { from: { lat: from.lat, lng: from.lng } });
  send({ t: 'task:set', uid, task });
  toast(r ? `🏁 ${userName(uid)}: ${fmtDist(r.dist)}, ca. ${fmtDur(r.dur)}` : `🏁 Auftrag an ${userName(uid)} vergeben${from ? ' (Route nicht verfügbar)' : ''}`);
}
$('#taskNavi').onclick = () => { const t = S.tasks.get(S.me.id); if (t) window.open(naviUrl(t), '_blank'); };
$('#taskShow').onclick = () => {
  const g = markers.tasks.get(S.me.id); if (!g) return;
  S.follow = false; $('#mFollow').checked = false;
  map.fitBounds(g.getBounds().extend(S.pos ? [S.pos.lat, S.pos.lng] : g.getBounds().getCenter()), { padding: [60, 60] });
};
$('#taskDone').onclick = () => { if (confirm('Auftrag als erledigt markieren?')) { send({ t: 'sys', text: `✓ ${S.me.name} hat den Auftrag erledigt` }); send({ t: 'task:del', uid: S.me.id }); } };
setInterval(() => { for (const [uid, t] of S.tasks) if (now() - t.ts > TASK_TTL) delTask(uid); updateTaskBar(); }, 60e3);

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
  if (!S.pos) { if (geoDenied) return showGpsHelp(); startGeo(); return toast('📍 Suche GPS…'); }
  S.follow = true; $('#mFollow').checked = true;
  map.setView([S.pos.lat, S.pos.lng], Math.max(map.getZoom(), 15));
};

/* ---------- Ringe ---------- */
$('#fabRings').onclick = () => {
  $('#rHint').textContent = 'Ringe sind für alle im Raum sichtbar und können von jedem angelegt und gelöscht werden.';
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
  send({ t: 'ring:add', ring: g });
  closeSheets();
  if (g.center.mode === 'fixed') map.fitBounds(L.latLng(g.center.lat, g.center.lng).toBounds(Math.max(...radii) * 2000), { padding: [20, 20] });
  if (g.center.mode === 'drone' && !latestDrone()) toast('Ringe erscheinen, sobald eine Drohnensichtung gemeldet wird.');
}
function renderRingList() {
  const row = g => {
    const where = g.center.mode === 'drone' ? 'um neueste Drohnensichtung' : `${g.center.lat.toFixed(4)}, ${g.center.lng.toFixed(4)}`;
    return `<div class="list-item"><span class="sw" style="background:${g.color}"></span>
      <div class="grow"><b>${esc(g.name || 'Ringe')}</b>
      <div class="muted tiny">${g.radii.map(r => String(r).replace('.', ',')).join(' · ')} km – ${where}</div></div>
      <button class="x" data-act="del-ring" data-id="${g.id}">🗑</button></div>`;
  };
  $('#ringList').innerHTML = S.rings.map(row).join('');
}

/* ---------- Chat ---------- */
function addChat(c, fresh) {
  const el = document.createElement('div');
  const mine = c.by && c.by === S.me.id;
  el.className = 'msg' + (c.sys ? ' sys' : mine ? ' me' : '');
  el.innerHTML = c.sys ? `${esc(c.text)} <span class="tm">${fmtTime(c.ts)}</span>`
    : `<div><span class="who" style="color:${mine ? '#fff' : colorFor(c.by)}">${esc(c.name)}</span><span class="tm">${fmtTime(c.ts)}</span></div>${esc(c.text)}`;
  $('#chatList').append(el);
  if (chatVisible()) scrollChat();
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
  const us = $('#sheetUsers');
  if (!force && (!us.classList.contains('open') || us.classList.contains('min'))) return;
  const list = [...S.users.values()].sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name));
  $('#userList').innerHTML = list.map(u => {
    const self = u.id === S.me.id;
    const rel = !self && S.pos && u.lat != null ? `${fmtDist(dist(S.pos, u))} · ${fmtH(brg(S.pos, u))}` : self ? 'du' : 'keine Position';
    return `<div class="list-item" data-act="goto-user" data-id="${u.id}"><span class="sw" style="background:${self ? '#2563eb' : colorFor(u.id)};opacity:${u.online ? 1 : .4}"></span>
      <div class="grow"><b>${unitOf(u) ? unitOf(u).emoji + ' ' : ''}${esc(u.name)}</b>${unitOf(u) ? ` <span class="muted tiny">${unitOf(u).label}</span>` : ''}${u.online ? '' : ' <span class="muted tiny">(offline)</span>'}
      <div class="muted tiny">${rel}${u.heading != null ? ` · blickt ${fmtH(u.heading)}` : ''}${u.ts ? ' · ' + ago(u.ts) : ''}</div></div>${S.admin && !self ? `<button class="x" data-act="kick" data-id="${u.id}" title="Aus dem Raum entfernen">🚫</button>` : ''}</div>`;
  }).join('');
}
$('#usersBtn').onclick = () => openSheet('sheetUsers');
setInterval(() => refreshUsers(false), 3000);

/* ---------- Admin ---------- */
// Admin = wer den Admin-Zugang kennt. Geprüft wird in der Datenbank (adminSecret, nicht lesbar).
const adminHash = (u, p) => sha256('drohnenlage-admin|' + u.trim().toUpperCase() + '|' + p);
S.admin = false;
let admRooms = {}, admInfo = {};
async function loadAdmin() {
  await fbInit();
  let snap;
  try { snap = await FB.get(FB.ref(fb.db, 'rooms')); } catch { S.admin = false; return false; }
  S.admin = true; admRooms = snap.val() || {};
  admInfo = {};
  for (const [key, r] of Object.entries(admRooms)) {
    if (!r || !r.meta) continue;
    if (r.meta.v !== 2) { admInfo[key] = { name: r.meta.name, enc: false }; continue; }
    const ck = await unwrapAdmin(r.meta.adm);
    let name = null;
    if (ck) { try { name = (await openWith(ck, r.meta.e)).name; } catch {} }
    admInfo[key] = { name: name || 'verschlüsselter Raum', enc: true, ck };
  }
  return true;
}
function renderAdmin() {
  $('#admLogin').classList.toggle('hidden', S.admin);
  $('#admPanel').classList.toggle('hidden', !S.admin);
  if (!S.admin) return;
  const list = Object.entries(admRooms).filter(([, r]) => r && r.meta)
    .map(([key, r]) => {
      const users = Object.values(r.users || {}), on = users.filter(u => u.online).length;
      const chat = Object.values(r.chat || {}), last = Math.max(r.meta.createdAt || 0, ...chat.map(c => c.ts || 0), ...users.map(u => u.ts || 0));
      const i = admInfo[key] || {};
      return { key, name: i.name, enc: i.enc, locked: i.enc && !i.ck, on, total: users.length, last, kicked: Object.keys(r.kicked || {}).length, here: key === R.key };
    }).sort((a, b) => b.last - a.last);
  $('#admCount').textContent = `${list.length} Räume`;
  $('#admList').innerHTML = list.map(r => `<div class="list-item"><div class="grow"><b>${r.enc ? '🔒 ' : '🔓 '}${esc(r.name)}</b>${r.here ? ' <span class="muted tiny">(du bist hier)</span>' : ''}
      <div class="muted tiny">${r.on} online · ${r.total} Teilnehmer · zuletzt aktiv ${r.last ? ago(r.last) : '–'}${r.kicked ? ` · ${r.kicked} gesperrt` : ''}${r.enc ? '' : ' · <b>unverschlüsselt</b>'}${r.locked ? ' · Schlüssel für Admin noch nicht hinterlegt' : ''}</div></div>
      ${r.kicked ? `<button class="x" data-act="adm-unban" data-id="${r.key}" title="Sperren aufheben">♻️</button>` : ''}
      ${r.here || r.locked ? '' : `<button class="x" data-act="adm-join" data-id="${r.key}" title="Beitreten">➜</button>`}
      <button class="x" data-act="adm-del" data-id="${r.key}" title="Raum löschen">🗑</button></div>`).join('') || '<p class="muted">Keine Räume vorhanden.</p>';
}
async function openAdmin() {
  openSheet('sheetAdmin');
  $('#admList').innerHTML = '<p class="muted">Lade…</p>';
  await loadAdmin(); renderAdmin();
}
$('#mAdmin').onclick = openAdmin;
$('#jAdmin').onclick = openAdmin;
$('#admGo').onclick = async () => {
  const u = $('#admUser').value, pw = $('#admPw').value;
  if (!u.trim() || !pw) return toast('Bitte Admin-Benutzer und Passwort eingeben.');
  try { await fbInit(); await FB.set(FB.ref(fb.db, 'admins/' + fb.uid), await adminHash(u, pw)); }
  catch { return toast('⚠️ Admin-Zugang falsch.', true); }
  $('#admPw').value = '';
  $('#admList').innerHTML = '<p class="muted">Schlüssel werden geladen…</p>';
  try { await ensureAdminKeys(u, pw); } catch (e) { toast('⚠️ Admin-Schlüssel: ' + e.message, true); }
  ensureAdm();
  await loadAdmin(); renderAdmin(); refreshUsers(true);
  toast(S.admin ? '🛡 Als Admin angemeldet' : '⚠️ Admin-Zugang falsch.', !S.admin);
};
$('#admLogout').onclick = async () => {
  try { await FB.remove(FB.ref(fb.db, 'admins/' + fb.uid)); } catch {}
  store.set('admPriv', null); admPrivKey = null;
  S.admin = false; renderAdmin(); refreshUsers(true); toast('Admin abgemeldet');
};
$('#admRefresh').onclick = async () => { await loadAdmin(); renderAdmin(); };
async function adminJoin(key) {
  const r = admRooms[key], i = admInfo[key]; if (!r || !i) return;
  if (i.enc && !i.ck) return toast('🔒 Für diesen Raum ist noch kein Admin-Schlüssel hinterlegt. Das passiert automatisch, sobald ein Mitglied den Raum öffnet.', true);
  const ck = i.ck ? b64(new Uint8Array(await crypto.subtle.exportKey('raw', i.ck))) : null;
  const name = S.me.name || $('#jName').value.trim() || store.get('name', '') || 'Admin';
  const unit = S.me.unit || $('#jUnit .unit-btn.sel')?.dataset.unit || store.get('unit', null) || 'leit';
  S.me.name = name; S.me.unit = unit; store.set('name', name); store.set('unit', unit);
  closeSheets();
  const go = () => { joinReq = { t: 'join', room: i.name, key, ck, password: '', name, clientId }; doJoin(joinReq, true); };
  if (R.key) leaveRoom().finally(go); else go();
}
async function adminDelete(key) {
  const i = admInfo[key]; if (!i) return;
  if (!confirm(`Raum „${i.name}“ mit allen Pings, Chat und Teilnehmern endgültig löschen?\n\nTipp: Vorher im Raum die E-Akte erstellen.`)) return;
  try { await FB.remove(FB.ref(fb.db, 'rooms/' + key)); toast(`🗑 Raum „${i.name}“ gelöscht`); }
  catch (e) { toast('⚠️ Löschen nicht möglich: ' + e.message, true); }
  await loadAdmin(); renderAdmin();
}
async function adminUnban(key) {
  try { await FB.remove(FB.ref(fb.db, `rooms/${key}/kicked`)); toast('♻️ Sperren aufgehoben'); } catch (e) { toast('⚠️ ' + e.message, true); }
  await loadAdmin(); renderAdmin();
}
async function kickUser(uid) {
  const n = userName(uid);
  if (!S.admin || !R.key || !confirm(`${n} aus dem Raum entfernen? Das Gerät kann dem Raum danach nicht mehr beitreten.`)) return;
  try {
    await FB.update(rref(), { [`kicked/${uid}`]: await pack({ ts: FB.serverTimestamp() }, { name: n, by: S.me.name }), [`users/${uid}`]: null, [`tasks/${uid}`]: null });
    sysChat(`🛡 ${S.me.name} hat ${n} aus dem Raum entfernt`);
  } catch (e) { toast('⚠️ Entfernen nicht möglich: ' + e.message, true); }
}
// Beim Start prüfen, ob dieses Gerät Admin ist (still, ohne Meldung)
setTimeout(() => { if (configured) loadAdmin().then(() => refreshUsers(true)).catch(() => {}); }, 2500);

/* ================= E-Akte & Löschfrist ================= */
const fmtDT = ts => ts ? new Date(ts).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '–';
const fmtLL = p => p && p.lat != null ? `${(+p.lat).toFixed(5)}, ${(+p.lng).toFixed(5)}` : '–';
// Ganzen Raum laden und auf diesem Gerät entschlüsseln
async function loadAll() {
  const v = (await FB.get(rref())).val() || {};
  const out = { meta: v.meta || {}, keep: v.keep || {}, users: [], pings: [], bearings: [], tasks: [], places: [], drawings: [], chat: [], rings: [] };
  for (const col of ['users', 'pings', 'bearings', 'tasks', 'places', 'chat'])
    for (const [id, x] of Object.entries(v[col] || {})) { const d = await unpack(x); if (d) out[col].push({ id, ...d }); }
  for (const [col, src] of [['drawings', 'drawings'], ['rings', 'ringGroups']])
    for (const [id, x] of Object.entries(v[src] || {})) { const d = await unpackStr(x); if (d) out[col].push({ id, ...d }); }
  out.pings.forEach(p => { p.track = parseJSON(p.track, []); });
  out.chat.sort((a, b) => a.ts - b.ts);
  return out;
}

/* ---------- E-Akte ---------- */
S.akteDone = false;
function openAkte() {
  if (!R.key) return toast('Bitte zuerst einem Raum beitreten.');
  $('#akteBy').value ||= S.me.name || '';
  openSheet('sheetAkte');
}
async function buildAkte() {
  const a = await loadAll();
  const opt = { nr: $('#akteNr').value.trim(), by: $('#akteBy').value.trim() || S.me.name, note: $('#akteNote').value.trim(), chat: $('#akteChat').checked, tracks: $('#akteTracks').checked };
  const roomName = S.room.name, created = now();
  const ts = [a.meta.createdAt, ...a.chat.map(c => c.ts), ...a.pings.map(p => p.ts), ...a.bearings.map(b => b.ts)].filter(Boolean);
  const from = Math.min(...ts), to = Math.max(...ts);
  const firstSeen = p => (p.track && p.track[0] && p.track[0].t) || p.seen || p.ts;
  const pings = [...a.pings].sort((x, y) => firstSeen(x) - firstSeen(y));
  const cnt = k => pings.filter(p => p.kind === k).length;
  const people = new Map();
  for (const u of a.users) people.set(u.name, { name: u.name, unit: u.unit, last: u, online: u.online });
  for (const c of a.chat) if (c.name && !people.has(c.name)) people.set(c.name, { name: c.name });
  const unitTxt = u => UNITS[u] ? `${UNITS[u].emoji} ${UNITS[u].long}` : '–';
  const T = (head, rows) => rows.length ? `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="none">Keine Einträge.</p>';
  const body = `
<header><div><div class="kicker">Einsatzdokumentation · Drohnenabwehr</div><h1>E-Akte: ${esc(roomName)}</h1></div>
<table class="kv">
<tr><th>Einsatz-Nr. / Aktenzeichen</th><td>${esc(opt.nr) || '–'}</td></tr>
<tr><th>Einsatzzeitraum</th><td>${fmtDT(from)} – ${fmtDT(to)}</td></tr>
${(() => {
  const al = pings.filter(p => ALERT_KINDS.includes(p.kind));
  if (!al.length) return '';
  const first = firstSeen(al[0]), last = Math.max(...al.map(seenOf));
  const t1 = a.tasks.map(t => t.ts).filter(t => t >= first).sort((x, y) => x - y)[0];
  return `<tr><th>Erste Sichtung</th><td>${fmtDT(first)}${last - first > 30e3 ? ` · Lagedauer bis letzte Meldung ${fmtClock(last - first)}` : ''}</td></tr>`
    + (t1 ? `<tr><th>Erster Auftrag</th><td>${fmtDT(t1)} · ${fmtClock(t1 - first)} nach erster Sichtung</td></tr>` : '');
})()}
<tr><th>Erstellt</th><td>${fmtDT(created)} von ${esc(opt.by)}</td></tr>
<tr><th>Übertragung</th><td>${R.ck ? 'Ende-zu-Ende-verschlüsselt (AES-256-GCM)' : 'Unverschlüsselter Raum (alt)'}</td></tr>
</table></header>
${opt.note ? `<h2>Abschlussvermerk</h2><p class="note">${esc(opt.note).replace(/\n/g, '<br>')}</p>` : ''}
<h2>Übersicht</h2>
<div class="stats"><div><b>${people.size}</b>Beteiligte</div><div><b>${cnt('drone')}</b>Drohnen</div><div><b>${cnt('pilot')}</b>Piloten</div><div><b>${cnt('suspect')}</b>Verdachte</div><div><b>${a.bearings.length}</b>Peilungen</div><div><b>${a.tasks.length}</b>Aufträge</div><div><b>${a.chat.filter(c => !c.sys).length}</b>Chat</div></div>
<h2>Beteiligte Kräfte</h2>
${T(['Name', 'Einheit', 'Letzte Position', 'Zuletzt'], [...people.values()].map(p => [esc(p.name), unitTxt(p.unit), fmtLL(p.last), p.last ? (p.online ? 'online' : fmtDT(p.last.offlineAt || p.last.ts)) : 'nur im Protokoll']))}
<h2>Lagemeldungen (Pings)</h2>
${T(['Zeit', 'Art', 'Position', 'Bemerkung', 'Gemeldet von', opt.tracks ? 'Bewegung' : ''].filter(Boolean), pings.map(p => {
    const k = KINDS[p.kind] || { emoji: '', label: p.kind };
    const tr = opt.tracks && p.track.length ? p.track.map(t => `${fmtTime(t.t)}: ${fmtLL(t)}`).join('<br>') + `<br><b>${fmtTime(seenOf(p))}: ${fmtLL(p)}</b>` : opt.tracks ? '–' : null;
    return [fmtDT(firstSeen(p)), `${k.emoji} ${esc(k.label)}`, fmtLL(p), esc(p.note) || '–', esc(p.name), tr].filter(x => x !== null);
  }))}
<h2>Peilungen</h2>
${T(['Zeit', 'Standort', 'Richtung', 'Neigung', 'Bemerkung', 'Von'], [...a.bearings].sort((x, y) => x.ts - y.ts).map(b => [fmtDT(b.ts), fmtLL(b), fmtH(b.heading), b.elev != null ? Math.round(b.elev) + '°' : '–', esc(b.note) || '–', esc(b.name)]))}
<h2>Aufträge</h2>
${T(['Zeit', 'Ziel', 'Position', 'Strecke', 'Vergeben von'], a.tasks.map(t => [fmtDT(t.ts), esc(t.label) || 'Ort auf der Karte', fmtLL(t), t.dist != null ? fmtDist(t.dist) : '–', esc(t.name)]))}
<h2>Orte</h2>
${T(['Name', 'Position', 'Angelegt von'], a.places.map(p => [esc(p.name), fmtLL(p), esc(p.byName)]))}
<h2>Kartenelemente</h2>
<p>${a.drawings.length} Zeichnung(en), ${a.rings.length} Entfernungsring-Gruppe(n).</p>
${a.rings.length ? T(['Mittelpunkt', 'Ringe'], a.rings.map(g => [g.center && g.center.mode === 'drone' ? 'an letzter Drohne' : fmtLL(g.center), (g.radii || []).map(r => fmtDist(r)).join(', ')])) : ''}
${opt.chat ? `<h2>Chronologisches Protokoll</h2>
${T(['Zeit', 'Von', 'Eintrag'], a.chat.map(c => [fmtDT(c.ts), c.sys ? '<i>System</i>' : esc(c.name), (c.sys ? '<i>' : '') + esc(c.text) + (c.sys ? '</i>' : '')]))}` : ''}`;
  const sum = await sha256(body);
  const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>E-Akte ${esc(roomName)} ${new Date(created).toISOString().slice(0, 10)}</title>
<style>
*{box-sizing:border-box}body{font:11pt/1.4 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#111;margin:0 auto;max-width:1000px;padding:24px}
header{border-bottom:3px solid #111;padding-bottom:12px;margin-bottom:8px}.kicker{font-size:9pt;letter-spacing:.12em;text-transform:uppercase;color:#555}
h1{margin:4px 0 12px;font-size:20pt}h2{font-size:13pt;margin:22px 0 6px;padding-bottom:3px;border-bottom:1px solid #999;page-break-after:avoid}
table{width:100%;border-collapse:collapse;font-size:9.5pt}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eee}
tr{page-break-inside:avoid}.kv{width:auto}.kv th{background:none;border:none;padding:2px 16px 2px 0;font-weight:600}.kv td{border:none;padding:2px 0}
.stats{display:flex;flex-wrap:wrap;gap:8px}.stats div{border:1px solid #bbb;border-radius:6px;padding:6px 12px;font-size:9pt;color:#444;min-width:90px}.stats b{display:block;font-size:16pt;color:#111}
.note{border-left:4px solid #111;padding:6px 12px;background:#f4f4f4}.none{color:#777;font-style:italic}
footer{margin-top:28px;border-top:1px solid #999;padding-top:8px;font-size:8.5pt;color:#555}
.bar{position:sticky;top:0;background:#111;color:#fff;padding:10px 14px;margin:-24px -24px 16px;display:flex;gap:10px;align-items:center}
.bar button{font:inherit;padding:6px 14px;border-radius:6px;border:0;cursor:pointer}
@media print{.bar{display:none}body{padding:0;max-width:none}@page{margin:14mm;size:A4}}
</style></head><body>
<div class="bar"><b style="flex:1">E-Akte – Vorschau</b><button onclick="print()">🖨 Drucken / als PDF speichern</button></div>
${body}
<footer>Erstellt mit der App „Drohnenlage“ am ${fmtDT(created)}. Zeitangaben in Ortszeit des erstellenden Geräts.<br>
Prüfsumme (SHA-256 des Inhalts): <code>${sum}</code></footer></body></html>`;
  return { html, file: `E-Akte_${roomName.replace(/[^\wäöüÄÖÜß-]+/g, '_')}_${new Date(created).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.html` };
}
async function akteDone() {
  if (!S.akteDone) sysChat(`📄 ${S.me.name} hat die E-Akte erstellt`);
  S.akteDone = true;
}
$('#aktePrint').onclick = async () => {
  const w = window.open('', '_blank'); // sofort öffnen, sonst blockiert der Browser das Fenster
  if (w) w.document.write('<p style="font:16px system-ui;padding:20px">E-Akte wird erstellt…</p>');
  try {
    const { html } = await buildAkte();
    if (w) { w.document.open(); w.document.write(html); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 400); }
    else {
      const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
      document.body.appendChild(f); f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
      setTimeout(() => { f.contentWindow.print(); setTimeout(() => f.remove(), 60e3); }, 400);
    }
    akteDone();
  } catch (e) { if (w) w.close(); toast('⚠️ E-Akte nicht möglich: ' + e.message, true); }
};
$('#akteSave').onclick = async () => {
  try {
    const { html, file } = await buildAkte();
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a'); a.href = url; a.download = file; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60e3);
    toast('💾 E-Akte gespeichert: ' + file); akteDone();
  } catch (e) { toast('⚠️ E-Akte nicht möglich: ' + e.message, true); }
};
$('#mAkte').onclick = openAkte;

/* ---------- 24-Stunden-Löschfrist (nur mit Bestätigung) ---------- */
const RCOLS = { chat: '💬 Chat & Protokoll', pings: '📍 Pings / Sichtungen', bearings: '🧭 Peilungen', tasks: '🏁 Aufträge', drawings: '✏️ Zeichnungen', users: '👤 Standorte abgemeldeter Teilnehmer' };
let retCand = [];
function retDesc(col, x) {
  switch (col) {
    case 'chat': return `${x.sys ? '' : esc(x.name) + ': '}${esc(String(x.text).slice(0, 90))}`;
    case 'pings': { const k = KINDS[x.kind] || { emoji: '', label: x.kind }; return `${k.emoji} ${esc(k.label)} von ${esc(x.name)}${x.note ? ' – ' + esc(x.note) : ''}`; }
    case 'bearings': return `${fmtH(x.heading)} von ${esc(x.name)}${x.note ? ' – ' + esc(x.note) : ''}`;
    case 'tasks': return `${esc(x.label || 'Ort auf der Karte')} (an ${esc(userName(x.id))}, von ${esc(x.name)})`;
    case 'drawings': return `Zeichnung von ${esc(x.byName || '?')}`;
    case 'users': return `${esc(x.name)} – letzte Position ${fmtLL(x)}`;
  }
  return '';
}
async function findOld() {
  const a = await loadAll(), lim = now() - RETAIN, kept = (c, id) => a.keep[c] && a.keep[c][id];
  const list = [];
  for (const col of ['chat', 'pings', 'bearings', 'tasks', 'drawings'])
    for (const x of a[col]) if (x.ts && x.ts < lim && !kept(col, x.id)) list.push({ col, id: x.id, ts: x.ts, x });
  for (const u of a.users) if (!u.online && u.offlineAt && u.offlineAt < lim && u.id !== fb.uid && !kept('users', u.id)) list.push({ col: 'users', id: u.id, ts: u.offlineAt, x: u });
  return list.sort((p, q) => p.ts - q.ts);
}
async function checkRetention() {
  if (!R.key) return;
  ensureAdm();
  try { retCand = await findOld(); } catch { return; }
  const snooze = +sessionStorage.getItem('retSnooze') || 0;
  $('#retBar').classList.toggle('hidden', !retCand.length || Date.now() < snooze);
  $('#retBarText').textContent = `Löschfrist: ${retCand.length} Einträge älter als 24 h`;
}
setInterval(checkRetention, 10 * 60e3);
async function openRetention() {
  openSheet('sheetRet');
  $('#retList').innerHTML = '<p class="muted">Prüfe…</p>';
  try { retCand = await findOld(); } catch (e) { $('#retList').innerHTML = `<p class="muted">Fehler: ${esc(e.message)}</p>`; return; }
  const groups = Object.keys(RCOLS).map(col => [col, retCand.filter(c => c.col === col)]).filter(([, l]) => l.length);
  $('#retList').innerHTML = groups.map(([col, l]) => `<details class="ret-group" open><summary><label><input type="checkbox" class="ret-all" data-col="${col}" checked> ${RCOLS[col]} <span class="muted">(${l.length})</span></label></summary>
    ${l.map(c => `<label class="ret-item"><input type="checkbox" class="ret-cb" data-col="${col}" data-id="${esc(c.id)}" checked><span><span class="muted tiny">${fmtDT(c.ts)}</span><br>${retDesc(col, { ...c.x, id: c.id })}</span></label>`).join('')}</details>`).join('')
    || '<p class="muted">✅ Keine Einträge älter als 24 h – nichts zu löschen.</p>';
  $$('#retList .ret-all').forEach(cb => cb.onchange = () => $$(`#retList .ret-cb[data-col="${cb.dataset.col}"]`).forEach(x => { x.checked = cb.checked; }) || updRetCount());
  $$('#retList .ret-cb').forEach(cb => cb.onchange = updRetCount);
  updRetCount();
}
function updRetCount() {
  const all = $$('#retList .ret-cb'), sel = all.filter(c => c.checked).length;
  $('#retDel').textContent = `🗑 ${sel} ausgewählte endgültig löschen`;
  $('#retDel').disabled = !all.length;
  $('#retSum').textContent = all.length ? `${sel} löschen · ${all.length - sel} aufbewahren` : '';
}
$('#retDel').onclick = async () => {
  const all = $$('#retList .ret-cb'), del = all.filter(c => c.checked), keep = all.filter(c => !c.checked);
  if (!all.length) return;
  if (!S.akteDone && !confirm('Für diesen Einsatz wurde auf diesem Gerät noch keine E-Akte erstellt.\n\nTrotzdem fortfahren?')) return;
  if (!confirm(`${del.length} Einträge ENDGÜLTIG löschen?\n${keep.length} abgewählte Einträge werden aufbewahrt und nicht erneut vorgeschlagen.\n\nDas Löschen kann nicht rückgängig gemacht werden.`)) return;
  const upd = {};
  for (const c of del) { upd[`${c.dataset.col}/${c.dataset.id}`] = null; upd[`keep/${c.dataset.col}/${c.dataset.id}`] = null; }
  for (const c of keep) upd[`keep/${c.dataset.col}/${c.dataset.id}`] = true;
  try {
    await FB.update(rref(), upd);
    sysChat(`🗑 ${S.me.name} hat die Löschfrist bestätigt: ${del.length} Einträge (älter als 24 h) gelöscht${keep.length ? `, ${keep.length} aufbewahrt` : ''}`);
    toast(`🗑 ${del.length} Einträge gelöscht${keep.length ? `, ${keep.length} aufbewahrt` : ''}`);
    closeSheets(); checkRetention();
  } catch (e) { toast('⚠️ Löschen nicht möglich: ' + (/permission/i.test(e.message) ? 'keine Berechtigung (Datenbank-Regeln aktualisieren?)' : e.message), true); }
};
$('#retAkte').onclick = () => { closeSheets(); openAkte(); };
$('#retLater').onclick = () => { sessionStorage.setItem('retSnooze', Date.now() + 3600e3); $('#retBar').classList.add('hidden'); closeSheets(); toast('Erinnerung in 1 Stunde'); };
$('#retBar').onclick = openRetention;
$('#mRet').onclick = openRetention;

/* ---------- Adresssuche mit Vorschlägen ----------
   Vorschläge kommen von Photon (photon.komoot.io, OpenStreetMap-Daten). Übertragen wird nur der Suchtext
   und der Kartenmittelpunkt (für Treffer in der Nähe) – keine Raumdaten, kein Standort. */
const PHOTON = 'https://photon.komoot.io/api/';
let srchTimer = null, srchCtl = null, srchRes = [], srchActive = -1, srchMarker = null;
const S_ICON = { house: '🏠', street: '🛣', city: '🏙', town: '🏘', village: '🏘', district: '🏘', locality: '📍', county: '🗺', state: '🗺', country: '🗺' };
function srchLabel(p) {
  const street = [p.street, p.housenumber].filter(Boolean).join(' ');
  const place = [p.postcode, p.city || p.town || p.village].filter(Boolean).join(' ');
  let title = p.name || street || place || 'Treffer';
  if (p.name && street && p.name !== street) title = `${p.name}, ${street}`;
  const sub = [p.name || street ? place : '', p.district || p.locality, p.state && p.state !== (p.city || '') ? p.state : '', p.country && p.country !== 'Deutschland' ? p.country : '']
    .filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ');
  return { title, sub };
}
function openSearch() {
  $('#search').classList.remove('hidden');
  document.body.classList.add('searching');
  $('#searchIn').focus(); $('#searchIn').select();
}
function closeSearch() {
  $('#search').classList.add('hidden'); $('#searchList').innerHTML = '';
  document.body.classList.remove('searching');
  if (srchCtl) srchCtl.abort();
  $('#searchIn').blur();
}
function clearSearchPin() { if (srchMarker) map.removeLayer(srchMarker); srchMarker = null; }
function renderSearch() {
  $('#searchList').innerHTML = srchRes.map((r, i) => `<button class="s-item${i === srchActive ? ' active' : ''}" data-i="${i}" role="option">
    <span class="s-ico">${r.icon}</span><span class="s-txt"><div class="s-t">${esc(r.title)}</div>${r.sub ? `<div class="s-s">${esc(r.sub)}</div>` : ''}</span>
    ${S.pos ? `<span class="s-d">${fmtDist(dist(S.pos, r))}</span>` : ''}</button>`).join('');
  $$('#searchList .s-item').forEach(b => b.onclick = () => pickSearch(srchRes[+b.dataset.i]));
}
const sInfo = t => { srchRes = []; srchActive = -1; $('#searchList').innerHTML = `<div class="s-info">${t}</div>`; };
async function runSearch(q) {
  // Koordinaten direkt eingegeben, z. B. "50.8659, 7.1427"
  const m = q.match(/^\s*(-?\d{1,2}[.,]\d+)\s*[,; ]\s*(-?\d{1,3}[.,]\d+)\s*$/);
  if (m) {
    const lat = +m[1].replace(',', '.'), lng = +m[2].replace(',', '.');
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) { srchRes = [{ lat, lng, title: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, sub: 'Koordinaten', icon: '🎯' }]; srchActive = 0; return renderSearch(); }
  }
  if (srchCtl) srchCtl.abort();
  srchCtl = new AbortController();
  const c = map.getCenter();
  const url = `${PHOTON}?q=${encodeURIComponent(q)}&lang=de&limit=7&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}&zoom=11&location_bias_scale=0.4`;
  if (!srchRes.length) sInfo('Suche…');
  try {
    const r = await fetch(url, { signal: srchCtl.signal });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    srchRes = (j.features || []).map(f => {
      const p = f.properties || {}, [lng, lat] = f.geometry.coordinates, l = srchLabel(p);
      return { lat, lng, ...l, icon: S_ICON[p.type] || '📍', ext: p.extent, type: p.type };
    });
    // doppelte Treffer (gleicher Name, fast gleiche Stelle) entfernen
    srchRes = srchRes.filter((r, i, a) => a.findIndex(x => x.title === r.title && dist(x, r) < 150) === i);
    srchActive = srchRes.length ? 0 : -1;
    if (srchRes.length) renderSearch(); else sInfo('Keine Treffer. Tipp: Straße und Ort angeben, z. B. „Heinrich-Steinmann-Str. 12 Köln“.');
  } catch (e) {
    if (e.name !== 'AbortError') sInfo('⚠️ Suche gerade nicht erreichbar. Internet prüfen.');
  }
}
function pickSearch(r) {
  if (!r) return;
  closeSearch();
  $('#searchIn').value = r.title;
  S.follow = false; $('#mFollow').checked = false;
  if (r.ext && r.type !== 'house' && r.type !== 'street') map.fitBounds([[r.ext[1], r.ext[0]], [r.ext[3], r.ext[2]]], { maxZoom: 16 });
  else map.setView([r.lat, r.lng], Math.max(map.getZoom(), 17));
  clearSearchPin();
  const label = r.title.slice(0, 90);
  srchMarker = L.marker([r.lat, r.lng], { zIndexOffset: 500, icon: L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 30], popupAnchor: [0, -28], html: '<div class="s-pin">📍</div>' }) })
    .addTo(map)
    .bindPopup(() => `<b>${esc(r.title)}</b>${r.sub ? `<br><span class="muted">${esc(r.sub)}</span>` : ''}${S.pos ? `<br>📏 ${fmtDist(dist(S.pos, r))} · Richtung ${fmtH(brg(S.pos, r))}` : ''}
      <div class="pp-actions"><button data-act="assign" data-lat="${r.lat}" data-lng="${r.lng}" data-label="📍 ${esc(label)}">👤 Hinschicken</button>
      <button data-act="srch-ping" data-lat="${r.lat}" data-lng="${r.lng}">🛸 Ping hier</button>
      <button data-act="srch-place" data-lat="${r.lat}" data-lng="${r.lng}" data-label="${esc(r.title.slice(0, 60))}">📌 Als Ort speichern</button>
      <button data-act="srch-clear">✕ Entfernen</button></div>`)
    .openPopup();
}
$('#searchBtn').onclick = () => $('#search').classList.contains('hidden') ? openSearch() : closeSearch();
$('#searchClose').onclick = closeSearch;
$('#searchIn').addEventListener('input', e => {
  const q = e.target.value.trim();
  clearTimeout(srchTimer);
  if (q.length < 3) { srchRes = []; $('#searchList').innerHTML = ''; return; }
  srchTimer = setTimeout(() => runSearch(q), 300);
});
$('#searchIn').addEventListener('keydown', e => {
  if (e.key === 'Escape') return closeSearch();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!srchRes.length) return;
    e.preventDefault(); srchActive = (srchActive + (e.key === 'ArrowDown' ? 1 : -1) + srchRes.length) % srchRes.length; renderSearch();
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    if (srchRes.length) pickSearch(srchRes[Math.max(0, srchActive)]);
    else { clearTimeout(srchTimer); const q = e.target.value.trim(); if (q.length >= 2) runSearch(q); }
  }
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act^="srch-"]'); if (!b) return;
  const at = { lat: +b.dataset.lat, lng: +b.dataset.lng };
  if (b.dataset.act === 'srch-clear') clearSearchPin();
  if (b.dataset.act === 'srch-ping') { map.closePopup(); openPingSheet(at); }
  if (b.dataset.act === 'srch-place') {
    const name = prompt('Name des Ortes:', b.dataset.label || '');
    if (!name || !name.trim()) return;
    send({ t: 'place:add', ...at, name: name.trim().slice(0, 60) });
    if (!map.hasLayer(lyr.places)) lyr.places.addTo(map);
    clearSearchPin();
    toast(`📌 Ort „${name.trim()}“ gespeichert`);
  }
});

/* ---------- Menü ---------- */
$('#menuBtn').onclick = () => openSheet('sheetMenu');
$('#mShare').onclick = async () => {
  const url = `${location.origin}${location.pathname}?raum=${encodeURIComponent(S.room.name)}`;
  const text = `Tritt dem Raum „${S.room.name}“ in der Drohnenlage-App bei. Das Raum-Passwort bekommst du separat.`;
  try {
    if (navigator.share) await navigator.share({ title: 'Drohnenlage', text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Link kopiert'); }
  } catch {}
};
$('#mFollow').onchange = e => { S.follow = e.target.checked; if (S.follow && S.pos) map.panTo([S.pos.lat, S.pos.lng]); };
$('#mRoutes').checked = S.showRoutes;
$('#mRoutes').onchange = e => { S.showRoutes = e.target.checked; store.set('showRoutes', S.showRoutes); for (const uid of S.tasks.keys()) renderTask(uid); };
$('#mTrails').checked = S.showTrails;
$('#mTrails').onchange = e => { S.showTrails = e.target.checked; store.set('showTrails', S.showTrails); renderTrails(); };
applyDock();
$('#mSound').checked = S.sound;
$('#mSound').onchange = e => { S.sound = e.target.checked; store.set('sound', S.sound); if (S.sound) { unlockAudio(); alarm(); } };
$('#mClear').onclick = () => { if (confirm('Wirklich alle Pings und Peilungen für alle löschen?')) send({ t: 'pings:clear' }); };
$('#mLeave').onclick = () => {
  if (!confirm('Raum verlassen? Dein Standort wird dann nicht mehr geteilt.')) return;
  store.set('session', null);
  leaveRoom().finally(() => { location.href = location.pathname; });
};
// Bildschirm anlassen (Wake Lock)
// Erst die Wake-Lock-Schnittstelle; wo sie fehlt oder scheitert (ältere iPhones), ein stummes Mini-Video in Schleife.
// Nach jedem Antippen und bei Rückkehr in die App wird die Sperre erneut angefordert.
let wakeLock = null, wakeVideo = null, wakeWanted = store.get('wake', true), wakeBusy = false;
function wakeState(ok) {
  const el = $('#wakeState'); if (!el) return;
  el.textContent = !wakeWanted ? '' : ok ? '✓ aktiv – das Display geht nicht aus.' : '⚠ Dieses Gerät erlaubt das nicht. Bitte in den Handy-Einstellungen die automatische Sperre verlängern.';
}
const wakeOn = () => (wakeLock && !wakeLock.released) || (wakeVideo && !wakeVideo.paused);
async function requestWake() {
  if (!wakeWanted || wakeBusy || document.visibilityState !== 'visible' || wakeOn()) return wakeState(wakeOn());
  wakeBusy = true;
  try {
    if ('wakeLock' in navigator) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; setTimeout(requestWake, 1500); });
        return wakeState(true);
      } catch {}
    }
    try {
      if (!wakeVideo) {
        wakeVideo = document.createElement('video');
        wakeVideo.muted = true; wakeVideo.loop = true; wakeVideo.playsInline = true;
        wakeVideo.setAttribute('playsinline', ''); wakeVideo.setAttribute('muted', '');
        wakeVideo.src = 'vendor/keepawake.mp4';
        wakeVideo.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
        document.body.append(wakeVideo);
      }
      await wakeVideo.play();
      wakeState(true);
    } catch { wakeState(false); }
  } finally { wakeBusy = false; }
}
function releaseWake() {
  if (wakeLock) { const l = wakeLock; wakeLock = null; l.release().catch(() => {}); }
  if (wakeVideo) wakeVideo.pause();
  wakeState(false);
}
$('#mWake').checked = wakeWanted;
$('#mWake').onchange = e => {
  wakeWanted = e.target.checked; store.set('wake', wakeWanted);
  if (wakeWanted) requestWake(); else releaseWake();
};
document.addEventListener('pointerdown', () => { if (wakeWanted && !wakeOn()) requestWake(); }, { passive: true });
document.addEventListener('click', function once() { if (wakeWanted) requestWake(); unlockAudio(); document.removeEventListener('click', once); });

/* ================= Start ================= */
if ('serviceWorker' in navigator) {
  // Selbst-Update: regelmäßig und beim Zurückkehren in die App nach einer neuen Version fragen.
  // Neu geladen wird erst in einem ruhigen Moment (nichts offen, nichts getippt); der Raum wird danach automatisch wieder betreten.
  let swReg = null, lastCheck = 0;
  const checkUpdate = () => { if (swReg && Date.now() - lastCheck > 60e3) { lastCheck = Date.now(); swReg.update().catch(() => {}); } };
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { swReg = r; checkUpdate(); }).catch(() => {});
  setInterval(checkUpdate, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  const busy = () => {
    const ae = document.activeElement;
    if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.value) return true;
    if (S.pickMode || S.moveId) return true;
    if (document.querySelector('.sheet.open:not(.docked), #aim:not(.hidden), #search:not(.hidden), #alarmBar:not(.hidden), .leaflet-popup')) return true;
    return false;
  };
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  const reloadWhenCalm = () => {
    if (reloaded) return;
    if (busy() && document.visibilityState === 'visible') return setTimeout(reloadWhenCalm, 3000);
    reloaded = true;
    try { sessionStorage.setItem('updated', '1'); } catch {}
    location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) reloadWhenCalm(); });
  try { if (sessionStorage.getItem('updated')) { sessionStorage.removeItem('updated'); setTimeout(() => toast('✓ App wurde automatisch aktualisiert'), 2500); } } catch {}
}
setConn(false);
startGate();
})();
