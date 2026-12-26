// Misst Erkennungsgenauigkeit auf künstlichen Bildern: node tools/dart-test/accuracy.mjs [würfe]
import { camera, scene, rng, gauss } from './render.mjs';
import { detectBoard, findDarts, boardMask, project, CAL } from '../../public/dart/vision.js';
import { fieldAt, label, centerOf } from '../../public/dart/board.js';
const N = +process.argv[2] || 12, W = 1280, H = 720, v = process.argv.includes('-v');
const cams = {
  'schräg links': [[-420, -120, 760], [0, 0, 0], 1050], 'schräg rechts unten': [[450, -300, 720], [0, 0, 0], 1050],
  'von unten': [[60, -620, 700], [0, 0, 0], 1050], 'stark schräg': [[-650, 100, 520], [0, 0, 0], 950],
  'fast frontal': [[-130, -90, 1000], [0, 0, 0], 1100], 'weit weg': [[-700, -200, 1300], [30, 20, 0], 1150],
};
const only = process.argv[3];
let all = 0, good = 0;
for (const [name, [pos, look, f]] of Object.entries(cams)) {
  if (only && !only.startsWith('-') && !name.includes(only)) continue;
  const cam = camera(pos, look, f, W, H, .03), r = rng(name.length * 77), empty = scene(cam, [], { seed: 5 });
  let t = performance.now(); const b = detectBoard(empty); const ms = performance.now() - t;
  const ce = b ? Math.max(...CAL.map(p => { const a = project(cam.H, p.x, p.y), c = project(b.H, p.x, p.y); return Math.hypot(a.x - c.x, a.y - c.y); })) : -1;
  if (v) console.log('Eichversatz', CAL.map(p => { const a = project(cam.H, p.x, p.y), c = project(b.H, p.x, p.y); return (c.x - a.x).toFixed(1) + '/' + (c.y - a.y).toFixed(1); }).join('  '));
  const geo = { H: b.H, pp: { x: W / 2, y: H / 2 }, focal: W * .85 }, mask = boardMask(b.H, W, H);
  let sl = 0, sq = 0, sn = 0, ok = 0, n = 0, found = 0; const err = []; let tm = 0;
  for (let k = 0; k < N; k++) {
    const darts = []; let prev = empty;
    for (let q = 0; q < 3; q++) {
      const c = centerOf([20, 19, 18, 16, 25, 7, 3][r() * 7 | 0], 1 + (r() * 3 | 0));
      const d = { x: c.x + gauss(r) * 22, y: c.y + gauss(r) * 22, ax: gauss(r) * .08, ay: -.12 + gauss(r) * .1, spin: r() * 3, col: [[40, 90, 190], [220, 220, 225], [20, 20, 22], [200, 40, 40]][k % 4] };
      darts.push(d);
      const img = scene(cam, darts, { seed: k * 10 + q + 9, gain: 1 + gauss(r) * .02 });
      t = performance.now(); const res = findDarts(prev, img, geo, mask); tm += performance.now() - t;
      if (process.env.DUMP && res.darts[0] && label(res.darts[0]) !== label(fieldAt(d.x, d.y))) {
        const { writeFileSync } = await import('node:fs'); const p = project(cam.H, d.x, d.y);
        for (const [a, b] of [[p, 0], [res.darts[0].px, 1]]) for (let i = -6; i <= 6; i++) for (const [x, y] of [[a.x + i, a.y], [a.x, a.y + i]]) { const z = ((y | 0) * W + (x | 0)) * 4; img.data[z] = b * 255; img.data[z + 1] = 255 - b * 255; img.data[z + 2] = 255; }
        writeFileSync(process.env.DUMP + '/f' + k + q + '.ppm', Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), Buffer.from(img.data.filter((_, i) => i % 4 < 3))]));
      }
      prev = img; n++;
      const g = res.darts[0], want = label(fieldAt(d.x, d.y));
      if (g) { const w0 = project(cam.H, d.x, d.y), l = (g.px.x - w0.x) * g.dir.x + (g.px.y - w0.y) * g.dir.y, qq = -(g.px.x - w0.x) * g.dir.y + (g.px.y - w0.y) * g.dir.x; if (Math.abs(l) < 9) { sl += l; sq += qq; sn++; } found++; err.push(Math.hypot(g.x - d.x, g.y - d.y)); if (label(g) === want) ok++; }
      if (v && (!g || label(g) !== want)) console.log('   ', name, want, g ? label(g) + ' Fehler ' + err.at(-1).toFixed(1) + ' mm' : 'nicht gefunden', 'Fläche', res.area.toFixed(3), 'Zahl', res.darts.length);
    }
  }
  err.sort((a, b) => a - b); all += n; good += ok;
  console.log(name.padEnd(20), `Eichung ${ce.toFixed(1)} px (${b.score.toFixed(2)}, ${ms | 0} ms)`, `gefunden ${found}/${n}`, `richtig ${ok}/${n}`, `Median ${err[err.length >> 1]?.toFixed(1)} mm, 90 % < ${err[err.length * .9 | 0]?.toFixed(1)} mm`, `${tm / n | 0} ms`, 'längs', (sl / sn).toFixed(2), 'quer', (sq / sn).toFixed(2));
}
console.log(`Gesamt: ${(good / all * 100).toFixed(1)} % richtig`);
