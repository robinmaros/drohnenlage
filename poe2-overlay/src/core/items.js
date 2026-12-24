'use strict';
const { baseByNorm, uniqueByNorm, mods, norm, bases } = require('./data');
const { toEnglish, template, valueOf, itemWeight } = require('./stats');

const RARITY = { normal: 'normal', magic: 'magic', rare: 'rare', unique: 'unique', magisch: 'magic', selten: 'rare', einzigartig: 'unique', currency: 'currency', währung: 'currency', gem: 'gem', gemme: 'gem' };
const SLOT = {
  'Body Armour': 'Körperrüstung', Helmet: 'Helm', Gloves: 'Handschuhe', Boots: 'Stiefel', Belt: 'Gürtel', Amulet: 'Amulett', Ring: 'Ring',
  Shield: 'Nebenhand', Focus: 'Nebenhand', Quiver: 'Nebenhand', Flask: 'Fläschchen', Charm: 'Phiole', Jewel: 'Juwel',
};
const slotOf = (base) => SLOT[base.t] || 'Waffe';
/** Alle Plätze der Ausrüstungsübersicht. */
const SLOTS = ['Waffe', 'Nebenhand', 'Helm', 'Körperrüstung', 'Handschuhe', 'Stiefel', 'Gürtel', 'Amulett', 'Ring 1', 'Ring 2'];

const PROP = /^(quality|qualität|energy shield|energieschild|armour|rüstung|evasion rating|ausweichwert|runic ward|runenschutz|physical damage|physischer schaden|elemental damage|elementarschaden|chaos damage|chaosschaden|fire damage|feuerschaden|cold damage|kälteschaden|lightning damage|blitzschaden|critical hit chance|kritische trefferchance|attacks per second|angriffe pro sekunde|block chance|blockchance|spirit|wille|reload time|nachladezeit|weapon range|waffenreichweite|requirements|anforderungen|requires|erfordert|level|stufe|str|dex|int|ges|sockets|fassungen|stack size|stapelgröße|limited to|begrenzt auf|radius|note|hinweis)\s*:/i;

const num = (s) => parseFloat(String(s).replace(',', '.'));
const dec = (s) => num(s.replace(/[^\d.,]/g, ''));

