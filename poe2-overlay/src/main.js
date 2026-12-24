'use strict';
const { app, BrowserWindow, Tray, Menu, globalShortcut, clipboard, desktopCapturer, ipcMain, screen, nativeImage, dialog, net } = require('electron');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const data = require('./core/data');
const Profile = require('./core/profile');
const Planner = require('./core/planner');
const Items = require('./core/items');
const { Prices } = require('./core/prices');
const { LootIndex, analyse } = require('./core/loot');
const { Ocr } = require('./core/ocr');
const { LogWatcher, findLog, reconstruct } = require('./core/logwatch');

if (!app.requestSingleInstanceLock()) app.quit();

const DEFAULTS = {
  profile: Profile.blank(), allocated: [], gear: {}, seen: false, char: null,
  settings: { scanKey: 'F7', panelKey: 'F8', treeKey: 'F9', altScan: false, watchCopy: true, minEx: 5, showJunk: true, league: '', logPath: '', german: true, points: 123 },
};
const stateFile = () => path.join(app.getPath('userData'), 'state.json');
let state = structuredClone(DEFAULTS);
function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    state = { ...structuredClone(DEFAULTS), ...s, profile: { ...Profile.blank(), ...s.profile }, settings: { ...DEFAULTS.settings, ...s.settings } };
  } catch { /* erster Start */ }
}
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 300);
}
function saveNow() {
  clearTimeout(saveTimer);
  const tmp = stateFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state)); fs.renameSync(tmp, stateFile());
}

let panel, layer, tray, prices, index, hook, lastItem = null, logOk = false, keyErrors = [];
const ocr = new Ocr();
const log = new LogWatcher();

// ---------- Fenster ----------
const web = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false };
function createWindows() {
  const wa = screen.getPrimaryDisplay().workArea;
  const b = state.bounds || { width: 460, height: Math.min(780, wa.height - 80), x: wa.x + wa.width - 480, y: wa.y + 40 };
  panel = new BrowserWindow({ ...b, minWidth: 400, minHeight: 480, frame: false, show: false, skipTaskbar: false, backgroundColor: '#15171b', title: 'PoE2 Build Overlay', webPreferences: web });
  panel.setAlwaysOnTop(true, 'screen-saver');
  panel.loadFile(path.join(__dirname, 'ui', 'panel.html'));
  panel.once('ready-to-show', () => panel.show());
  const keep = () => { if (!panel.isDestroyed() && !panel.isMinimized()) { state.bounds = panel.getBounds(); save(); } };
  panel.on('resized', keep); panel.on('moved', keep);
  panel.on('close', (e) => { if (!app.quitting) { e.preventDefault(); panel.hide(); } });

  layer = new BrowserWindow({ ...screen.getPrimaryDisplay().bounds, transparent: true, frame: false, focusable: false, skipTaskbar: true, resizable: false, hasShadow: false, show: false, webPreferences: web });
  layer.setAlwaysOnTop(true, 'screen-saver');
  layer.setIgnoreMouseEvents(true);
  layer.loadFile(path.join(__dirname, 'ui', 'layer.html'));
  layer.once('ready-to-show', () => layer.showInactive());
  for (const w of [panel, layer]) {
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }
}
const send = (w, ch, d) => { if (w && !w.isDestroyed()) w.webContents.send(ch, d); };
const pushState = () => send(panel, 'state', view());
function togglePanel(tab) {
  if (panel.isVisible() && !tab) panel.hide();
  else { panel.show(); panel.focus(); if (tab) send(panel, 'tab', tab); }
}

