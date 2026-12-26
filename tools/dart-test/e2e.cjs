// Spielt die App im Browser durch, mit künstlicher Kamera. node tools/dart-test/e2e.cjs [Ordner für Bildschirmfotos]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '../../public'), out = process.argv[2];
const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'text/plain' }); r.end(d); }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/dart/`;
  const { camera, scene } = await import('./render.mjs'), { fieldAt, label, centerOf } = await import('../../public/dart/board.js');
  const cam = camera([-430, -160, 760], [0, 0, 0], 1050, 1280, 720, .02);
  const mk = (n, m, dx = 0, dy = 0) => { const c = centerOf(n, m); return { x: c.x + dx, y: c.y + dy, ax: .03, ay: -.12, spin: .8 }; };
  const A = [mk(20, 3), mk(5, 1, 6, 4), mk(1, 1, 0, -20)], B = [mk(19, 3), mk(19, 1), mk(7, 1)];
  const F = { empty: scene(cam, []), hand: scene(cam, [], { hand: [-20, 60] }) };
  A.forEach((_, i) => F['a' + (i + 1)] = scene(cam, A.slice(0, i + 1), { seed: 20 + i })); F.handA = scene(cam, A, { hand: [20, 60], seed: 31 });
  B.forEach((_, i) => F['b' + (i + 1)] = scene(cam, B.slice(0, i + 1), { seed: 40 + i })); F.empty2 = scene(cam, [], { seed: 77, gain: 1.03 });
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: out ? 2 : 1, hasTouch: true }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.addInitScript(() => {
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d'); let img = null; self.__F = {};
    self.__put = (k, s) => { const u = Uint8ClampedArray.from(atob(s), q => q.charCodeAt(0)); __F[k] = new ImageData(u, 1280, 720); };
    self.__show = k => { img = __F[k]; }; setInterval(() => { if (img) x.putImageData(img, 0, 0); }, 40);
    navigator.mediaDevices.getUserMedia = async () => c.captureStream(25);
  });
  const shot = async n => { if (out) { fs.mkdirSync(out, { recursive: true }); await p.screenshot({ path: path.join(out, n + '.png') }); } };
  const tap = t => p.click(`button:has-text("${t}"):visible`), wait = ms => p.waitForTimeout(ms), text = q => p.textContent(q);
  await p.goto(url); await p.waitForSelector('#auth'); await shot('01-login');
  await tap('Neues Konto'); await p.fill('#user', 'Robin'); await p.fill('#pw', 'geheim1'); await p.click('#authgo'); await p.waitForSelector('.hero'); await shot('02-start');
  for (const k in F) await p.evaluate(([k, s]) => __put(k, s), [k, Buffer.from(F[k].data.buffer).toString('base64')]);
  await p.evaluate(() => __show('empty'));
  await p.click('.tile[data-mode=x01]'); await p.click('label:has(#camOn)'); await p.click('label:has(#learnOn)'); await tap('+ Neuer Spieler'); await p.fill('#npn', 'Mia'); await tap('Hinzufügen'); await shot('03-setup');
  await tap('Spiel starten'); await p.waitForSelector('[data-do=shoot]:enabled'); await p.waitForFunction(() => /good|mid/.test(document.querySelector('#adv').className), null, { timeout: 15000 }); await shot('04a-live'); console.log('Live:', await text('#adv'), await text('#zv'));
  await p.click('[data-z="1"]'); const z1 = await text('#zv'); await p.click('#fitb'); await wait(300); assert.notEqual(await text('#zv'), z1); await p.waitForFunction(() => document.querySelector('#adv').className === 'good', null, { timeout: 15000 }); await shot('04b-eingepasst'); await p.click('.shutter'); await p.waitForSelector('[data-do=calOk]', { timeout: 40000 });
  assert.match(await text('#adv'), /Sitzen die grünen/); await shot('04-eichung'); 
  // Punkt verschieben, Lupe, Pfeiltasten
  const hd = await (await p.$('[data-hd="1"] circle:not(.hit)')).boundingBox(), pos = () => p.getAttribute('[data-hd="1"]', 'transform'), p0 = await pos();
  await p.mouse.move(hd.x + 10, hd.y + 10); await p.mouse.down(); await p.mouse.move(hd.x + 40, hd.y + 10); assert.ok(await p.isVisible('#loupe')); await shot('04c-lupe'); await p.mouse.move(hd.x + 10, hd.y + 10); await p.mouse.up(); await p.click('[data-nudge=r]'); assert.notEqual(await pos(), p0); await p.click('[data-nudge=l]'); assert.equal((await pos()).split('.')[0], p0.split('.')[0]);
  await tap('Passt so'); await wait(1500); await shot('05-spiel-kamera');
  const slots = async () => (await p.$$eval('.slots button', l => l.map(e => e.childNodes[0].textContent))).join(' ');
  const want = D => D.map(d => label(fieldAt(d.x, d.y))).join(' ');
  for (const k of ['hand', 'empty', 'a1', 'a2', 'a3']) { await p.evaluate(k => __show(k), k); await wait(1100); }
  console.log('Kamera, Spieler 1:', await slots(), '| erwartet', want(A)); assert.equal(await slots(), want(A)); await shot('06-drei-pfeile');
  await p.evaluate(() => __show('handA')); await wait(1200); await p.evaluate(() => __show('empty2')); await wait(1200);
  assert.equal(await text('.now h2'), 'Mia'); assert.equal(await slots(), '· · ·');
  for (const k of ['b1', 'b2', 'b3']) { await p.evaluate(k => __show(k), k); await wait(1100); }
  console.log('Kamera, Spieler 2:', await slots(), '| erwartet', want(B)); assert.equal(await slots(), want(B));
  await p.evaluate(() => __show('empty')); await wait(1300); assert.equal(await text('.now h2'), 'Robin'); assert.equal(await text('.now strong'), String(501 - 66)); await shot('07-tipp');
  // Korrektur und Zurück
  await tap('Tasten'); await p.click('[data-key="20"]'); await p.click('[data-slot="0"]'); await p.click('[data-mult="3"]'); await p.click('[data-key="20"]'); assert.equal(await slots(), 'T20 · ·'); await shot('08-tasten');
  await tap('Rückgängig'); assert.equal(await slots(), '· · ·'); await tap('Scheibe'); const bx = await (await p.$('svg.tap')).boundingBox();
  await p.touchscreen.tap(bx.x + bx.width / 2, bx.y + bx.height / 2); assert.equal(await slots(), 'Bull · ·'); await shot('09-scheibe');
  // Neu laden: angemeldet bleiben und fortsetzen
  await p.reload(); await p.waitForSelector('.hero'); await tap('Spiel fortsetzen'); assert.equal(await slots(), 'Bull · ·');
  await p.click('[data-do=leave]'); await tap('Verwerfen');
  // Zwei 501 allein über die Tasten, dann Auswertung
  for (let g = 0; g < 2; g++) {
    await p.click('.tile[data-mode=x01]'); if (await p.isChecked('#camOn')) await p.click('label:has(#camOn)'); if (await p.$('[data-rm="1"]')) await p.click('[data-rm="1"]'); await tap('Spiel starten'); await tap('Tasten');
    const T = async (n, m = 1) => { await p.click(`[data-mult="${m}"]`); await p.click(`[data-key="${n}"]`); };
    for (let i = 0; i < 6; i++) { await T(20); await T(5); await T(5); await T(20); await T(20); await T(1); } // 6 * 71 = 426 -> Rest 75
    await T(20); await T(15); await T(0); await T(0); if (g) { await T(20); await T(10, 2); } else await T(20, 2);
    if (!(await p.$('#sheet .box'))) { await wait(1200); if (!(await p.$('#sheet .box'))) { await shot('x-haenger'); throw new Error('Spiel nicht beendet: ' + await text('.now strong')); } }
    if (g === 1) await shot('10-ergebnis'); if (g === 0) await tap('Speichern und beenden'); else await tap('Tipps ansehen');
  }
  await p.waitForSelector('.focus'); await tap('Trainingsplan erstellen'); await p.waitForSelector('.plan'); if (out) await p.screenshot({ path: path.join(out, '11-training.png'), fullPage: true });
  await p.click('nav [data-go=stats]'); await wait(200); if (out) await p.screenshot({ path: path.join(out, '12-statistik.png'), fullPage: true });
  // Abmelden, falsches und richtiges Kennwort
  await p.click('nav [data-go=me]'); await shot('13-profil'); await tap('Abmelden'); await p.fill('#user', 'robin'); await p.fill('#pw', 'falsch'); await p.click('#authgo'); await p.waitForFunction(() => document.querySelector('#err').textContent); assert.match(await text('#err'), /Kennwort/);
  await p.fill('#pw', 'geheim1'); await p.click('#authgo'); await p.waitForSelector('.hero'); await p.click('nav [data-go=stats]'); assert.equal(await p.$$eval('.hist li', l => l.length), 2);
  assert.ok(!(await p.evaluate(() => JSON.stringify({ ...localStorage }))).includes('"events"'), 'Kontodaten liegen unverschlüsselt');
  // Cricket gegen den Computer, breite Ansicht
  await p.setViewportSize({ width: 1180, height: 800 }); await p.click('nav [data-go=play]'); await shot('14-start-breit'); await p.click('.tile[data-mode=cricket]'); await tap('+ Computer'); await p.click('[data-bot="4"]'); await tap('Spiel starten'); await tap('Tasten');
  for (const [n, m] of [[20, 3], [19, 3], [18, 1]]) { await p.click(`[data-mult="${m}"]`); await p.click(`[data-key="${n}"]`); } await p.click('#nx'); await p.waitForFunction(() => document.querySelector('.now h2').textContent === 'Robin', null, { timeout: 9000 }); await tap('Scheibe'); await shot('15-cricket');
  for (const w of [360, 390, 768]) { await p.setViewportSize({ width: w, height: 700 }); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 0, `Querscrollen bei ${w}: ${o}`); }
  assert.deepEqual(errs, []); console.log('Browsertest bestanden'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
