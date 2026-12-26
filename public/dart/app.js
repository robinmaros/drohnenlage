import { boardFace, fieldPath, fieldAt, label, value, wireDistance, parse, R } from './board.js';
import { MODES, defaults, newGame, replay, step, checkout, botThrow, BOTS } from './engine.js';
import { stats, analyse, makePlan, liveTip, f1, f0 } from './coach.js';
import * as store from './store.js';
import * as C from './camera.js';
import { homography, project, CAL, CAL_NAMES } from './vision.js';

const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)];
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const app = $('#app'), nav = $('#nav'), sheet = $('#sheet');
const { session, ls } = store, D = () => session.data;
let view = 'play', G = null, S = null, slot = -1, input = 'board', mult = 1, setup = null, camMsg = '', timers = [], calib = null, sel = { who: 'me', span: 'all' };
const save = () => store.save().then(ok => { if (!ok) toast('Speichern nicht möglich. Der Gerätespeicher ist voll oder gesperrt.'); });
let tt; function toast(t) { const e = $('#toast'); e.textContent = t; e.className = 'on'; clearTimeout(tt); tt = setTimeout(() => e.className = '', 3200); }
const date = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
const svgBoard = (extra = '', cls = '') => `<svg class="board ${cls}" viewBox="-226 -226 452 452" role="img" aria-label="Dartscheibe">${boardFace()}${extra}</svg>`;
const dartMark = (d, i) => d.x == null ? '' : `<g class="dart" transform="translate(${d.x} ${-d.y})"><circle r="8"/><text y="4.6">${i + 1}</text></g>`;

// ---------- Ton ----------
const voices = () => { try { return speechSynthesis.getVoices(); } catch { return []; } };
function say(t) {
  if (!D()?.set.voice || !self.speechSynthesis) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'de-DE'; const v = voices().find(v => v.lang?.startsWith('de')); if (v) u.voice = v; u.rate = 1.05; speechSynthesis.speak(u); } catch { /* ohne Ton */ }
}
const buzz = ms => { if (D()?.set.vibrate) try { navigator.vibrate?.(ms); } catch { /* egal */ } };
let lock = null;
async function awake(on) { try { if (on) lock ||= await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } lock?.addEventListener('release', () => lock = null); } catch { lock = null; } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'game') awake(true); });

// ---------- Navigation ----------
const TABS = [['play', 'Spielen'], ['stats', 'Statistik'], ['train', 'Training'], ['me', 'Profil']];
function go(v) {
  if (view === 'game' && v !== 'game') { stopGame(); }
  if (view === 'calib' && v !== 'calib') calib = null;
  view = v; closeSheet(); render(); scrollTo(0, 0);
}
function render() {
  document.body.dataset.view = session.user ? view : 'login';
  nav.hidden = !session.user || view === 'game' || view === 'calib';
  nav.innerHTML = TABS.map(([k, t]) => `<button data-go="${k}" ${view === k || (k === 'play' && view === 'setup') ? 'aria-current="page"' : ''}>${ICON[k]}<span>${t}</span></button>`).join('');
  app.innerHTML = session.user ? VIEWS[view]() : loginView();
  AFTER[view]?.();
}
const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const ICON = {
  play: I('M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6'), stats: I('M4 20V11M10 20V4M16 20v-7M21 20H3'),
  train: I('M4 5h16M4 12h10M4 19h7M16 17l2 2 4-5'), me: I('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5'), back: I('M15 5l-7 7 7 7'), undo: I('M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12H9'), cam: I('M3 7h4l2-3h6l2 3h4v12H3zM12 9.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7'),
};

// ---------- Anmeldung ----------
let mode = 'login';
function loginView() {
  const neu = mode === 'new';
  return `<section class="login"><div class="poster">${svgBoard('', 'big')}</div><div class="panel">
    <h1>${neu ? 'Konto anlegen' : 'Ans Board'}</h1>
    <p>${neu ? 'Unter deinem Namen sammelt die App Spiele, Statistik und Trainingsplan.' : 'Melde dich an, dann sind Statistik und Trainingsplan wieder da.'}</p>
    <form id="auth"><label for="user">Benutzername</label><input id="user" autocomplete="username" autocapitalize="off" maxlength="30" required>
    <label for="pw">Kennwort</label><input id="pw" type="password" autocomplete="${neu ? 'new-password' : 'current-password'}" minlength="${neu ? 6 : 1}" required>
    ${neu ? '<small>Mindestens 6 Zeichen. Damit werden deine Daten verschlüsselt, deshalb kann ein vergessenes Kennwort nicht zurückgesetzt werden.</small>' : ''}
    <p class="err" id="err" role="alert"></p><button class="pri" id="authgo">${neu ? 'Konto anlegen' : 'Anmelden'}</button></form>
    <div class="alt"><button data-do="toggleAuth">${neu ? 'Ich habe schon ein Konto' : 'Neues Konto anlegen'}</button><button data-do="guest">Ohne Konto spielen</button><button data-do="import">Sicherung einspielen</button></div>
  </div></section>`;
}
app.addEventListener('submit', async e => {
  e.preventDefault(); if (e.target.id !== 'auth') return;
  const b = $('#authgo'), u = $('#user').value, p = $('#pw').value, t = b.textContent;
  if (!u.trim()) return;
  b.disabled = true; b.textContent = 'Einen Moment …'; $('#err').textContent = '';
  try { if (mode === 'new') await store.register(u, p); else await store.login(u, p); view = 'play'; render(); } catch (x) { $('#err').textContent = x.message; b.disabled = false; b.textContent = t; }
});

// ---------- Spielauswahl ----------
const VIEWS = {}, AFTER = {};
const lastSetup = () => ls.get('setup');
VIEWS.play = () => {
  const a = ls.get('active'), l = lastSetup();
  return `<section class="hero"><div class="art">${svgBoard(`<g class="stuck">${stuck([[-6, 101], [9, 106], [2, 95]])}</g>`, 'big')}</div><div class="in">
    <h1>Was spielen wir, ${esc(D().players[0].name)}?</h1>
    <div class="acts">${a ? `<button class="pri" data-do="resumeGame">Spiel fortsetzen</button>` : ''}<button class="${a ? 'sec' : 'pri'}" data-mode="x01">501 starten</button>${l && l.mode !== 'x01' && MODES[l.mode] ? `<button class="sec" data-mode="${l.mode}">${MODES[l.mode].name}</button>` : ''}</div>
    <p class="hint">${C.saved() ? 'Die Kamera ist eingerichtet und kann mitzählen.' : 'Die Kamera kann für dich mitzählen. <button class="link" data-do="calib">Jetzt einrichten</button>'}</p></div></section>
  <section class="modes"><h2>Alle Spiele</h2>${Object.entries(MODES).map(([k, m]) => `<button class="mode" data-mode="${k}"><b>${m.name}</b><span>${m.short}</span></button>`).join('')}</section>`;
};
// Gezeichnete Pfeile für das Titelbild
const stuck = a => a.map(([x, y], i) => `<g transform="translate(${x} ${-y}) rotate(${-38 + i * 7})"><path d="M0 0L60 0" stroke="#000" stroke-opacity=".35" stroke-width="7" transform="translate(4 10)"/><path d="M0 0h14" stroke="#cfccc4" stroke-width="2"/><path d="M13 -3h30v6h-30z" fill="#b9b2a2"/><path d="M18 -3v6M23 -3v6M28 -3v6M33 -3v6M38 -3v6" stroke="#6d675b" stroke-width="1.6"/><path d="M43 -1.800h26v3.600h-26z" fill="#2a2621"/><path d="M66 0l9 -13h22l-6 13 6 13h-22z" fill="${['#cf3327', '#e9dcbf', '#1b8a50'][i]}"/><path d="M66 0h26" stroke="#0004" stroke-width="1.5"/></g>`).join('');

