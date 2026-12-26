// Kamera: Videostrom, Ausschnitte für die Erkennung und Eichung.
import { project, rescale, Watcher, obliqueness, invert } from './vision.js';
import { ls } from './store.js';

export const cam = { stream: null, video: null, H: null, W: 0, Ht: 0, watcher: null, timer: 0, device: null, zoom: null, hw: 1, torch: null, light: false, lenses: [] };
export const saved = () => ls.get('cal');

/** Öffnet die Kamera. device: Objektiv; ohne Angabe das zuletzt eingerichtete. */
export async function openCamera(device) {
  const c = saved();
  if (cam.stream?.active && !device && (!c?.device || c.device === cam.device)) { await applySaved(); return; }
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Dieser Browser gibt die Kamera nicht frei. Öffne die Seite in Safari oder Chrome über https.');
  const want = device || c?.device, size = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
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
  size1();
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
export function crop(H = cam.H) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let a = 0; a < 360; a += 10) { const p = project(H, 265 * Math.sin(a * Math.PI / 180), 265 * Math.cos(a * Math.PI / 180)); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(cam.W, Math.ceil(x1)); y1 = Math.min(cam.Ht, Math.ceil(y1));
  return { x: x0, y: y0, w: Math.max(40, x1 - x0), h: Math.max(40, y1 - y0) };
}
const pp = () => ({ x: cam.W / 2, y: cam.Ht / 2 }), focal = () => Math.max(cam.W, cam.Ht) * .85 * Math.max(.5, cam.hw || 1);
export const angleOk = H => obliqueness(H, pp(), focal()) > .38;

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
  let r = seed && await ask(img, quick, rescale(seed, s, x - .5 + .5 / s, y - .5 + .5 / s));
  if (!r?.ok) r = await ask(img, quick, null);
  if (!r) return null;
  return { ...r, H: rescale(r.H, 1 / s, -(x - .5 + .5 / s) * s, -(y - .5 + .5 / s) * s).map((v, _, a) => v / a[8]) };
}
export function setCalibration(H) { cam.H = H; ls.set('cal', { H, W: cam.W, Ht: cam.Ht, t: Date.now(), device: cam.device, hw: cam.zoom ? cam.hw : null, light: cam.light }); }
export function useSaved() { const c = saved(); if (c && c.W === cam.W && c.Ht === cam.Ht && (!c.device || c.device === cam.device) && (!c.hw || (cam.zoom && Math.abs(c.hw - cam.hw) < .01))) { cam.H = c.H; return true; } return false; }

export function startWatch(on) {
  stopWatch(); const c = crop();
  const grab = size => {
    if (!cam.video.videoWidth || cam.video.paused) { cam.video.play().catch(() => {}); return null; }
    const s = Math.min(1, size / Math.max(c.w, c.h)), w = Math.round(c.w * s), h = Math.round(c.h * s), x = canvas('g' + size, w, h);
    x.imageSmoothingQuality = 'high'; x.drawImage(cam.video, c.x, c.y, c.w, c.h, 0, 0, w, h); return x.getImageData(0, 0, w, h);
  };
  const geoFor = img => {
    const s = img.width / c.w, ox = c.x - .5 + .5 / s, oy = c.y - .5 + .5 / s, p = pp();
    return { H: rescale(cam.H, s, ox, oy), pp: { x: (p.x - ox) * s, y: (p.y - oy) * s }, focal: focal() * s };
  };
  cam.watcher = new Watcher({ grab, geoFor, on });
  const loop = () => { cam.timer = setTimeout(loop, 110); if (document.hidden) return; if (size1()) { stopWatch(); on('turned'); return; } try { cam.watcher.tick(performance.now()); } catch (e) { console.error(e); } };
  loop();
}
export function stopWatch() { clearTimeout(cam.timer); cam.watcher = null; }
export { project, invert };
