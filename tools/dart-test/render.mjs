// Künstliche Kamerabilder: Scheibe + 3D-Pfeile + Schatten + Rauschen, mit bekannter Wahrheit.
import { fieldAt, ORDER, R } from '../../public/dart/board.js';
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const sub = (a, b) => a.map((v, i) => v - b[i]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a); return a.map(v => v / l); }, dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
/** Kamera an pos (mm, z = Abstand vor der Wand), Blick auf look. */
export function camera(pos, look, f, W, H, roll = 0) {
  const z = norm(sub(look, pos)); let x = norm(cross(z, [0, 1, 0])), y = cross(z, x);
  const c = Math.cos(roll), s = Math.sin(roll); [x, y] = [x.map((v, i) => v * c + y[i] * s), y.map((v, i) => v * c - x[i] * s)];
  const P = p => { const d = sub(p, pos), Z = dot(d, z); return { x: W / 2 + f * dot(d, x) / Z, y: H / 2 + f * dot(d, y) / Z, s: f / Z }; };
  const row = (a, o) => [f * a[0] + o * z[0], f * a[1] + o * z[1], -(f * dot(pos, a) + o * dot(pos, z))];
  const M = [...row(x, W / 2), ...row(y, H / 2), z[0], z[1], -dot(pos, z)];
  return { P, H: M.map(v => v / M[8]), W, h: H };
}
/** Scheibe mit breiteren Ringen als die Norm: wide mm nach innen. Liefert die Lage auf der Normscheibe. */
export function norm8(x, y, wide = 0) { const r = Math.hypot(x, y); if (!wide || r < 16) return { x, y }; const A = [15.9, 99 - wide, 107, 162 - wide, 170, 400], B = [15.9, 99, 107, 162, 170, 400]; let i = 1; while (r > A[i]) i++; const k = (B[i - 1] + (r - A[i - 1]) * (B[i] - B[i - 1]) / (A[i] - A[i - 1])) / r; return { x: x * k, y: y * k }; }
function color(x, y) {
  const r = Math.hypot(x, y), f = fieldAt(x, y);
  if (r > 226) return [96, 88, 80];
  const a = (Math.atan2(x, y) * 180 / Math.PI + 369) % 18;
  for (const q of [R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut]) if (Math.abs(r - q) < .7) return [150, 148, 142];
  if (r > R.outerBull && r < R.doubleOut && r * Math.sin(Math.min(a, 18 - a) * Math.PI / 180) < .6) return [150, 148, 142];
  if (r > R.doubleOut) return r > 186 && r < 206 && (Math.abs(a - 9) < 2.4) ? [190, 188, 180] : [24, 23, 24];
  if (f.n === 25) return f.m === 2 ? [178, 38, 34] : [22, 110, 62];
  const dark = ORDER.indexOf(f.n) % 2 === 0;
  if (f.m > 1) return dark ? [180, 36, 32] : [20, 112, 62];
  return dark ? [32, 30, 30] : [214, 198, 160];
}
export function scene(cam, darts, o = {}) {
  const { W, h } = cam, F = new Float32Array(W * h * 3), H = cam.H, r = rng(o.seed || 1);
  const [a, b, c, d, e, f, g, i, j] = H, A = e * j - f * i, B = f * g - d * j, C = d * i - e * g;
  const I = [A, c * i - b * j, b * f - c * e, B, a * j - c * g, c * d - a * f, C, b * g - a * i, a * e - b * d];
  const known = cam.board && cam.board.wide === o.wide && cam.board.F; if (known) F.set(known); else for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
    let R0 = 0, G0 = 0, B0 = 0;
    for (const [u, v] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {
      const X = x + u - .5, Y = y + v - .5, w = I[6] * X + I[7] * Y + I[8];
      const n8 = norm8((I[0] * X + I[1] * Y + I[2]) / w, (I[3] * X + I[4] * Y + I[5]) / w, o.wide), q = color(n8.x, n8.y); R0 += q[0]; G0 += q[1]; B0 += q[2];
    }
    const k = (y * W + x) * 3; F[k] = R0 / 4; F[k + 1] = G0 / 4; F[k + 2] = B0 / 4;
  }
  if (!known) cam.board = { wide: o.wide, F: F.slice() }; // die leere Scheibe nur einmal rechnen
  const disc = (p, rad, col, shade) => {
    const rr = Math.max(.6, rad);
    for (let y = Math.max(0, Math.floor(p.y - rr - 1)); y <= Math.min(h - 1, p.y + rr + 1); y++) for (let x = Math.max(0, Math.floor(p.x - rr - 1)); x <= Math.min(W - 1, p.x + rr + 1); x++) {
      const al = Math.min(1, Math.max(0, rr + .5 - Math.hypot(x - p.x, y - p.y))) * Math.min(1, rad / .5), k = (y * W + x) * 3; if (!al) continue;
      if (shade) shade[y * W + x] = Math.max(shade[y * W + x], al); else for (let q = 0; q < 3; q++) F[k + q] = F[k + q] * (1 - al) + col[q] * al;
    }
  };
  const parts = d => {
    const D = norm([d.ax || 0, d.ay || 0, 1]), at = t => [d.x + D[0] * t, d.y + D[1] * t, D[2] * t], out = [];
    const u = norm(cross(D, [Math.cos(d.spin || .6), Math.sin(d.spin || .6), 0])), v = cross(D, u);
    for (let t = 115; t < 152; t += .8) for (let s = -17; s <= 17; s += .8) for (const ax of [u, v]) {
      if (Math.abs(s) > 17 * Math.min(1, (t - 113) / 12)) continue;
      const p = at(t); out.push([p.map((q, k) => q + ax[k] * s), .7, d.col || [40, 90, 190]]);
    }
    for (let t = 120; t > 72; t -= .7) out.push([at(t), 2.4, d.shaft || [30, 30, 34]]);
    for (let t = 72; t > 24; t -= .7) out.push([at(t), 3.3, (t / 3 | 0) % 2 ? [150, 150, 158] : [96, 96, 104]]);
    for (let t = 24; t >= 0; t -= .4) out.push([at(t), 1.1, [172, 172, 178]]);
    return out;
  };
  if (o.shadow !== 0) {
    const S = new Float32Array(W * h), L = o.light || [.35, -.5];
    for (const d of darts) for (const [p, rad] of parts(d)) disc((q => q)(cam.P([p[0] + L[0] * p[2], p[1] + L[1] * p[2], 0])), rad * cam.P(p).s, null, S);
    for (let k = 0; k < W * h; k++) if (S[k]) for (let q = 0; q < 3; q++) F[k * 3 + q] *= 1 - S[k] * (o.shadow ?? .4);
  }
  for (const d of darts) for (const [p, rad, col] of parts(d)) { const q = cam.P(p); disc(q, rad * q.s, col); }
  if (o.hand) disc(cam.P([o.hand[0], o.hand[1], 120]), 90 * cam.P([0, 0, 120]).s, [196, 150, 122]);
  const data = new Uint8ClampedArray(W * h * 4), gain = o.gain || 1, n = o.noise ?? 3;
  for (let k = 0; k < W * h; k++) { const v = .75 + .25 * (1 - (k / W | 0) / h); for (let q = 0; q < 3; q++) data[k * 4 + q] = F[k * 3 + q] * gain * v + (n ? gauss(r) * n : 0); data[k * 4 + 3] = 255; }
  return { data, width: W, height: h };
}