function openSetup(m, opts) {
  const l = lastSetup(), known = new Set(D().players.map(p => p.id));
  let players = (l?.players || [{ id: 'me' }]).filter(p => p.bot != null || known.has(p.id));
  if (!players.length) players = [{ id: 'me' }];
  if (players.length > MODES[m].max) players = players.slice(0, MODES[m].max);
  const same = l?.mode === m ? l.opts : {}, valid = Object.fromEntries(MODES[m].opts.filter(o => o.v.some(v => v[0] === same?.[o.k])).map(o => [o.k, same[o.k]]));
  setup = { mode: m, opts: { ...defaults(m), ...valid, ...opts }, players: opts ? [{ id: 'me' }] : players, cam: l?.cam ?? !!C.saved(), learn: l?.learn ?? false };
  go('setup');
}
const pname = p => p.bot != null ? `Computer (${BOTS[p.bot][0]})` : D().players.find(q => q.id === p.id)?.name || 'Spieler';
VIEWS.setup = () => {
  const m = MODES[setup.mode], P = setup.players;
  return `<section class="page setup"><button class="back" data-go="play">${ICON.back}Spiele</button><h1>${m.name}</h1><p class="lead">${m.short}</p>
  ${m.opts.map(o => `<fieldset><legend>${o.t}</legend><div class="seg">${o.v.map(([v, t]) => `<button data-opt="${o.k}" data-v="${v}" aria-pressed="${setup.opts[o.k] === v}">${t ?? v}</button>`).join('')}</div></fieldset>`).join('')}
  <fieldset><legend>Wer spielt? <small>Reihenfolge = Wurfreihenfolge</small></legend>
    <ol class="who">${P.map((p, i) => `<li><span>${esc(pname(p))}</span>${i ? `<button data-up="${i}" aria-label="${esc(pname(p))} nach oben">nach oben</button>` : ''}<button data-rm="${i}" aria-label="${esc(pname(p))} entfernen">entfernen</button></li>`).join('')}</ol>
    ${P.length < m.max ? `<div class="chips">${D().players.filter(q => !P.some(p => p.id === q.id)).map(q => `<button data-add="${esc(q.id)}">+ ${esc(q.name)}</button>`).join('')}<button data-do="newPlayer">+ Neuer Spieler</button><button data-do="addBot">+ Computer</button></div>` : ''}
  </fieldset>
  <fieldset class="toggles"><legend>Hilfen</legend>
    <label><input type="checkbox" id="camOn" ${setup.cam ? 'checked' : ''}><span><b>Kamera zählt mit</b>${C.saved() ? 'Position ist gespeichert. ' : 'Wird beim Start eingerichtet. '}</span></label>
    ${setup.mode === 'x01' ? `<label><input type="checkbox" id="learnOn" ${setup.learn ? 'checked' : ''}><span><b>Lernmodus</b>Nach jeder Aufnahme ein kurzer Hinweis.</span></label>` : ''}</fieldset>
  <div class="stick">${P.length < m.min ? `<p class="hint">Für ${m.name} braucht es mindestens ${m.min} Spieler.</p>` : ''}<button class="pri wide" data-do="start" ${P.length < m.min ? 'disabled' : ''}>Spiel starten</button></div></section>`;
};

// ---------- Spiel ----------
function begin() {
  ls.set('setup', setup);
  G = newGame(setup.mode, structuredClone(setup.opts), setup.players.map(p => p.bot != null ? { id: 'bot' + p.bot, name: pname(p), bot: p.bot } : { id: p.id, name: pname(p) }));
  G.cam = setup.cam; G.learn = setup.learn && setup.mode === 'x01'; G.drill = setup.drill;
  enter();
}
function enter() {
  S = replay(G); slot = -1; ls.set('active', G); input = G.cam ? 'cam' : ls.get('input', 'board'); if (input === 'cam' && !G.cam) input = 'board';
  view = 'game'; closeSheet(); render(); awake(true);
  if (G.cam && !S.done) camStart();
  if (S.done) showResult(); else schedule();
}
function stopGame() { timers.forEach(clearTimeout); timers = []; C.closeCamera(); camMsg = ''; awake(false); G = S = null; }
const later = (f, ms) => { const g = G; timers.push(setTimeout(() => { if (G === g && view === 'game') f(); }, ms)); };
const isBot = () => G.players[S.cur].bot != null && !S.done;

async function camStart() {
  camMsg = 'Kamera startet …'; paintCam();
  const g = G;
  ls.set('reopen', Date.now()); // im Artefakt lädt die Kamerafreigabe die Seite neu: dann hierher zurück
  try { await C.openCamera(); ls.del('reopen'); } catch (e) { if (G !== g) return; G.cam = false; if (input === 'cam') input = 'board'; ls.set('active', G); render(); toast(e.message); return; }
  if (G !== g) { C.closeCamera(); return; }
  if (!C.useSaved()) { openCalib('game'); return; }
  attachVideo(); C.startWatch(onCam);
}
function attachVideo() {
  const h = $('#cam'); if (!h || !C.cam.stream || !C.cam.H) return;
  const c = C.crop(), v = C.cam.video;
  h.style.aspectRatio = `${c.w}/${c.h}`; h.prepend(v);
  Object.assign(v.style, { width: C.cam.W / c.w * 100 + '%', left: -c.x / c.w * 100 + '%', top: -c.y / c.h * 100 + '%' });
  $('svg', h).setAttribute('viewBox', `${c.x} ${c.y} ${c.w} ${c.h}`); v.play().catch(() => {});
}
const CAMTEXT = { still: 'Bereit', moving: 'Bewegung …', blocked: 'Scheibe verdeckt', lost: 'Bild hat sich verändert, ich setze neu an' };
function onCam(ev, d) {
  if (!G || view !== 'game') return;
  if (ev === 'dart') {
    if (isBot() || S.done) return;
    if (S.over) { toast('Mehr als drei Pfeile? Zieh sie erst heraus.'); return; }
    throwDart([d.n, d.m, Math.round(d.x * 10) / 10, Math.round(d.y * 10) / 10]);
  } else if (ev === 'cleared') { if (!isBot() && !S.done && S.darts.length) next(); }
  else { camMsg = CAMTEXT[ev] || ''; if (ev === 'still' && !C.cam.watcher?.count) camMsg = S.darts.length ? 'Bereit' : 'Bereit, wirf los'; paintCam(); }
}
function throwDart(e, manual) {
  if (S.done) return;
  if (slot >= 0) { // Korrektur eines schon geworfenen Pfeils dieser Aufnahme
    const base = turnStart(); G.events.splice(base + slot, 1, e); slot = -1;
    S = replayTrim(); after(true); return;
  }
  if (S.over) { if (!manual) return; next(); if (isBot() || S.done) return; }
  G.events.push(e); step(G, S, e); buzz(25); after();
}
const turnStart = () => { let i = G.events.length; while (i > 0 && G.events[i - 1] !== 0) i--; return i; };
/** Nach einer Korrektur können spätere Pfeile der Aufnahme ungültig sein (z. B. früher überworfen). */
function replayTrim() {
  const base = turnStart(), rest = G.events.splice(base), s = replay(G);
  for (const e of rest) { if (s.over) break; G.events.push(e); step(G, s, e); }
  return s;
}
function next() {
  if (S.done) return;
  G.events.push(0); step(G, S, 0); slot = -1; announce(S.last); after(false, true);
}
function undo() {
  if (!G.events.length) return;
  timers.forEach(clearTimeout); timers = []; slot = -1;
  G.events.pop();
  const bot = () => { const s = replay(G); return G.players[s.cur].bot != null; };
  while (G.events.length && bot()) G.events.pop(); // Computerzüge ganz zurücknehmen
  S = replay(G); paint(); ls.set('active', G); if (isBot()) later(botPlay, 800);
}
function after(fix) {
  ls.set('active', G); paint();
  if (S.done) { finish(); return; }
  if (S.over && !fix) { const p = S.P[S.cur]; if (S.bust) { say('Überworfen'); buzz([60, 60, 60]); } else if (S.legWon) say('Leg'); else if (G.cam && input === 'cam') say(String(MODES[G.mode].score(p, { darts: S.darts, bust: S.bust }, G.opts))); }
  schedule();
}
function announce(t) { if (t && !(G.cam && input === 'cam') && !t.bust && !t.won) say(String(t.score)); }
function schedule() { if (isBot()) later(botPlay, S.darts.length ? 750 : 1000); }
function botPlay() {
  if (!isBot()) return;
  if (S.over) { G.events.push(0); step(G, S, 0); announce(S.last); ls.set('active', G); paint(); schedule(); return; }
  const e = botThrow(MODES[G.mode].aim(S, S.P[S.cur], G.opts), G.players[S.cur].bot); G.events.push(e); step(G, S, e); after();
}
function finish() {
  const w = S.done.map(i => G.players[i].name), solo = G.players.length === 1;
  say(solo ? 'Geschafft' : w.length > 1 ? 'Unentschieden' : `Spiel gewonnen, ${w[0]}`); C.stopWatch(); later(() => showResult(), 900);
}
function commit() { // Spiel in die Statistik übernehmen
  if (D().games.some(g => g.id === G.id)) return;
  const { id, t, mode, opts, players, events } = G;
  D().games.push({ id, t, mode, opts, players, events }); tickPlan(G); ls.del('active'); save();
}
function tickPlan(g) {
  const p = D().plan; if (!p) return;
  for (const d of p.days) for (const i of d.items) if (!i.done && i.mode === g.mode && Object.entries(i.opts).every(([k, v]) => g.opts[k] === v)) { i.done = Date.now(); p.u = Date.now(); return; }
}

