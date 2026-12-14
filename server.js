'use strict';
/*
 * Drohnenlage – Server
 * Liefert die Web-App aus und verteilt Echtzeitdaten (Positionen, Pings,
 * Peilungen, Ringe, Chat) per WebSocket an alle Mitglieder eines Raums.
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'rooms.json');
const PING_TTL_MS = (Number(process.env.PING_TTL_MIN) || 240) * 60e3;     // Pings verschwinden nach 4 h
const BEARING_TTL_MS = (Number(process.env.BEARING_TTL_MIN) || 15) * 60e3; // Peilungen nach 15 min
const USER_GONE_MS = 30 * 60e3;   // Offline-Nutzer nach 30 min von der Karte nehmen
const ROOM_IDLE_MS = 60 * 24 * 3600e3; // Ungenutzte Räume nach 60 Tagen löschen
const CHAT_MAX = 300;
const KINDS = ['drone', 'suspect', 'team', 'info'];

/* ---------- Speicher ---------- */
const rooms = new Map();

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    for (const r of raw.rooms || []) rooms.set(r.code, { ...r, users: new Map(), clients: new Set() });
    console.log(`${rooms.size} Raum/Räume geladen`);
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('Konnte Daten nicht laden:', e.message);
  }
}
let dirty = false;
const save = () => { dirty = true; };
function flush() {
  if (!dirty) return;
  dirty = false;
  const out = { rooms: [...rooms.values()].map(({ users, clients, ...r }) => r) };
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(out));
    fs.renameSync(DATA_FILE + '.tmp', DATA_FILE);
  } catch (e) { console.error('Speichern fehlgeschlagen:', e.message); }
}
setInterval(flush, 2000);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flush(); process.exit(0); });

/* ---------- Hilfsfunktionen ---------- */
const hash = (v, salt) => crypto.scryptSync(String(v), salt, 32).toString('hex');
function check(v, salt, h) {
  if (typeof v !== 'string' || !v) return false;
  const a = Buffer.from(hash(v, salt), 'hex'), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const id = () => crypto.randomBytes(6).toString('base64url');
function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from(crypto.randomBytes(6), b => A[b % A.length]).join(''); } while (rooms.has(c));
  return c;
}
const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
const err = (ws, msg, ctx) => send(ws, { t: 'error', msg, ctx });
function bc(room, m, except) {
  const s = JSON.stringify(m);
  for (const c of room.clients) if (c !== except && c.readyState === 1) c.send(s);
}
const pubUser = u => ({ id: u.id, name: u.name, lat: u.lat, lng: u.lng, acc: u.acc, heading: u.heading, ts: u.ts, online: u.online });
const pubRoom = r => ({ code: r.code, name: r.name, rings: r.rings, pings: r.pings, bearings: r.bearings, chat: r.chat });
function sysChat(room, text) {
  const msg = { id: id(), sys: true, text, ts: Date.now() };
  room.chat.push(msg);
  if (room.chat.length > CHAT_MAX) room.chat.splice(0, room.chat.length - CHAT_MAX);
  bc(room, { t: 'chat', msg });
}

function cleanRings(groups) {
  if (!Array.isArray(groups)) return null;
  const out = [];
  for (const g of groups.slice(0, 20)) {
    if (!g || typeof g !== 'object') continue;
    const mode = g.center && g.center.mode === 'drone' ? 'drone' : 'fixed';
    const lat = num(g.center && g.center.lat, -90, 90), lng = num(g.center && g.center.lng, -180, 180);
    if (mode === 'fixed' && (lat === null || lng === null)) continue;
    const radii = (Array.isArray(g.radii) ? g.radii : []).map(r => num(r, 0.05, 100)).filter(r => r !== null).slice(0, 30);
    if (!radii.length) continue;
    out.push({ id: str(g.id, 20) || id(), name: str(g.name, 40), color: /^#[0-9a-f]{6}$/i.test(g.color) ? g.color : '#f97316',
      center: { mode, lat, lng }, radii: [...new Set(radii)].sort((a, b) => a - b) });
  }
  return out;
}

