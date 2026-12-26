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
    setInterval(() => { const k = __s.zoom * .45; x.fillStyle = '#6a635c'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, c.width / 2 - 640 * k, c.height / 2 - 360 * k, 1280 * k, 720 * k); }, 40);
    navigator.mediaDevices.enumerateDevices = async () => [['weit', 'Rückkamera'], ['tele', 'Tele']].map(([deviceId, label]) => ({ kind: 'videoinput', deviceId, label }));
    navigator.mediaDevices.getUserMedia = async q => { const s = c.captureStream(25), t = s.getVideoTracks()[0]; Object.assign(__s, { id: q.video.deviceId?.exact || 'weit', zoom: 1, torch: false });
      t.getCapabilities = () => ({ zoom: { min: 1, max: 5, step: .1 }, torch: true }); t.getSettings = () => ({ deviceId: __s.id, zoom: __s.zoom }); t.applyConstraints = async o => { await new Promise(r => setTimeout(r, 40)); Object.assign(__s, o.advanced[0]); }; return s; };
  });
  const shot = async n => out && p.screenshot({ path: path.join(out, n + '.png') }), st = () => p.evaluate(() => ({ ...__s })), wait = ms => p.waitForTimeout(ms), adv = k => p.waitForFunction(k => document.querySelector('#adv')?.className === k, k, { timeout: 15000 });
  await p.goto(`http://localhost:${srv.address().port}/dart/`); await p.evaluate(s => __put(s), Buffer.from(F.data.buffer).toString('base64'));
  await p.click('button:has-text("Ohne Konto")'); await p.waitForSelector('.hero'); await p.click('.tile[data-mode=x01]'); await p.click('label:has(#camOn)'); await p.click('button:has-text("Spiel starten")');
  await p.waitForSelector('[data-do=shoot]:enabled');
  // Objektiv und Licht
  await p.click('[data-do=lens]'); await p.click('[data-lens=tele]'); await p.waitForFunction(() => __s.id === 'tele'); await p.waitForSelector('[data-do=light]'); await p.click('[data-do=light]'); await wait(200); assert.equal((await st()).torch, true);
  // Heranzoomen, einpassen
  await p.waitForSelector('[data-do=shoot]:enabled'); for (let i = 0; i < 2; i++) { await p.click('[data-z="1"]'); await wait(150); } assert.ok((await st()).zoom > 1.4);
  await p.waitForFunction(() => !document.querySelector('#fitb').disabled, null, { timeout: 15000 }); await p.click('#fitb'); await adv('good'); await shot('20-kamerazoom'); const z = (await st()).zoom; console.log('Kamerazoom nach Einpassen:', z.toFixed(2)); assert.ok(z > 1.5 && z <= 5);
  await p.click('.shutter'); await p.waitForSelector('[data-do=calOk]', { timeout: 40000 }); assert.match(await p.textContent('#adv'), /Sitzen/); await p.click('[data-do=calOk]'); await p.waitForSelector('#cam video');
  // Neu einrichten, verstellen, abbrechen: alter Zoom kommt zurück, Spiel läuft mit Kamera weiter
  await p.click('[data-do=recal]'); await p.waitForSelector('[data-do=shoot]:enabled'); await p.click('[data-z="-1"]'); await wait(200); assert.notEqual((await st()).zoom, z);
  await p.click('[data-do=lens]'); await p.click('[data-lens=weit]'); await p.waitForFunction(() => __s.id === 'weit'); await p.waitForSelector('[data-do=shoot]:enabled'); await p.click('[data-do=calBack]'); await p.waitForSelector('#cam video'); await wait(400);
  const e = await st(); assert.deepEqual([e.id, e.torch], ['tele', true]); assert.ok(Math.abs(e.zoom - z) < .01);
  // Handy gedreht: Einrichtung öffnet sich, Abbruch führt ohne Kamera ins Spiel
  await p.evaluate(() => __turn()); await p.waitForSelector('#stage', { timeout: 8000 }); await p.waitForSelector('[data-do=shoot]:enabled'); await p.click('[data-do=calBack]'); await p.waitForSelector('.game'); await wait(400); assert.equal(await p.$('#stage'), null);
  assert.deepEqual(errs, []); console.log('Zoomtest bestanden'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
