'use strict';
const { bases, uniques, currency, de, norm } = require('./data');
const { baseFit, slotOf } = require('./items');

// ---------- Namensverzeichnis mit schneller, fehlertoleranter Suche ----------
/** Suchschlüssel, bei dem typische OCR-Verwechslungen (0/O, 1/I/l) gleich aussehen. */
const okey = (s) => norm(s).replace(/0/g, 'o').replace(/[1i]/g, 'l');
const uniqCount = uniques.reduce((m, u) => m.set(norm(u.b || ''), (m.get(norm(u.b || '')) || 0) + 1), new Map());
const grams = (s) => { const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };

function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < low) low = cur[j];
    }
    if (low > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

class LootIndex {
  constructor(extraNames = []) {
    this.entries = []; this.exact = new Map(); this.inv = new Map();
    const add = (name, kind, ref) => {
      for (const n of new Set([name, de[name]])) {
        if (!n) continue;
        const k = okey(n);
        if (k.length < 4 || this.exact.has(k)) continue;
        const e = { k, name, kind, ref, g: grams(k).size };
        this.exact.set(k, e); this.entries.push(e);
        for (const g of grams(k)) { if (!this.inv.has(g)) this.inv.set(g, []); this.inv.get(g).push(e); }
      }
    };
    for (const c of extraNames) add(c, 'currency');
    for (const c of currency) add(c, 'currency');
    for (const g of ['Uncut Skill Gem', 'Uncut Spirit Gem', 'Uncut Support Gem']) add(g, 'gem');
    for (const b of bases) add(b.n, 'base', b);
    for (const u of uniques) add(u.n, 'unique', u);
  }

  find(text) {
    let s = text.replace(/^\W*\d+\s*[x×]\s+/i, '').replace(/^(superior|überlegene[rsn]?|exceptional)\s+/i, '');
    const k = okey(s);
    if (k.length < 4) return null;
    if (this.exact.has(k)) return { ...this.exact.get(k), sim: 1 };
    const count = new Map(), gs = grams(k);
    for (const g of gs) for (const e of this.inv.get(g) || []) count.set(e, (count.get(e) || 0) + 1);
    const cand = [...count].map(([e, c]) => [e, (2 * c) / (gs.size + e.g)]).filter(([, d]) => d >= 0.45).sort((a, b) => b[1] - a[1]).slice(0, 12);
    let best = null;
    for (const [e] of cand) {
      const max = Math.floor(Math.max(k.length, e.k.length) * 0.22);
      const d = lev(k, e.k, max);
      if (d <= max) { const sim = 1 - d / Math.max(k.length, e.k.length); if (!best || sim > best.sim) best = { ...e, sim }; }
    }
    return best;
  }
}

/** Seltenheit anhand der Textfarbe (Standardfarben des Spiels und gängiger Filter). */
function rarityFromColor(c) {
  if (!c) return null;
  const [r, g, b] = c, max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max < 60) return null;
  if (max - min < 38) return 'normal';
  let h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  if (h >= 10 && h < 42) return 'unique';
  if (h >= 42 && h < 72) return 'rare';
  if (h >= 205 && h < 265) return 'magic';
  return null;
}

/**
 * Bewertet einen erkannten Namen am Boden.
 * level: value (wertvoll) | good (gut für dich) | maybe (evtl. wertvoll) | take (mitnehmen) | junk (irrelevant)
 */