/** Zerlegt den Text, den das Spiel bei Strg+C (oder Strg+Alt+C) in die Zwischenablage legt. */
function parseItem(text) {
  if (!/^(Item Class|Gegenstandsklasse|Rarity|Seltenheit)\s*:/im.test(text || '')) return null;
  const blocks = text.replace(/\r/g, '').split(/\n-{4,}\n?/).map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean));
  const head = blocks[0] || [];
  const it = { rarity: 'normal', name: '', baseName: '', props: {}, mods: [], ilvl: 0, reqLevel: 0, corrupted: false, unidentified: false, raw: text };
  const names = [];
  for (const l of head) {
    let m;
    if (/^(Item Class|Gegenstandsklasse)\s*:/i.test(l)) it.cls = l.split(':')[1].trim();
    else if ((m = l.match(/^(?:Rarity|Seltenheit)\s*:\s*(.+)$/i))) it.rarity = RARITY[m[1].trim().toLowerCase()] || 'other';
    else if (!/^(you cannot use|ihr könnt diesen)/i.test(l)) names.push(l.replace(/<<.*?>>/g, '').trim());
  }
  it.name = names[0] || '';
  it.baseName = names[1] || names[0] || '';
  it.base = findBase(it.baseName) || findBase(it.name);
  if (it.rarity === 'unique') it.unique = uniqueByNorm.get(norm(it.name)) || null;

  let kind = null;
  blocks.slice(1).forEach((b) => {
    for (const l0 of b) {
      let l = l0, m;
      if (/^(corrupted|verderbt)$/i.test(l)) { it.corrupted = true; continue; }
      if (/^(unidentified|nicht identifiziert)$/i.test(l)) { it.unidentified = true; continue; }
      if (/^(mirrored|gespiegelt)$/i.test(l)) { it.corrupted = true; continue; }
      if ((m = l.match(/^(?:Item Level|Gegenstandsstufe)\s*:\s*(\d+)/i))) { it.ilvl = +m[1]; continue; }
      if ((m = l.match(/^\{\s*(.*?)\s*\}$/))) { // erweiterte Ansicht
        kind = /prefix|präfix/i.test(m[1]) ? 'P' : /suffix/i.test(m[1]) ? 'S' : /implicit|implizit/i.test(m[1]) ? 'I' : null;
        continue;
      }
      if (PROP.test(l) && !/^[+\d]/.test(l)) {
        const [k, ...v] = l.split(':');
        it.props[k.trim().toLowerCase()] = v.join(':').trim();
        if ((m = l.match(/(?:Level|Stufe)\s*:?\s*(\d+)/i))) it.reqLevel = Math.max(it.reqLevel, +m[1]);
        continue;
      }
      if (!it.ilvl) continue; // vor der Gegenstandsstufe stehen nur Eigenschaften
      let src = kind === 'I' ? 'implicit' : 'explicit';
      l = l.replace(/\s*\((implicit|implizit|enchant|verzaubert|verzauberung|rune|crafted|hergestellt|desecrated|entweiht|fractured|gebrochen|augmented|bonded)\)\s*$/i, (_, t) => {
        if (/impl/i.test(t)) src = 'implicit'; else if (/enchant|verzaub/i.test(t)) src = 'enchant'; else if (/rune|bonded/i.test(t)) src = 'rune';
        return '';
      });
      l = l.replace(/(\d)\(-?[\d.,]+[-–—]-?[\d.,]+\)/g, '$1'); // "45(40-50)" -> "45"
      if (!/\d/.test(l) && it.rarity !== 'unique') continue; // Fließtext
      const en = toEnglish(l);
      it.mods.push({ text: l, en, t: template(en), v: valueOf(en), src, ps: kind === 'P' || kind === 'S' ? kind : null });
    }
    if (b.length && !b[b.length - 1].startsWith('{')) kind = null;
  });
  return it;
}

function findBase(name) {
  if (!name) return null;
  const clean = name.replace(/^(Superior|Überlegene[rsn]?|Exceptional|Außergewöhnliche[rsn]?)\s+/i, '');
  const direct = baseByNorm.get(norm(clean));
  if (direct) return direct;
  // Magische Gegenstände: "Humming Silk Slippers of the Cheetah"
  const n = norm(clean);
  let best = null;
  for (const b of bases) for (const x of [b.n, b.de]) {
    if (x && n.includes(norm(x)) && (!best || norm(x).length > best.len)) best = { b, len: norm(x).length };
  }
  return best?.b || null;
}

// ---------- Mögliche Affixe pro Basis ----------
const cache = new Map();
/** Beste Stufe jeder Affix-Gruppe, die auf dieser Basis bis Gegenstandsstufe `level` möglich ist. */
function possibleMods(base, level) {
  const key = base.tags.join() + '|' + level;
  if (cache.has(key)) return cache.get(key);
  const best = new Map();
  for (const m of mods) {
    if (m.l > level) continue;
    const w = m.w.find(([t]) => t === 'default' || base.tags.includes(t));
    if (!w || !w[1]) continue;
    const id = m.g + '|' + m.s.map(template).join('|');
    const v = m.s.reduce((a, l) => a + valueOf(l), 0);
    const old = best.get(id);
    if (!old || v > old.v) best.set(id, { g: m.g, p: m.p, s: m.s, v, l: m.l });
  }
  const r = [...best.values()];
  cache.set(key, r);
  return r;
}

const nice = (s) => s.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$1–$2');

/** Die sechs wertvollsten Affixe (je 3 Präfixe/Suffixe) für Build und Basis. */
function idealMods(base, level, p) {
  const list = possibleMods(base, level).map((m) => ({ ...m, w: m.s.reduce((a, l) => Math.max(a, itemWeight(l, p)), 0) * (m.s.length > 1 ? 1.05 : 1) }))
    .filter((m) => m.w > 0.12).sort((a, b) => b.w - a.w);
  const pick = (pre) => {
    const out = [], seen = new Set();
    for (const m of list) if (m.p === pre && !seen.has(m.g) && out.length < 3) { seen.add(m.g); out.push(m); }
    return out;
  };
  return { pre: pick(1), suf: pick(0), list };
}