VIEWS.game = () => `<section class="game"><header><button class="ico" data-do="leave" aria-label="Spiel verlassen">${ICON.back}</button><h1>${esc(MODES[G.mode].title(G.opts))}</h1><span id="stat"></span></header>
  <div class="left"><div id="score"></div><div id="turn"></div></div>
  <div class="right"><div class="tabs">${(G.cam ? [['cam', 'Kamera']] : []).concat([['board', 'Scheibe'], ['keys', 'Tasten']]).map(([k, t]) => `<button data-input="${k}">${t}</button>`).join('')}${G.cam ? '' : `<button data-do="camOn">${ICON.cam}Kamera an</button>`}</div>
  <div id="pcam" class="inp"><div id="cam"><svg></svg></div><div class="camrow"><span id="cammsg"></span><button data-do="recal">Neu eichen</button></div></div><div id="pin" class="inp"></div></div>
  <footer><button class="sec" data-do="undo">${ICON.undo}Rückgängig</button><button class="pri" data-do="next" id="nx">Weiter</button></footer></section>`;
AFTER.game = () => { paint(); attachVideo(); };
function paint() {
  if (view !== 'game' || !G) return;
  const M = MODES[G.mode], p = S.P[S.cur], pl = G.players[S.cur];
  $('#stat').textContent = M.status?.(S, G.opts) || (G.mode === 'x01' && (G.opts.legs > 1 || G.opts.sets > 1) ? `Leg ${S.leg}` : `Runde ${S.round}`);
  // Punktestand
  const avg = i => { if (G.mode !== 'x01') return ''; let d = 0, q = 0; for (const t of S.log) if (t.p === i) { d += t.bust ? 3 : t.darts.length; q += t.score; } return d ? 'Ø ' + f1(q / d * 3) : ''; };
  const rows = G.players.map((q, i) => ({ q, i, P: S.P[i] }));
  const cur = `<div class="now"><h2>${esc(pl.name)}</h2><strong class="${String(M.main(p, G.opts)).length > 3 ? 'long' : ''}">${M.main(p, G.opts)}</strong><p>${[M.sub(p, G.opts), avg(S.cur)].filter(Boolean).join(' · ')}</p></div>`;
  const rest = rows.length > 1 ? `<ol class="rank">${rows.filter(r => r.i !== S.cur).map(({ q, i, P }) => `<li class="${P.out ? 'out' : ''}"><span>${esc(q.name)}<small>${[M.sub(P, G.opts), avg(i)].filter(Boolean).join(' · ')}</small></span><b>${M.main(P, G.opts)}</b></li>`).join('')}</ol>` : '';
  $('#score').innerHTML = cur + (G.mode === 'cricket' ? cricketTable() : rest);
  // Aufnahme
  const total = M.score(p, { darts: S.darts, bust: S.bust }, G.opts);
  const aim = !S.over && !S.done && M.aim(S, p, G.opts), left = 3 - S.darts.length;
  let hint = '';
  if (S.done) hint = 'Spiel beendet'; else if (S.bust) hint = 'Überworfen'; else if (S.legWon) hint = 'Leg gewonnen';
  else if (S.over) hint = G.cam && C.cam.watcher ? 'Pfeile herausziehen, dann geht es weiter' : 'Weiter drücken oder nächsten Pfeil eingeben';
  else if ((G.mode === 'x01' && p.in) || G.mode === 'checkout') { const c = checkout(p.rest, left, G.opts.out || 'double'); hint = c ? 'Weg: ' + c.map(label).join('  ') : p.rest <= 170 ? `Stellen mit ${label(aim)}` : ''; }
  else if (G.mode === 'x01') hint = 'Erst ein Doppel zum Einstieg'; else if (aim) hint = 'Ziel: ' + label(aim);
  $('#turn').innerHTML = `<div class="slots">${[0, 1, 2].map(i => { const d = S.darts[i], close = d && d.x != null && !pl.bot && G.cam && wireDistance(d.x, d.y) < 2.2; return `<button data-slot="${i}" ${d && !S.done && pl.bot == null ? '' : 'disabled'} class="${slot === i ? 'edit' : ''} ${close ? 'close' : ''}" aria-label="Pfeil ${i + 1}${d ? ': ' + label(d) + ', antippen zum Ändern' : ''}">${d ? label(d) : '·'}${close ? '<small>knapp</small>' : ''}</button>`; }).join('')}<b class="sum">${total}${M.unit ? `<small>${M.unit}</small>` : ''}</b></div>
    <p class="aim">${slot >= 0 ? `Pfeil ${slot + 1} neu eingeben` : hint}</p>${G.learn && !S.darts.length && S.last && G.players[S.last.p].bot == null ? `<p class="tip">${esc(liveTip(G, S))}</p>` : ''}`;
  // Eingabe
  $$('[data-input]').forEach(b => b.setAttribute('aria-pressed', b.dataset.input === input));
  $('#pcam').hidden = input !== 'cam'; const pin = $('#pin'); pin.hidden = input === 'cam';
  const hl = aim ? `<path class="aimf" d="${fieldPath(aim)}"/>` : '';
  if (input === 'board') pin.innerHTML = `<div class="tapwrap">${svgBoard(hl + S.darts.map(dartMark).join(''), 'tap')}</div><button class="miss" data-key="0">Daneben</button>`;
  if (input === 'keys') pin.innerHTML = `<div class="seg m">${['Einfach', 'Doppel', 'Triple'].map((t, i) => `<button data-mult="${i + 1}" aria-pressed="${mult === i + 1}">${t}</button>`).join('')}</div><div class="keys">${[...Array(20)].map((_, i) => `<button data-key="${i + 1}">${['', '', 'D', 'T'][mult]}${i + 1}</button>`).join('')}<button data-key="25" ${mult === 3 ? 'disabled' : ''}>${mult === 2 ? 'Bull' : '25'}</button><button data-key="0" class="w4">Daneben</button></div>`;
  $('#nx').disabled = !!S.done || isBot(); $('#nx').textContent = !S.over && !isBot() && S.darts.length < 3 ? (S.darts.length ? 'Aufnahme beenden' : 'Überspringen') : 'Weiter';
  $('#nx').classList.toggle('idle', !S.darts.length && !S.over);
  $('[data-do=undo]').disabled = !G.events.length || !!S.done;
  paintCam();
}
function paintCam() {
  const m = $('#cammsg'); if (!m) return; m.textContent = camMsg || 'Bereit';
  const v = $('#cam svg'); if (!v || !C.cam.H) return;
  const u = C.crop().w / 300;
  v.innerHTML = rings(C.cam.H, u * .8, .35) + S.darts.map((d, i) => { if (d.x == null || G.players[S.cur].bot != null) return ''; const p = project(C.cam.H, d.x, d.y); return `<g class="dart" transform="translate(${p.x} ${p.y}) scale(${u})"><circle r="5"/><path d="M-9 0h5M4 0h5M0 -9v5M0 4v5"/><text x="9" y="-7">${label(d)}</text></g>`; }).join('');
}
const rings = (H, w, o) => [R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut].map(r => `<polygon fill="none" stroke="#7dffb4" stroke-opacity="${o}" stroke-width="${w}" points="${[...Array(60)].map((_, i) => { const p = project(H, r * Math.sin(i * Math.PI / 30), r * Math.cos(i * Math.PI / 30)); return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ')}"/>`).join('');
function cricketTable() {
  const N = [20, 19, 18, 17, 16, 15, 25], mk = k => k ? `<svg viewBox="0 0 20 20" class="mk" role="img" aria-label="${k} Treffer"><path d="M4 16L16 4${k > 1 ? 'M4 4L16 16' : ''}"/>${k > 2 ? '<circle cx="10" cy="10" r="8.5"/>' : ''}</svg>` : '<span class="nomk">·</span>';
  return `<div class="scroll"><table class="cricket"><thead><tr><th></th>${N.map(n => `<th>${n === 25 ? 'Bull' : n}</th>`).join('')}<th>Punkte</th></tr></thead><tbody>${G.players.map((q, i) => `<tr class="${i === S.cur ? 'on' : ''}"><th>${esc(q.name)}</th>${N.map(n => `<td>${mk(S.P[i].marks[n])}</td>`).join('')}<td><b>${S.P[i].pts}</b></td></tr>`).join('')}</tbody></table></div>`;
}
function showResult() {
  const M = MODES[G.mode], w = S.done, solo = G.players.length === 1, mine = G.players.filter(p => p.bot == null);
  const st = G.mode === 'x01' ? G.players.map(p => ({ p, s: stats([G], p.id) })) : null;
  const order = G.players.map((p, i) => ({ p, i })).sort((a, b) => w.includes(b.i) - w.includes(a.i));
  const x = D().games.filter(g => g.mode === 'x01' && g.players.some(p => p.id === 'me')).length + (G.mode === 'x01' && mine.some(p => p.id === 'me') ? 1 : 0);
  openSheet(`<h2>${solo ? (S.note || 'Geschafft') : w.length > 1 ? 'Unentschieden' : `${esc(G.players[w[0]].name)} gewinnt`}</h2>${S.note && !solo ? `<p>${S.note}</p>` : ''}
    ${st ? `<table class="res"><thead><tr><th></th><th>Average</th><th>First 9</th><th>Doppel</th><th>180</th></tr></thead><tbody>${order.map(({ i }) => { const { p, s } = st[i]; return `<tr><th>${esc(p.name)}</th><td>${s.avg == null ? '–' : f1(s.avg)}</td><td>${s.first9 == null ? '–' : f1(s.first9)}</td><td>${s.coT ? `${s.coH}/${s.coT}` : '–'}</td><td>${s.c180}</td></tr>`; }).join('')}</tbody></table>`
      : `<ol class="rank">${order.map(({ p, i }) => `<li><span>${esc(p.name)}<small>${M.sub(S.P[i], G.opts)}</small></span><b>${G.mode === 'checkout' ? S.P[i].won : G.mode === 'clock' ? (S.P[i].at > 20 ? 'fertig' : S.P[i].at) : M.main(S.P[i], G.opts)}</b></li>`).join('')}</ol>`}
    ${G.mode === 'x01' ? `<p class="hint">${x < 2 ? 'Noch ein 501, dann kann die App auswerten, was du üben solltest.' : 'Die Auswertung mit Tipps ist bereit.'}</p>` : ''}
    <div class="acts"><button class="pri" data-do="again">${solo ? 'Noch einmal' : 'Revanche'}</button><button class="sec" data-do="${G.mode === 'x01' && x >= 2 ? 'toTrain' : 'toPlay'}">${G.mode === 'x01' && x >= 2 ? 'Tipps ansehen' : 'Speichern und beenden'}</button><button class="sec" data-do="oops">Letzten Pfeil zurück</button></div>`, true);
}

