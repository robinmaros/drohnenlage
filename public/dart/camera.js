// Kamera: Videostrom, Ausschnitte für die Erkennung und Eichung.
import { mul } from './track.js';
import { project, rescale, Watcher, obliqueness, invert, measureBoard } from './vision.js';
import { ls } from './store.js';

export const cam = { stream: null, video: null, H: null, W: 0, Ht: 0, watcher: null, timer: 0, device: null, zoom: null, hw: 1, torch: null, light: false, lenses: [] };
export const saved = () => ls.get('cal');

/** Öffnet die Kamera. device: Objektiv; ohne Angabe das zuletzt eingerichtete. */
export async function openCamera(device) {
  const c = saved();
  if (cam.stream?.active && !device && (!c?.device || c.device === cam.device)) { await applySaved(); return; }
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Dieser Browser gibt die Kamera nicht frei. Öffne die Seite in Safari oder Chrome über https.');
  const want = device || c?.device, size = { width: { ideal: 2560 }, height: { ideal: 1440 }, frameRate: { ideal: 30 } };
  stopTracks();
  try {
    const get = v => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...size, ...v } });
    cam.stream = want ? await get({ deviceId: { exact: want } }).catch(e => { if (e.name === 'NotAllowedError') throw e; return get({ facingMode: { ideal: 'environment' } }); }) : await get({ facingMode: { ideal: 'environment' } });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'Kein Zugriff auf die Kamera. Erlaube sie in den Browser-Einstellungen. In der Claude-App geht es nicht: Öffne den Link dann in Safari oder Chrome.'
      : e.name === 'NotFoundError' ? 'An diesem Gerät ist keine Kamera.' : 'Die Kamera lässt sich nicht starten. Läuft sie noch in einer anderen App?');
  }
  const v = cam.video ||= Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true });
  v.setAttribute('playsinline', ''); v.srcObject = cam.stream;
  await v.play().catch(() => {});
  for (let i = 0; i < 50 && !v.videoWidth; i++) await new Promise(r => setTimeout(r, 100));
  if (!v.videoWidth) throw new Error('Die Kamera liefert kein Bild.');
  size1(); cam.locked = cam.ready = false;
  const t = cam.stream.getVideoTracks()[0], caps = t.getCapabilities?.() || {}, set = t.getSettings?.() || {};
  cam.device = set.deviceId || want || null; cam.light = false; cam.torch = !!caps.torch;
  cam.zoom = caps.zoom?.max > caps.zoom?.min ? { min: caps.zoom.min, max: Math.min(caps.zoom.max, 8) } : null; cam.hw = set.zoom || 1;
  const s = cam.stream; t.addEventListener('ended', () => { if (cam.stream === s) { stopWatch(); cam.stream = null; } });
  cam.lenses = (await navigator.mediaDevices.enumerateDevices?.().catch(() => []) || []).filter(d => d.kind === 'videoinput' && d.deviceId);
  await applySaved();
}
/** Bildgröße übernehmen; sie wechselt, wenn das Handy gedreht wird. */
export function size1() { const v = cam.video, ch = v.videoWidth && (v.videoWidth !== cam.W || v.videoHeight !== cam.Ht); if (ch) { cam.W = v.videoWidth; cam.Ht = v.videoHeight; } return ch; }
const constrain = o => cam.stream?.getVideoTracks()[0].applyConstraints({ advanced: [o] });
async function applySaved() {
  const c = saved(); if (!c || (c.device && c.device !== cam.device)) return;
  if (cam.zoom && c.hw && c.hw !== cam.hw) await hwZoom(c.hw);
  if (cam.torch && !!c.light !== cam.light) await setLight(!!c.light);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rear = () => cam.lenses.filter(d => !/front|vorder|user|selfie|facetime|frontal|innen/i.test(d.label));
/** Probiert die Rückkameras durch und nimmt die, in der die Scheibe am größten und deutlichsten ist. */
export async function bestLens(step) {
  const L = rear().slice(0, 4), first = cam.device; if (L.length < 2 || !first) return;
  const rate = async () => {
    await sleep(500); size1(); let best = 0;
    for (let k = 0; k < 2; k++) {
      const r = await detect(cam.video, { x: 0, y: 0, w: cam.W, h: cam.Ht }, true).catch(() => null); if (!r?.ok) continue;
      const P = [0, 90, 180, 270].map(a => project(r.H, 200 * Math.sin(a * Math.PI / 180), 200 * Math.cos(a * Math.PI / 180))), whole = P.every(p => p.x > 0 && p.y > 0 && p.x < cam.W && p.y < cam.Ht);
      best = Math.max(best, Math.min(P[1].x - P[3].x, P[2].y - P[0].y) * r.score * (whole ? 1 : .3)); break;
    }
    return best;
  };
  let top = { id: first, v: await rate() * 1.15 }, k = 1; // Wechsel nur, wenn es sich lohnt
  for (const d of L) if (d.deviceId !== first) { if (step(++k, L.length) === false) break; try { await openCamera(d.deviceId); const v = cam.device === d.deviceId ? await rate() : 0; if (v > top.v) top = { id: d.deviceId, v }; } catch { /* Linse nicht nutzbar */ } }
  if (cam.device !== top.id || !cam.stream) await openCamera(top.id);
}
function sharpness() { const x = canvas('sh', 240, Math.round(240 * cam.Ht / cam.W)); x.drawImage(cam.video, 0, 0, x.canvas.width, x.canvas.height); const D = x.getImageData(0, 0, x.canvas.width, x.canvas.height).data; let e = 0; for (let i = 4; i < D.length; i += 4) e += (D[i + 1] - D[i - 3]) ** 2; return e; }
/** Hält die Schärfe fest, damit der Autofokus nicht bei jeder Erschütterung pumpt. Wird es unscharf, wieder automatisch. */
export async function lockFocus(on = true) {
  const t = cam.stream?.getVideoTracks()[0], caps = t?.getCapabilities?.(); if (!caps?.focusMode?.includes('manual')) return;
  try {
    if (!on) { if (cam.locked) await constrain({ focusMode: 'continuous' }); cam.locked = false; return; }
    const dist = t.getSettings().focusDistance; if (!(dist > 0) || cam.locked) return;
    const was = sharpness(); await constrain({ focusMode: 'manual', focusDistance: dist }); cam.locked = true;
    await sleep(700); if (cam.stream?.getVideoTracks()[0] === t && sharpness() < was * .7) { await constrain({ focusMode: 'continuous' }); cam.locked = false; }
  } catch { cam.locked = false; }
}
let zJob = null, zNext = null;
/** Zoom der Kamera selbst (echte Vergrößerung, wo das Gerät es anbietet). */
export function hwZoom(z) {
  if (!cam.zoom) return Promise.resolve();
  zNext = cam.hw = Math.min(cam.zoom.max, Math.max(cam.zoom.min, z));
  return zJob ||= (async () => { while (zNext != null) { const n = zNext; zNext = null; try { await constrain({ zoom: n }); } catch { cam.zoom = null; cam.hw = 1; zNext = null; } } zJob = null; })();
}
export async function setLight(on) { try { await constrain({ torch: on }); cam.light = on; } catch { cam.torch = false; } }
function stopTracks() { cam.stream?.getTracks().forEach(t => t.stop()); cam.stream = null; }
export function closeCamera() { stopWatch(); stopTracks(); cam.light = false; if (cam.video) cam.video.srcObject = null; }

const cv = {};
function canvas(k, w, h) { const c = cv[k] ||= document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c.getContext('2d', { willReadFrequently: true }); }
/** Einzelbild als Leinwand. */
export function still() { const c = document.createElement('canvas'); c.width = cam.W; c.height = cam.Ht; c.getContext('2d').drawImage(cam.video, 0, 0); return c; }

/** Ausschnitt um die Scheibe samt Pfeilen. */
export function crop(H = cam.H, rad = 265) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let a = 0; a < 360; a += 10) { const p = project(H, rad * Math.sin(a * Math.PI / 180), rad * Math.cos(a * Math.PI / 180)); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(cam.W, Math.ceil(x1)); y1 = Math.min(cam.Ht, Math.ceil(y1));
  return { x: x0, y: y0, w: Math.max(40, x1 - x0), h: Math.max(40, y1 - y0) };
}
const pp = () => ({ x: cam.W / 2, y: cam.Ht / 2 }), focal = () => Math.max(cam.W, cam.Ht) * .85 * Math.max(.5, cam.hw || 1);
export const angleOk = H => obliqueness(H, pp(), focal()) > .25;

