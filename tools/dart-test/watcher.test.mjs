// Ablauf einer Aufnahme: Hand im Bild, drei Pfeile, herausziehen, Lichtwechsel.
import test from 'node:test'; import assert from 'node:assert/strict';
import { camera, scene } from './render.mjs';
import { Watcher, rescale, measureBoard } from '../../public/dart/vision.js';
import { centerOf, label, fieldAt } from '../../public/dart/board.js';
const W = 960, H = 540;
const scaled = (img, size) => { // Flächenmittel wie drawImage
  const s = Math.min(1, size / Math.max(img.width, img.height)), w = Math.round(img.width * s), h = Math.round(img.height * s), d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = [0, 0, 0], n = 0; for (let v = Math.floor(y / s); v < Math.min(img.height, Math.max(Math.floor(y / s) + 1, Math.floor((y + 1) / s))); v++) for (let u = Math.floor(x / s); u < Math.min(img.width, Math.max(Math.floor(x / s) + 1, Math.floor((x + 1) / s))); u++) { const i = (v * img.width + u) * 4; a[0] += img.data[i]; a[1] += img.data[i + 1]; a[2] += img.data[i + 2]; n++; } const o = (y * w + x) * 4; d[o] = a[0] / n; d[o + 1] = a[1] / n; d[o + 2] = a[2] / n; d[o + 3] = 255; }
  return { data: d, width: w, height: h };
};
for (const [name, pos] of [['links', [-430, -160, 760]], ['unten', [80, -560, 700]]]) test('Aufnahme, Kamera ' + name, () => {
  const cam = camera(pos, [0, 0, 0], 800, W, H, .02), log = []; let cur, t = 0;
  const w = new Watcher({ grab: s => scaled(cur, s), geoFor: i => ({ H: rescale(cam.H, i.width / W, 0, 0), pp: { x: i.width / 2, y: i.height / 2 }, focal: i.width * .85 }), on: (e, d) => log.push(d ? label(d) : e) });
  const show = (img, ms = 900) => { cur = img; for (let k = 0; k < ms / 110; k++) w.tick(t += 110); };
  const D = [[20, 3], [5, 1], [19, 2]].map(([n, m], i) => ({ ...centerOf(n, m), ay: -.1, ax: .04 * i, spin: i }));
  show(scene(cam, [])); show(scene(cam, [], { hand: [0, 50], seed: 3 })); show(scene(cam, [], { seed: 4 }));
  D.forEach((_, i) => show(scene(cam, D.slice(0, i + 1), { seed: 9 + i })));
  assert.deepEqual(log.filter(e => /\d/.test(e)), D.map(d => label(fieldAt(d.x, d.y)))); assert.ok(!log.includes('cleared'));
  show(scene(cam, D, { hand: [20, 60], seed: 15 })); show(scene(cam, D.slice(0, 1), { hand: [120, 0], seed: 16 })); show(scene(cam, D.slice(0, 1), { seed: 17 })); show(scene(cam, [], { seed: 18, gain: 1.03 }));
  console.log(name, log.join(' '), 'Rest', w.count);
  assert.equal(log.filter(e => e === 'cleared').length, 1); assert.equal(log.filter(e => /\d/.test(e)).length, 3);
});

test('Kamera wackelt und verrutscht: keine erfundenen Pfeile', () => {
  const cams = [...Array(8)].map((_, i) => camera([-430 + i * 6, -160 + (i % 3) * 5, 760], [(i % 2) * 3 + i * 2, (i % 3) * 2, 0], 800 * (1 + (i % 2) * .002), W, H, .02 + (i % 3) * .001)), log = []; let cur, t = 0;
  const w = new Watcher({ grab: s => scaled(cur, s), geoFor: i => ({ H: rescale(cams[0].H, i.width / W, 0, 0), pp: { x: i.width / 2, y: i.height / 2 }, focal: i.width * .85 }), on: (e, d) => log.push(d ? label(d) : e) });
  const D = [[20, 3], [19, 1]].map(([n, m], i) => ({ ...centerOf(n, m), ay: -.1, spin: i })), show = (list, at) => { const f = at.map(c => scene(cams[c], list, { seed: c + 40 })); for (let k = 0; k < 14; k++) { cur = f[k < 6 ? k % f.length : f.length - 1]; w.tick(t += 110); } };
  show([], [0, 1, 2]); show([], [3, 2, 3]); show(D.slice(0, 1), [3, 4, 5]); show(D, [5, 4, 6]); show(D, [7, 6, 7]);
  assert.deepEqual(log.filter(e => /\d/.test(e)), ['T20', '19']); assert.ok(!log.includes('cleared'));
  show([], [6, 7, 6]); assert.ok(log.includes('cleared'));
});

test('Breite Ringe werden ausgemessen, Pfeil neben der Scheibe zählt als daneben', () => {
  const cam = camera([-430, -160, 760], [0, 0, 0], 800, W, H, .02), wide = 1.7, empty = scene(cam, [], { wide }), map = measureBoard(empty, cam.H), log = []; let cur, t = 0;
  const q = map.to(0, 98.6), bed = map.to(0, 96); assert.equal(label(fieldAt(q.x, q.y)), 'T20'); assert.equal(label(fieldAt(bed.x, bed.y)), '20');
  const b = map.from(q.x, q.y); assert.ok(Math.hypot(b.x, b.y - 98.6) < .3);
  const w = new Watcher({ grab: s => scaled(cur, s), geoFor: i => ({ map, H: rescale(cam.H, i.width / W, 0, 0), pp: { x: i.width / 2, y: i.height / 2 }, focal: i.width * .85 }), on: (e, d) => log.push(d ? label(d) : e) });
  const D = [{ x: 0, y: 99.4, ay: -.1, spin: .5 }, { x: -120, y: 200, ay: -.1, spin: 1 }], show = img => { cur = img; for (let k = 0; k < 10; k++) w.tick(t += 110); };
  show(empty); show(scene(cam, D.slice(0, 1), { wide, seed: 3 })); show(scene(cam, D, { wide, seed: 4 }));
  console.log(log.join(' ')); assert.deepEqual(log.filter(e => /\d/.test(e)), ['T20', '0']);
});