// ---------- Eichung ----------
async function openCalib(back) {
  C.stopWatch(); view = 'calib'; calib = { back, H: null, img: null, busy: 'Kamera startet …' }; render();
  try { await C.openCamera(); } catch (e) { calib = { back, err: e.message }; render(); return; }
  if (calib) { calib.busy = ''; calib.live = true; render(); }
}
VIEWS.calib = () => {
  const c = calib;
  const body = c.err ? `<div class="empty"><p>${esc(c.err)}</p><button class="sec" data-do="calBack">Ohne Kamera weiter</button></div>`
    : `<div id="stage" style="aspect-ratio:${C.cam.W || 16}/${C.cam.Ht || 9}"><canvas id="shot"></canvas><svg id="ov"></svg><canvas id="loupe" width="180" height="180" hidden></canvas>${c.busy ? `<p class="busy">${c.busy}</p>` : ''}</div>
    ${c.live ? `<ol class="how"><li>Stell das Handy fest auf ein Stativ oder Regal, etwa 1 bis 1,5 m neben oder unter der Scheibe. Es darf danach nicht mehr wackeln.</li><li>Schau <b>schräg</b> auf die Scheibe, nicht von vorn: So bleibt die Pfeilspitze sichtbar.</li><li>Die ganze Scheibe soll das Bild gut füllen. Alle Pfeile heraus, helles gleichmäßiges Licht an.</li></ol><button class="pri wide" data-do="shoot" ${c.busy ? 'disabled' : ''}>Scheibe erkennen</button>`
      : c.H ? `<p class="lead">${c.warn || 'Liegen die grünen Ringe genau auf den Drähten? Sonst zieh die vier Punkte auf die markierten Drahtkreuzungen am Doppelring.'}</p><div class="acts"><button class="pri" data-do="calOk">Passt so</button><button class="sec" data-do="calLive">Neues Bild</button><button class="sec" data-do="turnL">20 nach links drehen</button><button class="sec" data-do="turnR">20 nach rechts drehen</button></div>` : ''}`;
  return `<section class="page calib"><button class="back" data-do="calBack">${ICON.back}Zurück</button><h1>Kamera einrichten</h1>${body}</section>`;
};
AFTER.calib = () => {
  const s = $('#shot'); if (!s) return; s.width = C.cam.W || 16; s.height = C.cam.Ht || 9; const x = s.getContext('2d');
  if (calib.live) { const c = calib; (function draw() { if (calib !== c || !c.live || !s.isConnected) return; x.drawImage(C.cam.video, 0, 0); requestAnimationFrame(draw); })(); }
  else if (calib.img) { x.putImageData(calib.img, 0, 0); paintCal(); }
};
async function shoot() {
  const c = calib; c.img = C.frame(); c.live = false; c.H = null; c.busy = 'Suche die Scheibe …'; render();
  const r = await C.detect(c.img); if (calib !== c) return;
  c.busy = ''; c.found = !!r?.ok;
  if (r?.ok) { c.H = r.H; c.warn = C.angleOk(r.H) ? '' : 'Die Scheibe ist erkannt, aber die Kamera schaut fast von vorn. Die Flights verdecken dann die Spitzen. Stell sie besser weiter zur Seite oder nach unten.'; }
  else { const w = C.cam.W / 2, h = C.cam.Ht / 2, q = Math.min(w, h) * .7; c.H = homography(CAL, CAL.map(p => ({ x: w + p.x / 170 * q, y: h - p.y / 170 * q }))); c.warn = 'Ich habe die Scheibe nicht sicher gefunden. Zieh die vier Punkte auf die genannten Drahtkreuzungen am Außenrand des Doppelrings, oder mach ein neues Bild mit mehr Licht.'; }
  c.pts = CAL.map(p => project(c.H, p.x, p.y)); render();
}
function paintCal() {
  const o = $('#ov'); if (!o || !calib?.H) return;
  o.setAttribute('viewBox', `0 0 ${C.cam.W} ${C.cam.Ht}`); const u = C.cam.W / ($('#stage').clientWidth || 600);
  o.innerHTML = rings(calib.H, 1.6 * u, .95) + [...Array(20)].map((_, i) => { const a = (i * 18 + 9) * Math.PI / 180, p = project(calib.H, 16 * Math.sin(a), 16 * Math.cos(a)), q = project(calib.H, 170 * Math.sin(a), 170 * Math.cos(a)); return `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" stroke="#7dffb4" stroke-opacity=".6" stroke-width="${u}"/>`; }).join('')
    + (() => { const p = project(calib.H, 0, 196); return `<text x="${p.x}" y="${p.y}" font-size="${20 * u}" class="twenty">20</text>`; })()
    + calib.pts.map((p, i) => `<g class="hd" data-hd="${i}" transform="translate(${p.x} ${p.y}) scale(${u})"><circle r="24" class="hit"/><circle r="9"/><path d="M-14 0h28M0 -14v28"/><text y="${i === 2 ? 34 : -20}">${CAL_NAMES[i]}</text></g>`).join('');
}
let drag = -1, px = 0, py = 0;
app.addEventListener('pointerdown', e => { const h = e.target.closest?.('[data-hd]'); if (!h) return; drag = +h.dataset.hd; px = e.clientX; py = e.clientY; e.preventDefault(); $('#ov').setPointerCapture(e.pointerId); });
app.addEventListener('pointermove', e => {
  if (drag < 0 || !calib) return; const r = $('#stage').getBoundingClientRect(), k = C.cam.W / r.width;
  const p = calib.pts[drag]; p.x = Math.min(C.cam.W, Math.max(0, p.x + (e.clientX - px) * k * .6)); p.y = Math.min(C.cam.Ht, Math.max(0, p.y + (e.clientY - py) * k * .6)); px = e.clientX; py = e.clientY;
  const H = homography(CAL, calib.pts); if (H) calib.H = H; paintCal();
  const l = $('#loupe'), x = l.getContext('2d'); l.hidden = false; l.className = e.clientX - r.left < r.width / 2 ? 'r' : '';
  const z = 30 * k / 2; x.imageSmoothingEnabled = false; x.fillRect(0, 0, 180, 180); x.drawImage($('#shot'), p.x - z, p.y - z, 2 * z, 2 * z, 0, 0, 180, 180); x.strokeStyle = '#7dffb4'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(90, 60); x.lineTo(90, 120); x.moveTo(60, 90); x.lineTo(120, 90); x.stroke();
});
for (const n of ['pointerup', 'pointercancel']) app.addEventListener(n, () => { if (drag >= 0) { drag = -1; const l = $('#loupe'); if (l) l.hidden = true; } });
function turn(k) { const a = k * 18 * Math.PI / 180; const src = CAL.map(p => ({ x: p.x * Math.cos(a) + p.y * Math.sin(a), y: p.y * Math.cos(a) - p.x * Math.sin(a) })); calib.pts = src.map(p => project(calib.H, p.x, p.y)); calib.H = homography(CAL, calib.pts); paintCal(); }
function calDone(ok) {
  const b = calib.back; if (ok) C.setCalibration(calib.H); calib = null;
  if (b === 'game' && G) { if (!ok && !C.cam.H) { G.cam = false; C.closeCamera(); } enter(); } else { C.closeCamera(); if (ok) toast('Kamera ist eingerichtet.'); go(b === 'me' ? 'me' : 'play'); }
}

