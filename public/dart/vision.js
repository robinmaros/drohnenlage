// Bildverarbeitung: Scheibe finden (Homographie) und neue Pfeile per Differenzbild erkennen.
// Reines JavaScript ohne Bibliotheken; ein "Bild" ist {data: RGBA, width, height}.
import { ORDER, R, fieldAt, wireDistance } from './board.js';
import { Tracker, steady } from './track.js';

// ---------- Homographie ----------
export function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}
/** H aus vier Punktpaaren: src (mm) -> dst (Pixel). */
export function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solve(A, b);
  return h && [...h, 1];
}
export const project = (H, x, y) => {
  const w = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w };
};
export function invert(H) {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D);
}
/** H für ein skaliertes/verschobenes Bild: x' = (x - ox) * s */
export const rescale = (H, s, ox = 0, oy = 0) => [
  s * (H[0] - ox * H[6]), s * (H[1] - ox * H[7]), s * (H[2] - ox * H[8]),
  s * (H[3] - oy * H[6]), s * (H[4] - oy * H[7]), s * (H[5] - oy * H[8]), H[6], H[7], H[8]];

/** Die vier Eichpunkte: Außenkante des Doppelrings an den Drähten 5|20, 6|10, 17|3 und 8|11 (oben, rechts, unten, links). */
export const CAL = [351, 81, 171, 261].map(d => ({ x: R.doubleOut * Math.sin(d * Math.PI / 180), y: R.doubleOut * Math.cos(d * Math.PI / 180) }));
export const CAL_NAMES = ['5 | 20', '6 | 10', '3 | 17', '11 | 8'];

