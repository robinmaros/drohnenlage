'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');

/** 8-Bit-Graustufen-BMP: ohne Kompression, dadurch schnell zu erzeugen und zu lesen. */
function grayBmp(px, w, h) {
  const stride = (w + 3) & ~3, off = 54 + 1024, buf = Buffer.alloc(off + stride * h);
  buf.write('BM'); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(off, 10);
  buf.writeUInt32LE(40, 14); buf.writeInt32LE(w, 18); buf.writeInt32LE(h, 22);
  buf.writeUInt16LE(1, 26); buf.writeUInt16LE(8, 28); buf.writeUInt32LE(stride * h, 34); buf.writeUInt32LE(256, 46);
  for (let i = 0; i < 256; i++) { buf[54 + i * 4] = buf[55 + i * 4] = buf[56 + i * 4] = i; }
  for (let y = 0; y < h; y++) Buffer.from(px.buffer, px.byteOffset + y * w, w).copy(buf, off + (h - 1 - y) * stride);
  return buf;
}

/**
 * Findet Beschriftungskästen: waagerechte Streifen, in denen eine Hintergrundfarbe fast
 * unverändert bleibt und von Textpixeln unterbrochen wird. Damit muss nicht der ganze
 * Bildschirm durch die Texterkennung.
 */
function findLabels(bgra, w, h) {
  // Halbtransparente Kästen schwanken in der Farbe: mit steigender Toleranz suchen
  const out = [];
  const cover = (a, b) => {
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return ox > 0 && oy > 0 ? (ox * oy) / Math.min(a.w * a.h, b.w * b.h) : 0;
  };
  for (const tol of [21, 48, 84]) for (const b of scan(bgra, w, h, tol)) {
    // Ein breiterer Kasten um Bruchstücke herum ist meist die ganze Beschriftung: beide lesen, der bessere Treffer gewinnt
    if (!out.some((o) => cover(o, b) > 0.25 && !(b.w > o.w * 1.3 && b.h >= o.h * 0.8 && b.h < o.h * 2.2))) out.push(b);
  }
  return out.slice(0, 90);
}

function scan(bgra, w, h, tol) {
  const minH = Math.round(h * 0.013), maxH = Math.round(h * 0.05), minW = Math.round(h * 0.045), maxW = Math.round(w * 0.45);
  const at = (x, y) => (y * w + x) * 4;
  const near = (a, b) => Math.abs(bgra[a] - bgra[b]) + Math.abs(bgra[a + 1] - bgra[b + 1]) + Math.abs(bgra[a + 2] - bgra[b + 2]) <= tol;
  // 1) Läufe gleicher Farbe pro Zeile (oberer/unterer Innenrand eines Kastens ist textfrei)
  const runs = [];
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 1; x <= w; x++) {
      if (x < w && near(at(x, y), at(s, y))) continue;
      if (x - s >= minW && x - s <= maxW) runs.push({ y, x0: s, x1: x, c: at((s + x) >> 1, y) });
      s = x;
    }
  }
  // 2) Oberen und unteren Rand gleicher Breite und Farbe zu Kästen verbinden
  const byX = new Map(), boxes = [];
  for (const r of runs) {
    let hit = null;
    for (let k = (r.x0 >> 2) - 1; k <= (r.x0 >> 2) + 1; k++) for (const o of byX.get(k) || []) {
      if (Math.abs(o.x0 - r.x0) <= 3 && Math.abs(o.x1 - r.x1) <= 3 && r.y - o.last <= maxH && near(o.c, r.c)) { if (!hit || o.last > hit.last) hit = o; }
    }
    if (hit) { hit.last = r.y; hit.n++; if (r.y - hit.y0 > maxH) hit.big = true; } else {
      const o = { x0: r.x0, x1: r.x1, y0: r.y, last: r.y, c: r.c, n: 1 };
      const k = r.x0 >> 2; if (!byX.has(k)) byX.set(k, []); byX.get(k).push(o); boxes.push(o);
    }
  }
  return boxes.filter((b) => !b.big && b.last - b.y0 >= minH && b.last - b.y0 <= maxH)
    .map((b) => ({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.last - b.y0 + 1, c: b.c }))
    // Text hat viele harte Kanten; Flächen und Bodentextur nicht
    .filter((b) => {
      if (b.w < b.h * 1.5) return false;
      let edge = 0, all = 0;
      for (let y = b.y + 2; y < b.y + b.h - 2; y += 2) for (let x = b.x + 3; x < b.x + b.w - 5; x++) {
        const i = at(x, y), j = at(x + 2, y); all++;
        if (Math.abs(bgra[i] - bgra[j]) + Math.abs(bgra[i + 1] - bgra[j + 1]) + Math.abs(bgra[i + 2] - bgra[j + 2]) > 110) edge++;
      }
      return edge / all > 0.07 && edge / all < 0.7;
    });
}

