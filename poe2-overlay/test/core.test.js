'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const Profile = require('../src/core/profile');
const Planner = require('../src/core/planner');
const Items = require('../src/core/items');
const { Prices } = require('../src/core/prices');
const { LootIndex, analyse } = require('../src/core/loot');
const { Ocr } = require('../src/core/ocr');
const { LogWatcher, parseLine, reconstruct } = require('../src/core/logwatch');
const { tree } = require('../src/core/data');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-test-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const WISH = 'Shadow, bildschirmweite AoEs mit schnellen Impacts und vielleicht Teleports';
const shadow = Profile.chat(null, WISH).profile;

test('Freitext wird als Build verstanden', () => {
  assert.equal(shadow.cls, 'Shadow');
  assert.ok(shadow.aoe > 0.7 && shadow.mobility > 0.7);
  assert.ok(Profile.nextQuestion(shadow));
  assert.ok(Profile.chat(shadow, 'lieber sehr tanky').profile.tank > 0.7);
  assert.ok(Profile.chat(shadow, 'glass cannon').profile.tank < 0.3);
});

test('Skilltree-Plan ist zusammenhängend und ohne Dopplungen', () => {
  const r = Planner.plan(shadow, [], 123);
  assert.equal(r.order.length, 123);
  assert.equal(new Set(r.order).size, 123);
  const have = new Set([r.start]);
  const linked = (a) => [...have].some((b) => tree.nodes[a].c.includes(b) || tree.nodes[b].c.includes(a));
  for (const id of r.order) { assert.ok(linked(id), `Knoten ${id} hängt in der Luft`); have.add(id); }
});

test('Plan baut auf gesetzten Punkten auf', () => {
  const first = Planner.plan(shadow, [], 20).order;
  const rest = Planner.plan(shadow, first, 10).order;
  assert.ok(rest.every((id) => !first.includes(id)));
});

const BOOTS = 'Item Class: Boots\nRarity: Rare\nDoom Track\nVelour Shoes\n--------\nItem Level: 82\n--------\n35% increased Movement Speed\n+145 to maximum Life\n+42% to Fire Resistance\n+40% to Chaos Resistance';
test('Ausrüstung: gut und schlecht, englisch und deutsch', () => {
  const none = () => null;
  const good = Items.evaluate(Items.parseItem(BOOTS), shadow, none);
  const bad = Items.evaluate(Items.parseItem('Gegenstandsklasse: Stiefel\nSeltenheit: Selten\nTest\nVeloursschuhe\n--------\nGegenstandsstufe: 82\n--------\n+5 zu Intelligenz\n+6% zu Feuerwiderstand'), shadow, none);
  assert.equal(good.slot, 'Stiefel'); assert.equal(bad.slot, 'Stiefel');
  assert.ok(good.score > 70 && bad.score < 30, `${good.score} / ${bad.score}`);
  assert.ok(bad.wanted.length > 0);
  assert.equal(Items.gearSummary({ Stiefel: BOOTS }, shadow, none).res.fire, 42);
  assert.equal(Items.parseItem('Hallo Welt'), null);
});

const API = { Leagues: [{ Value: 'HC Test', IsCurrent: true }, { Value: 'Test', IsCurrent: true }], Items: [
  { Text: 'Divine Orb', CurrentPrice: 300, CategoryApiId: 'currency' }, { Text: 'Chaos Orb', CurrentPrice: 12, CategoryApiId: 'currency' },
  { Text: 'Exalted Orb', CurrentPrice: 1, CategoryApiId: 'currency' }, { Text: 'Scroll of Wisdom', CurrentPrice: 0.01, CategoryApiId: 'currency' }, { Text: 'Orb of Augmentation', CurrentPrice: 0.02, CategoryApiId: 'currency' },
  { Name: 'Headhunter', Type: 'Heavy Belt', CurrentPrice: 90000, CategoryApiId: 'accessory' }] };