/** Bestmöglicher Wert einer Stat-Vorlage auf dieser Basis. */
function maxRoll(base, level, t) {
  let best = 0, ps = null;
  for (const m of possibleMods(base, level)) for (const l of m.s) {
    if (template(l) === t) { const v = valueOf(l); if (v > best) { best = v; ps = m.p ? 'P' : 'S'; } }
  }
  return { best, ps };
}

function weaponDps(it) {
  const p = it.props;
  const get = (...k) => { for (const x of k) if (p[x]) return p[x]; return ''; };
  const range = (s) => [...s.matchAll(/([\d.,]+)\s*[-–—]\s*([\d.,]+)/g)].reduce((a, m) => a + (num(m[1]) + num(m[2])) / 2, 0);
  const aps = dec(get('attacks per second', 'angriffe pro sekunde') || '0');
  if (!aps) return null;
  const phys = range(get('physical damage', 'physischer schaden'));
  const ele = range(get('elemental damage', 'elementarschaden')) + range(get('fire damage', 'feuerschaden')) + range(get('cold damage', 'kälteschaden')) + range(get('lightning damage', 'blitzschaden'));
  const chaos = range(get('chaos damage', 'chaosschaden'));
  return { phys: Math.round(phys * aps), ele: Math.round(ele * aps), chaos: Math.round(chaos * aps), total: Math.round((phys + ele + chaos) * aps) };
}

const DEF_KIND = { armour: 'str', evasion: 'dex', es: 'int' };
/** Passt die Grundart des Gegenstands zum Build? 0..1 plus Begründung. */
function baseFit(base, p) {
  if (!p.cls) return { fit: 0.5 };
  const slot = slotOf(base);
  if (slot === 'Waffe' || base.t === 'Quiver') {
    if (base.t === 'Quiver') return p.weapons.includes('Bow') ? { fit: 1 } : { fit: 0, why: 'Köcher bringt nur mit Bogen etwas.' };
    const type = base.t === 'Staff' && (base.tags.includes('warstaff') || base.sub === 'Warstaff') ? 'Quarterstaff' : base.t;
    return p.weapons.includes(type) ? { fit: 1 } : { fit: 0, why: 'Diese Waffenart nutzt dein Build nicht.' };
  }
  const tag = base.tags.find((t) => /^(str|dex|int)(_(str|dex|int))*_(armour|shield)$/.test(t));
  if (tag) {
    const kinds = tag.split('_').slice(0, -1);
    const want = Object.entries(DEF_KIND).filter(([k]) => p.def[k] >= 0.6).map(([, a]) => a);
    const ok = kinds.filter((k) => want.includes(k)).length / kinds.length;
    if (!want.length) return { fit: 0.6 };
    if (!ok) return { fit: 0.35, why: 'Falsche Verteidigungsart für deinen Build.' };
    return { fit: 0.7 + ok * 0.3 };
  }
  if (base.t === 'Focus') return { fit: p.hit === 'spell' ? 1 : 0.3, why: p.hit === 'spell' ? null : 'Fokusse lohnen sich vor allem für Zauber.' };
  return { fit: 1 };
}

/** Affixe, die Mitspieler generell gern kaufen: für den "könnte was wert sein"-Hinweis. */
const MARKET = /to maximum life|increased movement speed|to level of all|to maximum energy shield|increased (attack|cast) speed|critical (hit|damage)|as extra|increased (physical|spell) damage|adds # to #|to (fire|cold|lightning|chaos) resistance|all elemental resistances|to spirit|rarity of items|increased (energy shield|evasion|armour)/i;

const GRADES = [[72, 'top', 'Sehr gut'], [50, 'good', 'Gut'], [28, 'ok', 'Geht so'], [0, 'bad', 'Schlecht']];

