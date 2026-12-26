// Spielregeln. Ein Spiel ist {mode, opts, players, events}; der Zustand entsteht immer durch Abspielen der Ereignisse.
// Ereignis: [n, m, x, y] = Pfeil (x, y in mm oder null), 0 = Aufnahme beendet.
import { ORDER, R, centerOf, fieldAt, value, label } from './board.js';

const T = (n, m) => ({ n, m });
export const BULL = T(25, 2);

// ---------- Checkout-Wege ----------
const FINAL = { 20: 0, 16: 0, 18: .3, 8: .3, 12: .4, 10: .4, 4: .5, 14: .6, 6: .6, 2: .7, 1: .9, 25: 1.8 };
const FIRST = [];
for (let n = 1; n <= 20; n++) { FIRST.push([T(n, 1), 1 + (20 - n) * .005]); FIRST.push([T(n, 3), { 20: 1.8, 19: 1.9, 18: 2, 17: 2.1, 16: 2.3 }[n] || 2.6]); FIRST.push([T(n, 2), 3]); }
FIRST.push([T(25, 1), 1.6], [BULL, 3]);
const LAST = { double: [], master: [], single: [] };
for (let n = 1; n <= 20; n++) {
  const d = [T(n, 2), FINAL[n] ?? 1.2];
  LAST.double.push(d); LAST.master.push(d, [T(n, 3), 1.5]); LAST.single.push([T(n, 1), .1], [T(n, 3), 1.5], d);
}
for (const k in LAST) LAST[k].push([BULL, 1.8]);
LAST.single.push([T(25, 1), .8]);
const memo = new Map();
export function checkout(rest, darts = 3, out = 'double') {
  const key = rest + '/' + darts + out;
  if (memo.has(key)) return memo.get(key);
  let best = null, cost = 99;
  const last = r => { let b = null; for (const [d, c] of LAST[out]) if (value(d) === r && (!b || c < b[1])) b = [d, c]; return b; };
  const end = rest <= 60 ? last(rest) : null;
  if (end && darts > 0) { best = [end[0]]; cost = end[1]; }
  if (darts > 1) for (const [a, ca] of FIRST) {
    const r = rest - value(a); if (r < 1) continue;
    const e = r <= 60 && last(r);
    if (e && ca + e[1] + .5 < cost) { best = [a, e[0]]; cost = ca + e[1] + .5; }
    if (darts > 2 && r <= 120) for (const [b, cb] of FIRST) {
      const q = r - value(b); if (q < 1 || q > 60) continue;
      const c = ca + cb + 1; if (c >= cost) continue;
      const f = last(q); if (f && c + f[1] < cost) { best = value(b) > value(a) && b.m >= a.m ? [b, a, f[0]] : [a, b, f[0]]; cost = c + f[1]; }
    }
  }
  memo.set(key, best); return best;
}
const minRest = out => out === 'single' ? 1 : 2;
/** Zielfeld im 501, auch wenn noch kein Checkout möglich ist. */
export function x01Aim(rest, left, out) {
  const c = checkout(rest, left, out); if (c) return c[0];
  if (rest > 230) return T(20, 3);
  for (const d of [T(20, 3), T(19, 3), T(18, 3), T(17, 3), T(20, 1), T(19, 1), T(18, 1), T(17, 1), T(16, 1), T(10, 1), T(6, 1), T(2, 1), T(1, 1)]) {
    const r = rest - value(d);
    if (r >= minRest(out) && (left > 1 ? checkout(r, left - 1, out) || checkout(r, 3, out) : checkout(r, 3, out))) return d;
  }
  return rest > 62 ? T(20, 3) : T(1, 1);
}

// ---------- Spielmodi ----------
const others = (s, p) => s.P.filter((_, i) => i !== p);
const top = (s, key, dir = 1) => { const best = Math.max(...s.P.map(q => q[key] * dir)); return s.P.flatMap((q, i) => q[key] * dir === best ? [i] : []); };
const CRICKET = [20, 19, 18, 17, 16, 15, 25];
export const HALVE = [T(20, 0), T(19, 0), T(18, 0), T(0, 2), T(17, 0), T(16, 0), T(0, 3), T(25, 0)];
export const halveName = h => h.n === 25 ? 'Bull' : h.n ? String(h.n) : h.m === 2 ? 'Beliebiges Doppel' : 'Beliebiges Triple';
const fieldText = d => d.m === 1 && d.n !== 25 ? 'Einfach ' + d.n : label(d);