/* ---------- Raumlogik ---------- */
function leave(ws, forever) {
  const c = ws.ctx, room = c.room;
  if (!room) return;
  room.clients.delete(ws);
  const u = c.user;
  u.conns = Math.max(0, u.conns - 1);
  if (forever && u.conns === 0) {
    room.users.delete(u.id);
    bc(room, { t: 'user:left', id: u.id });
  } else if (u.conns === 0) {
    u.online = false; u.offlineAt = Date.now();
    bc(room, { t: 'user', user: pubUser(u) });
  }
  c.room = null; c.user = null; c.isOwner = false;
}

function doJoin(ws, m) {
  const c = ws.ctx;
  if (++c.attempts > 20) return ws.close(); // einfacher Schutz gegen Passwort-Raten
  const code = str(m.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const room = rooms.get(code);
  if (!room || !check(m.password, room.salt, room.pwHash)) return err(ws, 'Raum nicht gefunden oder Passwort falsch.', 'join');
  const name = str(m.name, 30) || 'Unbekannt';
  const cid = str(m.clientId, 64) || crypto.randomUUID();
  if (c.room) leave(ws);
  // Öffentliche ID wird aus Geräte-ID abgeleitet, damit niemand fremde Geräte-IDs sieht.
  const pid = crypto.createHash('sha256').update(room.code + ':' + cid).digest('base64url').slice(0, 12);
  let u = room.users.get(pid);
  const isNew = !u;
  if (!u) { u = { id: pid, name, lat: null, lng: null, acc: null, heading: null, ts: 0, online: true, conns: 0 }; room.users.set(pid, u); }
  u.name = name; u.conns++; u.online = true;
  c.room = room; c.user = u; c.attempts = 0;
  c.isOwner = !!m.ownerKey && check(m.ownerKey, room.salt, room.ownerHash);
  room.clients.add(ws);
  room.lastActive = Date.now();
  send(ws, { t: 'joined', now: Date.now(), you: { id: u.id, isOwner: c.isOwner }, room: pubRoom(room), users: [...room.users.values()].map(pubUser) });
  bc(room, { t: 'user', user: pubUser(u) }, ws);
  if (isNew) sysChat(room, `${name} ist beigetreten`);
}

function handle(ws, m) {
  const c = ws.ctx, room = c.room;
  switch (m.t) {
    case 'create': {
      const pw = str(m.password, 100);
      if (pw.length < 4) return err(ws, 'Das Raum-Passwort muss mindestens 4 Zeichen haben.', 'join');
      const code = newCode(), ownerKey = crypto.randomBytes(18).toString('base64url'), salt = crypto.randomBytes(16).toString('hex');
      rooms.set(code, {
        code, name: str(m.roomName, 40) || 'Einsatz', salt, pwHash: hash(pw, salt), ownerHash: hash(ownerKey, salt),
        createdAt: Date.now(), lastActive: Date.now(), rings: [], pings: [], bearings: [], chat: [],
        users: new Map(), clients: new Set(),
      });
      save();
      send(ws, { t: 'created', code, ownerKey });
      return doJoin(ws, { ...m, code, ownerKey });
    }
    case 'join': return doJoin(ws, m);
  }

  if (!room) return err(ws, 'Nicht in einem Raum.');
  const u = c.user;
  room.lastActive = Date.now();

  switch (m.t) {
    case 'leave': return leave(ws, true);

    case 'pos': {
      const lat = num(m.lat, -90, 90), lng = num(m.lng, -180, 180);
      if (lat === null || lng === null) return;
      u.lat = lat; u.lng = lng; u.acc = num(m.acc, 0, 1e5); u.heading = num(m.heading, 0, 360); u.ts = Date.now();
      return bc(room, { t: 'user', user: pubUser(u) }, ws);
    }

    case 'ping:add': {
      const lat = num(m.lat, -90, 90), lng = num(m.lng, -180, 180);
      if (lat === null || lng === null) return;
      const p = { id: id(), kind: KINDS.includes(m.kind) ? m.kind : 'info', lat, lng, note: str(m.note, 200), alt: num(m.alt, 0, 10000),
        by: u.id, name: u.name, ts: Date.now() };
      room.pings.push(p);
      if (room.pings.length > 300) room.pings.shift();
      save();
      bc(room, { t: 'ping:add', ping: p });
      if (p.kind === 'drone') sysChat(room, `🛸 ${u.name} meldet eine Drohnensichtung${p.note ? ': ' + p.note : ''}`);
      return;
    }
    case 'ping:del': {
      const i = room.pings.findIndex(p => p.id === m.id);
      if (i < 0) return;
      if (room.pings[i].by !== u.id && !c.isOwner) return err(ws, 'Nur der Ersteller oder Raumbesitzer kann diesen Ping löschen.');
      room.pings.splice(i, 1); save();
      return bc(room, { t: 'ping:del', id: m.id });
    }
    case 'pings:clear': {
      if (!c.isOwner) return err(ws, 'Nur der Raumbesitzer kann alle Pings löschen.');
      room.pings = []; room.bearings = []; save();
      bc(room, { t: 'pings:cleared' });
      return sysChat(room, `${u.name} hat alle Pings und Peilungen gelöscht`);
    }

    case 'bearing:add': {
      const lat = num(m.lat, -90, 90), lng = num(m.lng, -180, 180), heading = num(m.heading, 0, 360);
      if (lat === null || lng === null || heading === null) return;
      const b = { id: id(), lat, lng, heading, elev: num(m.elev, -90, 90), note: str(m.note, 200), by: u.id, name: u.name, ts: Date.now() };
      room.bearings.push(b);
      if (room.bearings.length > 200) room.bearings.shift();
      save();
      bc(room, { t: 'bearing:add', bearing: b });
      return sysChat(room, `🧭 ${u.name} peilt ${Math.round(heading)}°${b.note ? ': ' + b.note : ''}`);
    }
    case 'bearing:del': {
      const i = room.bearings.findIndex(b => b.id === m.id);
      if (i < 0) return;
      if (room.bearings[i].by !== u.id && !c.isOwner) return err(ws, 'Nur der Ersteller oder Raumbesitzer kann diese Peilung löschen.');
      room.bearings.splice(i, 1); save();
      return bc(room, { t: 'bearing:del', id: m.id });
    }

    case 'chat': {
      const text = str(m.text, 500);
      if (!text) return;
      const msg = { id: id(), by: u.id, name: u.name, text, ts: Date.now() };
      room.chat.push(msg);
      if (room.chat.length > CHAT_MAX) room.chat.splice(0, room.chat.length - CHAT_MAX);
      save();
      return bc(room, { t: 'chat', msg });
    }

    case 'rings:set': {
      if (!c.isOwner) return err(ws, 'Nur der Raumbesitzer kann Ringe für alle festlegen.');
      const groups = cleanRings(m.groups);
      if (!groups) return;
      room.rings = groups; save();
      return bc(room, { t: 'rings', rings: groups });
    }
  }
}

/* ---------- Aufräumen ---------- */
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (!room.clients.size && now - room.lastActive > ROOM_IDLE_MS) { rooms.delete(room.code); save(); continue; }
    for (const p of room.pings.filter(p => now - p.ts > PING_TTL_MS)) {
      room.pings.splice(room.pings.indexOf(p), 1); bc(room, { t: 'ping:del', id: p.id }); save();
    }
    for (const b of room.bearings.filter(b => now - b.ts > BEARING_TTL_MS)) {
      room.bearings.splice(room.bearings.indexOf(b), 1); bc(room, { t: 'bearing:del', id: b.id }); save();
    }
    for (const u of room.users.values()) {
      if (!u.online && now - u.offlineAt > USER_GONE_MS) { room.users.delete(u.id); bc(room, { t: 'user:left', id: u.id }); }
    }
  }
}, 20e3);

/* ---------- HTTP + WebSocket ---------- */
load();
const app = express();
app.disable('x-powered-by');
app.get('/healthz', (req, res) => res.send('ok'));
app.use('/vendor/leaflet', express.static(path.join(path.dirname(require.resolve('leaflet/package.json')), 'dist'), { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, p) { if (/\.(html|js|css|webmanifest)$/.test(p)) res.setHeader('Cache-Control', 'no-cache'); },
}));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });
wss.on('connection', ws => {
  ws.ctx = { room: null, user: null, isOwner: false, attempts: 0 };
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', data => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (m && typeof m === 'object' && typeof m.t === 'string') {
      try { handle(ws, m); } catch (e) { console.error(e); }
    }
  });
  ws.on('close', () => leave(ws));
});
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
}, 25e3);

server.listen(PORT, () => console.log(`Drohnenlage läuft auf http://localhost:${PORT}`));