function judge(hit, { count = 1, rarity = null, profile, prices, minEx = 5 }) {
  const f = (ex) => prices.format(ex);
  if (hit.kind === 'currency') {
    const p = prices.get(hit.name);
    if (!p) return { level: 'take', why: 'Kein Preis bekannt' };
    const tot = p.ex * count;
    const w = count > 1 ? `${f(tot)} (${count} Stück)` : f(tot);
    if (tot >= minEx) return { level: 'value', why: w, ex: tot };
    if (tot >= minEx * 0.15) return { level: 'take', why: w, ex: tot };
    return { level: 'junk', why: w, ex: tot };
  }
  if (hit.kind === 'gem') return { level: 'take', why: 'Rohgemme' };
  if (hit.kind === 'unique') {
    const p = prices.get(hit.name);
    if (!p) return { level: 'maybe', why: 'Einzigartig, Preis unbekannt' };
    return { level: p.ex >= minEx ? 'value' : 'junk', why: f(p.ex), ex: p.ex };
  }
  const b = hit.ref;
  const lvl = profile.level || 0;
  if (rarity === 'unique') {
    const us = prices.uniquesOn(b.n);
    if (!us.length) return { level: 'maybe', why: 'Einzigartig, Preis unbekannt' };
    const top = us[0];
    if (us.length === 1 && (uniqCount.get(norm(b.n)) || 1) === 1) return { level: top.ex >= minEx ? 'value' : 'junk', why: `${de[top.name] || top.name}: ${f(top.ex)}`, ex: top.ex };
    return top.ex >= minEx ? { level: 'maybe', why: `Könnte ${de[top.name] || top.name} sein (${f(top.ex)})`, ex: top.ex } : { level: 'junk', why: `Einzigartig, höchstens ${f(top.ex)}`, ex: top.ex };
  }
  const own = prices.get(b.n);
  if (own && !own.unique && own.ex >= minEx) return { level: 'value', why: f(own.ex), ex: own.ex };
  if (b.t === 'Jewel') return { level: 'take', why: 'Juwel: identifizieren und prüfen' };
  if (b.t === 'Flask' || b.t === 'Charm') return { level: lvl && (b.level || 0) > lvl - 8 ? 'take' : 'junk', why: lvl ? '' : 'Fläschchen/Phiole' };
  const fit = baseFit(b, profile);
  const gap = lvl ? lvl - (b.level || 1) : 0;
  const jewellery = ['Ring', 'Amulet', 'Belt'].includes(b.t);
  if (fit.fit < 0.6) return { level: 'junk', why: 'Passt nicht zu deinem Build' };
  if (gap > 18 && !jewellery) return { level: 'junk', why: `Zu niedrige Stufe (${b.level || 1})` };
  if (rarity === 'normal') return { level: 'junk', why: 'Normale Basis' };
  if (rarity === 'magic') return { level: 'take', why: `${slotOf(b)} (magisch)` };
  return { level: 'good', why: `${slotOf(b)}, bitte prüfen` };
}

/** OCR-Zeilen -> bewertete Beschriftungen. */
function analyse(lines, index, ctx) {
  const out = [];
  for (const l of lines) {
    const text = l.text.replace(/[|_~{}[\]<>«»„“"]/g, ' ').replace(/\s+/g, ' ').trim();
    const m = text.match(/(?:^|\s)(\d{1,4})\s*[x×]\s+(.+)$/i);
    const name = m ? m[2] : text;
    let hit = index.find(name);
    if (!hit) {
      // Rauschen am Rand abschneiden: erst links, dann rechts ein Wort weniger
      const w = name.split(' ');
      if (w.length > 1) hit = [w.slice(1), w.slice(0, -1), w.slice(1, -1)].map((x) => x.join(' ')).filter((x) => norm(x).length >= 6).map((x) => index.find(x)).filter((h) => h && h.sim >= 0.85).sort((a, b) => b.sim - a.sim)[0];
    }
    if (!hit || (hit.sim < 0.9 && hit.k.length < 7)) continue;
    const rarity = hit.kind === 'base' ? rarityFromColor(l.color) : null;
    out.push({ ...judge(hit, { ...ctx, count: m ? +m[1] : 1, rarity }), name: de[hit.name] && ctx.german ? de[hit.name] : hit.name, sim: hit.sim, rarity, box: l.box });
  }
  // Doppelte Treffer aus mehreren OCR-Durchgängen entfernen
  out.sort((a, b) => b.sim - a.sim);
  const over = (a, b) => Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x) && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < Math.max(a.h, b.h) * 0.7;
  const keep = [];
  for (const o of out) if (!keep.some((k) => over(k.box, o.box))) keep.push(o);
  return keep;
}

module.exports = { LootIndex, judge, analyse, rarityFromColor };