// ---------- Scheibe automatisch finden ----------
function shrink(img, max, whole) {
  let k = Math.max(1, Math.max(img.width, img.height) / max);
  if (whole) k = Math.max(1, Math.round(k)); // ganzzahlig: keine Verschiebung durch ungleiche Kästchen
  const w = Math.round(img.width / k), h = Math.round(img.height / k), out = new Float32Array(w * h * 3), D = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x * img.width / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * img.width / w));
    const y0 = Math.floor(y * img.height / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * img.height / h));
    let r = 0, g = 0, b = 0, c = 0;
    const st = Math.max(1, Math.floor((x1 - x0) / 4));
    for (let v = y0; v < Math.min(y1, img.height); v += st) for (let u = x0; u < Math.min(x1, img.width); u += st) { const i = (v * img.width + u) * 4; r += D[i]; g += D[i + 1]; b += D[i + 2]; c++; }
    const o = (y * w + x) * 3; out[o] = r / c; out[o + 1] = g / c; out[o + 2] = b / c;
  }
  return { w, h, k: img.width / w, d: out };
}
/** Merkmalskarte: c = Rot(+)/Grün(-), s = Sättigung, l = Helligkeit 0..1 */
function features(im, blur) {
  const N = im.w * im.h, c = new Float32Array(N), l = new Float32Array(N), s = new Float32Array(N), hist = new Uint32Array(256);
  for (let i = 0; i < N; i++) hist[Math.min(255, (im.d[i * 3] + im.d[i * 3 + 1] + im.d[i * 3 + 2]) / 3 | 0)]++;
  let q = 0, hi = 255; for (; hi > 40 && q < N * .04; hi--) q += hist[hi];
  for (let i = 0; i < N; i++) {
    const r = im.d[i * 3], g = im.d[i * 3 + 1], b = im.d[i * 3 + 2], mx = Math.max(r, g, b, 1);
    const w = Math.min(1, mx / 45);
    const red = Math.min(1, Math.max(0, (r - Math.max(g, b)) / mx - .12) * 2.2) * w;
    const grn = Math.min(1, Math.max(0, (g - r) / mx - .06) * 2.6) * w * (g >= b * .85 ? 1 : 0);
    c[i] = red - grn; s[i] = red + grn; l[i] = Math.min(1, (r + g + b) / 3 / hi);
  }
  return { w: im.w, h: im.h, k: im.k, c: box(c, im.w, im.h, blur), l: box(l, im.w, im.h, blur), s: box(s, im.w, im.h, blur) };
}
function box(a, w, h, r) {
  if (!r) return a;
  for (const [n, m, sx, sy] of [[h, w, 1, w], [w, h, w, 1]]) {
    const o = new Float32Array(a.length);
    for (let j = 0; j < n; j++) {
      let sum = 0, cnt = 0;
      for (let i = 0; i < Math.min(r, m); i++) { sum += a[j * sy + i * sx]; cnt++; }
      for (let i = 0; i < m; i++) {
        if (i + r < m) { sum += a[j * sy + (i + r) * sx]; cnt++; }
        if (i - r - 1 >= 0) { sum -= a[j * sy + (i - r - 1) * sx]; cnt--; }
        o[j * sy + i * sx] = sum / cnt;
      }
    }
    a = o;
  }
  return a;
}
// Musterpunkte: erwartete Farbe je Feld. t: 0 rot, 1 grün, 2 hell, 3 dunkel
function pattern(dense) {
  const P = [], add = (r, d, t) => P.push({ x: r * Math.sin(d * Math.PI / 180), y: r * Math.cos(d * Math.PI / 180), t });
  const off = dense ? [-6, -2, 2, 6] : [-4, 4];
  for (let i = 0; i < 20; i++) for (const o of off) {
    const d = i * 18 + o, even = i % 2 === 0;
    for (const r of dense ? [100.5, 103, 105.5, 163.5, 166, 168.5] : [103, 166]) add(r, d, even ? 0 : 1);
    for (const r of dense ? [40, 60, 80, 94, 112, 125, 140, 157] : [60, 85, 120, 148]) add(r, d, even ? 3 : 2);
    if (dense) for (const r of [174, 179]) add(r, d, 4);
  }
  for (let d = 0; d < 360; d += dense ? 30 : 60) { add(11.5, d, 1); if (dense) add(3, d, 0); }
  return P;
}
// Feinabgleich: Punkte knapp innerhalb und außerhalb der Drähte, damit jede kleine Verschiebung zählt
function finePattern() {
  const P = [], add = (r, d, t) => P.push({ x: r * Math.sin(d * Math.PI / 180), y: r * Math.cos(d * Math.PI / 180), t });
  for (let i = 0; i < 20; i++) for (const o of [-7.6, -4, 0, 4, 7.6]) {
    const d = i * 18 + o, even = i % 2 === 0;
    for (const r of [100.3, 105.7, 163.3, 168.7]) add(r, d, even ? 0 : 1);
    for (const r of [35, 60, 85, 97.4, 108.6, 125, 145, 160.4]) add(r, d, even ? 3 : 2);
    add(171.8, d, 4);
  }
  return P;
}
const FINE = finePattern(), COARSE = pattern(false), DENSE = pattern(true);
function fit(F, H, P) {
  const S = [0, 0, 0, 0, 0], N = [0, 0, 0, 0, 0];
  let clutter = 0;
  const { w, h, c, l, s } = F;
  for (const p of P) {
    const z = H[6] * p.x + H[7] * p.y + H[8];
    const u = (H[0] * p.x + H[1] * p.y + H[2]) / z, v = (H[3] * p.x + H[4] * p.y + H[5]) / z;
    N[p.t]++;
    if (!(u >= 0 && v >= 0 && u < w - 1 && v < h - 1)) { S[p.t] -= p.t === 3 ? -.6 : .4; continue; }
    const x = u | 0, y = v | 0, fx = u - x, fy = v - y, i = y * w + x;
    const g = a => (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
    if (p.t === 0) S[0] += g(c); else if (p.t === 1) S[1] -= g(c);
    else if (p.t === 4) S[4] += g(s) + g(l) * .5;
    else { S[p.t] += g(l); clutter += g(s); }
  }
  const red = S[0] / N[0], grn = S[1] / N[1];
  return Math.min(red, grn) * .8 + (red + grn) * .3 + (S[2] / N[2] - S[3] / N[3]) * .9 - clutter / (N[2] + N[3]) * .5 - (N[4] ? S[4] / N[4] * .35 : 0);
}
function nelderMead(f, x0, step, iter) {
  const n = x0.length;
  let S = [x0, ...x0.map((_, i) => x0.map((v, j) => v + (i === j ? step : 0)))].map(x => ({ x, f: f(x) }));
  for (let k = 0; k < iter; k++) {
    S.sort((a, b) => a.f - b.f);
    if (S[n].f - S[0].f < 1e-6) break;
    const c = x0.map((_, j) => S.slice(0, n).reduce((s, p) => s + p.x[j], 0) / n);
    const at = t => { const x = c.map((v, j) => v + t * (S[n].x[j] - v)); return { x, f: f(x) }; };
    const r = at(-1);
    if (r.f < S[0].f) { const e = at(-2); S[n] = e.f < r.f ? e : r; }
    else if (r.f < S[n - 1].f) S[n] = r;
    else {
      const q = at(r.f < S[n].f ? -.5 : .5);
      if (q.f < Math.min(r.f, S[n].f)) S[n] = q;
      else S = S.map((p, i) => i ? (x => ({ x, f: f(x) }))(p.x.map((v, j) => S[0].x[j] + .5 * (v - S[0].x[j]))) : p);
    }
  }
  return S.sort((a, b) => a.f - b.f)[0];
}
const fromCorners = q => homography(CAL, [0, 2, 4, 6].map(i => ({ x: q[i], y: q[i + 1] })));
function refine(F, H, P, step, iter) {
  const q = CAL.flatMap(p => { const o = project(H, p.x, p.y); return [o.x, o.y]; });
  const best = nelderMead(v => { const h = fromCorners(v); return h ? -fit(F, h, P) : 9; }, q, step, iter);
  return { H: fromCorners(best.x), score: -best.f };
}
/**
 * Sucht die Scheibe. Annahme: die 20 steht ungefähr oben.
 * quick: schneller, gröber (Livebild). seed: bekannte ungefähre Lage, spart die Suche.
 * Liefert {H, score} mit H: mm -> Pixel oder null, wenn nichts Passendes im Bild ist.
 */
export function detectBoard(img, quick = false, seed = null) {
  const small = shrink(img, 170), F0 = features(small, 1);
  const cand = [];
  const shapes = [[1, 0]];
  for (const a of [.82, .64]) for (const p of [0, 45, 90, 135]) shapes.push([a, p * Math.PI / 180]);
  const max = Math.max(small.w, small.h);
  if (seed) cand.push({ H: rescale(seed, 1 / small.k).map((v, _, a) => v / a[8]), f: 1 });
  else for (let rad = quick ? max * .09 : 9; rad < max * .62; rad *= quick ? 1.17 : 1.13) for (const [a, p] of shapes) {
    const k = rad / 170, C = Math.cos(p), S = Math.sin(p);
    const xx = k * (a * C * C + S * S), xy = k * (a - 1) * C * S, yy = k * (a * S * S + C * C);
    const st = Math.max(1.5, rad / (quick ? 8 : 11));
    for (let cy = rad * .5; cy < small.h - rad * .5; cy += st) for (let cx = rad * .5; cx < small.w - rad * .5; cx += st) {
      const H = [xx, -xy, cx, xy, -yy, cy, 0, 0, 1];
      const f = fit(F0, H, COARSE);
      if (f > .1) cand.push({ H, f });
    }
  }
  if (!cand.length) return null;
  cand.sort((a, b) => b.f - a.f);
  const mid = shrink(img, 420), F1 = features(mid, 1), top = [];
  for (const c of cand) {
    if (top.length >= (quick ? 2 : 6)) break;
    if (top.some(t => Math.hypot(t.H[2] - c.H[2], t.H[5] - c.H[5]) < 3 && Math.abs(t.H[0] / c.H[0] - 1) < .08 && Math.abs(t.H[4] / c.H[4] - 1) < .08)) continue;
    top.push(c);
  }
  let best = null;
  for (const t of top) {
    const a = refine(F0, t.H, COARSE, 4, quick ? 160 : 220);
    const b = refine(F1, rescale(a.H, small.k / mid.k), DENSE, 4, quick ? 140 : 260);
    if (!best || b.score > best.score) best = b;
  }
  if (quick) return { H: rescale(best.H, mid.k).map((v, _, a) => v / a[8]), score: best.score, ok: best.score > .38 };
  const big = shrink(img, 1000, true), F2 = features(big, 0);
  best = refine(F2, rescale(best.H, mid.k / big.k), DENSE, 5, 500);
  const score = best.score;
  best = refine(F2, best.H, FINE, 3, 500);
  best = refine(F2, best.H, FINE, 1, 300);
  // Pixelmitte des verkleinerten Bildes liegt bei (x + .5) * k - .5
  const H = rescale(best.H, big.k, .5 / big.k - .5, .5 / big.k - .5).map((v, _, a) => v / a[8]);
  return { H, score, ok: score > .38 };
}

// ---------- Drähte ausmessen ----------
const NORM = [R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut];
/** Kleinste-Quadrate-Welle a0 + a1 cos t + b1 sin t + a2 cos 2t + b2 sin 2t, Ausreißer (Pfeile, Schrift) fliegen raus. */
function wave(P) {
  const row = t => [1, Math.cos(t), Math.sin(t), Math.cos(2 * t), Math.sin(2 * t)];
  let Q = P, c = null;
  for (let k = 0; k < 4; k++) {
    if (Q.length < 24) return null;
    const A = [...Array(5)].map(() => Array(5).fill(0)), b = Array(5).fill(0);
    for (const [t, v] of Q) { const r = row(t); for (let i = 0; i < 5; i++) { b[i] += r[i] * v; for (let j = 0; j < 5; j++) A[i][j] += r[i] * r[j]; } }
    c = solve(A, b); if (!c) return null;
    const e = P.map(([t, v]) => Math.abs(v - row(t).reduce((s, x, i) => s + x * c[i], 0))), m = [...e].sort((a, b) => a - b)[e.length >> 1];
    Q = P.filter((_, i) => e[i] <= Math.max(.25, m * 2.5));
  }
  return { at: t => row(t).reduce((s, x, i) => s + x * c[i], 0), n: Q.length / P.length };
}
/**
 * Misst, wo die Drähte dieser Scheibe wirklich liegen. Ringbreiten unterscheiden sich je nach Hersteller um mehrere
 * Millimeter und Objektive verzeichnen: Normmaße allein machen aus einer knappen Triple eine Einfach.
 * Liefert to(x, y): gemessene Lage -> Normscheibe und from(x, y) zurück.
 */
export function measureBoard(img, H) {
  const { width: w, height: h, data } = img, rad = Math.PI / 180;
  const px = (r, t) => {
    const p = project(H, r * Math.sin(t), r * Math.cos(t)), x = Math.floor(p.x), y = Math.floor(p.y), f = p.x - x, g = p.y - y;
    if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return null;
    const i = (y * w + x) * 4, v = c => (data[i + c] * (1 - f) + data[i + 4 + c] * f) * (1 - g) + (data[i + w * 4 + c] * (1 - f) + data[i + w * 4 + 4 + c] * f) * g;
    return [v(0), v(1), v(2)];
  };
  // Farbigkeit: Rot bzw. Grün des Feldes gegen Schwarz und Weiß
  const tint = (q, red) => q ? red ? q[0] - Math.max(q[1], q[2]) : q[1] - q[0] : null;
  const rings = [[], [], [], []], step = .25;
  for (let s = 0; s < 20; s++) for (const o of [-6.5, -4.3, -2.1, 0, 2.1, 4.3, 6.5]) {
    const t = (s * 18 + o) * rad, red = s % 2 === 0;
    for (const [k, mid] of [[0, 103], [2, 166]]) {
      const L = []; for (let r = mid - 11; r <= mid + 11; r += step) L.push(tint(px(r, t), red));
      if (L.includes(null)) continue;
      const S = L.map((v, i) => (v + (L[i - 1] ?? v) + (L[i + 1] ?? v)) / 3), c = S.length >> 1;
      const hi = [...S.slice(c - 6, c + 7)].sort((a, b) => a - b)[6], lo = [...S].sort((a, b) => a - b)[S.length * .15 | 0]; if (hi - lo < 25) continue;
      const cut = (hi + lo) / 2;
      for (const d of [-1, 1]) for (let i = c; i > 0 && i < S.length - 1; i += d) if (S[i + d] < cut) { const f = (S[i] - cut) / (S[i] - S[i + d]); rings[k + (d > 0)].push([t, mid - 11 + (i + d * f) * step + d * .35 - NORM[k + (d > 0)]]); break; }
    }
  }
  const W = rings.map(wave); if (W.some(q => !q)) return null;
  // Drähte zwischen den Zahlen: Wechsel hell/dunkel
  const turns = [];
  for (let s = 0; s < 20; s++) for (const r of [60, 72, 84, 118, 130, 142, 152]) {
    const t0 = (s * 18 + 9) * rad, L = []; for (let a = -5; a <= 5; a += .2) { const q = px(r, t0 + a * rad); L.push(q ? (q[0] + q[1] + q[2]) / 3 : null); } if (L.includes(null)) continue;
    const m = (a, b) => [...L.slice(a, b)].sort((x, y) => x - y)[(b - a) >> 1], A = m(0, 12), B = m(-12 + L.length, L.length); if (Math.abs(A - B) < 40) continue;
    const cut = (A + B) / 2, up = B > A; let best = null;
    for (let i = 1; i < L.length; i++) if (up ? L[i - 1] < cut && L[i] >= cut : L[i - 1] > cut && L[i] <= cut) { const a = -5 + (i - 1 + (cut - L[i - 1]) / (L[i] - L[i - 1])) * .2; if (best == null || Math.abs(a) < Math.abs(best)) best = a; }
    if (best != null) turns.push([t0, best * rad]);
  }
  const T = wave(turns.map(([t, v]) => [t, v * 100])), lim = v => Math.max(-4.5, Math.min(4.5, v));
  const knots = t => { const v = W.map((q, i) => NORM[i] + lim(q.at(t))); return [0, R.outerBull, ...v, v[3] + 60]; }, norm = [0, R.outerBull, ...NORM, R.doubleOut + 60];
  const move = (r, A, B) => { let i = 1; while (i < A.length - 1 && r > A[i]) i++; return B[i - 1] + (r - A[i - 1]) * (B[i] - B[i - 1]) / (A[i] - A[i - 1]); };
  const turn = t => T ? Math.max(-3, Math.min(3, T.at(t))) / 100 : 0;
  return {
    rings: W.map((q, i) => NORM[i] + [...Array(20)].reduce((s, _, k) => s + q.at(k * 18 * rad), 0) / 20), T, W,
    to: (x, y) => { const t = Math.atan2(x, y), r = move(Math.hypot(x, y), knots(t), norm), a = t - turn(t); return { x: r * Math.sin(a), y: r * Math.cos(a) }; },
    from: (x, y) => { const a = Math.atan2(x, y), t = a + turn(a), r = move(Math.hypot(x, y), norm, knots(t)); return { x: r * Math.sin(t), y: r * Math.cos(t) }; },
  };
}

// ---------- Kamerageometrie ----------
/** Bildrichtung, in die ein senkrecht steckender Pfeil an Boardposition (x,y) zeigt (Pixel für 100 mm). */
export function normalDir(H, pp, focal) {
  const G = [H[0] - pp.x * H[6], H[1] - pp.x * H[7], H[2] - pp.x * H[8], H[3] - pp.y * H[6], H[4] - pp.y * H[7], H[5] - pp.y * H[8], H[6], H[7], H[8]];
  const d1 = G[6] * G[7], d2 = G[6] ** 2 - G[7] ** 2;
  const n1 = -(G[0] * G[1] + G[3] * G[4]), n2 = -(G[0] ** 2 + G[3] ** 2 - G[1] ** 2 - G[4] ** 2);
  let f2 = Math.abs(d1) * 2 > Math.abs(d2) ? n1 / d1 : n2 / d2;
  let f = f2 > 0 ? Math.sqrt(f2) : focal;
  if (!(f > focal * .6 && f < focal * 1.9)) f = Math.min(focal * 1.9, Math.max(focal * .6, f || focal));
  const a = [G[0] / f, G[3] / f, G[6]], b = [G[1] / f, G[4] / f, G[7]], t = [G[2] / f, G[5] / f, G[8]];
  const la = Math.hypot(...a), lb = Math.hypot(...b), s = 2 / (la + lb);
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map(v => v * s);
  const scale = (la + lb) / 2 / Math.hypot(...c);
  return (x, y) => {
    const P = [0, 1, 2].map(i => a[i] * x + b[i] * y + t[i]);
    const Q = P.map((v, i) => v + 100 * c[i] * scale);
    return { x: f * (Q[0] / Q[2] - P[0] / P[2]), y: f * (Q[1] / Q[2] - P[1] / P[2]) };
  };
}

// ---------- Differenzbild ----------
function gains(a, b, mask) {
  const out = [];
  for (let c = 0; c < 3; c++) {
    const h = new Uint32Array(400); let n = 0;
    for (let i = 0; i < mask.length; i += 7) if (mask[i]) {
      const p = a.data[i * 4 + c], q = b.data[i * 4 + c];
      if (p > 30 && p < 245 && q < 250) { h[Math.min(399, q / p * 100 | 0)]++; n++; }
    }
    let s = 0, k = 0; while (k < 399 && s < n / 2) s += h[k++];
    out.push(n > 50 ? Math.min(1.6, Math.max(.6, (k - .5) / 100)) : 1);
  }
  return out;
}
function bestShift(a, b, mask, g) {
  const w = a.width, h = a.height; let best = { e: Infinity, dx: 0, dy: 0 };
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    let e = 0, n = 0;
    for (let y = 6; y < h - 6; y += 5) for (let x = 6; x < w - 6; x += 5) {
      const i = y * w + x; if (!mask[i]) continue;
      e += Math.min(40, Math.abs(b.data[((y + dy) * w + x + dx) * 4 + 1] - a.data[i * 4 + 1] * g[1])); n++;
    }
    e = e / Math.max(1, n) + (dx || dy ? .15 : 0);
    if (e < best.e) best = { e, dx, dy };
  }
  return best;
}
/** Kleinster und größter Wert der 3x3-Nachbarschaft: Kanten dürfen um einen Bildpunkt wandern, ohne als Änderung zu zählen. */
function range3(a) {
  const { width: w, data: D } = a; if (a.rng) return a.rng;
  let lo = new Uint8ClampedArray(D), hi = new Uint8ClampedArray(D);
  for (const st of [4, w * 4]) { const L = new Uint8ClampedArray(lo), G = new Uint8ClampedArray(hi); for (let i = st; i < D.length - st; i++) { const p = lo[i - st], q = lo[i + st], m = hi[i - st], n = hi[i + st]; if (p < L[i]) L[i] = p; if (q < L[i]) L[i] = q; if (m > G[i]) G[i] = m; if (n > G[i]) G[i] = n; } lo = L; hi = G; }
  return a.rng = { lo, hi };
}
/** Differenz a->b in "Farbstufen"; Schatten (gleichmäßige Abdunklung) zählt nur schwach. */
function diffMap(a, b, mask) {
  const g = gains(a, b, mask), sh = bestShift(a, b, mask, g), w = a.width, h = a.height;
  const D = new Float32Array(w * h), T = new Float32Array(w * h), dim = new Uint8Array(w * h), A = a.data, B = b.data, { lo, hi } = range3(a);
  // Wie unruhig sind die Kanten gerade? Daraus folgt, wie weit sie wandern dürfen (0 = Stativ, 1 = ein Bildpunkt)
  const e = [];
  for (let i = 0; i < mask.length; i += 5) if (mask[i]) { const p = i * 4 + 1, q = p + (sh.dy * w + sh.dx) * 4, d = (hi[p] - lo[p]) * g[1]; if (d > 50 && B[q] !== undefined) e.push(Math.abs(B[q] - A[p] * g[1]) / d); }
  e.sort((x, y) => x - y); const jit = e[e.length * .8 | 0] || 0, slack = jit < .1 ? 0 : Math.min(1, jit * 2.5);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!mask[i] || lo[i * 4 + 3] < 255) continue;
    const u = x + sh.dx, v = y + sh.dy; if (u < 0 || v < 0 || u >= w || v >= h) continue;
    const p = i * 4, q = (v * w + u) * 4;
    const r0 = A[p] * g[0], g0 = A[p + 1] * g[1], b0 = A[p + 2] * g[2], r1 = B[q], g1 = B[q + 1], b1 = B[q + 2];
    let d = 0, t = 0; for (let c = 0; c < 3; c++) { const z = B[q + c], o = A[p + c], u = hi[p + c], l = lo[p + c]; d = Math.max(d, z - (o + (u - o) * slack) * g[c], (o - (o - l) * slack) * g[c] - z); t = Math.max(t, z - u * g[c], l * g[c] - z); }
    const s0 = r0 + g0 + b0 + 12, s1 = r1 + g1 + b1 + 12, k = s1 / s0;
    if (k < .95 && k > .42 && s0 > 90) {
      const chroma = Math.max(Math.abs(r1 - r0 * k), Math.abs(g1 - g0 * k), Math.abs(b1 - b0 * k));
      if (chroma < 10 + s0 * .015) { d *= .3; t *= .3; dim[i] = 1; }
    }
    D[i] = d; T[i] = t;
  }
  // 3x3-Glättung gegen Rauschen
  const O = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    O[i] = (D[i] * 4 + (D[i - 1] + D[i + 1] + D[i - w] + D[i + w]) * 2 + D[i - w - 1] + D[i - w + 1] + D[i + w - 1] + D[i + w + 1]) / 16;
  }
  return { D: O, T, dim, slack, shift: sh, gain: g };
}
function components(D, w, h, thr, minArea) {
  const lab = new Int32Array(w * h), out = [], st = [];
  for (let i = 0; i < D.length; i++) if (D[i] > thr && !lab[i]) {
    const id = out.length + 1, px = []; lab[i] = id; st.push(i);
    while (st.length) {
      const j = st.pop(); px.push(j);
      const x = j % w, y = j / w | 0;
      for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) {
        const k = v * w + u; if (!lab[k] && D[k] > thr) { lab[k] = id; st.push(k); }
      }
    }
    out.push(px);
  }
  return out.filter(p => p.length >= minArea).sort((a, b) => b.length - a.length);
}
function axis(px, w, D) {
  let sw = 0, mx = 0, my = 0;
  for (const i of px) { const q = Math.min(60, D[i]); sw += q; mx += q * (i % w); my += q * (i / w | 0); }
  mx /= sw; my /= sw;
  let a = 0, b = 0, c = 0;
  for (const i of px) { const q = Math.min(60, D[i]), x = i % w - mx, y = (i / w | 0) - my; a += q * x * x; b += q * x * y; c += q * y * y; }
  const th = .5 * Math.atan2(2 * b, a - c);
  return { x: mx, y: my, dx: Math.cos(th), dy: Math.sin(th), ratio: Math.sqrt((a + c + Math.hypot(a - c, 2 * b)) / Math.max(1e-6, a + c - Math.hypot(a - c, 2 * b))) };
}
const span = (px, w, L) => {
  const t = px.map(i => (i % w - L.x) * L.dx + ((i / w | 0) - L.y) * L.dy).sort((a, b) => a - b);
  return [t[t.length * .01 | 0], t[Math.min(t.length - 1, t.length * .99 | 0)]];
};
const across = (i, w, L) => -(i % w - L.x) * L.dy + ((i / w | 0) - L.y) * L.dx;
const along = (i, w, L) => (i % w - L.x) * L.dx + ((i / w | 0) - L.y) * L.dy;