// ---------- Statistik ----------
const pick = () => { const c = sel.span === '30' ? Date.now() - 30 * 864e5 : 0, l = D().games.filter(g => g.t >= c && g.players.some(p => p.id === sel.who)); return sel.span === '10' ? l.slice(-10) : l; };
VIEWS.stats = () => {
  if (!D().players.some(p => p.id === sel.who)) sel.who = 'me';
  const L = pick(), s = stats(L, sel.who);
  const head = `<h1>Statistik</h1><div class="filters">${D().players.length > 1 ? `<label for="who">Spieler</label><select id="who">${D().players.map(p => `<option value="${esc(p.id)}" ${p.id === sel.who ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : ''}<div class="seg">${[['all', 'Alle Spiele'], ['30', '30 Tage'], ['10', 'Letzte 10']].map(([k, t]) => `<button data-span="${k}" aria-pressed="${sel.span === k}">${t}</button>`).join('')}</div></div>`;
  if (!s.games) return `<section class="page">${head}<div class="empty"><p>Hier stehen Average, Doppelquote, Trefferbild und Verlauf, sobald das erste Spiel zu Ende ist.</p><button class="pri" data-mode="x01">501 starten</button></div></section>`;
  const kv = (t, v, x = '') => `<div><dt>${t}</dt><dd>${v ?? '–'}</dd>${x ? `<small>${x}</small>` : ''}</div>`;
  const dbl = Object.entries(s.dbl).filter(([, v]) => v[0]).sort((a, b) => b[1][0] - a[1][0]).slice(0, 8);
  const bars = (l, full) => { const m = full || Math.max(1, ...l.map(q => q[1])); return `<div class="bars">${l.map(([t, v, x]) => `<div><span>${t}</span><i><b style="width:${Math.max(v ? 1.5 : 0, v / m * 100)}%"></b></i><em>${x ?? v}</em></div>`).join('')}</div>`; };
  return `<section class="page stats">${head}
  <div class="lead2"><div class="avg"><span>Average mit drei Pfeilen</span><strong>${s.avg == null ? '–' : f1(s.avg)}</strong><p>${s.x01 ? `aus ${s.x01} ${s.x01 === 1 ? 'Spiel' : 'Spielen'} 501 & Co., ${s.darts} Pfeile` : 'Spiel ein 501 für deinen Average.'}</p></div>
  <dl class="kpi">${kv('First 9', s.first9 && f1(s.first9))}${kv('Doppelquote', s.coT ? f0(s.co) + ' %' : null, s.coT ? `${s.coH} von ${s.coT}` : '')}${kv('Bestes Leg 501', s.bestLeg, s.bestLeg ? 'Pfeile' : '')}${kv('Höchster Checkout', s.hiOut || null)}${kv('Höchste Aufnahme', s.best || null)}${kv('Siege', s.duels ? `${s.wins} von ${s.duels}` : null)}</dl></div>
  ${s.perGame.length > 1 ? `<h2>Average pro Spiel</h2><div class="chart" id="trend"></div>` : ''}
  <div class="two"><div><h2>Trefferbild</h2>${heat(s)}</div><div>
    ${s.x01 ? `<h2>Hohe Aufnahmen</h2>${bars([['60 bis 99', s.c60], ['100 bis 139', s.c100], ['140 bis 179', s.c140], ['180', s.c180]])}` : ''}
    ${dbl.length ? `<h2>Doppel</h2>${bars(dbl.map(([k, v]) => [k, v[1] / v[0] * 100, `${f0(v[1] / v[0] * 100)} % · ${v[1]}/${v[0]}`]), 100)}` : ''}
    ${s.mpr != null || s.bobs != null || Object.keys(s.tr).length ? `<h2>Andere Spiele</h2><dl class="kpi">${s.mpr != null ? kv('Cricket', f1(s.mpr), 'Marks pro Runde') : ''}${s.bobs != null ? kv('Bob’s 27', s.bobs, 'Bestwert') : ''}${Object.entries(s.tr).map(([k, r]) => kv(k, f0(r.h / r.n * 100) + ' %', `${r.n} Pfeile Zieltraining`)).join('')}</dl>` : ''}</div></div>
  <h2>Spiele</h2><ul class="hist">${[...L].reverse().slice(0, 40).map(g => { const st = replay(g), w = st.done?.map(i => g.players[i].name).join(', '), a = g.mode === 'x01' ? stats([g], sel.who).avg : null; return `<li><time>${date(g.t)}</time><span><b>${esc(MODES[g.mode].title(g.opts))}</b>${g.players.length > 1 ? esc(g.players.map(p => p.name).join(' – ')) + (w ? `, Sieg: ${esc(w)}` : '') : 'allein'}</span><em>${a ? 'Ø ' + f1(a) : ''}</em><button data-del="${esc(g.id)}" aria-label="Spiel vom ${date(g.t)} löschen">löschen</button></li>`; }).join('')}</ul></section>`;
};
function heat(s) {
  const cam = s.spots.length >= 10;
  if (cam) return svgBoard(`<g class="spots">${s.spots.slice(-600).map(([x, y]) => `<circle cx="${x}" cy="${-y}" r="4.5"/>`).join('')}</g>`, 'heat') + `<small>${Math.min(600, s.spots.length)} Pfeile mit Position (Kamera oder Scheibe)</small>`;
  const m = Math.max(1, ...Object.entries(s.hits).filter(([k]) => k !== '0').map(q => q[1]));
  return svgBoard(`<g class="cells">${Object.entries(s.hits).filter(([k]) => k !== '0').map(([k, v]) => `<path d="${fieldPath(parse(k))}" fill-rule="evenodd" fill-opacity="${.15 + .75 * v / m}"><title>${k}: ${v}</title></path>`).join('')}</g>`, 'heat') + `<small>Je kräftiger, desto öfter getroffen (Maximum ${m})</small>`;
}
AFTER.stats = () => {
  const el = $('#trend'); if (!el) return; const P = stats(pick(), sel.who).perGame.slice(-40);
  const w = Math.max(260, el.clientWidth), h = 190, lo = Math.floor(Math.min(...P.map(p => p.avg)) / 10) * 10, hi = Math.max(lo + 10, Math.ceil(Math.max(...P.map(p => p.avg)) / 10) * 10), x = i => 34 + (w - 50) * i / (P.length - 1), y = v => 12 + (h - 40) * (1 - (v - lo) / (hi - lo));
  const st = (hi - lo) / (hi - lo > 40 ? 20 : 10), tk = [...Array(Math.floor(st) + 1)].map((_, i) => lo + i * (hi - lo) / st);
  el.innerHTML = `<svg width="${w}" height="${h}" role="img" aria-label="Average von ${f1(P[0].avg)} auf ${f1(P.at(-1).avg)} in ${P.length} Spielen">${tk.map(v => `<line x1="34" x2="${w - 12}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="28" y="${y(v) + 4}" text-anchor="end">${f0(v)}</text>`).join('')}<polyline class="ln" points="${P.map((p, i) => x(i) + ',' + y(p.avg)).join(' ')}"/>${P.length < 20 ? P.map((p, i) => `<circle class="pt" cx="${x(i)}" cy="${y(p.avg)}" r="4"/>`).join('') : ''}<text x="34" y="${h - 6}">${date(P[0].t)}</text><text x="${w - 12}" y="${h - 6}" text-anchor="end">${date(P.at(-1).t)}</text><g class="cross" hidden><line y1="8" y2="${h - 26}"/><circle r="5"/></g></svg><output hidden></output>`;
  const c = $('.cross', el), o = $('output', el);
  const show = e => { const r = el.getBoundingClientRect(), i = Math.min(P.length - 1, Math.max(0, Math.round((e.clientX - r.left - 34) / (w - 50) * (P.length - 1)))), p = P[i]; c.removeAttribute('hidden'); c.style.display = ''; $('line', c).setAttribute('x1', x(i)); $('line', c).setAttribute('x2', x(i)); $('circle', c).setAttribute('cx', x(i)); $('circle', c).setAttribute('cy', y(p.avg)); o.hidden = false; o.textContent = `${date(p.t)}: ${f1(p.avg)} (${p.title})`; o.style.left = Math.min(w - 170, Math.max(0, x(i) - 80)) + 'px'; };
  c.style.display = 'none'; el.onpointermove = el.onpointerdown = show; el.onpointerleave = () => { c.style.display = 'none'; o.hidden = true; };
};

// ---------- Training ----------
VIEWS.train = () => {
  const mine = D().games.filter(g => g.mode === 'x01' && g.players.some(p => p.id === 'me')), a = analyse(mine.slice(-20).concat(D().games.filter(g => g.mode === 'bobs27')), 'me'), n = Math.min(2, mine.length), plan = D().plan;
  if (!a.ready) return `<section class="page train"><h1>Lernmodus</h1><p class="lead">Spiel zwei Spiele 501. Danach siehst du, woran es hängt, und bekommst einen Trainingsplan für eine Woche.</p>
    <div class="steps">${[0, 1].map(i => `<div class="${i < n ? 'ok' : ''}"><b>${i + 1}. Spiel 501</b><span>${i < n ? `erledigt, Average ${f1(stats([mine.at(-n + i)], 'me').avg)}` : 'offen'}</span></div>`).join('')}</div><button class="pri" data-do="learn">${n ? 'Zweites Spiel starten' : 'Erstes Spiel starten'}</button>
    <h2>Oder direkt üben</h2>${drills()}</section>`;
  const open = plan?.days.flatMap(d => d.items).filter(i => !i.done).length;
  return `<section class="page train"><h1>Training</h1><div class="level"><strong>${a.level}</strong><p>Average ${f1(a.S.avg)} aus deinen letzten ${a.S.x01} Spielen.${a.next ? ` Noch ${f1(a.next.miss)} Punkte bis „${a.next.name}“.` : ''}</p></div>
    <h2>Daran solltest du arbeiten</h2><ol class="focus">${a.focus.map((f, i) => `<li><h3>${f.title}</h3><p class="fact">${f.fact}</p><p>${f.tip}</p><button class="sec" data-drill="${i}">Dazu üben</button></li>`).join('')}</ol>
    <h2>Dein Wochenplan</h2>${plan ? `<p class="lead">${open ? `Noch ${open} Übungen offen.` : 'Alles erledigt. Zeit für einen neuen Plan.'} Ziele: ${plan.goals.map(esc).join('; ')}.</p><ul class="plan">${plan.days.map((d, i) => `<li><b>${d.day}</b><div>${d.items.length ? d.items.map((t, j) => `<div class="it ${t.done ? 'ok' : ''}"><button class="tick" data-tick="${i}.${j}" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(t.text)} erledigt"></button><span>${esc(t.text)}</span><button class="link" data-plan="${i}.${j}">Starten</button></div>`).join('') : '<span class="off">Pause</span>'}</div></li>`).join('')}</ul><button class="sec" data-do="mkPlan">Neuen Plan aus aktuellen Daten</button>`
      : `<p class="lead">Fünf kurze Einheiten und zwei freie Tage, abgestimmt auf die Punkte oben.</p><button class="pri" data-do="mkPlan">Trainingsplan erstellen</button>`}
    <h2>Direkt üben</h2>${drills()}</section>`;
};
const drills = () => `<div class="modes in">${['target', 'bobs27', 'checkout', 'clock', 'highscore'].map(k => `<button class="mode" data-mode="${k}"><b>${MODES[k].name}</b><span>${MODES[k].short}</span></button>`).join('')}</div>`;
const drill = d => { openSetup(d.mode, d.opts); if (d.mode === 'x01') { setup.learn = true; render(); } };

// ---------- Profil ----------
VIEWS.me = () => `<section class="page me"><h1>${esc(session.user)}</h1><p class="lead">${session.guest ? 'Du spielst ohne Konto. Deine Spiele liegen ungeschützt nur in diesem Browser. Legst du ein Konto an, werden sie übernommen.' : store.cloud.state === 'ok' ? 'Gespeichert auf diesem Gerät und verschlüsselt online. Auf anderen Geräten meldest du dich mit demselben Namen und Kennwort an.' : store.cloud.state === 'error' ? 'Gespeichert auf diesem Gerät. Die Online-Kopie konnte gerade nicht geschrieben werden, das wird beim nächsten Spiel nachgeholt.' : 'Verschlüsselt gespeichert auf diesem Gerät. Für ein anderes Gerät nutzt du unten die Sicherung.'}</p>
  <h2>Mitspieler</h2><ul class="who">${D().players.map((p, i) => `<li><span>${esc(p.name)}${i ? '' : ' (du)'}</span>${i ? `<button data-pdel="${esc(p.id)}" aria-label="${esc(p.name)} entfernen">entfernen</button>` : ''}</li>`).join('')}</ul><button class="sec" data-do="newPlayer">Spieler hinzufügen</button>
  <h2>Kamera</h2><p>${C.saved() ? `Zuletzt eingerichtet: ${date(C.saved().t)} Nach jedem Umstellen neu einrichten.` : 'Noch nicht eingerichtet.'}</p><button class="sec" data-do="calib">Kamera einrichten</button>
  <h2>Einstellungen</h2><div class="toggles"><label><input type="checkbox" id="setVoice" ${D().set.voice ? 'checked' : ''}><span><b>Ansage</b>Punkte werden vorgelesen.</span></label><label><input type="checkbox" id="setVib" ${D().set.vibrate ? 'checked' : ''}><span><b>Vibration</b>Kurzes Signal bei jedem Pfeil, nur auf Android.</span></label></div>
  <h2>Sicherung</h2><p>Als Text kopieren und auf einem anderen Gerät einspielen.</p><div class="acts"><button class="sec" data-do="export">Sicherung erstellen</button><button class="sec" data-do="import">Sicherung einspielen</button></div>
  <h2>Konto</h2><div class="acts"><button class="sec" data-do="logout">${session.guest ? 'Konto anlegen oder anmelden' : 'Abmelden'}</button><button class="bad" data-do="wipe">${session.guest ? 'Alle Daten löschen' : 'Konto löschen'}</button></div></section>`;

// ---------- Dialoge ----------
let lastFocus;
function openSheet(html, keep) { lastFocus = document.activeElement; sheet.innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`; sheet.hidden = false; sheet.dataset.keep = keep ? 1 : ''; ($('input,textarea', sheet) || $('button', sheet))?.focus(); }
function closeSheet() { sheet.hidden = true; sheet.innerHTML = ''; lastFocus?.isConnected && lastFocus.focus?.(); }
let confirmYes = null;
const ask = (t, p, yes, f) => { confirmYes = f; openSheet(`<h2>${t}</h2><p>${p}</p><div class="acts"><button class="bad" data-do="yes">${yes}</button><button class="sec" data-do="close">Abbrechen</button></div>`); };

const DO = {
  toggleAuth() { mode = mode === 'new' ? 'login' : 'new'; render(); }, guest() { store.guest(); view = 'play'; render(); },
  start: begin, undo, next, close: closeSheet, yes() { const f = confirmYes; closeSheet(); f?.(); },
  calib: () => openCalib(view), recal: () => openCalib('game'), shoot, calLive() { calib.live = true; calib.H = null; render(); }, calOk: () => calDone(true), calBack: () => calDone(false), turnL: () => turn(-1), turnR: () => turn(1),
  camOn() { G.cam = true; ls.set('active', G); input = 'cam'; render(); camStart(); },
  resumeGame() { G = ls.get('active'); if (G) enter(); },
  leave() { const g = G; if (!g.events.length) { ls.del('active'); go('play'); return; }
    openSheet(`<h2>Spiel verlassen?</h2><p>Du kannst es später fortsetzen oder verwerfen.</p><div class="acts"><button class="pri" data-do="pause">Später fortsetzen</button><button class="bad" data-do="drop">Verwerfen</button><button class="sec" data-do="close">Weiterspielen</button></div>`); },
  pause() { go('play'); }, drop() { ls.del('active'); go('play'); },
  again() { commit(); const o = G, pl = [...o.players]; if (pl.length > 1) pl.push(pl.shift()); G = newGame(o.mode, structuredClone(o.opts), pl); G.cam = o.cam; G.learn = o.learn; enter(); },
  toPlay() { commit(); go('play'); }, toTrain() { commit(); go('train'); }, oops() { closeSheet(); timers.forEach(clearTimeout); G.events.pop(); S = replay(G); ls.set('active', G); paint(); if (G.cam && C.cam.stream) C.startWatch(onCam); schedule(); },
  learn() { setup = { mode: 'x01', opts: defaults('x01'), players: [{ id: 'me' }], cam: !!C.saved(), learn: true }; go('setup'); },
  mkPlan() { const L = D().games.filter(g => g.mode === 'x01' && g.players.some(p => p.id === 'me')).slice(-20); D().plan = makePlan(analyse(L.concat(D().games.filter(g => g.mode === 'bobs27')), 'me')); save(); render(); },
  newPlayer() { openSheet(`<h2>Neuer Spieler</h2><form id="np"><label for="npn">Name</label><input id="npn" maxlength="20" required autocomplete="off"><div class="acts"><button class="pri">Hinzufügen</button><button type="button" class="sec" data-do="close">Abbrechen</button></div></form>`); },
  addBot() { openSheet(`<h2>Wie stark soll der Computer sein?</h2><div class="modes in">${BOTS.map(([n], i) => `<button class="mode" data-bot="${i}"><b>${n}</b><span>Average etwa ${[21, 35, 45, 63, 81, 98][i]}</span></button>`).join('')}</div>`); },
  async export() { const t = await store.exportText(); openSheet(`<h2>Sicherung</h2><p>${session.guest ? 'Dieser Text ist nicht verschlüsselt.' : 'Der Text ist mit deinem Kennwort verschlüsselt.'}</p><textarea id="bk" readonly rows="6">${esc(t)}</textarea><div class="acts"><button class="pri" data-do="copy">Kopieren</button><button class="sec" data-do="close">Schließen</button></div>`); },
  async copy() { const t = $('#bk'); try { await navigator.clipboard.writeText(t.value); toast('Kopiert.'); } catch { t.select(); toast('Bitte den markierten Text von Hand kopieren.'); } },
  import() { openSheet(`<h2>Sicherung einspielen</h2><form id="imp"><label for="impt">Text der Sicherung</label><textarea id="impt" rows="5" required></textarea><label for="impp">Kennwort des Kontos</label><input id="impp" type="password" autocomplete="current-password"><p class="err" id="imperr" role="alert"></p><div class="acts"><button class="pri">Einspielen</button><button type="button" class="sec" data-do="close">Abbrechen</button></div></form>`); },
  async logout() { await store.logout(); mode = 'login'; view = 'play'; render(); },
  wipe() { ask(session.guest ? 'Alle Daten löschen?' : 'Konto löschen?', `${D().games.length} Spiele, Mitspieler und Trainingsplan werden endgültig gelöscht.`, 'Endgültig löschen', async () => { try { await store.removeAccount(); view = 'play'; render(); } catch { toast('Löschen fehlgeschlagen. Prüf die Verbindung und versuch es noch einmal.'); } }); },
};
sheet.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'np') { const n = $('#npn').value.trim(); if (!n) return; const p = { id: 'p' + Date.now().toString(36), name: n }; D().players.push(p); if (view === 'setup' && setup.players.length < MODES[setup.mode].max) setup.players.push({ id: p.id }); save(); closeSheet(); render(); }
  if (e.target.id === 'imp') try { await store.importText($('#impt').value.trim(), $('#impp').value); closeSheet(); view = 'me'; render(); toast('Sicherung eingespielt.'); } catch (x) { $('#imperr').textContent = x.message; }
});
document.addEventListener('click', e => {
  if (e.target === sheet && !sheet.dataset.keep) return closeSheet();
  const tap = e.target.closest('svg.tap');
  if (tap) { if (isBot()) return; const m = tap.getScreenCTM().inverse(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m), f = fieldAt(p.x, -p.y); throwDart([f.n, f.m, Math.round(p.x * 10) / 10, Math.round(-p.y * 10) / 10], true); return; }
  const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset, has = k => d[k] !== undefined;
  if (has('do')) return DO[d.do]();
  if (has('go')) return go(d.go);
  if (has('mode')) return openSetup(d.mode);
  if (has('opt')) { const o = MODES[setup.mode].opts.find(o => o.k === d.opt); setup.opts[d.opt] = o.v.find(v => String(v[0]) === d.v)[0]; return render(); }
  if (has('add')) { setup.players.push({ id: d.add }); return render(); }
  if (has('rm')) { setup.players.splice(+d.rm, 1); return render(); }
  if (has('up')) { const i = +d.up; [setup.players[i - 1], setup.players[i]] = [setup.players[i], setup.players[i - 1]]; return render(); }
  if (has('bot')) { setup.players.push({ bot: +d.bot }); closeSheet(); return render(); }
  if (has('input')) { input = d.input; if (input !== 'cam') ls.set('input', input); paint(); return; }
  if (has('mult')) { mult = +d.mult; return paint(); }
  if (has('key')) { if (isBot()) return; const n = +d.key, m = !n ? 0 : mult; mult = 1; return throwDart([n, m, null, null], true); }
  if (has('slot')) { slot = slot === +d.slot ? -1 : +d.slot; if (input === 'cam' && slot >= 0) input = 'keys'; else if (slot < 0 && G.cam) input = 'cam'; return paint(); }
  if (has('span')) { sel.span = d.span; return render(); }
  if (has('del')) return ask('Spiel löschen?', 'Es verschwindet auch aus der Statistik.', 'Löschen', () => { D().games = D().games.filter(g => g.id !== d.del); D().gone.push(d.del); save(); render(); });
  if (has('pdel')) return ask('Spieler entfernen?', 'Seine Spiele bleiben im Verlauf stehen.', 'Entfernen', () => { D().players = D().players.filter(p => p.id !== d.pdel); D().gone.push(d.pdel); save(); render(); });
  if (has('drill')) { const mine = D().games.filter(g => g.mode === 'x01' && g.players.some(p => p.id === 'me')); return drill(analyse(mine.slice(-20).concat(D().games.filter(g => g.mode === 'bobs27')), 'me').focus[+d.drill].drill); }
  const at = k => { const [i, j] = d[k].split('.'); return D().plan.days[i].items[j]; };
  if (has('plan')) return drill(at('plan'));
  if (has('tick')) { const t = at('tick'); t.done = t.done ? 0 : Date.now(); D().plan.u = Date.now(); save(); return render(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'who') { sel.who = t.value; render(); } if (t.id === 'camOn') setup.cam = t.checked; if (t.id === 'learnOn') setup.learn = t.checked;
  if (t.id === 'setVoice' || t.id === 'setVib') { D().set[t.id === 'setVoice' ? 'voice' : 'vibrate'] = t.checked; D().setT = Date.now(); save(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden && !sheet.dataset.keep) closeSheet(); });
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (view === 'stats' && session.user) AFTER.stats(); if (view === 'calib') paintCal(); }, 150); });
session.onsync = () => { if (session.user && sheet.hidden && ['me', 'stats', 'train'].includes(view)) render(); };

// ---------- Start ----------
if (await store.resume()) { const a = ls.get('active'); if (a && Date.now() - ls.get('reopen', 0) < 60000) G = a; }
ls.del('reopen');
if (G) enter(); else render();
if ('serviceWorker' in navigator && !self.claude) navigator.serviceWorker.register('sw.js').catch(() => {});
