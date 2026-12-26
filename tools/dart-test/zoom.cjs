// Kamera mit eigenem Zoom, Licht und zwei Objektiven: Einpassen, Merken, Abbrechen, Drehen. node tools/dart-test/zoom.cjs [Ordner]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '../../public'), out = process.argv[2], types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const { camera, scene } = await import('./render.mjs');
  const F = scene(camera([-430, -160, 760], [0, 0, 0], 1050, 1280, 720, .02), []), b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true })).newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => {
    const c = document.createElement('canvas'), x = c.getContext('2d'), img = document.createElement('canvas'); c.width = 1280; c.height = 720; img.width = 1280; img.height = 720;
    self.__s = { zoom: 1, torch: false, id: 'weit' }; self.__put = s => img.getContext('2d').putImageData(new ImageData(Uint8ClampedArray.from(atob(s), q => q.charCodeAt(0)), 1280, 720), 0, 0); self.__turn = () => { c.width = 720; c.height = 1280; };
    setInterval(() => { const k = __s.zoom * (__s.id === 'tele' ? .6 : __s.id === 'ultra' ? .25 : .4); x.fillStyle = '#6a635c'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, c.width / 2 - 640 * k, c.height / 2 - 360 * k, 1280 * k, 720 * k); }, 40);
    navigator.mediaDevices.enumerateDevices = async () => [['selfie', 'Frontkamera'], ['weit', 'Rückkamera'], ['ultra', 'Ultraweit'], ['tele', 'Tele']].map(([deviceId, label]) => ({ kind: 'videoinput', deviceId, label }));
    navigator.mediaDevices.getUserMedia = async q => { const s = c.captureStream(25), t = s.getVideoTracks()[0]; Object.assign(__s, { id: q.video.deviceId?.exact || 'weit', zoom: 1, torch: false, focusMode: 'continuous' });
      t.getCapabilities = () => ({ zoom: { min: 1, max: 5, step: .1 }, torch: true, focusMode: ['continuous', 'manual'] }); t.getSettings = () => ({ deviceId: __s.id, zoom: __s.zoom, focusDistance: 1.2 }); t.applyConstraints = async o => { await new Promise(r => setTimeout(r, 40)); Object.assign(__s, o.advanced[0]); }; return s; };
  });
  const shot = async n => out && p.screenshot({ path: path.join(out, n + '.png') }), st = () => p.evaluate(() => ({ ...__s })), wait = ms => p.waitForTimeout(ms), adv = k => p.waitForFunction(k => document.querySelector('#adv')?.className === k, k, { timeout: 15000 });
  await p.goto(`http://localhost:${srv.address().port}/dart/`); await p.evaluate(s => __put(s), Buffer.from(F.data.buffer).toString('base64'));
  await p.click('button:has-text("Ohne Konto")'); await p.waitForSelector('.hero'); await p.click('.tile[data-mode=x01]'); await p.click('label:has(#camOn)'); await p.click('button:has-text("Spiel starten")');
  // Ganz ohne Zutun: beste Linse, passender Zoom, Scheibe erkannt
  const go = () => p.waitForSelector('#calgo:enabled', { timeout: 40000 }); await p.waitForFunction(() => /Linse/.test(document.querySelector('#adv')?.textContent), null, { timeout: 15000 }); await p.waitForFunction(() => !/Linse/.test(document.querySelector('#adv')?.textContent), null, { timeout: 30000 }); await go(); await wait(1800); await go();
  let z = (await st()).zoom; console.log('Linse', (await st()).id, 'Zoom', z.toFixed(2)); assert.equal((await st()).id, 'tele'); assert.ok(z > 1.1 && z < 3); await shot('20-kamerazoom');
  // Nachhelfen: Licht, Zoom
  await p.click('[data-do=light]'); await wait(200); assert.equal((await st()).torch, true); await p.click('[data-z="-1"]'); await wait(300); await go(); const z2 = (await st()).zoom; assert.ok(z2 < z); z = z2;
  await p.click('#calgo'); await p.waitForSelector('#cam video'); await wait(1500); assert.equal((await st()).focusMode, 'manual');
  // Neu einrichten, verstellen, abbrechen: Linse und Zoom kommen zurück, Spiel läuft mit Kamera weiter
  await p.click('[data-do=recal]'); await go(); await p.click('[data-z="-1"]'); await wait(200); await p.click('[data-do=lens]'); await p.click('[data-lens=weit]'); await p.waitForFunction(() => __s.id === 'weit'); await p.waitForSelector('[data-do=shoot]'); await wait(300); await p.click('[data-do=calBack]'); await p.waitForSelector('#cam video', { timeout: 20000 });
  const e = await st(); assert.deepEqual([e.id, e.torch], ['tele', true]); assert.ok(Math.abs(e.zoom - z) < .01);
  // Pfeil 1,5 mm neben der Triple: Nachbarfeld mit einem Tipp übernehmen
  await wait(1200); const N = scene(camera([-430, -160, 760], [0, 0, 0], 1050, 1280, 720, .02), [{ x: 0, y: 97.5, ax: .03, ay: -.12, spin: .8 }], { seed: 9 });
  await p.evaluate(s => __put(s), Buffer.from(N.data.buffer).toString('base64')); await p.waitForSelector('[data-alt]', { timeout: 6000 }); const first = async () => p.$eval('.slots button', e => e.childNodes[0].textContent), was = await first();
  console.log('Knapp:', was, '|', await p.textContent('[data-alt]')); await shot('33-knapp'); await p.click('[data-alt]'); assert.deepEqual([was, await first()].sort(), ['20', 'T20']); assert.equal(await p.$('[data-alt]'), null);
  // Handy gedreht: Einrichtung öffnet sich, Abbruch führt zurück ins Spiel
  await wait(800); await p.evaluate(() => __turn()); await p.waitForSelector('#stage', { timeout: 8000 }); await p.waitForSelector('[data-do=shoot]'); await wait(400); await p.click('[data-do=calBack]'); await p.waitForSelector('.game', { timeout: 20000 }); await wait(500); assert.equal(await p.$('#stage'), null);
  assert.deepEqual(errs, []); console.log('Zoomtest bestanden'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