const FIT = 1.1, SHADE = .15;
/**
 * Passt ein Pfeilmodell an: Spitze p, Bildvektor v für 100 mm Pfeillänge. v folgt aus der Kameralage plus etwas Neigung.
 * Vor der Spitze und neben dem Barrel muss es leer sein, Barrel und Schaft belegt, breite Teile nur hinten (Flight).
 */
function fitDart(px, D, w, h, geo, thr, noise) {
  const lo = Math.min(thr * .5, noise * 1.6), { H, Hi, dir, mm, dim } = geo, step = Math.max(1, px.length / 90), Q = [];
  for (let i = 0; i < px.length; i += step) Q.push(px[i | 0]);
  const F = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : Math.min(1, Math.max(0, D[y * w + x] - lo) / (thr * 1.2 - lo)); };
  const c = Q.reduce((a, i) => ({ x: a.x + i % w / Q.length, y: a.y + (i / w | 0) / Q.length }), { x: 0, y: 0 });
  const b = project(Hi, c.x, c.y), v0 = dir(b.x, b.y), o = project(H, b.x, b.y), ex = project(H, b.x + 1, b.y), ey = project(H, b.x, b.y + 1);
  const X = { x: (ex.x - o.x) * 100, y: (ex.y - o.y) * 100 }, Y = { x: (ey.x - o.x) * 100, y: (ey.y - o.y) * 100 };
  const rate = ([x, y, a, e]) => {
    const vx = v0.x + X.x * a + Y.x * e, vy = v0.y + X.y * a + Y.y * e, len = Math.hypot(vx, vy); if (len < 18 * mm) return -9;
    const ux = vx / len, uy = vy / len, k = len / 100; let body = 0, side = 0, ahead = 0, inside = 0;
    for (let t = 4; t <= 76; t += 6) body += Math.max(F(x + ux * t * k, y + uy * t * k), F(x + ux * t * k - uy * 1.6 * mm, y + uy * t * k + ux * 1.6 * mm), F(x + ux * t * k + uy * 1.6 * mm, y + uy * t * k - ux * 1.6 * mm));
    for (let t = 6; t <= 62; t += 8) for (const q of [-8.5, 8.5]) side += F(x + ux * t * k - uy * q * mm, y + uy * t * k + ux * q * mm);
    for (const t of [4, 7, 10, 13]) for (const q of [-2, 0, 2]) ahead += F(x - ux * t * mm - uy * q * mm, y - uy * t * mm + ux * q * mm);
    for (const i of Q) { const dx = i % w - x, dy = (i / w | 0) - y, t = (dx * ux + dy * uy), q = Math.abs(dy * ux - dx * uy) / mm; if (t > -2.5 * mm && t < 165 * k + 14 * mm && q < (t < 82 * k ? 5.5 : 22)) inside++; }
    return body / 13 - side / 16 * .7 - ahead / 12 * .8 + inside / Q.length * 1.3 - (a * a + e * e) * 1.6;
  };
  const top = [];
  for (let i = 0; i < Q.length; i += 2) for (const a of [-.3, -.15, 0, .15, .3]) for (const e of [-.3, -.15, 0, .15, .3]) for (const back of [0, .22, .44]) { // die Spitze darf auch vor dem deutlich sichtbaren Teil liegen
    const q = [Q[i] % w - back * (v0.x + X.x * a + Y.x * e), (Q[i] / w | 0) - back * (v0.y + X.y * a + Y.y * e), a, e]; top.push({ q, f: rate(q) });
  }
  top.sort((a, b) => b.f - a.f);
  let best = null; const all = [];
  const start = []; // die besten Ansätze an deutlich verschiedenen Stellen
  for (const t of top) { if (start.length >= 5 || t.f < top[0].f - .7) break; if (!start.some(q => Math.hypot(t.q[0] - q.q[0], t.q[1] - q.q[1]) < 9 * mm)) start.push(t); }
  for (const t of start) {
    const m = nelderMead(z => -rate([z[0] * mm, z[1] * mm, z[2] / 20, z[3] / 20]), [t.q[0] / mm, t.q[1] / mm, t.q[2] * 20, t.q[3] * 20], 2.5, 70), z = m.x;
    // Ein Pfeil, der nur aus Abdunklung besteht, ist eher ein Schatten
    const sx = v0.x + X.x * z[2] / 20 + Y.x * z[3] / 20, sy = v0.y + X.y * z[2] / 20 + Y.y * z[3] / 20; let dark = 0;
    for (let t = 4; t <= 76; t += 4) { const u = Math.round(z[0] * mm + sx * t / 100), v = Math.round(z[1] * mm + sy * t / 100); if (u >= 0 && v >= 0 && u < w && v < h && dim[v * w + u]) dark++; }
    all.push({ f: -m.f - dark / 19 * SHADE, x: z[0] * mm, y: z[1] * mm, a: z[2] / 20, e: z[3] / 20 }); if (!best || all.at(-1).f > best.f) best = all.at(-1);
  }
  const vx = v0.x + X.x * best.a + Y.x * best.e, vy = v0.y + X.y * best.a + Y.y * best.e, len = Math.hypot(vx, vy);
  // Zweitbeste Deutung an anderer Stelle, falls sie fast genauso gut passt
  const rival = all.filter(q => q.f > best.f - .25 && Math.hypot(q.x - best.x, q.y - best.y) > 10 * mm).sort((a, b) => b.f - a.f)[0];
  return { rival, f: best.f, x: best.x, y: best.y, dx: vx / len, dy: vy / len, k: len / 100 };
}
/** Sucht in einer Pixelgruppe die Pfeilspitze. */
function locateTip(px, D, w, h, geo, noise, thr, others = []) {
  const { Hi, dir, mm } = geo;
  let L = axis(px, w, D);
  if (L.ratio < 2.6) { // breites Flight dominiert: erwartete Pfeilrichtung als Startachse
    const c = project(Hi, L.x, L.y), v = dir(c.x, c.y), n = Math.hypot(v.x, v.y);
    if (n > 40 * mm) { L.dx = v.x / n; L.dy = v.y / n; }
  }
  const c0 = { x: L.x, y: L.y };
  let [t0, t1] = span(px, w, L);
  const width = (lo, hi) => { let m = 0, n = 0; for (const i of px) { const t = along(i, w, L); if (t >= lo && t <= hi) { m += Math.abs(across(i, w, L)); n++; } } return n ? m / n : 0; };
  const len = t1 - t0, wa = width(t0, t0 + len * .3), wb = width(t1 - len * .3, t1);
  const c = project(Hi, L.x, L.y), v = dir(c.x, c.y), vl = Math.hypot(v.x, v.y);
  const s1 = (v.x * L.dx + v.y * L.dy) / 100 / mm;               // zeigt die Pfeilrichtung nach +Achse?
  const s2 = (wb - wa) / Math.max(1, wa + wb);                    // Flight (breit) am +Ende?
  if (s1 * 1.6 + s2 < 0) { L.dx = -L.dx; L.dy = -L.dy; [t0, t1] = [-t1, -t0]; }
  let M = fitDart(px, D, w, h, geo, thr, noise);
  // Barrel und Flight können als getrennte Flecken erscheinen: Modell auch an alle Teile in Reichweite anpassen
  const near1 = others.filter(q => q !== px && q.length > 12 * mm * mm && Math.hypot(q.reduce((s, i) => s + i % w, 0) / q.length - c0.x, q.reduce((s, i) => s + (i / w | 0), 0) / q.length - c0.y) < Math.max(90 * mm, vl * 1.3));
  if (near1.length) { const all = [...new Set(px.concat(...near1))], N = fitDart(all, D, w, h, geo, thr, noise); if (N.f > M.f - .3) { M = N; px = all; } }
  if (M.f > FIT) { // Modell sitzt: Achse, Richtung und vorderer Teil stehen damit fest
    const all = px, front = 85 * M.k;
    L = { x: M.x, y: M.y, dx: M.dx, dy: M.dy, ratio: 9 };
    px = all.filter(i => { const t = along(i, w, L); return t > -7 * mm && t < front && Math.abs(across(i, w, L)) < 7 * mm; });
    // Schwach sichtbare Teile des Barrels dazunehmen (helles Metall auf hellem Feld)
    const soft = Math.max(noise * 2.5, 8), seen = new Set(px);
    for (let t = 2 * mm; t < front; t += .7) for (let q = -4 * mm; q <= 4 * mm; q += .7) { const x = Math.round(L.x + t * L.dx - q * L.dy), y = Math.round(L.y + t * L.dy + q * L.dx), i = y * w + x; if (x > 0 && y > 0 && x < w && y < h && D[i] > soft && !seen.has(i)) { seen.add(i); px.push(i); } }
    if (px.length < 12) px = all;
    [t0, t1] = span(px, w, L);
  }
  // Achse nur aus der vorderen Hälfte (Spitze + Barrel), Ausreißer verwerfen
  for (let k = 0, tol = Math.max(3, 9 * mm); k < 4; k++, tol = Math.max(2.2, tol * .65)) {
    const [a] = span(px, w, L), hi = M.f > FIT ? 58 * M.k : a + (t1 - t0) * .6;
    const q = px.filter(i => along(i, w, L) < hi && Math.abs(across(i, w, L)) < tol);
    if (q.length < 12) break;
    const N = axis(q, w, D);
    if (N.ratio < 1.8) break;
    if (N.dx * L.dx + N.dy * L.dy < 0) { N.dx = -N.dx; N.dy = -N.dy; }
    L = N;
  }
  const near = px.filter(i => Math.abs(across(i, w, L)) < Math.max(2, 2.6 * mm)).map(i => along(i, w, L)).sort((a, b) => a - b);
  let tip = near.length ? near[Math.min(near.length - 1, 1)] : t0;
  // Dünne Stahlspitze: mit niedriger Schwelle entlang der Achse weiterlaufen
  const body = px.filter(i => { const t = along(i, w, L); return t > tip && t < tip + 20 * mm && Math.abs(across(i, w, L)) < 2 * mm; }).map(i => D[i]).sort((a, b) => a - b);
  const low = Math.max(noise * 3, 9, Math.min(30, (body[body.length >> 1] || 0) * .2));
  for (let t = tip - 1, gap = 0; t > tip - 14 * mm - 3 && gap < 3; t -= 1) {
    let m = 0;
    for (const o of [-1, 0, 1]) {
      const x = Math.round(L.x + t * L.dx - o * L.dy), y = Math.round(L.y + t * L.dy + o * L.dx);
      if (x > 0 && y > 0 && x < w && y < h) m = Math.max(m, D[y * w + x]);
    }
    if (m > low) { tip = t; gap = 0; } else gap++;
  }
  tip += 1.7; // Glättung verbreitert die Maske
  const p = { x: L.x + tip * L.dx, y: L.y + tip * L.dy };
  return { p, rival: M.f > FIT ? M.rival : null, fit: M.f, len: M.f > FIT ? 120 * M.k : t1 - tip, ratio: M.f > FIT ? 9 : L.ratio, dir: { x: L.dx, y: L.dy }, vl };
}