// ---------- Daten für die Oberfläche ----------
let planKey = '', planCache = null;
function getPlan() {
  const p = state.profile;
  const key = JSON.stringify([p, state.allocated, state.settings.points]);
  if (key === planKey) return planCache;
  const main = state.allocated.filter((id) => data.tree.nodes[id] && !data.tree.nodes[id].a);
  const r = Planner.plan(p, main, Math.max(0, state.settings.points - main.length));
  planKey = key;
  planCache = { order: r.order, targets: r.targets, start: r.start, asc: Planner.planAscendancy(p, state.allocated), keys: Planner.keystoneHints(p) };
  return planCache;
}
const priceOf = (n) => { const e = prices.get(n); return e ? { ex: e.ex, text: prices.format(e.ex) } : null; };
function view() {
  const p = state.profile;
  return {
    seen: state.seen, profile: p, summary: Profile.summary(p), question: Profile.nextQuestion(p),
    skills: Profile.suggestSkills(p), asc: Profile.rankAscendancies(p), plan: getPlan(), allocated: state.allocated,
    gear: Items.gearSummary(state.gear, p, priceOf), item: lastItem && itemView(lastItem), settings: state.settings, char: state.char,
    status: { log: logOk, logPath: log.file || '', prices: prices.time, league: prices.league, leagues: prices.leagues, priceError: prices.error, copy: !!hook, keyErrors },
  };
}
function itemView(text) {
  const it = Items.parseItem(text);
  if (!it) return null;
  const ev = Items.evaluate(it, state.profile, priceOf);
  const slots = ev.slot === 'Ring' ? ['Ring 1', 'Ring 2'] : ev.slot === 'Waffe' ? ['Waffe', 'Nebenhand'] : Items.SLOTS.includes(ev.slot) ? [ev.slot] : [];
  const cmp = slots.map((s) => {
    if (!state.gear[s]) return null;
    if (state.gear[s] === text) return { slot: s, same: true, text: 'Das trägst du gerade' };
    const c = Items.compare(ev, Items.evaluate(Items.parseItem(state.gear[s]), state.profile, priceOf));
    return c && { slot: s, ...c };
  }).filter(Boolean);
  // Bei zwei Ringen zählt der Vergleich mit dem schwächeren
  return { ...ev, slots, compare: cmp.find((c) => c.same) || cmp.sort((a, b) => b.diff - a.diff)[0] || null };
}

// ---------- Gegenstand prüfen (ein Lesen pro Strg+C) ----------
async function checkClipboard() {
  const text = await clipboard.readText().catch(() => '');
  if (!Items.parseItem(text)) return false;
  lastItem = text;
  const v = itemView(text);
  const pt = screen.getCursorScreenPoint(), d = screen.getDisplayNearestPoint(pt);
  layer.setBounds(d.bounds);
  send(layer, 'item', { ...v, x: pt.x - d.bounds.x, y: pt.y - d.bounds.y });
  pushState();
  return true;
}

// ---------- Loot-Scan (ein Bildschirmfoto pro Tastendruck) ----------
let scanning = false;
async function scan() {
  if (scanning) return;
  scanning = true;
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  layer.setBounds(d.bounds);
  try {
    send(layer, 'scan', { state: 'start' });
    await new Promise((r) => setTimeout(r, 60)); // alte Markierungen erst verschwinden lassen
    const w = Math.round(d.size.width * d.scaleFactor), h = Math.round(d.size.height * d.scaleFactor);
    const src = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: w, height: h } });
    const img = (src.find((s) => s.display_id === String(d.id)) || src[0])?.thumbnail;
    if (!img || img.isEmpty()) throw new Error('Bildschirm konnte nicht gelesen werden');
    const size = img.getSize(1), fx = d.size.width / size.width, fy = d.size.height / size.height;
    const lines = await ocr.read(img.toBitmap(), size.width, size.height);
    const own = panel.isVisible() ? panel.getBounds() : null;
    const hits = analyse(lines, index, { profile: state.profile, prices, minEx: state.settings.minEx, german: state.settings.german })
      .map((r) => ({ ...r, box: { x: r.box.x * fx, y: r.box.y * fy, w: r.box.w * fx, h: r.box.h * fy } }))
      .filter((r) => !own || !(r.box.x + d.bounds.x < own.x + own.width && r.box.x + r.box.w + d.bounds.x > own.x && r.box.y + d.bounds.y < own.y + own.height && r.box.y + r.box.h + d.bounds.y > own.y));
    const rank = { value: 0, maybe: 1, good: 2, take: 3, junk: 4 };
    hits.sort((a, b) => rank[a.level] - rank[b.level] || (b.ex || 0) - (a.ex || 0));
    send(layer, 'scan', { state: 'done', hits, showJunk: state.settings.showJunk });
    send(panel, 'loot', hits);
  } catch (e) {
    send(layer, 'scan', { state: 'error', text: e.message });
  } finally { scanning = false; }
}

