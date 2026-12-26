// Konto anlegen, auf einem zweiten Gerät anmelden, beide Stände zusammenführen (nachgebaute Artefakt-Datenbank).
import test from 'node:test'; import assert from 'node:assert/strict';
const DB = new Map(), devices = {}; let dev = 'a';
const snap = k => { const d = structuredClone(DB.get(k)); return { exists: DB.has(k), data: () => d, metadata: { fromCache: false } }; };
globalThis.self = globalThis;
globalThis.localStorage = { getItem: k => devices[dev]?.[k] ?? null, setItem: (k, v) => { (devices[dev] ||= {})[k] = v; }, removeItem: k => { delete devices[dev]?.[k]; } };
globalThis.claude = { use: async n => n === 'user' ? { id: async () => 'u1' } : { doc: k => { assert.equal(k.split('/').length % 2, 0); return { get: async () => snap(k), set: async d => { assert.ok(JSON.stringify(d).length < 256 * 1024); DB.set(k, structuredClone(d)); }, delete: async () => { DB.delete(k); } }; } } };
const wait = () => new Promise(r => setTimeout(r, 300));
test('Zwei Geräte', async () => {
  const A = await import('../../public/dart/store.js?a'), B = await import('../../public/dart/store.js?b');
  await A.register('Robin', 'geheim1'); await wait();
  const noise = () => Array.from({ length: 60000 }, () => Math.random());
  A.session.data.games.push({ id: 'g1', t: 1, events: noise() }); await A.save(); await wait(); await A.sync(); await wait(); assert.equal(A.cloud.state, 'ok', String(A.cloud.error?.stack)); assert.ok(DB.size > 3, 'mehrere Teile');
  assert.ok(!JSON.stringify([...DB]).includes('Robin'));
  dev = 'b'; await assert.rejects(B.login('Robin', 'falsch'), /Kennwort/); await assert.rejects(B.register('robin', 'anderes'), /gibt es schon/);
  await B.login('robin', 'geheim1'); assert.equal(B.session.data.games.length, 1); await wait();
  B.session.data.games.push({ id: 'g2', t: 2, events: [] }); await B.save(); await wait();
  dev = 'a'; A.session.data.games.push({ id: 'g3', t: 3, events: [] }); await A.save(); await wait(); await A.sync(); await wait();
  assert.deepEqual(A.session.data.games.map(g => g.id), ['g1', 'g2', 'g3']);
  const txt = await A.exportText(); dev = 'c'; await B.importText(txt, 'geheim1'); assert.equal(B.session.data.games.length, 3); await wait();
  dev = 'a'; await A.removeAccount(); assert.equal(DB.size, 0);
});