async function mkPrices(file = 'prices.json') {
  const p = new Prices(path.join(dir, file), async (u) => ({ ok: true, json: async () => (u.endsWith('/Items') ? API.Items : API.Leagues) }));
  await p.refresh('', true); return p;
}
test('Preise: laden, zwischenspeichern, Ausfall überstehen', async () => {
  const p = await mkPrices();
  assert.equal(p.league, 'Test');
  assert.equal(p.get('Göttliche Sphäre').ex, 300);
  assert.equal(p.format(600), '2,0 Divine');
  const off = new Prices(path.join(dir, 'prices.json'), async () => { throw new Error('offline'); });
  assert.equal(await off.refresh('', true), false);
  assert.equal(off.get('Divine Orb').ex, 300); assert.equal(off.error, 'offline');
});

test('Loot: Bildschirminhalt lesen und bewerten', async () => {
  // Nachgestellte Beschriftungen auf unruhigem Grund, kein echter Screenshot
  const W = 1920, H = 1080, img = Buffer.alloc(W * H * 4, 255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, n = (Math.sin(x / 9) + Math.sin(y / 7 + x / 23)) * 40 + 90; img[i] = n; img[i + 1] = n * 0.8; img[i + 2] = n * 0.6; }
  const F = path.join(__dirname, 'fixtures'), labels = JSON.parse(fs.readFileSync(path.join(F, 'labels.json'))), raw = zlib.gunzipSync(fs.readFileSync(path.join(F, 'labels.bgra.gz')));
  let o = 0;
  for (const l of labels) for (let y = 0; y < l.h; y++) { raw.copy(img, ((l.y + y) * W + l.x) * 4, o, o + l.w * 4); o += l.w * 4; }
  const prices = await mkPrices('p2.json'), ocr = new Ocr();
  const hits = analyse(await ocr.read(img, W, H), new LootIndex(prices.names()), { profile: shadow, prices, minEx: 5 });
  await ocr.stop();
  const at = (t) => { const l = labels.find((x) => x.t === t); return hits.find((h) => Math.abs(h.box.y - l.y) < 20 && Math.abs(h.box.x - l.x) < 20); };
  for (const l of labels) assert.ok(at(l.t), `nicht erkannt: ${l.t}`);
  assert.equal(at('Divine Orb').level, 'value'); assert.equal(at('Göttliche Sphäre').level, 'value');
  assert.equal(at('Heavy Belt').level, 'maybe'); assert.equal(at('Imperial Robe').level, 'good');
  assert.equal(at('Scroll of Wisdom').level, 'junk'); assert.equal(at('Full Plate').level, 'junk');
});

const node = Object.entries(tree.nodes).find(([id]) => Planner.byStringId && [...Planner.byStringId.values()].includes(+id));
const sid = [...Planner.byStringId].find(([, id]) => id === +node[0])[0];
test('Logdatei: Zeilen, geteilte Umlaute, Nachbau', async () => {
  assert.deepEqual(parseLine('x : Jürgen (Shadow) is now level 12'), { type: 'level', char: 'Jürgen', cls: 'Shadow', level: 12 });
  const f = path.join(dir, 'Client.txt'); fs.writeFileSync(f, 'alt\n');
  const w = new LogWatcher(), got = []; w.on('event', (e) => got.push(e)); assert.ok(w.start(f)); clearInterval(w.timer);
  const line = Buffer.from('x : Jürgen (Shadow) is now level 2\r\n'), cut = line.indexOf(0xc3) + 1;
  fs.appendFileSync(f, line.subarray(0, cut)); w.poll(); assert.equal(got.length, 0);
  fs.appendFileSync(f, line.subarray(cut)); w.poll(); assert.equal(got[0].char, 'Jürgen');
  fs.appendFileSync(f, `x Successfully allocated passive skill id: ${sid}, name: Test\n`); w.poll(); w.stop();
  assert.equal(got[1].id, +node[0]);
  assert.deepEqual(reconstruct(f), { char: 'Jürgen', level: 2, allocated: [+node[0]] });
});