function evaluate(it, p, priceOf) {
  const price = priceOf?.(it.unique?.n || it.name) || (it.base ? null : priceOf?.(it.baseName)) || null;
  const out = { name: it.name, base: it.base ? (it.base.de && !/^[\x00-\x7F]*$/.test(it.baseName) ? it.base.de : it.base.n) : it.baseName, rarity: it.rarity, slot: it.base ? slotOf(it.base) : null, type: it.base?.t, price, lines: [], tips: [], score: null, dps: weaponDps(it), corrupted: it.corrupted, ilvl: it.ilvl, reqLevel: Math.max(it.reqLevel, it.base?.level || 0) };
  if (!it.base) { out.grade = 'none'; out.verdict = price ? 'Handelsware' : 'Unbekannte Basis'; return out; }
  if (['Flask', 'Charm', 'Jewel'].includes(it.base.t) && it.rarity !== 'unique') { out.partial = true; }

  const lvl = Math.max(p.level || 0, out.reqLevel, 1);
  const cap = Math.min(100, Math.max(lvl + 4, 12)); // was auf deiner Stufe realistisch erreichbar ist
  const ideal = idealMods(it.base, cap, p);
  const best = [...ideal.pre, ...ideal.suf].reduce((a, m) => a + m.w, 0) || 1;
  let sum = 0, market = 0, pre = 0, suf = 0;
  for (const m of it.mods) {
    const w = itemWeight(m.en, p);
    const r = maxRoll(it.base, cap, m.t);
    const top = maxRoll(it.base, 100, m.t);
    const q = r.best ? Math.min(1.15, m.v / r.best) : 0.6;
    const isAffix = m.src === 'explicit';
    if (isAffix) { const k = m.ps || top.ps; if (k === 'P') pre++; else if (k === 'S') suf++; }
    if (isAffix && top.best && MARKET.test(m.t) && m.v / top.best >= 0.7) market++;
    if (isAffix || m.src === 'rune') sum += w * (0.25 + 0.75 * q) * (m.src === 'rune' ? 0.5 : 1);
    out.lines.push({ text: m.text, w: +w.toFixed(2), q: r.best ? Math.round(q * 100) : null, src: m.src, use: w >= 0.45 ? 'good' : w >= 0.18 ? 'ok' : 'none' });
  }
  const fit = baseFit(it.base, p);
  out.fit = fit;
  let score = Math.min(100, (sum / best) * 100 * 1.12);
  if (it.rarity === 'unique') { out.uniqueNote = 'Einzigartige Gegenstände haben Sondereffekte, die ich nicht in Punkte umrechnen kann. Lies den Text und vergleiche den Preis.'; }
  score *= fit.fit < 0.5 ? fit.fit : 0.6 + 0.4 * fit.fit;
  if (p.level && it.base.level && p.level - it.base.level > 20 && slotOf(it.base) === 'Waffe') score *= 0.7;
  out.score = Math.round(score);
  const g = GRADES.find(([n]) => out.score >= n);
  out.grade = it.rarity === 'unique' ? 'unique' : g[1];
  out.verdict = it.rarity === 'unique' ? 'Einzigartig' : g[2];
  out.market = it.rarity === 'rare' && market >= 3;
  out.sum = sum;

  tips(out, it, p, ideal, { pre, suf, cap, fit });
  return out;
}

