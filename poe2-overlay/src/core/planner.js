'use strict';
const { tree } = require('./data');
const { scoreTreeStat, treeStat, fit } = require('./stats');

const nodes = tree.nodes;
const ids = Object.keys(nodes).map(Number);
const byStringId = new Map(ids.map((id) => [nodes[id].i, id]));

const startOf = (cls) => ids.find((id) => nodes[id].cls?.includes(cls));
const usable = (id) => { const n = nodes[id]; return !n.a && !n.x_ && n.t !== 'start'; };

/** Zerlegt jeden Knoten einmal in Kategorien -> Wert. */
function vectors(profile) {
  const out = new Map();
  for (const id of ids) {
    const n = nodes[id], v = {};
    if (n.t === 'attr') v._ = 0.12;
    else if (n.t === 'socket') v._ = 0.9;
    else if (n.t !== 'key') { // Schlüsselfertigkeiten haben Nachteile: nie automatisch
      for (const l of n.s) { const r = treeStat(l, profile); if (r) v[r.cat] = (v[r.cat] || 0) + r.v; }
    }
    out.set(id, Object.entries(v));
  }
  return out;
}

/**
 * Gieriger Planer: Von allen bereits gesetzten Knoten aus wird immer der Weg zum
 * nächsten lohnenden Ziel gewählt, der pro Punkt den meisten Nutzen bringt.
 */
function plan(profile, allocated, points) {
  if (!profile.cls) return { order: [], targets: [] };
  const start = startOf(profile.cls);
  const vec = vectors(profile);
  // Abnehmender Nutzen: Je mehr von einer Kategorie schon da ist, desto weniger zählt der nächste Punkt.
  const sum = {};
  const value = (id) => vec.get(id).reduce((a, [c, v]) => a + (v > 0 && c !== '_' ? v / (1 + (sum[c] || 0) / 9) : v), 0);
  const take = (id) => { for (const [c, v] of vec.get(id)) sum[c] = (sum[c] || 0) + Math.max(0, v); };
  let score, total = 0;
  const have = new Set([start, ...allocated.filter((id) => nodes[id] && usable(id))]);
  for (const id of have) take(id);
  const order = [], targets = [];
  let left = points;
  while (left > 0) {
    score = new Map(ids.map((id) => [id, value(id)]));
    // Breitensuche über alle Knoten; bei gleicher Länge gewinnt der wertvollere Weg
    const dist = new Map(), gain = new Map(), prev = new Map();
    let layer = [];
    for (const id of have) { dist.set(id, 0); gain.set(id, 0); layer.push(id); }
    let best = null;
    for (let d = 1; layer.length && d <= Math.min(left, 14); d++) {
      const next = new Set();
      for (const id of layer) for (const o of nodes[id].c) {
        if (!usable(o)) continue;
        if (dist.has(o) && dist.get(o) < d) continue;
        const g = gain.get(id) + score.get(o);
        if (!dist.has(o) || g > gain.get(o)) { dist.set(o, d); gain.set(o, g); prev.set(o, id); next.add(o); }
      }
      for (const o of next) {
        const t = nodes[o].t;
        if (t === 'attr' || t === 'key') continue;
        // Weite Wege leicht abwerten: Nutzen kommt später
        const r = gain.get(o) / d * (1 - 0.012 * d) * (t === 'notable' ? 1.08 : 1);
        if (r > 0 && (!best || r > best.r)) best = { r, id: o, d };
      }
      layer = [...next];
    }
    if (!best) break;
    const path = [];
    for (let id = best.id; !have.has(id); id = prev.get(id)) path.unshift(id);
    for (const id of path) { total += value(id); take(id); have.add(id); order.push(id); }
    left -= path.length;
    targets.push({ id: best.id, path });
  }
  return { order, targets, start, total, sums: sum };
}

/** Aszendenz: beste erreichbare Reihenfolge für bis zu 8 Punkte. */
function planAscendancy(profile, allocated) {
  if (!profile.asc) return [];
  const mine = ids.filter((id) => nodes[id].a === profile.asc);
  const start = mine.find((id) => nodes[id].t === 'ascstart');
  if (!start) return [];
  const sc = (id) => nodes[id].s.reduce((a, l) => a + Math.min(4, scoreTreeStat(l, profile)), 0) + (nodes[id].t === 'notable' ? 0.8 * (nodes[id].s.reduce((a, l) => a + fit(l, profile), 0) / (nodes[id].s.length || 1)) : 0.1);
  const have = new Set([start, ...allocated.filter((id) => nodes[id]?.a === profile.asc)]);
  const order = [];
  let left = 8 - (have.size - 1);
  while (left > 0) {
    const prev = new Map([...have].map((id) => [id, null])), dist = new Map([...have].map((id) => [id, 0]));
    const queue = [...have];
    let best = null;
    while (queue.length) {
      const id = queue.shift();
      for (const o of nodes[id].c) {
        if (dist.has(o) || nodes[o].a !== profile.asc || nodes[o].x_) continue;
        dist.set(o, dist.get(id) + 1); prev.set(o, id); queue.push(o);
        if (nodes[o].t === 'notable' && dist.get(o) <= left) {
          let g = 0; for (let k = o; !have.has(k); k = prev.get(k)) g += sc(k);
          const r = g / dist.get(o);
          if (!best || r > best.r) best = { r, id: o };
        }
      }
    }
    if (!best) break;
    const path = [];
    for (let k = best.id; !have.has(k); k = prev.get(k)) path.unshift(k);
    path.forEach((k) => { have.add(k); order.push(k); });
    left -= path.length;
  }
  return order;
}

/** Schlüsselfertigkeiten, die zum Build passen könnten (mit Begründung, nie automatisch). */
function keystoneHints(p) {
  const h = [];
  if (p.def.es >= 0.9 && p.tank > 0.6) h.push(['Chaos Inoculation', 'Nur mit viel Energieschild: immun gegen Chaosschaden, aber nur 1 Leben.']);
  if (p.crit < 0.2) h.push(['Resolute Technique', 'Du willst keinen Krit: Treffer verfehlen nie, kritisieren aber auch nie.']);
  if (p.def.armour >= 0.9 && p.def.evasion >= 0.5) h.push(['Iron Reflexes', 'Wandelt Ausweichen in Rüstung um.']);
  if (p.tank > 0.8 && p.def.block) h.push(['Glancing Blows', 'Mehr Blocks, dafür schützt jeder Block weniger.']);
  if (p.hit === 'spell' && p.tank > 0.5) h.push(['Mind Over Matter', 'Mana fängt Schaden ab. Braucht viel Mana.']);
  return h.map(([n, why]) => ({ id: ids.find((id) => nodes[id].n === n && nodes[id].t === 'key'), n, why })).filter((x) => x.id).map((x) => ({ ...x, s: nodes[x.id].s }));
}

module.exports = { plan, planAscendancy, keystoneHints, startOf, byStringId, usable, nodes };
