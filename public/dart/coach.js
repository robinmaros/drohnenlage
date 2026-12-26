// Statistik und Trainer: wertet gespeicherte Spiele aus und leitet Tipps und Trainingsplan ab.
import { replay, checkout, MODES } from './engine.js';
import { value, label, centerOf, parse } from './board.js';

const cache = new Map();
const run = g => { const k = g.id + g.events.length; if (!cache.has(k)) cache.set(k, replay(g)); return cache.get(k); };
const pct = (a, b) => b ? a / b * 100 : null;
const finishable = (r, out) => r <= 60 && checkout(r, 1, out)?.[0];

/** Kennzahlen eines Spielers aus einer Liste von Spielen. */
export function stats(games, pid) {
  const S = { games: 0, wins: 0, duels: 0, legs: 0, legsWon: 0, darts: 0, pts: 0, f9d: 0, f9p: 0, c60: 0, c100: 0, c140: 0, c180: 0, best: 0, hiOut: 0, bestLeg: null, coT: 0, coH: 0, dbl: {}, busts: 0, turns: 0, odd: 0, setup: 0,
    pos: [[0, 0], [0, 0], [0, 0]], early: [0, 0], late: [0, 0], t20: { n: 0, T: 0, S: 0, five: 0, one: 0, other: 0 }, hits: {}, spots: [], aimed: [], perGame: [], tr: {}, marks: 0, mRounds: 0, bobs: null, modes: {}, x01: 0, trebles: 0, scoring: 0 };
  for (const g of games) {
    const me = g.players.findIndex(p => p.id === pid); if (me < 0) continue;
    const s = run(g), turns = s.log.filter(t => t.p === me); if (!turns.length) continue;
    S.games++; S.modes[g.mode] = (S.modes[g.mode] || 0) + 1;
    if (g.players.length > 1 && s.done) { S.duels++; if (s.done.includes(me) && s.done.length < g.players.length) S.wins++; }
    const real = turns.flatMap(t => t.darts);
    for (const d of real) { if (!d.none) { const l = label(d); S.hits[l] = (S.hits[l] || 0) + 1; } if (d.x != null) { S.spots.push([d.x, d.y]); S.aimed.push([d.aim, d.x, d.y]); } }
    if (g.mode === 'target') { const r = S.tr[g.opts.field] ||= { n: 0, h: 0, list: [] }; const h = real.reduce((a, d) => a + d.v, 0); r.n += real.length; r.h += h; r.list.push({ t: g.t, v: h / real.length * 100 }); }
    if (g.mode === 'cricket') { S.marks += turns.reduce((a, t) => a + t.score, 0); S.mRounds += turns.length; }
    if (g.mode === 'bobs27' && s.done) S.bobs = Math.max(S.bobs ?? -999, s.P[me].pts);
    if (g.mode === 'bobs27') for (const t of turns) for (const d of t.darts) { const q = S.dbl[d.aim] ||= [0, 0]; q[0]++; if (d.v) q[1]++; }
    if (g.mode !== 'x01') continue;
    S.x01++; const out = g.opts.out; let gp = 0, gd = 0;
    const legs = {}; for (const t of turns) (legs[t.leg] ||= []).push(t);
    for (const leg of Object.values(legs)) {
      let n = 0, p = 0; S.legs++;
      leg.forEach((t, i) => {
        // Nach dem Checkout oder einer überworfenen Aufnahme zählen nur die geworfenen Pfeile; Überwerfen zählt als 3.
        const c = t.bust ? 3 : t.darts.length; n += c; p += t.score; S.turns++;
        if (t.bust) S.busts++;
        if (t.score >= 180) S.c180++; else if (t.score >= 140) S.c140++; else if (t.score >= 100) S.c100++; else if (t.score >= 60) S.c60++;
        S.best = Math.max(S.best, t.score);
        const k = i < 3 ? S.early : S.late; if (t.from > 170 && !t.bust) { k[0] += t.score; k[1] += c; }
        if (i < 3) { S.f9d += c; S.f9p += t.score; }
        t.darts.forEach((d, j) => {
          if (d.before > 170) { S.pos[j][0] += value(d); S.pos[j][1]++; S.scoring++; if (d.m === 3) S.trebles++; }
          if (d.aim === 'T20' && d.before > 170) { const q = S.t20; q.n++; if (d.n === 20) q[d.m === 3 ? 'T' : 'S']++; else if (d.n === 5) q.five++; else if (d.n === 1) q.one++; else q.other++; }
          const f = finishable(d.before, out);
          if (f && out !== 'single' && (d.before <= 40 || d.before === 50)) { S.coT++; const q = S.dbl[label(f)] ||= [0, 0]; q[0]++; if (!d.bust && d.before === value(d) && d.m > 1) { S.coH++; q[1]++; } }
        });
        const rest = t.from - t.score;
        if (!t.won && rest <= 40 && rest > 1 && t.from > 40) { S.setup++; if (rest % 2) S.odd++; }
        if (t.won) { S.legsWon++; S.hiOut = Math.max(S.hiOut, t.score); if (g.opts.start === 501) S.bestLeg = Math.min(S.bestLeg ?? 999, n); }
      });
      S.darts += n; S.pts += p; gd += n; gp += p;
    }
    if (gd) S.perGame.push({ t: g.t, avg: gp / gd * 3, title: MODES.x01.title(g.opts) });
  }
  S.avg = S.darts ? S.pts / S.darts * 3 : null; S.first9 = S.f9d ? S.f9p / S.f9d * 3 : null;
  S.co = pct(S.coH, S.coT); S.treble = pct(S.trebles, S.scoring); S.mpr = S.mRounds ? S.marks / S.mRounds : null;
  S.group = grouping(S.aimed);
  return S;
}
/** Streuung um das Ziel aus Kamerapositionen: Versatz und Radius in mm. */
function grouping(a) {
  const D = a.filter(([t]) => /^[DT]|Bull/.test(t)).map(([t, x, y]) => { const f = parse(t), c = centerOf(f.n, f.m); return [x - c.x, y - c.y]; }).filter(([x, y]) => Math.hypot(x, y) < 90);
  if (D.length < 12) return null;
  const med = i => D.map(d => d[i]).sort((p, q) => p - q)[D.length >> 1], x = med(0), y = med(1);
  const r = D.map(d => Math.hypot(d[0] - x, d[1] - y)).sort((p, q) => p - q)[D.length * .68 | 0];
  return { n: D.length, x, y, r };
}