// ---------- Tasten ----------
function bindKeys() {
  globalShortcut.unregisterAll();
  keyErrors = [];
  const s = state.settings;
  for (const [k, f] of [[s.scanKey, scan], [s.panelKey, () => togglePanel()], [s.treeKey, showNext]]) {
    let ok = false;
    try { ok = !!k && globalShortcut.register(k, f); } catch { ok = false; }
    if (!ok) keyErrors.push(k || '(leer)');
  }
}
function startHook() {
  // Hört nur mit, fängt nichts ab und sendet nichts an das Spiel
  try {
    const { uIOhook, UiohookKey } = require('uiohook-napi');
    let altAt = 0, altDown = false;
    uIOhook.on('keydown', (e) => {
      if (state.settings.watchCopy && e.ctrlKey && e.keycode === UiohookKey.C) setTimeout(checkClipboard, 130);
      if (e.keycode === UiohookKey.Alt && !altDown) {
        altDown = true;
        if (state.settings.altScan && Date.now() - altAt > 1200) { altAt = Date.now(); setTimeout(scan, 140); }
      }
    });
    uIOhook.on('keyup', (e) => { if (e.keycode === UiohookKey.Alt) altDown = false; });
    uIOhook.start();
    hook = uIOhook;
  } catch (e) { hook = null; console.error('Tastatur-Hook nicht verfügbar:', e.message); }
}
function showNext() {
  const pl = getPlan();
  const list = pl.order.slice(0, 5).map((id) => ({ n: data.tree.nodes[id].n, t: data.tree.nodes[id].t, s: data.tree.nodes[id].s }));
  const t = pl.targets[0];
  layer.setBounds(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds);
  send(layer, 'next', { list, target: t ? data.tree.nodes[t.id].n : null });
}

// ---------- Log ----------
function startLog() {
  const file = state.settings.logPath || findLog();
  logOk = !!file && log.start(file);
}
log.on('event', (e) => {
  if (e.type === 'level') {
    // Auch Mitspieler steigen auf: nur den eigenen Charakter übernehmen
    if (state.char && state.char !== e.char) return;
    if (!state.char) {
      const c = Profile.CLASS_INFO[state.profile.cls];
      if (!c || !(c.re.test(e.cls) || e.cls === state.profile.asc)) return;
      state.char = e.char;
    }
    state.profile.level = e.level;
    send(layer, 'toast', { title: `Stufe ${e.level}`, text: nextText() });
  } else {
    const has = state.allocated.includes(e.id);
    if (e.type === 'alloc' && !has) state.allocated.push(e.id);
    if (e.type === 'unalloc') state.allocated = state.allocated.filter((x) => x !== e.id);
    if (e.type === 'alloc') send(layer, 'toast', { title: `Gesetzt: ${e.node}`, text: nextText() });
  }
  save(); pushState();
});
const nextText = () => { const id = getPlan().order[0]; return id ? `Als Nächstes: ${data.tree.nodes[id].n}` : ''; };

