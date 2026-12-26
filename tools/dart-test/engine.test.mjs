import test from 'node:test'; import assert from 'node:assert/strict';
import { fieldAt, centerOf, label, ORDER, value } from '../../public/dart/board.js';
import { newGame, replay, step, start, checkout, MODES, botThrow, defaults, x01Aim } from '../../public/dart/engine.js';
import { stats, analyse, makePlan } from '../../public/dart/coach.js';
import { rng } from './render.mjs';
const P = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'S' + i }));
const T = (n, m = 1) => [n, m, null, null];
const play = (mode, opts, n, ev, pre) => { const g = newGame(mode, opts, P(n)); pre?.(g); g.events = ev; return [g, replay(g)]; };
test('Felder', () => { for (const n of ORDER) for (const m of [1, 2, 3]) { const c = centerOf(n, m); assert.deepEqual(fieldAt(c.x, c.y), { n, m }); } assert.equal(label(fieldAt(0, 0)), 'Bull'); assert.equal(label(fieldAt(0, 171)), '0'); });
test('Checkouts', () => {
  const r = (n, d, o) => checkout(n, d, o)?.map(label).join(' ');
  assert.equal(r(170), 'T20 T20 Bull'); assert.equal(r(40), 'D20'); assert.equal(r(32), 'D16'); assert.equal(r(100), 'T20 D20');
  for (const n of [169, 168, 166, 165, 163, 162, 159]) assert.equal(checkout(n), null);
  for (let n = 2; n <= 170; n++) { const c = checkout(n); if (c) { assert.equal(c.reduce((a, d) => a + value(d), 0), n); assert.equal(c.at(-1).m, 2); } else assert.ok([159, 162, 163, 165, 166, 168, 169].includes(n), 'fehlt ' + n); }
  for (let n = 2; n <= 501; n++) for (const l of [1, 2, 3]) { const d = x01Aim(n, l, 'double'), q = n - value(d); assert.ok(q === 0 ? d.m === 2 : q >= 2 || n === 2 || n === 3, `${n}/${l} ${label(d)}`); }
});
test('501: 9-Darter und Überwerfen', () => {
  const [, s] = play('x01', {}, 1, [T(20, 3), T(20, 3), T(20, 3), 0, T(20, 3), T(20, 3), T(20, 3), 0, T(20, 3), T(19, 3), T(12, 2)]);
  assert.deepEqual(s.done, [0]); assert.equal(s.log.length, 3); assert.equal(s.log[2].score, 141);
  const [, b] = play('x01', { start: 101 }, 2, [T(20, 3), T(20, 1), T(20, 1), 0]);
  assert.equal(b.P[0].rest, 101); assert.equal(b.log[0].bust, true); assert.equal(b.cur, 1);
  const [, c] = play('x01', { start: 101 }, 1, [T(20, 3), T(1, 1), T(20, 2)]); assert.deepEqual(c.done, [0]);
  const [, d] = play('x01', { start: 101 }, 1, [T(20, 3), T(1, 1), T(20, 1), 0, T(20, 1), 0]); assert.equal(d.P[0].rest, 20);
});
test('501: Double In, Legs und Sätze', () => {
  const [, s] = play('x01', { in: 'double' }, 1, [T(20, 3), T(20, 2), T(20, 1), 0]); assert.equal(s.P[0].rest, 441);
  const leg = [T(20, 3), T(1), T(20, 2), 0], [, l] = play('x01', { start: 101, legs: 2 }, 2, [...leg]);
  assert.equal(l.P[0].legs, 1); assert.equal(l.cur, 1); assert.equal(l.P[0].rest, 101); assert.equal(l.done, null);
  const [, m] = play('x01', { start: 101, legs: 2 }, 2, [...leg, 0, ...leg]); assert.deepEqual(m.done, [0]);
  const [, q] = play('x01', { start: 101, legs: 1, sets: 2 }, 1, [...leg, ...leg]); assert.equal(q.P[0].sets, 2); assert.ok(q.done);
});
test('Cricket', () => {
  const [, s] = play('cricket', {}, 2, [T(20, 3), T(20, 3), T(5), 0]); assert.equal(s.P[0].pts, 60); assert.equal(s.P[0].marks[20], 3);
  const [, c] = play('cricket', { type: 'cut' }, 2, [T(20, 3), T(20, 3), T(5), 0]); assert.equal(c.P[1].pts, 60);
  const all = [T(20, 3), T(19, 3), T(18, 3), 0, 0, T(17, 3), T(16, 3), T(15, 3), 0, 0, T(25, 2), T(25, 1)];
  assert.deepEqual(play('cricket', {}, 2, all)[1].done, [0]);
});
test('Uhr, Shanghai, Killer, Halve It, Bob, Training', () => {
  assert.equal(play('clock', {}, 1, [T(1), T(2, 3), T(2), 0])[1].P[0].at, 3);
  assert.deepEqual(play('shanghai', {}, 2, [0, T(1), T(1, 2), T(1, 3)])[1].done, [1]);
  const [, sh] = play('shanghai', { rounds: 7 }, 2, Array(13).fill(0).concat([T(7), 0])); assert.deepEqual(sh.done, [1]);
  const nums = g => { g.opts.nums = [20, 5]; };
  const [, k] = play('killer', {}, 2, [T(20, 2), T(5, 2), T(5, 2), 0, 0, T(5, 2)], nums); assert.deepEqual(k.done, [0]);
  const [, h] = play('halve', {}, 1, [0, T(19), 0]); assert.equal(h.P[0].pts, 39); assert.equal(h.round, 3);
  const [, b] = play('bobs27', {}, 1, [T(1, 2), 0, 0]); assert.equal(b.P[0].pts, 25);
  assert.ok(play('bobs27', {}, 1, Array(5).fill(0))[1].done);
  const [, t] = play('target', { n: 30 }, 1, Array(10).fill([T(20, 3), 0]).flat()); assert.ok(t.done); assert.equal(t.P[0].hits, 10); assert.equal(t.P[0].thrown, 30);
  const [, c] = play('checkout', { start: 41 }, 1, [T(1), T(20, 2), 0]); assert.equal(c.P[0].goal, 42); assert.equal(c.P[0].won, 1);
});
test('Alle Modi laufen mit Computergegnern bis zum Ende', () => {
  const r = rng(3);
  for (const mode in MODES) for (const n of [1, 3]) {
    if (n < MODES[mode].min) continue;
    const g = newGame(mode, {}, P(n)), s = start(g); let i = 0;
    while (!s.done && i++ < 20000) { if (s.over) { g.events.push(0); step(g, s, 0); } else { const e = botThrow(MODES[mode].aim(s, s.P[s.cur], g.opts), 4, r); g.events.push(e); step(g, s, e); } }
    assert.ok(s.done, mode + n); assert.deepEqual(JSON.parse(JSON.stringify(replay(JSON.parse(JSON.stringify(g))))), JSON.parse(JSON.stringify(s)));
  }
});
test('Statistik und Trainer', () => {
  const r = rng(8), avg = [];
  for (let level = 0; level < 6; level++) {
    const games = [];
    for (let k = 0; k < 20; k++) { const g = newGame('x01', {}, P(1)), s = start(g); g.id += k; while (!s.done) { const e = s.over ? 0 : botThrow(MODES.x01.aim(s, s.P[0], g.opts), level, r); g.events.push(e); step(g, s, e); } games.push(g); }
    const a = analyse(games, 'p0'); avg.push(a.S.avg); const pl = makePlan(a);
    console.log(level, a.S.avg.toFixed(1), 'Doppel', a.S.co.toFixed(0) + '%', 'Leg', a.S.bestLeg, a.level, '|', a.focus.map(f => f.id).join(','), '|', pl.days.map(d => d.items.map(i => i.text).join('+')).join(' / '));
    assert.equal(pl.days.length, 7);
  }
  assert.ok(avg.every((v, i) => !i || v > avg[i - 1]));
  const g = newGame('x01', {}, P(1)); g.events = [T(20, 3), T(20, 3), T(20, 3), 0, T(20, 3), T(20, 3), T(20, 3), 0, T(20, 3), T(19, 3), T(12, 2)];
  const s = stats([g], 'p0'); assert.equal(Math.round(s.avg), 167); assert.equal(s.c180, 2); assert.equal(s.hiOut, 141); assert.equal(s.bestLeg, 9); assert.equal(s.coH, 1); assert.equal(s.co, 100);
});