const LEVELS = [[0, 'Einsteiger'], [35, 'Hobbyspieler'], [48, 'Fortgeschritten'], [60, 'Ligaspieler'], [75, 'Starker Ligaspieler'], [90, 'Profi-Niveau']];
const f1 = v => v.toLocaleString('de-DE', { maximumFractionDigits: 1 });
const f0 = v => String(Math.round(v));

/** Auswertung: Schwerpunkte mit Beleg und Tipp, wichtigster zuerst. */
export function analyse(games, pid) {
  const S = stats(games, pid), F = [];
  if (!S.x01) return { S, ready: false, focus: [], level: null };
  const lvl = [...LEVELS].reverse().find(l => S.avg >= l[0]), next = LEVELS[LEVELS.indexOf(lvl) + 1];
  const add = (id, w, title, fact, tip, drill) => F.push({ id, w, title, fact, tip, drill });
  const q = S.t20;
  if (q.n >= 12) {
    const hit = (q.T + q.S) / q.n * 100, five = q.five / q.n * 100, one = q.one / q.n * 100;
    if (hit < 55) add('t20', 60 - hit + 20, 'Die 20 sicher treffen', `${f0(hit)} % deiner Scoring-Pfeile landen im 20er-Feld.`, 'Ziel zuerst auf die große einfache 20 und lass das Triple zum Beifang werden. Gleicher Stand, gleicher Griff, ruhiger Oberkörper: Nur der Unterarm bewegt sich.', { mode: 'target', opts: { field: '20', n: 60 } });
    if (Math.abs(five - one) > 9 && q.five + q.one >= 6) {
      const l = five > one;
      add('drift', Math.abs(five - one) + 14, l ? 'Deine Pfeile ziehen nach links' : 'Deine Pfeile ziehen nach rechts', `${f0(five)} % landen in der 5, ${f0(one)} % in der 1.`, `Das ist ein Richtungsfehler, kein Streufehler. Achte darauf, dass deine Hand nach dem Loslassen gerade auf das Triple 20 zeigt und der Ellbogen nicht seitlich ausweicht. Bleibt der Zug, versetz deinen Stand an der Linie um ein paar Zentimeter und vergleiche 30 Pfeile.`, { mode: 'target', opts: { field: 'T20', n: 60 } });
    }
    if (hit >= 45 && S.treble != null && S.treble < 16) add('treble', (16 - S.treble) * 2 + 10, 'Mehr Triples', `Nur ${f1(S.treble)} % deiner Scoring-Pfeile sind Triples.`, 'Die Grundrichtung stimmt. Such dir als Zielpunkt nicht das ganze Feld, sondern die Mitte des Triples, und halte den Blick dort, bis der Pfeil steckt. Wenn ein Pfeil die Triple 20 verdeckt, wechsle auf die Triple 19.', { mode: 'target', opts: { field: 'T20', n: 60 } });
  }
  if (S.coT >= 5 && S.co < 30) {
    const worst = Object.entries(S.dbl).filter(([k, v]) => v[0] >= 4 && k !== 'Bull').sort((a, b) => a[1][1] / a[1][0] - b[1][1] / b[1][0])[0];
    add('double', (30 - S.co) * 1.6 + 12, 'Doppel treffen', `${S.coH} von ${S.coT} Pfeilen auf ein Doppel saßen (${f0(S.co)} %).` + (worst ? ` Am schwächsten: ${worst[0]} mit ${worst[1][1]} von ${worst[1][0]}.` : ''), 'Lieber knapp außen daneben als innen: Außerhalb bleibt der Rest stehen. Übe zuerst D16 und D8, denn wer dort ins Einfachfeld rutscht, behält ein Doppel.', S.co < 12 ? { mode: 'target', opts: { field: worst && ['D20', 'D18', 'D12', 'D10', 'D8'].includes(worst[0]) ? worst[0] : 'D16', n: 60 } } : { mode: 'bobs27', opts: {} });
  }
  if (S.setup >= 4 && S.odd / S.setup > .45) add('setup', S.odd / S.setup * 40, 'Den Rest besser stellen', `In ${S.odd} von ${S.setup} Fällen blieb unter 40 ein ungerader Rest.`, 'Rechne vor dem letzten Pfeil: Er soll einen geraden Rest lassen, am besten 40, 32, 24 oder 16. Die App zeigt dir den Weg oben neben der Scheibe an.', { mode: 'checkout', opts: { start: 41, tries: 10 } });
  if (S.busts >= 2 && S.busts / S.turns > .08) add('bust', S.busts / S.turns * 180, 'Seltener überwerfen', `${S.busts} Aufnahmen überworfen, das sind ${f0(S.busts / S.turns * 100)} %.`, 'Bei kleinem Rest zuerst das Einfachfeld wählen, das ein Doppel übrig lässt. Kein Pfeil auf ein Triple, wenn das Einfachfeld genügt.', { mode: 'checkout', opts: { start: 41, tries: 5 } });
  const P = S.pos.map(p => p[1] >= 6 ? p[0] / p[1] : null);
  if (P.every(v => v != null)) {
    if (P[2] < P[0] * .8) add('third', (1 - P[2] / P[0]) * 60, 'Der dritte Pfeil fällt ab', `Erster Pfeil im Schnitt ${f1(P[0])}, dritter ${f1(P[2])} Punkte.`, 'Nimm dir vor dem dritten Pfeil einen Atemzug und setz neu an. Gleiches Tempo für alle drei, kein Nachwerfen.', { mode: 'highscore', opts: { rounds: 10 } });
    else if (P[0] < P[2] * .8) add('first', (1 - P[0] / P[2]) * 55, 'Der erste Pfeil kommt zu spät', `Erster Pfeil im Schnitt ${f1(P[0])}, dritter ${f1(P[2])} Punkte.`, 'Der erste Pfeil ist dein Einstieg: gleiche Routine vor jeder Aufnahme, zum Beispiel zweimal anvisieren, ausatmen, werfen.', { mode: 'highscore', opts: { rounds: 10 } });
  }
  if (S.early[1] >= 18 && S.late[1] >= 9) { const a = S.early[0] / S.early[1] * 3, b = S.late[0] / S.late[1] * 3; if (b < a * .82) add('fade', (1 - b / a) * 55, 'Konzentration über das ganze Leg', `Erste drei Aufnahmen ${f1(a)}, danach ${f1(b)} im Schnitt.`, 'Kurze Einheiten mit vollem Fokus bringen mehr als lange. Spiel 1001 oder zwei Legs am Stück und achte ab der vierten Aufnahme bewusst auf deinen Stand.', { mode: 'x01', opts: { start: 1001 } }); }
  if (S.group) {
    const { x, y, r, n } = S.group;
    if (Math.abs(y) > 12 && Math.abs(y) > Math.abs(x)) add('height', Math.abs(y) + 10, y < 0 ? 'Du wirfst zu tief' : 'Du wirfst zu hoch', `Deine Pfeile landen im Mittel ${f0(Math.abs(y))} mm ${y < 0 ? 'unter' : 'über'} dem Ziel (${n} Pfeile mit Kamera).`, y < 0 ? 'Lass etwas später los und strecke den Arm nach dem Wurf ganz durch. Der Ellbogen darf dabei nicht absinken.' : 'Lass etwas früher los und wirf nicht mit mehr Kraft als nötig.', { mode: 'target', opts: { field: 'T20', n: 60 } });
    if (r > 38) add('spread', (r - 30) * .9, 'Engere Gruppen', `Zwei von drei Pfeilen streuen in einem Kreis von ${f0(r)} mm um deinen Schwerpunkt.`, 'Vergiss kurz die Punkte: Wirf den ersten Pfeil und versuche, die anderen beiden daneben zu setzen, egal wo er steckt. Das macht den Wurf gleichmäßig.', { mode: 'clock', opts: { ring: 0, bull: 1 } });
  }
  if (!F.length) add('base', 5, 'Auf Kurs bleiben', `Average ${f1(S.avg)}, ${S.coT ? f0(S.co || 0) + ' % auf Doppel' : 'noch kaum Pfeile auf Doppel'}.`, 'Keine klare Schwäche in den Daten. Halte dein Pensum und steigere eine Sache nach der anderen, zuerst das Triple 20.', { mode: 'target', opts: { field: 'T20', n: 60 } });
  F.sort((a, b) => b.w - a.w);
  return { S, ready: S.x01 >= 2, focus: F.slice(0, 4), level: lvl[1], next: next && { name: next[1], at: next[0], miss: next[0] - S.avg } };
}

