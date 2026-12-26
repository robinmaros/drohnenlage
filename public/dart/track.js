// Bildstabilisierung: folgt der Scheibe, wenn die Kamera wackelt, verrutscht oder nachfokussiert.
// Lucas-Kanade (invers-kompositionell) gegen ein festes Ankerbild. Koordinaten sind auf die Bildbreite normiert.
import { solve, invert } from './vision.js';
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const mul = (A, B) => [0, 3, 6].flatMap(r => [0, 1, 2].map(c => A[r] * B[c] + A[r + 1] * B[c + 3] + A[r + 2] * B[c + 6]));
const unit = M => M.map(v => v / M[8]);
function gray(img) { const n = img.width * img.height, g = new Float32Array(n), D = img.data; for (let i = 0; i < n; i++) g[i] = D[i * 4] * .3 + D[i * 4 + 1] * .5 + D[i * 4 + 2] * .2; return { g, w: img.width, h: img.height }; }
function half({ g, w, h }) { const W = w >> 1, H = h >> 1, o = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = 2 * y * w + 2 * x; o[y * W + x] = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) / 4; } return { g: o, w: W, h: H, k: 2 }; }
/** Kontrastreiche, gleichmäßig verteilte Punkte des Ankers mit ihren Ableitungen nach den 8 Bewegungsgrößen. */
function points(L, scale, use) {
  const { g, w, h } = L, P = [], cell = Math.max(3, Math.round(w / 40)), per = Math.max(2, Math.round(cell * cell / 9));
  for (let cy = 1; cy < h - 1; cy += cell) for (let cx = 1; cx < w - 1; cx += cell) {
    const c = [];
    for (let y = cy; y < Math.min(h - 1, cy + cell); y++) for (let x = cx; x < Math.min(w - 1, cx + cell); x++) {
      const i = y * w + x, u = (x + .5) * scale, v = (y + .5) * scale; if (!use(u, v)) continue;
      const gx = (g[i + 1] - g[i - 1]) / 2 / scale, gy = (g[i + w] - g[i - w]) / 2 / scale, m = Math.hypot(gx, gy) * scale;
      if (m > 4) c.push({ m, u, v, t: g[i], gx, gy });
    }
    c.sort((a, b) => b.m - a.m); P.push(...c.slice(0, per));
  }
  const n = P.length, J = new Float32Array(n * 8), T = new Float32Array(n), U = new Float32Array(n), V = new Float32Array(n);
  P.forEach((p, i) => { const x = p.u - .5, y = p.v - .5, q = -(p.gx * x + p.gy * y); J.set([p.gx, p.gy, p.gx * x, p.gy * x, p.gx * y, p.gy * y, q * x, q * y], i * 8); T[i] = p.t; U[i] = p.u; V[i] = p.v; });
  return { n, J, T, U, V };
}
export class Tracker {
  /** anchor: Bild der ruhigen Scheibe; use(u,v): gehört der Punkt zur Scheibe? (normierte Koordinaten) */
  constructor(anchor, use = () => true) { this.M = I3; this.quality = 1; this.use = use; this.base = gray(anchor); this.sets = {}; this.aspect = anchor.height / anchor.width; }
  set(w) { // Ankerpunkte passend zur Bildbreite
    return this.sets[w] ||= (() => { let L = this.base; const W0 = L.w; while (L.w >= w * 1.5) L = half(L); return points(L, 1 / W0 * (W0 / L.w | 0), this.use); })();
  }
  run(L, scale, M, dof, iters) {
    const S = this.set(L.w), { n, J, T, U, V } = S, { g, w, h } = L, R = new Float32Array(n), X = new Float32Array(n); let share = 0;
    if (n < 40) return { M, share };
    let gain = 1, bias = 0, tol = 60;
    for (let k = 0; k < iters; k++) {
      let ok = 0;
      for (let i = 0; i < n; i++) {
        const u = U[i], v = V[i], z = M[6] * u + M[7] * v + M[8], x = (M[0] * u + M[1] * v + M[2]) / z / scale - .5, y = (M[3] * u + M[4] * v + M[5]) / z / scale - .5;
        if (!(x >= 0 && y >= 0 && x < w - 1 && y < h - 1)) { X[i] = NaN; continue; }
        const a = x | 0, b = y | 0, p = x - a, q = y - b, j = b * w + a; ok++;
        X[i] = (g[j] * (1 - p) + g[j + 1] * p) * (1 - q) + (g[j + w] * (1 - p) + g[j + w + 1] * p) * q;
      }
      if (ok < n * .4) return { M, share: 0 };
      // Helligkeit und Kontrast angleichen, Ausreißer (Pfeile, Hand) ausnehmen
      for (let t = 0; t < 2; t++) { let c = 0, sx = 0, st = 0, xx = 0, xt = 0; for (let i = 0; i < n; i++) if (X[i] === X[i] && Math.abs(X[i] * gain + bias - T[i]) < tol * 1.5) { c++; sx += X[i]; st += T[i]; xx += X[i] * X[i]; xt += X[i] * T[i]; } const d = c * xx - sx * sx; if (c > 30 && d > 1) { gain = Math.min(1.8, Math.max(.55, (c * xt - sx * st) / d)); bias = (st - gain * sx) / c; } }
      const abs = []; for (let i = 0; i < n; i++) { R[i] = X[i] * gain + bias - T[i]; if (i % 3 === 0 && R[i] === R[i]) abs.push(Math.abs(R[i])); }
      abs.sort((a, b) => a - b); tol = Math.min(70, Math.max(12, abs[abs.length >> 1] * 4));
      const A = Array.from({ length: dof }, () => new Array(dof).fill(0)), B = new Array(dof).fill(0); let inl = 0;
      for (let i = 0; i < n; i++) {
        const r = R[i]; if (!(Math.abs(r) < tol)) continue; const q = 1 - (r / tol) ** 2, W = q * q; if (Math.abs(r) < 22) inl++;
        for (let a = 0; a < dof; a++) { const ja = J[i * 8 + a] * W; B[a] += ja * r; for (let b = a; b < dof; b++) A[a][b] += ja * J[i * 8 + b]; }
      }
      share = inl / n;
      for (let a = 0; a < dof; a++) { A[a][a] *= 1.0001; for (let b = 0; b < a; b++) A[a][b] = A[b][a]; }
      const d = solve(A, B); if (!d) return { M, share: 0 }; while (d.length < 8) d.push(0);
      // Änderung um den Bildmittelpunkt
      const W = mul(mul([1, 0, .5, 0, 1, .5, 0, 0, 1], [1 + d[2], d[4], d[0], d[3], 1 + d[5], d[1], d[6], d[7], 1]), [1, 0, -.5, 0, 1, -.5, 0, 0, 1]);
      M = unit(mul(M, invert(W)));
      if (Math.hypot(d[0], d[1]) + .5 * Math.hypot(d[2], d[3], d[4], d[5]) < .00004) break;
    }
    return { M, share };
  }
  /** Lage der Scheibe im Bild: M bildet Ankerkoordinaten auf aktuelle Koordinaten ab. */
  track(img) {
    const L = [gray(img)]; while (L.at(-1).w > 90) L.push(half(L.at(-1)));
    const pass = M => { for (let i = L.length - 1; i >= 0; i--) { const r = this.run(L[i], (1 << i) / L[0].w, M, i === L.length - 1 ? 6 : 8, i ? 8 : 12); if (!r.share) return r; M = r.M; if (!i) return r; } };
    let r = pass(this.M);
    if (r.share < .6) { // Sprung: grob verschoben neu ansetzen
      const c = L.at(-1), s = (1 << L.length - 1) / L[0].w, S = this.set(c.w); let best = null;
      for (let dy = -.12; dy <= .121; dy += .02) for (let dx = -.12; dx <= .121; dx += .02) {
        const M = mul([1, 0, dx, 0, 1, dy, 0, 0, 1], this.M); let e = 0, k = 0;
        for (let i = 0; i < S.n; i += 3) { const u = S.U[i], v = S.V[i], z = M[6] * u + M[7] * v + M[8], x = (M[0] * u + M[1] * v + M[2]) / z / s | 0, y = (M[3] * u + M[4] * v + M[5]) / z / s | 0; if (x < 0 || y < 0 || x >= c.w || y >= c.h) continue; e += Math.min(50, Math.abs(c.g[y * c.w + x] - S.T[i])); k++; }
        if (k > S.n / 6 && (!best || e / k < best.e)) best = { e: e / k, M };
      }
      const q = best && pass(best.M); if (q && q.share > r.share) r = q;
    }
    this.quality = r.share; const m = r.M, area = Math.abs(m[0] * m[4] - m[1] * m[3]);
    this.ok = r.share > .5 && area > .5 && area < 2 && m.every(Number.isFinite); if (this.ok) this.M = m;
    return this.ok;
  }
  /** Feinschliff im großen Bild. */
  refine(img) { let L = gray(img), k = 1; while (L.w > 640) { L = half(L); k *= 2; } const r = this.run(L, k / img.width, this.M, 8, 6); return r.share > .45 ? r.M : this.M; }
}
/** Holt das Bild auf die Lage des Ankers zurück. Was außerhalb des Kamerabilds liegt, kommt aus fill oder bleibt durchsichtig (Alpha 0) und zählt nicht mit. */
export function steady(img, M, fill) {
  const { width: w, height: h, data: D } = img, o = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + .5) / w, v = (y + .5) / w, z = M[6] * u + M[7] * v + M[8], X = (M[0] * u + M[1] * v + M[2]) / z * w - .5, Y = (M[3] * u + M[4] * v + M[5]) / z * w - .5, i = (y * w + x) * 4;
    const a = X | 0, b = Y | 0, j = (b * w + a) * 4, k = j + w * 4;
    if (!(X >= 0 && Y >= 0 && X < w - 1 && Y < h - 1) || D[j + 3] + D[j + 7] + D[k + 3] + D[k + 7] < 1020) { if (fill) for (let c = 0; c < 4; c++) o[i + c] = fill.data[i + c]; continue; }
    const p = X - a, q = Y - b, A = (1 - p) * (1 - q), B = p * (1 - q), C = (1 - p) * q, E = p * q;
    for (let c = 0; c < 3; c++) o[i + c] = D[j + c] * A + D[j + 4 + c] * B + D[k + c] * C + D[k + 4 + c] * E; o[i + 3] = 255;
  }
  return { data: o, width: w, height: h };
}