/**
 * Vergleicht zwei ruhige Bilder und liefert neu eingeschlagene Pfeile.
 * geo: {H, pp, focal} für genau diese Bildgröße
 */
export function findDarts(before, after, geo, mask, empty) {
  const w = before.width, h = before.height, Hi = invert(geo.H);
  const c0 = project(geo.H, 0, 0), e = project(geo.H, 100, 0), e2 = project(geo.H, 0, 100);
  const mm = Math.sqrt(Math.hypot(e.x - c0.x, e.y - c0.y) * Math.hypot(e2.x - c0.x, e2.y - c0.y)) / 100;
  const { D, T, dim, slack, shift, gain } = diffMap(before, after, mask);
  const sample = []; for (let i = 0; i < D.length; i += 23) if (mask[i]) sample.push(D[i]);
  sample.sort((a, b) => a - b);
  const noise = sample[sample.length * .5 | 0] || 2, total = sample.length;
  const thr = Math.max(16, noise * 4.5);
  const area = sample.filter(v => v > thr).length / total;
  const G = { H: geo.H, Hi, dir: normalDir(geo.H, geo.pp, geo.focal), mm, dim };
  let groups = components(D, w, h, thr, Math.max(8, 10 * mm * mm));
  // Teilstücke desselben Pfeils zusammenfassen: gemeinsam müssen sie einen schmalen Streifen
  // ergeben, der zur erwarteten Pfeilrichtung passt und nicht länger ist als ein Pfeil.
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].length < 25 * mm * mm) continue;
    for (let again = true; again;) {
      again = false;
      for (let j = i + 1; j < groups.length; j++) {
        const q = groups[j], u = groups[i].concat(q), A = axis(groups[i], w, D), B = axis(q, w, D), cd = Math.hypot(B.x - A.x, B.y - A.y) || 1;
        const chord = { x: A.x, y: A.y, dx: (B.x - A.x) / cd, dy: (B.y - A.y) / cd, ratio: 9 };
        const fits = L => {
          const [a, b] = span(u, w, L), c = project(Hi, L.x, L.y), v = G.dir(c.x, c.y), vl = Math.hypot(v.x, v.y);
          if (b - a > Math.max(vl * 2.1, 60 * mm)) return false;
          const ac = q.reduce((s, k) => s + Math.abs(across(k, w, L)), 0) / q.length;
          const par = Math.abs(v.x * L.dx + v.y * L.dy) / Math.max(1, vl);
          return ac <= 10 * mm && (vl <= 45 * mm || (par >= .8 && L.ratio >= 2));
        };
        if (!fits(axis(u, w, D)) && !(cd > 15 * mm && fits(chord))) continue;
        groups[i] = u; groups.splice(j, 1); again = true; break;
      }
    }
  }
  groups.sort((a, b) => b.length - a.length);
  // Wo jetzt wieder die leere Scheibe zu sehen ist, wurde ein Pfeil gezogen, nicht geworfen.
  const ge = empty && gains(empty, after, mask);
  const isNew = px => {
    if (!empty) return true;
    let n = 0;
    for (const i of px) { const u = i + shift.dy * w + shift.dx, q = u * 4; if (Math.max(...[0, 1, 2].map(c => Math.abs(after.data[q + c] - empty.data[q + c] * ge[c]))) > thr) n++; }
    return n > px.length * .5;
  };
  const faint = components(D, w, h, Math.max(thr * .65, noise * 2.6), Math.max(6, 8 * mm * mm)); // auch schwach sichtbare Teile (Metall auf hellem Feld)
  const darts = [];
  if (area < .3) for (const px of groups) {
    if (px.length < 70 * mm * mm || px.length > 6500 * mm * mm) continue; // Krümel bzw. Hand
    let core = 0; for (const i of px) if (T[i] > thr) core++;
    if (core < Math.max(px.length * .3, 45 * mm * mm)) continue; // nur verrutschte Kanten
    if (!isNew(px)) continue;
    const t = locateTip(px, D, w, h, G, noise, thr, faint);
    if (t.len < Math.min(22 * mm, Math.max(6 * mm, t.vl * .4)) || (t.vl > 50 * mm && t.ratio < 1.5)) continue;
    const q = { x: t.p.x, y: t.p.y }, b = project(Hi, q.x, q.y);
    if (Math.hypot(b.x, b.y) > 285) continue;
    if (darts.some(d => Math.hypot(d.raw.x - b.x, d.raw.y - b.y) < 5)) continue; // Barrel und Flight desselben Pfeils
    darts.push({ raw: b, ...scored(b, geo), px: { x: q.x + shift.dx, y: q.y + shift.dy }, size: px.length, dir: t.dir, fit: t.fit, alt: t.rival ? (g => { const { n, m } = scored(g, geo); return { n, m }; })(project(Hi, t.rival.x, t.rival.y)) : null });
  }
  darts.sort((a, b) => b.size - a.size);
  return { darts: darts.filter((d, i) => (i === 0 || d.size > darts[0].size * .3) && !darts.some(q => q !== d && q.fit > d.fit - .3 && onBody(d, q, mm))).slice(0, 3), area, noise, shift, gain, mm };
}
/** Gemessene Lage auf die Normscheibe übertragen und werten. */
export function scored(b, geo) { const p = geo.map ? geo.map.to(b.x, b.y) : b; return { x: p.x, y: p.y, ...fieldAt(p.x, p.y), wire: wireDistance(p.x, p.y) }; }
/**
 * Nahaufnahme: misst die Spitze in stark vergrößerten Ausschnitten nach. before/after: gleich große Quadrate mit
 * s Bildpunkten je mm, Mitte = grob gefundene Spitze, after über mehrere Fotos gemittelt. dir: Richtung zum Flight.
 * Liefert die Verschiebung der Spitze in mm im Bild oder null, wenn die Nahaufnahme nichts Eindeutiges zeigt.
 */
