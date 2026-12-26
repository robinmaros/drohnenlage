// Konten und Speicherung. Die Daten eines Kontos werden mit einem aus Name + Kennwort abgeleiteten Schlüssel
// verschlüsselt (AES-256-GCM) auf dem Gerät abgelegt. Läuft die App als Claude-Artefakt, kommt eine Kopie in dessen Datenbank.
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(v => v.toString(16).padStart(2, '0')).join('');
const b64 = b => { let s = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const ls = {
  get(k, d = null) { try { const v = localStorage.getItem('dart.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('dart.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('dart.' + k); } catch { /* gesperrt */ } },
};
export const norm = n => n.trim().toLowerCase().normalize('NFC');
export const blank = name => ({ v: 1, name, players: [{ id: 'me', name }], games: [], gone: [], plan: null, set: { voice: true, vibrate: true }, setT: 0 });

async function derive(name, pw) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('darts-konto|' + norm(name)), iterations: 310000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { key, id: hex(await crypto.subtle.digest('SHA-256', enc.encode('darts-name|' + norm(name)))).slice(0, 40) };
}
async function pipe(bytes, S) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(S)).arrayBuffer()); }
async function seal(key, obj) {
  let b = enc.encode(JSON.stringify(obj)), z = 0;
  if (self.CompressionStream) { b = await pipe(b, new CompressionStream('gzip')); z = 1; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { z, iv: b64(iv), d: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, b)) };
}
async function open(key, r) {
  let b = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(r.iv) }, key, un64(r.d)));
  if (r.z) b = await pipe(b, new DecompressionStream('gzip'));
  return JSON.parse(dec.decode(b));
}
/** Vereinigt zwei Stände desselben Kontos (Spiele nach id, Rest nach Zeitstempel). */
export function merge(a, b) {
  const gone = [...new Set([...a.gone, ...b.gone])], G = new Map([...b.games, ...a.games].map(g => [g.id, g])), P = new Map([...b.players, ...a.players].map(p => [p.id, p]));
  gone.forEach(i => { G.delete(i); P.delete(i); });
  const n = (b.setT || 0) > (a.setT || 0) ? b : a;
  return { ...a, games: [...G.values()].sort((x, y) => x.t - y.t), players: [...P.values()].sort((x, y) => (y.id === 'me') - (x.id === 'me')), gone, set: n.set, setT: n.setT, plan: (b.plan?.u || b.plan?.t || 0) > (a.plan?.u || a.plan?.t || 0) ? b.plan : a.plan };
}

