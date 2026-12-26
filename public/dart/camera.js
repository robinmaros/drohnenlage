// Kamera: Videostrom, Ausschnitte für die Erkennung und Eichung.
import { project, rescale, Watcher, obliqueness, invert } from './vision.js';
import { ls } from './store.js';

export const cam = { stream: null, video: null, H: null, W: 0, Ht: 0, watcher: null, timer: 0, error: '' };
export const saved = () => ls.get('cal');

export async function openCamera() {
  if (cam.stream?.active) return;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Dieser Browser gibt die Kamera nicht frei. Öffne die Seite in Safari oder Chrome über https.');
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'Kein Zugriff auf die Kamera. Erlaube sie in den Browser-Einstellungen. In der Claude-App geht es nicht: Öffne den Link dann in Safari oder Chrome.'
      : e.name === 'NotFoundError' ? 'An diesem Gerät ist keine Kamera.' : 'Die Kamera lässt sich nicht starten. Läuft sie noch in einer anderen App?');
  }
  const v = cam.video ||= Object.assign(document.createElement('video'), { muted: true, playsInline: true, autoplay: true });
  v.setAttribute('playsinline', ''); v.srcObject = cam.stream;
  await v.play().catch(() => {});
  for (let i = 0; i < 50 && !v.videoWidth; i++) await new Promise(r => setTimeout(r, 100));
  if (!v.videoWidth) throw new Error('Die Kamera liefert kein Bild.');
  cam.W = v.videoWidth; cam.Ht = v.videoHeight;
  cam.stream.getVideoTracks()[0].addEventListener('ended', () => { stopWatch(); cam.stream = null; });
}
export function closeCamera() { stopWatch(); cam.stream?.getTracks().forEach(t => t.stop()); cam.stream = null; if (cam.video) cam.video.srcObject = null; }

const cv = {};
function canvas(k, w, h) { const c = cv[k] ||= document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return c.getContext('2d', { willReadFrequently: true }); }
export function frame() { const x = canvas('full', cam.W, cam.Ht); x.drawImage(cam.video, 0, 0); return x.getImageData(0, 0, cam.W, cam.Ht); }

/** Ausschnitt um die Scheibe samt Pfeilen. */
export function crop(H = cam.H) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let a = 0; a < 360; a += 10) { const p = project(H, 265 * Math.sin(a * Math.PI / 180), 265 * Math.cos(a * Math.PI / 180)); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(cam.W, Math.ceil(x1)); y1 = Math.min(cam.Ht, Math.ceil(y1));
  return { x: x0, y: y0, w: Math.max(40, x1 - x0), h: Math.max(40, y1 - y0) };
}
const pp = () => ({ x: cam.W / 2, y: cam.Ht / 2 }), focal = () => Math.max(cam.W, cam.Ht) * .85;
export const angleOk = H => obliqueness(H, pp(), focal()) > .38;

/** Findet die Scheibe in einem Hintergrundprozess. */
export function detect(img) {
  return new Promise(async ok => {
    const here = async () => { const { detectBoard } = await import('./vision.js'); await new Promise(r => setTimeout(r, 60)); ok(detectBoard(img)); };
    try {
      const w = new Worker(new URL('./vision-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = e => { ok(e.data); w.terminate(); }; w.onerror = () => { w.terminate(); here(); };
      w.postMessage({ data: img.data, width: img.width, height: img.height });
    } catch { here(); }
  });
}
export function setCalibration(H) { cam.H = H; ls.set('cal', { H, W: cam.W, Ht: cam.Ht, t: Date.now() }); }
export function useSaved() { const c = saved(); if (c && c.W === cam.W && c.Ht === cam.Ht) { cam.H = c.H; return true; } return false; }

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
  const loop = () => { cam.timer = setTimeout(loop, 110); if (document.hidden) return; try { cam.watcher.tick(performance.now()); } catch (e) { console.error(e); } };
  loop();
}
export function stopWatch() { clearTimeout(cam.timer); cam.watcher = null; }
export { project, invert };