export function closeTip(before, after, dir, s) {
  const n = before.width, c = (n - 1) / 2, { D, shift } = diffMap(before, after, new Uint8Array(n * n).fill(1)), S = box(D, n, n, Math.max(1, Math.round(s * .2)));
  const at = (t, q) => { const x = Math.round(c + (t * dir.x - q * dir.y) * s), y = Math.round(c + (t * dir.y + q * dir.x) * s); return x < 0 || y < 0 || x >= n || y >= n ? 0 : S[y * n + x]; };
  const mid = L => L.sort((a, b) => a - b)[L.length >> 1], back = []; for (let t = -10; t < 0; t += .5) for (const q of [-7, -5.5, 5.5, 7]) back.push(at(t, q));
  const noise = back.sort((a, b) => a - b)[back.length * .8 | 0], cut = Math.max(6, noise * 1.6);
  // Achse: Schwerpunkt jeder Querlinie durch Spitze und Barrel, Ausreißer verwerfen
  let P = []; for (let t = 1.5; t < 30; t += .5) { let w = 0, m = 0; for (let q = -3.2; q <= 3.2; q += .2) { const v = Math.max(0, at(t, q) - cut); w += v; m += v * q; } if (w > cut * 2) P.push([t, m / w]); }
  if (P.length < 20) return null;
  let a = 0, b = 0;
  for (let k = 0; k < 4; k++) { const N = P.length, st = P.reduce((u, p) => u + p[0], 0) / N, sq = P.reduce((u, p) => u + p[1], 0) / N; b = P.reduce((u, p) => u + (p[0] - st) * (p[1] - sq), 0) / P.reduce((u, p) => u + (p[0] - st) ** 2, 0); a = sq - b * st; const e = mid(P.map(p => Math.abs(p[1] - a - b * p[0]))), L = P.filter(p => Math.abs(p[1] - a - b * p[0]) <= Math.max(.35, e * 2.5)); if (L.length < 14 || L.length === N) break; P = L; }
  if (Math.abs(a) > 2.5 || Math.abs(b) > .25) return null;
  const line = t => Math.max(at(t, a + b * t - .35), at(t, a + b * t), at(t, a + b * t + .35)), body = []; for (let t = 2; t < 14; t += .5) body.push(line(t));
  const low = Math.max(cut, mid(body) * .3); let tip = null;
  // Über einem Draht hebt sich die Spitze oft nicht ab: kurze Lücken überspringen, wenn dahinter wieder ein Stück folgt
  for (let t = 6, gap = 0, run = 0; t > -9 && gap < 2.6; t -= .2) if (line(t) > low) { run += .2; if (gap < 1 || run > .9) { tip = t; gap = 0; } } else { run = 0; gap += .2; }
  if (tip == null || tip < -7) return null;
  if (tip > 3) tip = -1.1; // endet mitten im Pfeil: nur die Seitenlage übernehmen
  // Sichtbar endet die 2,3 mm dicke Stahlspitze am Rand des Einstichs, gewertet wird seine Mitte
  const q = a + b * tip; return { t: tip + 1.1 + (shift.dx * dir.x + shift.dy * dir.y) / s, q: q + (shift.dy * dir.x - shift.dx * dir.y) / s };
}
/** Liegt Fund d auf Schaft oder Flight von Pfeil q? */
const onBody = (d, q, mm) => { const x = d.px.x - q.px.x, y = d.px.y - q.px.y, a = (x * q.dir.x + y * q.dir.y) / mm, c = Math.abs(x * q.dir.y - y * q.dir.x) / mm; return a > 12 && a < 130 && c < 24; };
/** Anteil deutlich veränderter Pixel im Maskenbereich. */
export function changed(a, b, mask, thr = 26) {
  const g = gains(a, b, mask), { lo, hi } = range3(a); let n = 0, m = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] && lo[i * 4 + 3] === 255) {
    n++; const p = i * 4;
    for (let c = 0; c < 3; c++) if (b.data[p + c] - hi[p + c] * g[c] > thr || lo[p + c] * g[c] - b.data[p + c] > thr) { m++; break; }
  }
  return m / Math.max(1, n);
}
/** Größe des größten zusammenhängenden veränderten Flecks in Bildpunkten: ein schlanker Pfeil zählt, verstreutes Rauschen nicht. */
export function blob(a, b, mask, thr = 24) {
  const g = gains(a, b, mask), { lo, hi } = range3(a), w = a.width, D = new Float32Array(mask.length);
  for (let i = 0; i < mask.length; i++) if (mask[i] && lo[i * 4 + 3] === 255) for (let c = 0; c < 3; c++) { const v = b.data[i * 4 + c]; D[i] = Math.max(D[i], v - hi[i * 4 + c] * g[c], lo[i * 4 + c] * g[c] - v); }
  return components(D, w, a.height, thr, 3)[0]?.length || 0;
}
/** Maske: Scheibe plus Rand, in den die Pfeile hineinragen. */
export function boardMask(H, w, h, radius = 290) {
  const M = new Uint8Array(w * h), Hi = invert(H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = project(Hi, x, y); if (p.x * p.x + p.y * p.y < radius * radius) M[y * w + x] = 1; }
  return M;
}