// ---------- Angemeldet bleiben: nicht auslesbarer Schlüssel in IndexedDB ----------
const idb = (mode, f) => new Promise((ok, no) => {
  const r = indexedDB.open('dart', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onerror = () => no(r.error);
  r.onsuccess = () => { const t = r.result.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => { r.result.close(); ok(q.result); }; t.onerror = () => no(t.error); };
});
const remember = v => idb('readwrite', s => v ? s.put(v, 'session') : s.delete('session')).catch(() => {});

// ---------- Kopie in der Artefakt-Datenbank ----------
const CHUNK = 200000;
let remote = null;
export const cloud = { state: 'none' }; // none | ok | error
const ready = (async () => {
  if (!self.claude?.use) return null;
  const [db, user] = await Promise.all([self.claude.use('db'), self.claude.use('user')]);
  const uid = db && user && await user.id(); if (!uid) return null;
  const doc = k => db.doc(`data/users/${uid}/${k}`);
  remote = {
    async get(id) {
      const h = await doc('acc-' + id).get(); if (!h.exists) { if (h.metadata?.fromCache) throw new Error('offline'); return null; }
      const m = h.data(); let d = '';
      for (let i = 0; i < m.n; i++) { const c = await doc(`acc-${id}-${m.rev}-${i}`).get(); if (!c.exists) throw new Error('unvollständig'); d += c.data().d; }
      return { z: m.z, iv: m.iv, d, rev: m.rev };
    },
    async put(id, r) {
      const old = await doc('acc-' + id).get(), rev = Date.now().toString(36) + Math.random().toString(36).slice(2, 7), n = Math.ceil(r.d.length / CHUNK);
      for (let i = 0; i < n; i++) await doc(`acc-${id}-${rev}-${i}`).set({ d: r.d.slice(i * CHUNK, (i + 1) * CHUNK) });
      await doc('acc-' + id).set({ z: r.z, iv: r.iv, n, rev });
      if (old.exists) { const o = old.data(); for (let i = 0; i < o.n; i++) await doc(`acc-${id}-${o.rev}-${i}`).delete(); }
      return rev;
    },
    async del(id) { const h = await doc('acc-' + id).get(); if (!h.exists) return; const o = h.data(); for (let i = 0; i < o.n; i++) await doc(`acc-${id}-${o.rev}-${i}`).delete(); await doc('acc-' + id).delete(); },
  };
  return remote;
})().catch(() => null);
const cloudSoon = ms => Promise.race([ready, new Promise(r => setTimeout(r, ms, null))]);

// ---------- Sitzung ----------
export const session = { user: null, data: null, guest: false, key: null, id: null, onsync() {} };
const begin = (user, data, key, id) => Object.assign(session, { user, data, key, id, guest: !key });

export async function register(name, pw) {
  const { key, id } = await derive(name, pw);
  if (ls.get('acc.' + id)) throw new Error('Diesen Benutzernamen gibt es auf diesem Gerät schon. Melde dich an oder wähle einen anderen.');
  const r = await cloudSoon(8000);
  if (r && await r.get(id).catch(() => null)) throw new Error('Diesen Benutzernamen gibt es schon. Melde dich an oder wähle einen anderen.');
  let data = blank(name.trim());
  const g = ls.get('guest');
  if (g?.games?.length) { data = merge(data, g); data.players[0] = { id: 'me', name: name.trim() }; }
  begin(name.trim(), data, key, id);
  if (!await save()) { session.user = null; throw new Error('Der Browser lässt kein Speichern zu (privater Modus?).'); }
  ls.del('guest'); await remember({ user: name.trim(), key, id });
}
export async function login(name, pw) {
  const { key, id } = await derive(name, pw), local = ls.get('acc.' + id);
  let far = null;
  if (!local) { const r = await cloudSoon(8000); far = r && await r.get(id); if (!far) throw new Error('Diesen Benutzernamen kenne ich hier nicht. Leg ein Konto an oder spiel eine Sicherung ein.'); }
  let data; try { data = await open(key, local || far); } catch { throw new Error('Das Kennwort stimmt nicht.'); }
  begin(data.name, data, key, id); if (far) ls.set('acc.' + id, far);
  await remember({ user: data.name, key, id }); sync();
}
export function guest() { begin('Gast', ls.get('guest') || blank('Ich'), null, null); ls.set('asGuest', 1); }
export async function resume() {
  try { const s = await idb('readonly', o => o.get('session')); const r = s && ls.get('acc.' + s.id); if (r) { begin(s.user, await open(s.key, r), s.key, s.id); sync(); return true; } } catch { /* neu anmelden */ }
  if (ls.get('asGuest')) { guest(); return true; }
  return false;
}
export async function logout() { await saving; await remember(null); ls.del('asGuest'); ls.del('active'); Object.assign(session, { user: null, data: null, key: null, id: null }); }
let saving = Promise.resolve();
export function save(push = true) {
  const { key, id, data, guest: g } = session;
  const job = saving.then(async () => {
    const ok = g ? ls.set('guest', data) : ls.set('acc.' + id, await seal(key, data));
    if (ok && push && !g) sync();
    return ok;
  });
  saving = job.catch(() => false); return saving;
}
let syncing = false, again = false;
/** Holt den Stand aus der Datenbank, führt zusammen und schreibt zurück. */
export async function sync() {
  if (syncing) { again = true; return; }
  syncing = true; // vor dem ersten await, sonst laufen zwei Abgleiche gleichzeitig
  const r = await ready; if (!r || !session.key) { syncing = false; return; }
  const { key, id } = session;
  try {
    const far = await r.get(id);
    if (session.id !== id) return;
    if (far) { const m = merge(session.data, await open(key, far)); if (m.games.length !== session.data.games.length || m.plan !== session.data.plan) { Object.assign(session.data, m); await save(false); } }
    await r.put(id, await seal(key, session.data)); cloud.state = 'ok';
  } catch (e) { cloud.state = 'error'; cloud.error = e; } finally { syncing = false; session.onsync(); if (again) { again = false; sync(); } }
}
export async function removeAccount() {
  const { id, guest: g } = session;
  if (g) ls.del('guest'); else { const r = await cloudSoon(3000); if (r) await r.del(id); ls.del('acc.' + id); }
  await logout();
}
/** Sicherung als Text: verschlüsselt mit dem Kontokennwort, damit sie überall liegen darf. */
export async function exportText() { await saving; return JSON.stringify({ darts: 1, name: session.user, id: session.id, blob: session.guest ? null : await seal(session.key, session.data), plain: session.guest ? session.data : undefined }); }
export async function importText(t, pw) {
  let o; try { o = JSON.parse(t); } catch { throw new Error('Das ist keine Sicherung dieser App.'); }
  if (o.darts !== 1) throw new Error('Das ist keine Sicherung dieser App.');
  if (o.plain) { if (!session.data) throw new Error('Melde dich zuerst an.'); Object.assign(session.data, merge(session.data, o.plain)); await save(); return; }
  const { key, id } = await derive(o.name, pw);
  let data; try { data = await open(key, o.blob); } catch { throw new Error('Das Kennwort passt nicht zu dieser Sicherung.'); }
  const l = ls.get('acc.' + id); if (l) try { data = merge(data, await open(key, l)); } catch { /* anderes Kennwort: Sicherung gilt */ }
  begin(data.name, data, key, id); await save(); await remember({ user: data.name, key, id });
}
