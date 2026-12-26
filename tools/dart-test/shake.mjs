// Genauigkeit der Bildstabilisierung: node tools/dart-test/shake.mjs
import { camera, scene, rng, gauss } from './render.mjs'; import { rescale, project, invert } from '../../public/dart/vision.js'; import { Tracker, steady } from '../../public/dart/track.js';
const W = 800, H = 600, base = [-250, -150, 900], c0 = camera(base, [0, 0, 0], 1000, W, H, .02), r = rng(5);
const sm = (i, k) => { const w = i.width / k, h = i.height / k, d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) s += i.data[((y * k + v) * i.width + x * k + u) * 4 + c]; d[(y * w + x) * 4 + c] = s / k / k; } return { data: d, width: w, height: h }; };
const A = scene(c0, []), Hi = invert(c0.H), darts = [{ x: 0, y: 103, ay: -.1 }, { x: 30, y: 60, ax: .1 }, { x: -40, y: -50 }], t = new Tracker(A, (u, v) => { const p = project(Hi, u * W, v * W); return Math.hypot(p.x, p.y) < 225; });
for (const [name, j, o] of [['ruhig', 0, {}], ['zittern', 6, {}], ['verrutscht', 25, {}], ['stark', 60, {}], ['mit Hand', 12, { hand: [40, 80] }], ['Licht 1,25', 10, { gain: 1.25 }]]) {
  let e0 = [], ms = 0; for (let k = 0; k < 4; k++) { const c = camera(base.map(v => v + gauss(r) * j * .4), [gauss(r) * j * .6, gauss(r) * j * .6, 0], 1000 * (1 + gauss(r) * j * .0008), W, H, .02 + gauss(r) * j * .0006), I = scene(c, darts, { seed: k + 3, ...o }), s = sm(I, 2);
    const t0 = performance.now(), ok = t.track(s); ms += performance.now() - t0; const M = t.refine(I);
    const err = m => Math.max(...[[0, 170], [170, 0], [0, -170], [-170, 0], [0, 0]].map(([x, y]) => { const a = project(c0.H, x, y), b = project(m, (a.x + .5) / W, (a.y + .5) / W), g = project(c.H, x, y); return Math.hypot(b.x * W - .5 - g.x, b.y * W - .5 - g.y); }));
    e0.push(`${ok ? '' : '!'}${err(t.M).toFixed(2)}/${err(M).toFixed(2)} (${t.quality.toFixed(2)})`); }
  console.log(name.padEnd(12), 'Fehler px grob/fein:', e0.join('  '), (ms / 4 | 0) + ' ms');
}