let worker, seq = 0; const waiting = new Map();
function ask(img, quick, seed) {
  return new Promise(ok => {
    const here = async () => { const { detectBoard } = await import('./vision.js'); await new Promise(r => setTimeout(r, 60)); ok(detectBoard(img, quick, seed)); };
    if (worker === null) return here();
    try {
      if (!worker) {
        worker = new Worker(new URL('./vision-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = e => { waiting.get(e.data.id)?.ok(e.data.r); waiting.delete(e.data.id); };
        worker.onerror = () => { worker = null; const w = [...waiting.values()]; waiting.clear(); w.forEach(q => q.here()); };
      }
      const id = ++seq; waiting.set(id, { ok, here }); worker.postMessage({ id, quick, seed, img: { data: img.data, width: img.width, height: img.height } });
    } catch { worker = null; here(); }
  });
}
/** Sucht die Scheibe im sichtbaren Ausschnitt (Hintergrundprozess). Liefert H in Koordinaten des ganzen Bildes. */
export async function detect(src, view, quick = false, seed = null) {
  const x = Math.max(0, Math.floor(view.x)), y = Math.max(0, Math.floor(view.y)), w = Math.min(cam.W, Math.ceil(view.x + view.w)) - x, h = Math.min(cam.Ht, Math.ceil(view.y + view.h)) - y;
  const s = Math.min(1, (quick ? 480 : 1920) / Math.max(w, h)), W = Math.round(w * s), H = Math.round(h * s), c = canvas(quick ? 'dq' : 'df', W, H);
  c.imageSmoothingQuality = 'high'; c.drawImage(src, x, y, w, h, 0, 0, W, H);
  const img = c.getImageData(0, 0, W, H);
  const local = H => rescale(H, s, x - .5 + .5 / s, y - .5 + .5 / s);
  if (!seed && !quick) seed = (await detect(src, view, true))?.H; // erst grob, dann genau
  let r = seed && await ask(img, quick, local(seed));
  if (!r?.ok) r = await ask(img, quick, null);
  if (!r) return null;
  return { ...r, H: rescale(r.H, 1 / s, -(x - .5 + .5 / s) * s, -(y - .5 + .5 / s) * s).map((v, _, a) => v / a[8]) };
}
/** H gehört zu genau diesem Standbild. */
export function setCalibration(H, img) { cam.H = H; cam.anchor = img; try { cam.map = measureBoard(img.getContext('2d').getImageData(0, 0, img.width, img.height), H); } catch { cam.map = null; } cam.ready = true; ls.set('cal', { H, W: cam.W, Ht: cam.Ht, t: Date.now(), device: cam.device, hw: cam.zoom ? cam.hw : null, light: cam.light }); }
/** Sucht die Scheibe ausgehend von der letzten Einrichtung. Das Handy darf inzwischen anders stehen. */
export async function locate() {
  const c = saved(); if (!c) return false;
  for (let k = 0; k < 2; k++) {
    if (k) await sleep(400); size1(); const img = still(), v = { x: 0, y: 0, w: cam.W, h: cam.Ht };
    const r = await detect(img, v, false, c.W === cam.W && c.Ht === cam.Ht ? c.H : null).catch(() => null);
    if (r?.ok) { setCalibration(r.H, img); return true; }
  }
  return false;
}
/** Aktuelle Lage der Scheibe im Kamerabild, Verrutschen eingerechnet. */
export const liveH = () => cam.where?.() || cam.H;

export function startWatch(on) {
  stopWatch(); const c0 = crop(cam.H, 300), c = { ...c0 };
  const grab = (size, src, shot) => {
    if (!src && !shot && (!cam.video.videoWidth || cam.video.paused)) { cam.video.play().catch(() => {}); return null; }
    const q = src ? c0 : c, s = Math.min(1, size / Math.max(c.w, c.h)), w = Math.round(c.w * s), h = Math.round(c.h * s), x = canvas('g' + size, w, h);
    x.imageSmoothingQuality = 'high'; x.clearRect(0, 0, w, h); if (shot) x.drawImage(shot, 0, 0, w, h); else x.drawImage(src || cam.video, q.x, q.y, c.w, c.h, 0, 0, w, h); return x.getImageData(0, 0, w, h);
  };
  // Fotos in voller Auflösung; Leinwände, die niemand mehr braucht, werden wiederverwendet
  const pool = [];
  const take = w => {
    if (!cam.video.videoWidth || cam.video.paused) return null;
    const used = new Set([w.ref, w.empty].map(q => q?.f.shot?.cv).concat((w.votes || []).map(q => q.shot?.cv)));
    let cv = pool.find(q => !used.has(q)); if (!cv) { cv = document.createElement('canvas'); cv.width = c.w; cv.height = c.h; pool.push(cv); }
    const x = cv.getContext('2d'); x.clearRect(0, 0, c.w, c.h); x.drawImage(cam.video, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h); return cv;
  };
  const patch = (shots, u, v, half, n) => {
    const sum = new Float32Array(n * n * 4);
    for (const { cv, M } of shots) {
      const P = (a, b) => { const z = M[6] * a + M[7] * b + M[8]; return { x: (M[0] * a + M[1] * b + M[2]) / z * c.w - .5, y: (M[3] * a + M[4] * b + M[5]) / z * c.w - .5 }; };
      const k = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => P(u + a * half, v + b * half)), x0 = Math.floor(Math.min(...k.map(q => q.x))) - 1, y0 = Math.floor(Math.min(...k.map(q => q.y))) - 1, w = Math.ceil(Math.max(...k.map(q => q.x))) + 2 - x0, h = Math.ceil(Math.max(...k.map(q => q.y))) + 2 - y0;
      const D = cv.getContext('2d').getImageData(x0, y0, w, h).data;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const p = P(u + (x / (n - 1) * 2 - 1) * half, v + (y / (n - 1) * 2 - 1) * half), X = Math.min(w - 1.01, Math.max(0, p.x - x0)), Y = Math.min(h - 1.01, Math.max(0, p.y - y0)), a = X | 0, b = Y | 0, f = X - a, g = Y - b, i = (b * w + a) * 4, o = (y * n + x) * 4;
        for (let q = 0; q < 4; q++) sum[o + q] += (D[i + q] * (1 - f) + D[i + 4 + q] * f) * (1 - g) + (D[i + w * 4 + q] * (1 - f) + D[i + w * 4 + 4 + q] * f) * g;
      }
    }
    return { data: new Uint8ClampedArray(sum.map(q => q / shots.length)), width: n, height: n };
  };
  const geoFor = img => {
    const s = img.width / c0.w, ox = c0.x - .5 + .5 / s, oy = c0.y - .5 + .5 / s, p = pp();
    return { map: cam.map, H: rescale(cam.H, s, ox, oy), pp: { x: (p.x - ox) * s, y: (p.y - oy) * s }, focal: focal() * s };
  };
  const N = q => [1 / c.w, 0, (.5 - q.x) / c.w, 0, 1 / c.w, (.5 - q.y) / c.w, 0, 0, 1], unit = m => m.map(v => v / m[8]);
  let busy = false;
  const w = cam.watcher = new Watcher({ grab, take, patch, geoFor, anchor: cam.anchor && grab(900, cam.anchor), on: (e, d) => {
    if (e !== 'lost') return on(e, d);
    if (busy) return; busy = true; // Handy stark verrutscht: Scheibe neu suchen, das Spiel läuft weiter
    const img = still(); detect(img, { x: 0, y: 0, w: cam.W, h: cam.Ht }).catch(() => null).then(r => {
      busy = false; if (!r?.ok || cam.watcher !== w) return;
      const q = crop(r.H, 300); c.x = Math.round(q.x + (q.w - c.w) / 2); c.y = Math.round(q.y + (q.h - c.h) / 2);
      w.relocate(unit(mul(mul(N(c), r.H), invert(mul(N(c0), cam.H)))));
    });
  } });
  cam.where = () => w.motion && unit(mul(mul(invert(N(c)), w.motion), mul(N(c0), cam.H)));
  const loop = () => { cam.timer = setTimeout(loop, 110); if (document.hidden) return; if (size1()) { stopWatch(); on('turned'); return; } try { w.tick(performance.now()); on('track'); } catch (e) { console.error(e); } };
  loop(); lockFocus();
}
export function stopWatch() { clearTimeout(cam.timer); cam.watcher = cam.where = null; }
export { project, invert };