/** Häufigste Farbe im Kasten (grob gerastert), also die Kastenfläche und nicht Rahmen oder Text. */
function background(bgra, w, b) {
  const hist = new Map();
  for (let y = b.y + 2; y < b.y + b.h - 2; y++) for (let x = b.x + 2; x < b.x + b.w - 2; x++) {
    const i = (y * w + x) * 4, k = (bgra[i] >> 5) << 10 | (bgra[i + 1] >> 5) << 5 | bgra[i + 2] >> 5;
    let e = hist.get(k); if (!e) hist.set(k, e = [0, 0, 0, 0]);
    e[0] += bgra[i]; e[1] += bgra[i + 1]; e[2] += bgra[i + 2]; e[3]++;
  }
  let best = [0, 0, 0, 1];
  for (const e of hist.values()) if (e[3] > best[3]) best = e;
  return [best[0] / best[3], best[1] / best[3], best[2] / best[3]];
}

/** Schreibt Kästen als schwarzen Text auf weißem Grund untereinander auf ein Blatt. */
function sheet(bgra, w, labels) {
  const target = 34, gap = 22, padX = 24;
  const items = labels.map((b) => { const s = Math.max(1, Math.min(3, target / b.h * 1.25)); return { b, s, w: Math.ceil(b.w * s), h: Math.ceil(b.h * s) }; });
  const W = Math.max(200, ...items.map((i) => i.w)) + padX * 2;
  const H = items.reduce((a, i) => a + i.h + gap, gap);
  const px = new Uint8Array(W * H).fill(255);
  let y0 = gap;
  for (const it of items) {
    const { b, s } = it, c = background(bgra, w, b);
    const dist = (x, y) => { const i = (y * w + x) * 4; return Math.abs(bgra[i] - c[0]) + Math.abs(bgra[i + 1] - c[1]) + Math.abs(bgra[i + 2] - c[2]); };
    // Kontrast und Textfarbe aus den am stärksten abweichenden Pixeln
    const ds = [];
    for (let y = b.y + 2; y < b.y + b.h - 2; y++) for (let x = b.x + 3; x < b.x + b.w - 3; x++) { const d = dist(x, y); if (d > 40) ds.push([d, (y * w + x) * 4]); }
    ds.sort((p, q) => q[0] - p[0]);
    const topN = ds.slice(0, Math.max(5, Math.floor(ds.length * 0.25)));
    const max = topN.length ? topN[topN.length >> 1][0] : 1;
    it.color = [2, 1, 0].map((k) => Math.round(topN.reduce((a, [, i]) => a + bgra[i + k], 0) / (topN.length || 1)));
    for (let y = 0; y < it.h; y++) for (let x = 0; x < it.w; x++) {
      const fx = Math.min(b.w - 1.001, x / s), fy = Math.min(b.h - 1.001, y / s), ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy;
      const X = b.x + ix, Y = b.y + iy, X1 = Math.min(b.x + b.w - 1, X + 1), Y1 = Math.min(b.y + b.h - 1, Y + 1);
      const d = (dist(X, Y) * (1 - ax) + dist(X1, Y) * ax) * (1 - ay) + (dist(X, Y1) * (1 - ax) + dist(X1, Y1) * ax) * ay;
      if (X < b.x + 2 || Y < b.y + 2 || X > b.x + b.w - 3 || Y > b.y + b.h - 3) continue; // Rahmen weglassen
      px[(y0 + y) * W + padX + x] = 255 - Math.min(255, d / max * 255);
    }
    it.y0 = y0; it.y1 = y0 + it.h;
    y0 += it.h + gap;
  }
  return { bmp: grayBmp(px, W, H), items };
}

class Ocr {
  constructor() { this.ready = null; }

  init() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const { createWorker, PSM } = require('tesseract.js');
      const root = path.join(__dirname, '..', '..', 'node_modules', '@tesseract.js-data');
      // Beide Sprachdateien an einen Ort legen, den tesseract.js offline lesen kann
      const dir = path.join(os.tmpdir(), 'poe2-build-overlay-ocr');
      fs.mkdirSync(dir, { recursive: true });
      for (const l of ['eng', 'deu']) {
        const from = path.join(root, l, '4.0.0_best_int', `${l}.traineddata.gz`), to = path.join(dir, `${l}.traineddata.gz`);
        if (fs.existsSync(to) && fs.statSync(to).size === fs.statSync(from).size) continue;
        fs.copyFileSync(from, `${to}.${process.pid}`); fs.renameSync(`${to}.${process.pid}`, to);
      }
      const w = await createWorker(['eng', 'deu'], 1, { langPath: dir, cachePath: dir, gzip: true, cacheMethod: 'none' });
      await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, user_defined_dpi: '150' });
      return w;
    })();
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }

  /** Bildschirminhalt (BGRA) -> [{text, box, color}] in Bildkoordinaten. */
  async read(bgra, w, h) {
    const labels = findLabels(bgra, w, h);
    const worker = labels.length ? await this.init() : null;
    const out = [];
    // Jeder Kasten einzeln: ein falsch erkannter Kasten kann so die anderen nicht stören
    for (const b of labels) {
      const { bmp, items: [it] } = sheet(bgra, w, [b]);
      const { data } = await worker.recognize(bmp);
      const text = data.text.trim().replace(/\s+/g, ' ');
      // Die Sicherheit von Tesseract taugt hier nicht als Filter (richtige Namen mit Wert 6); der Abgleich mit der Itemliste schon
      if (text) out.push({ text, color: it.color, box: { x: b.x, y: b.y, w: b.w, h: b.h } });
    }
    return out;
  }

  async stop() { try { (await this.ready)?.terminate(); } catch { /* schon beendet */ } }
}

module.exports = { Ocr, findLabels, sheet };