function importPob(code) {
  const raw = Buffer.from(String(code).trim().replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const xml = zlib.inflateSync(raw, { maxOutputLength: 20 << 20 }).toString('utf8');
  const specs = [...xml.matchAll(/<Spec\b[^>]*?\bnodes="([\d,]*)"/g)];
  const active = Number(xml.match(/<Tree\b[^>]*\bactiveSpec="(\d+)"/)?.[1] || 1);
  const spec = specs[active - 1] || specs[0];
  if (!spec) throw new Error('Kein Skilltree im Code gefunden');
  const ids = spec[1].split(',').map(Number).filter((id) => data.tree.nodes[id] && !['start', 'ascstart'].includes(data.tree.nodes[id].t));
  return { ids, cls: xml.match(/<Build\b[^>]*\bclassName="([^"]+)"/)?.[1], asc: xml.match(/<Build\b[^>]*\bascendClassName="([^"]+)"/)?.[1], level: +(xml.match(/<Build\b[^>]*\blevel="(\d+)"/)?.[1] || 0) };
}

// ---------- IPC ----------
const api = {
  state: () => view(),
  tree: () => ({ nodes: data.tree.nodes, version: data.tree.version }),
  chat: (text) => { const r = Profile.chat(state.profile, String(text).slice(0, 500)); state.profile = r.profile; save(); return { ...view(), reply: r.message }; },
  reset: () => { const { level } = state.profile; state.profile = { ...Profile.blank(), level }; save(); return view(); },
  tune: (k, v) => { if (['tank', 'aoe', 'speed', 'mobility', 'crit'].includes(k)) { state.profile[k] = Math.min(1, Math.max(0, +v)); if (k === 'tank') state.profile.tankSet = true; } save(); return view(); },
  level: (n) => { state.profile.level = Math.min(100, Math.max(0, n | 0)); save(); return view(); },
  main: (n) => { state.profile = Profile.setMainSkill(state.profile, n); save(); return view(); },
  asc: (n) => { if (data.tree.classes.find((c) => c.n === state.profile.cls)?.asc.includes(n)) state.profile.asc = state.profile.asc === n ? null : n; save(); return view(); },
  node: (id) => {
    id = Number(id); const n = data.tree.nodes[id];
    if (!n || ['start', 'ascstart'].includes(n.t)) return view();
    state.allocated = state.allocated.includes(id) ? state.allocated.filter((x) => x !== id) : [...state.allocated, id];
    save(); return view();
  },
  clearTree: () => { state.allocated = []; save(); return view(); },
  fromLog: () => {
    if (!log.file) return { ...view(), note: 'Keine Logdatei gefunden. Wähle sie in den Einstellungen aus.' };
    const r = reconstruct(log.file);
    if (!r.char) return { ...view(), note: 'Im Log steht kein Stufenaufstieg. Steige einmal auf oder trage die Stufe von Hand ein.' };
    state.char = r.char; state.profile.level = r.level; if (r.allocated.length) state.allocated = r.allocated;
    save();
    return { ...view(), note: `Charakter ${r.char}, Stufe ${r.level}, ${r.allocated.length} Knoten übernommen. Stimmt der Baum nicht, klicke Knoten an, um sie zu ändern.` };
  },
  pob: (code) => {
    try {
      const r = importPob(code);
      state.allocated = r.ids;
      if (r.level) state.profile.level = r.level;
      if (Profile.CLASS_INFO[r.cls]) { state.profile = Profile.chat(state.profile, Profile.CLASS_INFO[r.cls].de).profile; if (data.tree.classes.find((c) => c.n === r.cls).asc.includes(r.asc)) state.profile.asc = r.asc; }
      save(); return { ...view(), note: `${r.ids.length} Knoten importiert.` };
    } catch (e) { return { ...view(), note: 'Der Code ließ sich nicht lesen. Kopiere ihn in Path of Building über „Export“.' }; }
  },
  equip: (slot) => { if (lastItem && Items.SLOTS.includes(slot)) state.gear[slot] = lastItem; save(); return view(); },
  unequip: (slot) => { delete state.gear[slot]; save(); return view(); },
  open: (slot) => { if (state.gear[slot]) lastItem = state.gear[slot]; return view(); },
  paste: async () => ({ ...await checkClipboard() ? {} : { note: 'In der Zwischenablage liegt kein Gegenstand aus Path of Exile 2.' }, ...view() }),
  scan: () => { scan(); },
  settings: async (patch) => {
    const s = state.settings;
    for (const [k, v] of Object.entries(patch || {})) if (k in DEFAULTS.settings && typeof v === typeof DEFAULTS.settings[k]) s[k] = v;
    s.minEx = Math.max(0, Number(s.minEx) || 0); s.points = Math.min(130, Math.max(1, s.points | 0));
    save();
    if (['scanKey', 'panelKey', 'treeKey'].some((k) => k in patch)) bindKeys();
    if ('logPath' in patch) startLog();
    if ('league' in patch) await refreshPrices(true);
    return view();
  },
  pickLog: async () => {
    const r = await dialog.showOpenDialog(panel, { title: 'Client.txt auswählen (Ordner „logs“ im Spielverzeichnis)', filters: [{ name: 'Logdatei', extensions: ['txt'] }], properties: ['openFile'] });
    if (!r.canceled) { state.settings.logPath = r.filePaths[0]; save(); startLog(); }
    return view();
  },
  prices: async () => { await refreshPrices(true); return view(); },
  seen: () => { state.seen = true; save(); return view(); },
  hide: () => panel.hide(),
  size: (big) => {
    const b = panel.getBounds(), wa = screen.getDisplayMatching(b).workArea;
    if (big && b.width < 900) { api.size.old = b; const w = Math.min(1180, wa.width - 60); panel.setBounds({ width: w, height: Math.max(b.height, Math.min(820, wa.height - 40)), x: Math.max(wa.x + 10, Math.min(b.x, wa.x + wa.width - w - 10)), y: Math.max(wa.y + 10, Math.min(b.y, wa.y + 30)) }); } else if (!big && api.size.old) { panel.setBounds(api.size.old); api.size.old = null; }
  },
  quit: () => { app.quitting = true; app.quit(); },
};
for (const [k, f] of Object.entries(api)) ipcMain.handle(k, (e, ...a) => f(...a));

async function refreshPrices(force) {
  if (await prices.refresh(state.settings.league, force)) index = new LootIndex(prices.names());
  pushState();
}

function trayIcon() {
  // 16x16-Raute, direkt gezeichnet: keine Bilddatei nötig
  const n = 16, b = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.abs(x - 7.5) + Math.abs(y - 7.5), i = (y * n + x) * 4;
    if (d < 7.6) { const c = d > 5 ? [96, 190, 232] : [27, 23, 21]; b[i] = c[0]; b[i + 1] = c[1]; b[i + 2] = c[2]; b[i + 3] = 255; }
  }
  return nativeImage.createFromBitmap(b, { width: n, height: n });
}

app.on('second-instance', () => togglePanel('build'));
app.whenReady().then(() => {
  loadState();
  prices = new Prices(path.join(app.getPath('userData'), 'prices.json'), (u, o) => net.fetch(u, o));
  index = new LootIndex(prices.names());
  createWindows();
  bindKeys(); startHook(); startLog();
  tray = new Tray(trayIcon());
  tray.setToolTip('PoE2 Build Overlay');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Öffnen', click: () => togglePanel('build') }, { type: 'separator' }, { label: 'Beenden', click: api.quit }]));
  tray.on('click', () => togglePanel());
  refreshPrices(false);
  setInterval(() => refreshPrices(false), 10 * 60 * 1000);
  setTimeout(() => ocr.init().catch((e) => console.error('OCR:', e)), 1500);
});
app.on('before-quit', () => { app.quitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); try { hook?.stop(); } catch { /* egal */ } log.stop(); saveNow(); ocr.stop(); });
app.on('window-all-closed', () => {});