export const MODES = {
  x01: {
    name: '501 & Co.', short: 'Von 501 auf null, Ende mit einem Doppel.', min: 1, max: 8,
    opts: [
      { k: 'start', t: 'Startwert', v: [[101], [170], [301], [501], [701], [1001]], d: 501 },
      { k: 'out', t: 'Ausgang', v: [['double', 'Double Out'], ['master', 'Master Out'], ['single', 'Straight Out']], d: 'double' },
      { k: 'in', t: 'Einstieg', v: [['single', 'Straight In'], ['double', 'Double In']], d: 'single' },
      { k: 'legs', t: 'Gewinn-Legs', v: [[1], [2], [3], [4], [5]], d: 1 },
      { k: 'sets', t: 'Gewinn-Sätze', v: [[1], [2], [3], [5]], d: 1 },
    ],
    title: o => String(o.start),
    init: (s, o) => s.P.forEach(p => Object.assign(p, { rest: o.start, in: o.in === 'single', legs: 0, sets: 0, thrown: 0, pts: 0 })),
    begin: (s, p) => { p.from = p.rest; p.wasIn = p.in; },
    dart(s, p, d, o) {
      d.before = p.rest; p.thrown++;
      if (!p.in) { if (d.m === 2) p.in = true; else { d.v = 0; return; } }
      const r = p.rest - value(d), ok = o.out === 'single' || d.m === 2 || (o.out === 'master' && d.m === 3);
      if (r < 0 || (r === 0 && !ok) || (r > 0 && r < minRest(o.out))) { p.rest = p.from; p.in = p.wasIn; d.bust = s.bust = s.over = true; return; }
      p.rest = r;
      if (r === 0) {
        s.over = s.legWon = true; p.legs++;
        if (p.legs >= o.legs) { p.sets++; s.setWon = true; if (p.sets >= o.sets) s.done = [s.cur]; }
      }
    },
    score: (p, t) => t.bust ? 0 : p.from - p.rest,
    next(s, o) {
      if (!s.legWon) return;
      if (s.setWon) s.P.forEach(p => p.legs = 0);
      s.legWon = s.setWon = false; s.leg++; s.round = 1;
      s.P.forEach(p => Object.assign(p, { rest: o.start, in: o.in === 'single' }));
      s.starter = (s.starter + 1) % s.P.length; return s.starter;
    },
    aim: (s, p, o) => !p.in ? T(20, 2) : x01Aim(p.rest, 3 - s.darts.length, o.out),
    main: p => p.rest,
    sub: (p, o) => o.sets > 1 ? `Sätze ${p.sets} · Legs ${p.legs}` : o.legs > 1 ? `Legs ${p.legs} von ${o.legs}` : '',
  },
  cricket: {
    name: 'Cricket', short: '20 bis 15 und Bull schließen und punkten.', min: 1, max: 8,
    opts: [{ k: 'type', t: 'Variante', v: [['std', 'Standard'], ['cut', 'Cut-Throat'], ['none', 'Ohne Punkte']], d: 'std' }],
    title: o => ({ std: 'Cricket', cut: 'Cricket Cut-Throat', none: 'Cricket ohne Punkte' })[o.type],
    init: s => s.P.forEach(p => { p.pts = 0; p.marks = Object.fromEntries(CRICKET.map(n => [n, 0])); p.hits = 0; }),
    dart(s, p, d, o) {
      d.v = 0;
      if (d.n in p.marks) for (let i = 0; i < d.m; i++) {
        if (p.marks[d.n] < 3) { p.marks[d.n]++; p.hits++; d.v++; }
        else if (o.type !== 'none') {
          const open = others(s, s.cur).filter(q => q.marks[d.n] < 3); if (!open.length) continue;
          p.hits++; d.v++;
          if (o.type === 'std') p.pts += d.n; else open.forEach(q => q.pts += d.n);
        }
      }
      if (CRICKET.every(n => p.marks[n] >= 3) && others(s, s.cur).every(q => o.type === 'none' || (o.type === 'std' ? p.pts >= q.pts : p.pts <= q.pts))) s.done = [s.cur];
    },
    score: (p, t) => t.darts.reduce((a, d) => a + (d.v || 0), 0),
    unit: 'Marks',
    aim(s, p) {
      const n = CRICKET.find(q => p.marks[q] < 3) ?? CRICKET.find(q => others(s, s.cur).some(o => o.marks[q] < 3)) ?? 25;
      return n === 25 ? BULL : T(n, 3);
    },
    main: p => p.pts, sub: () => '',
  },
  clock: {
    name: 'Rund um die Uhr', short: '1 bis 20 der Reihe nach treffen.', min: 1, max: 8,
    opts: [{ k: 'ring', t: 'Es zählt', v: [[0, 'Jeder Treffer'], [2, 'Nur Doppel'], [3, 'Nur Triple']], d: 0 }, { k: 'bull', t: 'Abschluss', v: [[1, 'Mit Bull'], [0, 'Bis 20']], d: 1 }],
    title: o => 'Rund um die Uhr' + (o.ring === 2 ? ' (Doppel)' : o.ring === 3 ? ' (Triple)' : ''),
    init: s => s.P.forEach(p => Object.assign(p, { at: 1, thrown: 0 })),
    dart(s, p, d, o) {
      const n = p.at === 21 ? 25 : p.at; p.thrown++;
      d.v = +(d.n === n && (!o.ring || d.m === o.ring || (n === 25 && (o.ring !== 2 || d.m === 2))));
      if (d.v) { p.at++; if (p.at > (o.bull ? 21 : 20)) s.done = [s.cur]; }
    },
    score: (p, t) => t.darts.reduce((a, d) => a + (d.v || 0), 0), unit: 'Treffer',
    aim: (s, p, o) => p.at >= 21 ? T(25, o.ring === 2 ? 2 : 1) : T(p.at, o.ring || 1),
    main: p => p.at > 20 ? 'Bull' : p.at, sub: p => `${p.thrown} Darts`,
  },
  shanghai: {
    name: 'Shanghai', short: 'Pro Runde ein Feld. Einfach, Doppel und Triple in einer Aufnahme gewinnt sofort.', min: 1, max: 8,
    opts: [{ k: 'rounds', t: 'Runden', v: [[7], [10], [20]], d: 7 }], title: () => 'Shanghai',
    init: s => s.P.forEach(p => p.pts = 0),
    dart(s, p, d) { d.v = d.n === s.round ? value(d) : 0; p.pts += d.v; if (new Set(s.darts.filter(q => q.n === s.round).map(q => q.m)).size === 3) { s.done = [s.cur]; s.note = 'Shanghai!'; } },
    score: (p, t) => t.darts.reduce((a, d) => a + d.v, 0),
    roundEnd(s, o) { if (s.round >= o.rounds) s.done = top(s, 'pts'); },
    aim: s => T(s.round, 3), main: p => p.pts, sub: () => '', status: (s, o) => `Runde ${s.round} von ${o.rounds}: Feld ${s.round}`,
  },
  killer: {
    name: 'Killer', short: 'Eigenes Doppel treffen, dann den anderen die Leben nehmen.', min: 2, max: 8,
    opts: [{ k: 'lives', t: 'Leben', v: [[3], [5]], d: 3 }], title: () => 'Killer',
    setup: g => { const n = [...ORDER].sort(() => Math.random() - .5); g.opts.nums = g.players.map((_, i) => n[i]); },
    init: (s, o) => s.P.forEach((p, i) => Object.assign(p, { lives: o.lives, killer: false, num: o.nums[i] })),
    dart(s, p, d) {
      d.v = 0; if (d.m !== 2) return;
      if (d.n === p.num) { if (!p.killer) { p.killer = true; d.v = 1; } return; }
      if (!p.killer) return;
      const v = s.P.find(q => q.num === d.n && q.lives > 0); if (!v) return;
      v.lives--; d.v = 1; if (!v.lives) v.out = true;
      const left = s.P.flatMap((q, i) => q.out ? [] : [i]); if (left.length === 1) s.done = left;
    },
    score: (p, t) => t.darts.reduce((a, d) => a + d.v, 0), unit: 'Treffer',
    aim(s, p) { if (!p.killer) return T(p.num, 2); const v = others(s, s.cur).filter(q => !q.out).sort((a, b) => b.lives - a.lives)[0]; return T(v ? v.num : p.num, 2); },
    main: p => p.lives, sub: p => `D${p.num}` + (p.out ? ' · raus' : p.killer ? ' · Killer' : ''),
  },
  halve: {
    name: 'Halve It', short: 'Feld der Runde treffen, sonst halbieren sich die Punkte.', min: 1, max: 8, opts: [], title: () => 'Halve It',
    init: s => s.P.forEach(p => p.pts = 40),
    dart(s, p, d) { const h = HALVE[s.round - 1]; d.v = d.m && (h.n ? d.n === h.n : d.m === h.m) ? value(d) : 0; p.pts += d.v; },
    turnEnd(s, p, t) { if (!t.darts.some(d => d.v)) { p.pts = Math.ceil(p.pts / 2); t.halved = true; } },
    score: (p, t) => t.darts.reduce((a, d) => a + d.v, 0),
    roundEnd(s) { if (s.round >= HALVE.length) s.done = top(s, 'pts'); },
    aim: s => { const h = HALVE[s.round - 1]; return h.n === 25 ? T(25, 1) : h.n ? T(h.n, 3) : T(20, h.m); },
    main: p => p.pts, sub: () => '', status: s => `Runde ${s.round} von ${HALVE.length}: ${halveName(HALVE[s.round - 1])}`,
  },
  highscore: {
    name: 'High Score', short: 'So viele Punkte wie möglich sammeln.', min: 1, max: 8,
    opts: [{ k: 'rounds', t: 'Aufnahmen', v: [[5], [8], [10], [20]], d: 10 }], title: () => 'High Score',
    init: s => s.P.forEach(p => p.pts = 0),
    dart(s, p, d) { d.v = value(d); p.pts += d.v; },
    score: (p, t) => t.darts.reduce((a, d) => a + d.v, 0),
    roundEnd(s, o) { if (s.round >= o.rounds) s.done = top(s, 'pts'); },
    aim: () => T(20, 3), main: p => p.pts, sub: () => '', status: (s, o) => `Aufnahme ${s.round} von ${o.rounds}`,
  },
  bobs27: {
    name: 'Bob’s 27', short: 'Doppel-Training: Treffer bringen Punkte, Nieten kosten welche.', min: 1, max: 8, opts: [], title: () => 'Bob’s 27', training: true,
    init: s => s.P.forEach(p => p.pts = 27),
    dart(s, p, d) { const n = s.round === 21 ? 25 : s.round; d.v = d.n === n && d.m === 2 ? 2 * n : 0; p.pts += d.v; },
    turnEnd(s, p, t) { if (!t.darts.some(d => d.v)) p.pts -= 2 * (s.round === 21 ? 25 : s.round); if (p.pts <= 0) p.out = true; if (s.P.every(q => q.out)) s.done = top(s, 'pts'); },
    score: (p, t) => t.darts.reduce((a, d) => a + d.v, 0),
    roundEnd(s) { if (s.round >= 21) s.done = top(s, 'pts'); },
    aim: s => s.round === 21 ? BULL : T(s.round, 2), main: p => p.pts, sub: p => p.out ? 'raus' : '', status: s => `Ziel: ${s.round === 21 ? 'Bull' : 'D' + s.round}`,
  },
  target: {
    name: 'Zieltraining', short: 'Ein Feld, viele Pfeile: Wie hoch ist deine Trefferquote?', min: 1, max: 4, training: true,
    opts: [{ k: 'field', t: 'Zielfeld', v: [['T20'], ['T19'], ['T18'], ['T17'], ['D20'], ['D16'], ['D18'], ['D12'], ['D10'], ['D8'], ['20'], ['Bull']], d: 'T20' }, { k: 'n', t: 'Pfeile', v: [[30], [60], [99]], d: 30 }],
    title: o => 'Zieltraining ' + o.field,
    init: s => s.P.forEach(p => Object.assign(p, { hits: 0, thrown: 0 })),
    dart(s, p, d, o) { const f = o.field; p.thrown++; d.v = +(label(d) === f || (f === '20' && d.n === 20) || (f === 'Bull' && d.n === 25)); p.hits += d.v; },
    score: (p, t) => t.darts.reduce((a, d) => a + d.v, 0), unit: 'Treffer',
    roundEnd(s, o) { if (s.round * 3 >= o.n) s.done = top(s, 'hits'); },
    aim: (s, p, o) => o.field === 'Bull' ? BULL : /^[DT]/.test(o.field) ? T(+o.field.slice(1), o.field[0] === 'D' ? 2 : 3) : T(+o.field, 1),
    main: p => p.hits, sub: (p, o) => p.thrown ? `${Math.round(p.hits / p.thrown * 100)} % von ${p.thrown}` : `${o.n} Pfeile`,
  },
  checkout: {
    name: 'Checkout-Training', short: 'Neun Pfeile pro Zahl. Geschafft heißt eine Zahl höher.', min: 1, max: 4, training: true,
    opts: [{ k: 'start', t: 'Startzahl', v: [[41], [61], [81], [101], [121]], d: 61 }, { k: 'tries', t: 'Versuche', v: [[5], [10]], d: 5 }],
    title: o => 'Checkout ab ' + o.start,
    init: (s, o) => s.P.forEach(p => Object.assign(p, { goal: o.start, rest: o.start, visit: 1, tries: 0, won: 0 })),
    begin: (s, p) => { p.from = p.rest; },
    dart(s, p, d) {
      d.before = p.rest; const r = p.rest - value(d);
      if (r < 0 || r === 1 || (r === 0 && d.m !== 2)) { p.rest = p.from; d.bust = s.bust = s.over = true; return; }
      p.rest = r; if (!r) s.over = true;
    },
    turnEnd(s, p, t, o) {
      if (!p.rest) { t.won = true; p.won++; p.tries++; p.goal++; } else if (p.visit >= 3) { p.tries++; p.goal = Math.max(o.start, p.goal - 1); } else { p.visit++; return; }
      p.visit = 1; p.rest = p.goal; if (p.tries >= o.tries) p.out = true;
      if (s.P.every(q => q.out)) s.done = top(s, 'won');
    },
    score: (p, t) => t.bust ? 0 : p.from - p.rest,
    aim: (s, p) => x01Aim(p.rest, 3 - s.darts.length, 'double'), main: p => p.rest, sub: (p, o) => `Geschafft ${p.won} · Versuch ${Math.min(o.tries, p.tries + 1)} von ${o.tries}`,
    status: (s, o) => `Aufnahme ${s.P[s.cur].visit} von 3 für die ${s.P[s.cur].goal}`,
  },
};
export const defaults = m => Object.fromEntries(MODES[m].opts.map(o => [o.k, o.d]));