/**
 * Beobachtet die Scheibe. grab(size) liefert den Kameraausschnitt mit längster Kante "size".
 * geoFor(img) liefert {H, pp, focal} passend zum Bild. anchor: Bild, zu dem H gehört; ohne Angabe das erste.
 * Jedes Bild wird erst auf den Anker zurückgerechnet, danach zählt nur noch, was sich auf der Scheibe ändert.
 * take() hält ein Foto in voller Kameraauflösung fest, patch(fotos, u, v, halb, n) liefert daraus einen vergrößerten Ausschnitt.
 * Ereignisse: dart, cleared, moving, still, blocked, lost (Scheibe nicht mehr zu verfolgen: neu suchen und relocate rufen)
 */
export class Watcher {
  constructor({ grab, geoFor, on, anchor, take, patch, small = 240, full = 900 }) {
    Object.assign(this, { grab, geoFor, on, take, patch, small, full, lostAt: 0 });
    this.reset(); if (anchor) this.follow(anchor);
  }
  follow(img) { const Hi = invert(this.geoFor(img).H), w = img.width; this.tracker = new Tracker(img, (u, v) => { const p = project(Hi, u * w - .5, v * w - .5); return p.x * p.x + p.y * p.y < 225 * 225; }); }
  /** Bewegung der Kamera seit der Eichung (auf die Breite des Ausschnitts normiert). */
  get motion() { return this.tracker?.M; }
  relocate(M) { this.tracker.M = M; this.lostAt = 0; this.prev = null; }
  /** Großes Bild passend zum kleinen s. Schlägt währenddessen etwas ein, gilt es nicht (sonst steckt der Pfeil schon in der Vorlage). */
  big(s, m, now) {
    const shot = this.take?.(this), f = this.grab(this.full, null, shot), raw = f && this.grab(this.small);
    if (raw && this.tracker.track(raw) && blob(s, steady(raw, this.tracker.M, this.empty?.s), m) < 1.5e-4 * s.width * s.height) { const M = this.tracker.refine(f), o = steady(f, M, this.empty?.f); if (shot) o.shot = { cv: shot, M }; return o; }
    this.lastMove = now; this.prev = null; return null;
  }
  /** Holt die Spitze aus den Fotos in voller Auflösung groß heran und misst sie dort nach. */
  closeUp(d, shots, geo, f, mm) {
    const old = this.ref.f.shot; if (!this.patch || !old || !shots.length) return d;
    try {
      const w = f.width, p = project(geo.H, d.raw.x, d.raw.y), s = 6, half = 32, n = half * 2 * s + 1, u = (p.x + .5) / w, v = (p.y + .5) / w, h = half * mm / w;
      const after = this.patch(shots, u, v, h, n), t = closeTip(this.patch([old], u, v, h, n), after, d.dir, s); let q = p;
      if (t) { q = { x: p.x + (t.t * d.dir.x - t.q * d.dir.y) * mm, y: p.y + (t.t * d.dir.y + t.q * d.dir.x) * mm }; d.raw = project(invert(geo.H), q.x, q.y); Object.assign(d, scored(d.raw, geo)); }
      const at = (x, y) => { const b = geo.map ? geo.map.from(x, y) : { x, y }, z = project(geo.H, b.x, b.y); return { x: ((z.x - p.x) / mm + half) * s, y: ((z.y - p.y) / mm + half) * s }; };
      d.photo = { img: after, at, tip: { x: ((q.x - p.x) / mm + half) * s, y: ((q.y - p.y) / mm + half) * s }, near: !!t };
    } catch (e) { console.error(e); }
    return d;
  }
  reset() { this.ref = this.empty = this.prev = null; this.count = 0; this.lastMove = 0; this.state = ''; this.blockedSince = 0; }
  set(s) { if (s !== this.state) { this.state = s; this.on(s); } }
  masks(img, key) {
    const k = key + img.width + 'x' + img.height;
    if (this['k' + key] !== k) { this['k' + key] = k; this['m' + key] = boardMask(this.geoFor(img).H, img.width, img.height); }
    return this['m' + key];
  }
  /** Gehört der Fund zum Flight oder Schaft eines gerade erkannten Pfeils? */
  part(d, now, mm) { return this.last?.some(q => now - q.t < 1500 && (onBody(d, q, mm) || Math.hypot(d.x - q.x, d.y - q.y) < 3)); }
  tick(now) {
    const raw = this.grab(this.small); if (!raw) return;
    if (!this.tracker) this.follow(this.grab(this.full));
    if (!this.tracker.track(raw)) { // Hand davor oder Kamera stark verschoben
      this.lastMove = now; this.prev = null; this.lostAt ||= now; this.set('blocked');
      if (now - this.lostAt > 1500) { this.lostAt = now; this.on('lost'); }
      return;
    }
    this.lostAt = 0;
    const s = steady(raw, this.tracker.M, this.empty?.s);
    const m = this.masks(s, 'S');
    if (!this.prev) { this.prev = s; this.lastMove = now; return; }
    const move = changed(this.prev, s, m, 34); this.prev = s;
    if (move > .004) { this.lastMove = now; this.votes = null; this.set('moving'); return; }
    if (now - this.lastMove < 350) return;
    if (!this.ref) {
      const f = this.big(s, m, now); if (!f) return;
      this.ref = this.empty = { s, f }; this.refAt = now; this.set('still'); return;
    }
    const diff = changed(this.ref.s, s, m);
    const spot = blob(this.ref.s, s, m), min = 1e-4 * s.width * s.height;
    // Scheibe wieder leer? Bei jedem ruhigen Bild prüfen, auch wenn die Pfeile einzeln gezogen wurden
    if (this.count && blob(this.empty.s, s, m) < Math.max(min * 2, Math.min(min * 6, blob(this.empty.s, this.ref.s, m) * .15))) {
      if (!this.gone) { this.gone = 1; return; }
      const cur = { s, f: this.big(s, m, now) }; if (!cur.f) return;
      this.gone = this.count = this.tries = this.seen = 0; this.votes = null; this.last = null; this.blockedSince = 0; this.ref = this.empty = cur; this.refAt = now; this.set('still'); this.on('cleared'); return;
    }
    this.gone = 0;
    if (spot < min) {
      this.tries = this.seen = 0; this.votes = null;
      this.blockedSince = 0; this.set('still');
      if (now - this.refAt > 4000) { // langsamen Lichtwechsel mitnehmen
        const f = this.big(s, m, now); if (!f) return; const was = this.ref; this.ref = { s, f }; this.refAt = now;
        if (this.empty === was || !this.count) this.empty = this.ref;
      }
      return;
    }
    if (!this.seen) { this.seen = 1; return; } // erst zählen, wenn der Fleck bleibt
    const f = this.big(s, m, now), cur = { s, f }; if (!f) return;
    if (diff > .3) {
      if (!this.blockedSince) this.blockedSince = now;
      this.set('blocked');
      if (now - this.blockedSince > 9000) { this.on('reset'); this.reset(); }
      return;
    }
    this.blockedSince = 0;
    // Wurde etwas entfernt (Bild nähert sich der leeren Scheibe)?
    if (this.count && spot > min * 3 && blob(this.empty.s, s, m) < blob(this.empty.s, this.ref.s, m) * .85 && changed(this.empty.s, s, m) < changed(this.empty.s, this.ref.s, m) - diff * .45) {
      this.ref = cur; this.refAt = now; this.set('still'); return;
    }
    let r = findDarts(this.ref.f, f, this.geoFor(f), this.masks(f, 'F'), this.count ? this.empty.f : null);
    if (!r.darts.length && r.area > .06) { this.set('blocked'); return; } // Hand oder Kopf im Bild
    // Nichts Eindeutiges: gleich noch einmal hinsehen, statt den Pfeil in die Vorlage zu übernehmen
    if (!r.darts.length && (this.tries = (this.tries || 0) + 1) < 6) { this.lastMove = now; return; }
    // Mehrfach messen: Pfeile schwingen nach dem Einschlag, einzelne Bilder rauschen. Zwei übereinstimmende Bilder genügen, sonst entscheidet die Mehrheit.
    if (r.darts.length) {
      const L = this.votes ||= []; r.shot = f.shot; L.push(r); const gap = (a, b) => a.darts.length !== b.darts.length ? 99 : Math.max(...a.darts.map(d => Math.min(...b.darts.map(q => Math.hypot(d.x - q.x, d.y - q.y)))));
      const same = L.slice(0, -1).find(q => gap(q, r) < 1.5);
      if (!same && L.length < 5) return;
      const pick = same ? r : L.map(a => ({ a, s: L.reduce((t, b) => t + Math.min(30, gap(a, b)), 0) })).sort((x, y) => x.s - y.s)[0].a, peers = L.filter(q => gap(pick, q) < 1.5 && gap(q, pick) < 1.5);
const geo = this.geoFor(f), shots = peers.map(q => q.shot).filter(Boolean);
      r = { ...pick, darts: pick.darts.map(d => {
        const m = peers.map(q => q.darts.reduce((x, y) => Math.hypot(y.x - d.x, y.y - d.y) < Math.hypot(x.x - d.x, x.y - d.y) ? y : x).raw), raw = { x: m.reduce((t, q) => t + q.x, 0) / m.length, y: m.reduce((t, q) => t + q.y, 0) / m.length };
        return this.closeUp({ ...d, raw, ...scored(raw, geo) }, shots, geo, f, pick.mm);
      }) };
    }
    this.votes = null; this.tries = 0; this.ref = cur; this.refAt = now;
    for (const d of r.darts) {
      if (this.part(d, now, r.mm)) continue;
      this.last = [...(this.last || []).filter(q => now - q.t < 1500), { ...d, t: now }]; this.count++; this.on('dart', d);
    }
    this.set('still');
  }
}
/** Wie schräg blickt die Kamera? Sichtbare Länge eines 100-mm-Pfeils relativ zur Scheibe (0 = frontal). */
export function obliqueness(H, pp, focal) {
  const v = normalDir(H, pp, focal)(0, 0), c = project(H, 0, 0), a = project(H, 100, 0), b = project(H, 0, 100);
  return Math.hypot(v.x, v.y) / Math.sqrt(Math.hypot(a.x - c.x, a.y - c.y) * Math.hypot(b.x - c.x, b.y - c.y));
}