function tips(out, it, p, ideal, { pre, suf, cap, fit }) {
  const T = out.tips;
  if (fit.why) T.push(fit.why);
  const have = new Set(it.mods.filter((m) => m.src === 'explicit').map((m) => m.t));
  const missing = (list) => list.filter((m) => !m.s.some((l) => have.has(template(l))));
  const mp = missing(ideal.pre), ms = missing(ideal.suf);
  out.wanted = [...mp, ...ms].sort((a, b) => b.w - a.w).slice(0, 4).map((m) => ({ text: m.s.map(nice).join(' + '), kind: m.p ? 'Präfix' : 'Suffix' }));
  if (it.rarity === 'unique') return;
  if (it.unidentified) { T.push('Noch nicht identifiziert: erst identifizieren, dann erneut prüfen.'); return; }
  if (it.corrupted) { T.push('Verderbt oder gespiegelt: lässt sich nicht mehr verändern, nur ersetzen.'); return; }
  const open = { P: Math.max(0, 3 - pre), S: Math.max(0, 3 - suf) };
  out.open = it.rarity === 'rare' ? open : null;
  if (fit.fit < 0.5) { T.push('Nicht investieren, sondern passende Basis suchen.'); return; }
  if (it.rarity === 'normal') T.push('Aufwerten: Umwandlungssphäre, dann Augmentationssphäre. Sind beide Affixe gut, mit Hoheitlicher Sphäre selten machen.');
  else if (it.rarity === 'magic') T.push(pre + suf < 2 ? 'Es ist noch ein Affix frei: Augmentationssphäre benutzen.' : out.lines.some((l) => l.use === 'good') ? 'Mindestens ein guter Affix: mit Hoheitlicher Sphäre selten machen.' : 'Affixe passen nicht: lieber eine neue Basis nehmen.');
  else if (it.rarity === 'rare') {
    const bad = out.lines.filter((l) => l.src === 'explicit' && l.use === 'none').length;
    if (out.score < 28) T.push('Ersetzen: Hier lohnt sich keine Investition.');
    else if (open.P + open.S > 0) T.push(`Vermutlich noch frei: ${[open.P && `${open.P} Präfix`, open.S && `${open.S} Suffix`].filter(Boolean).join(', ')}. Mit Erhabener Sphäre füllen.`);
    else if (bad) T.push(`${bad} nutzlose${bad === 1 ? 'r' : ''} Affix${bad === 1 ? '' : 'e'}: Chaossphäre kann ihn austauschen, trifft aber zufällig auch gute.`);
    else T.push('Voll und passend: nur noch durch höhere Werte zu schlagen.');
  }
  const q = num((it.props.quality || it.props['qualität'] || '0').replace(/[^\d.,]/g, '') || 0);
  if (q < 20 && slotOf(it.base) !== 'Ring' && !['Amulet', 'Belt', 'Ring', 'Jewel', 'Quiver', 'Charm'].includes(it.base.t) && out.score >= 45) T.push(`Qualität ist ${q} %: auf 20 % bringen.`);
}

/** Vergleich neu gegen ausgerüstet. */
function compare(a, b) {
  if (!b || a.score == null || b.score == null || a.rarity === 'unique' || b.rarity === 'unique') return null;
  const d = a.score - b.score;
  return { diff: d, text: d >= 6 ? `Besser als dein aktuelles Teil (+${d})` : d <= -6 ? `Schlechter als dein aktuelles Teil (${d})` : 'Etwa gleich gut wie dein aktuelles Teil' };
}

/** Übersicht über die gesamte Ausrüstung: Widerstände, Lücken, Reihenfolge der Verbesserungen. */
function gearSummary(gear, p, priceOf) {
  const res = { fire: 0, cold: 0, lightning: 0, chaos: 0 };
  const rows = SLOTS.map((slot) => {
    const text = gear[slot];
    const it = text && parseItem(text);
    if (!it) return { slot, empty: true };
    for (const m of it.mods) {
      if (/to maximum .*resistance/.test(m.t) || /minion|allies/.test(m.t)) continue;
      if (/all elemental resistances/.test(m.t)) { res.fire += m.v; res.cold += m.v; res.lightning += m.v; } else if (/#% to .*resistances?$/.test(m.t)) for (const k of Object.keys(res)) if (m.t.includes(k)) res[k] += m.v;
    }
    return { slot, ...evaluate(it, p, priceOf) };
  });
  const twoH = rows[0].type && ['Bow', 'Crossbow', 'Staff', 'Two Hand Mace', 'Two Hand Sword', 'Two Hand Axe', 'Talisman'].includes(rows[0].type);
  if (twoH && rows[1].empty && rows[0].type !== 'Bow') rows[1].skip = true;
  const order = rows.filter((r) => !r.skip && r.rarity !== 'unique').map((r) => ({ slot: r.slot, s: r.empty ? -1 : r.score })).sort((a, b) => a.s - b.s).slice(0, 3).map((r) => r.slot);
  // Endgame: 75 % Limit plus 60 % Abzug nach der Kampagne
  return { rows, res, target: 135, order };
}

module.exports = { parseItem, evaluate, compare, gearSummary, idealMods, baseFit, findBase, slotOf, SLOTS };