// ---------- Ablauf ----------
export function newGame(mode, opts, players) {
  const g = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), mode, opts: { ...defaults(mode), ...opts }, players, events: [] };
  MODES[mode].setup?.(g); return g;
}
export function start(g) {
  const s = { cur: 0, starter: 0, round: 1, leg: 1, darts: [], over: false, bust: false, done: null, log: [], P: g.players.map(() => ({})) };
  MODES[g.mode].init(s, g.opts); MODES[g.mode].begin?.(s, s.P[0]); return s;
}
function finishTurn(g, s) {
  const M = MODES[g.mode], p = s.P[s.cur];
  const t = { p: s.cur, darts: s.darts, bust: s.bust, leg: s.leg, round: s.round, won: !!s.legWon, from: p.from };
  t.score = M.score(p, t, g.opts); M.turnEnd?.(s, p, t, g.opts); s.log.push(t); s.last = t; s.logged = true;
}
export function step(g, s, e) {
  const M = MODES[g.mode];
  if (s.done) return s;
  if (e) {
    if (s.over) return s;
    const d = { n: e[0], m: e[1], x: e[2] ?? null, y: e[3] ?? null };
    d.aim = label(M.aim(s, s.P[s.cur], g.opts));
    s.darts.push(d); M.dart(s, s.P[s.cur], d, g.opts);
    if (s.darts.length === 3) s.over = true;
    if (s.done) { s.over = true; finishTurn(g, s); }
    return s;
  }
  while (!s.over) { const d = { n: 0, m: 0, x: null, y: null, none: true }; d.aim = label(M.aim(s, s.P[s.cur], g.opts)); s.darts.push(d); M.dart(s, s.P[s.cur], d, g.opts); if (s.darts.length === 3) s.over = true; }
  finishTurn(g, s);
  if (s.done) return s;
  let forced = M.next?.(s, g.opts);
  if (forced == null) for (let i = 1; i <= s.P.length; i++) {
    const q = (s.cur + i) % s.P.length, wrap = s.cur + i >= s.P.length + 0 && i <= s.P.length;
    if (wrap && !s.wrapped) { s.wrapped = true; M.roundEnd?.(s, g.opts); if (s.done) return s; s.round++; }
    if (!s.P[q].out) { forced = q; break; }
  }
  s.wrapped = false; s.cur = forced ?? s.cur; s.darts = []; s.over = s.bust = s.logged = false;
  M.begin?.(s, s.P[s.cur]); return s;
}
export function replay(g) { const s = start(g); for (const e of g.events) step(g, s, e); return s; }

// ---------- Computergegner ----------
export const BOTS = [['Anfänger', 34], ['Hobby', 23], ['Kneipe', 16.5], ['Verein', 12], ['Liga', 8.8], ['Profi', 6.4]];
export function botThrow(target, level, rnd = Math.random) {
  const s = BOTS[level][1], g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const c = centerOf(target.n, target.m), x = c.x + g() * s, y = c.y + g() * s, f = fieldAt(x, y);
  return [f.n, f.m, Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}
export { fieldText };