const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const drillText = d => {
  const M = MODES[d.mode], o = d.opts;
  if (d.mode === 'target') return `${o.n} Pfeile auf ${o.field}`;
  if (d.mode === 'checkout') return `Checkouts ab ${o.start}, ${o.tries} Versuche`;
  if (d.mode === 'highscore') return `High Score, ${o.rounds} Aufnahmen`;
  if (d.mode === 'x01') return `${o.legs > 1 ? o.legs + ' Gewinn-Legs ' : ''}${o.start || 501}`;
  return M.title({ ring: 0, ...o });
};
/** Wochenplan aus den Schwerpunkten: fünf kurze Einheiten, zwei freie Tage. */
export function makePlan(a) {
  const D = a.focus.map(f => f.drill), A = D[0], B = D[1] || { mode: 'bobs27', opts: {} }, C = D[2] || { mode: 'clock', opts: { ring: 0, bull: 1 } };
  const weak = a.S.avg < 45, warm = { mode: 'clock', opts: { ring: 0, bull: 0 } }, game = { mode: 'x01', opts: { start: 501, legs: 1 } };
  const dbl = weak ? { mode: 'target', opts: { field: 'D16', n: 30 } } : { mode: 'bobs27', opts: {} };
  const week = [[A, game], [B, { mode: 'highscore', opts: { rounds: 10 } }], [], [A, C], [dbl, { mode: 'checkout', opts: { start: weak ? 41 : 61, tries: 5 } }], [{ mode: 'x01', opts: { start: 501, legs: 2 } }, B], []];
  if (weak) week[0].unshift(warm);
  const days = week.map((l, i) => ({ day: DAYS[i], items: l.filter((d, k) => l.findIndex(e => JSON.stringify(e) === JSON.stringify(d)) === k).map(d => ({ ...d, text: drillText(d), done: 0 })) }));
  const goals = [];
  goals.push(`Average von ${f1(a.S.avg)} auf ${f1(a.S.avg + (weak ? 3 : 2))}`);
  if (a.S.coT >= 5) goals.push(`Doppelquote von ${f0(a.S.co)} % auf ${f0(Math.min(50, a.S.co + 5))} %`); else goals.push('Mindestens 20 Pfeile auf Doppel sammeln');
  return { t: Date.now(), focus: a.focus.map(f => f.title), days, goals, base: { avg: a.S.avg, co: a.S.co } };
}
/** Kurzer Hinweis direkt nach einer Aufnahme (Lernmodus). */
export function liveTip(g, s) {
  const t = s.last; if (!t || g.mode !== 'x01') return '';
  const p = s.P[t.p], rest = t.from - t.score;
  if (t.won) return `Checkout mit ${t.score}. Stark.`;
  if (t.bust) return t.from <= 40 ? `Überworfen. Bei ${t.from} Rest erst auf ein passendes Einfachfeld gehen, wenn das Doppel nicht liegt.` : `Überworfen, Rest bleibt ${t.from}.`;
  const five = t.darts.filter(d => d.n === 5).length, one = t.darts.filter(d => d.n === 1).length;
  if (t.from > 170 && five >= 2) return 'Zwei Pfeile in der 5: Du ziehst nach links. Hand nach dem Wurf gerade aufs Ziel zeigen lassen.';
  if (t.from > 170 && one >= 2) return 'Zwei Pfeile in der 1: Du ziehst nach rechts. Ellbogen vorn halten, nicht nach außen drehen.';
  if (rest <= 170) { const c = checkout(rest, 3, g.opts.out); return c ? `Rest ${rest}: ${c.map(label).join(', ')}.` : `${rest} ist mit drei Pfeilen nicht zu schaffen. Stell dir einen Rest unter 160.`; }
  if (t.score >= 100) return `${t.score} Punkte. Genau diesen Rhythmus merken.`;
  if (t.darts.some(d => d.none || !d.m)) return 'Ein Pfeil ohne Punkte. Lieber die große einfache 20 anpeilen als das Triple erzwingen.';
  return '';
}
export { drillText, f1, f0 };
