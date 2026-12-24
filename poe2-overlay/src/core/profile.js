'use strict';
const { skills, tree } = require('./data');
const { scoreTreeStat } = require('./stats');

const CLASS_INFO = {
  Shadow: { de: 'Schatten', re: /\b(shadow|schatten|assassin|assassine|infiltrator)\b/i, weapons: ['Dagger', 'Claw', 'Trap'], def: { evasion: 1, es: 0.8 }, hit: 'attack' },
  Monk: { de: 'Mönch', re: /\b(monk|mönch|moench|invoker|chayula|martial artist)\b/i, weapons: ['Quarterstaff'], def: { evasion: 1, es: 0.8 }, hit: 'attack' },
  Ranger: { de: 'Waldläuferin', re: /\b(ranger|waldläufer(in)?|deadeye|pathfinder)\b/i, weapons: ['Bow'], def: { evasion: 1 }, hit: 'attack' },
  Huntress: { de: 'Jägerin', re: /\b(huntress|jägerin|jaegerin|amazon(e)?|ritualist|spirit walker)\b/i, weapons: ['Spear'], def: { evasion: 1, block: 0.3 }, hit: 'attack' },
  Warrior: { de: 'Krieger', re: /\b(warrior|krieger|titan|warbringer|smith of kitava)\b/i, weapons: ['One Hand Mace', 'Two Hand Mace'], def: { armour: 1, block: 0.4 }, hit: 'attack' },
  Duelist: { de: 'Duellant', re: /\b(duelist|duellant|knight|ritter|master at arms)\b/i, weapons: ['One Hand Sword', 'Two Hand Sword'], def: { armour: 0.8, evasion: 0.8 }, hit: 'attack' },
  Mercenary: { de: 'Söldner', re: /\b(mercenary|söldner|soeldner|tactician|witchhunter|gemling)\b/i, weapons: ['Crossbow'], def: { armour: 0.8, evasion: 0.8 }, hit: 'attack' },
  Druid: { de: 'Druide', re: /\b(druid|druide|oracle|shaman|schamane)\b/i, weapons: ['Talisman', 'Staff'], def: { armour: 0.8, es: 0.7 }, hit: null },
  Witch: { de: 'Hexe', re: /\b(witch|hexe|infernalist|blood mage|blutmagier|lich)\b/i, weapons: ['Wand', 'Staff', 'Sceptre'], def: { es: 1 }, hit: 'spell' },
  Sorceress: { de: 'Zauberin', re: /\b(sorceress|zauberin|stormweaver|chronomancer|varashta|magierin)\b/i, weapons: ['Staff', 'Wand'], def: { es: 1 }, hit: 'spell' },
};
const WEAPON_DE = { Dagger: 'Dolch', Claw: 'Klaue', Trap: 'Falle', Quarterstaff: 'Kampfstab', Bow: 'Bogen', Spear: 'Speer', 'One Hand Mace': 'Einhandkolben', 'Two Hand Mace': 'Zweihandkolben', 'One Hand Sword': 'Einhandschwert', 'Two Hand Sword': 'Zweihandschwert', 'One Hand Axe': 'Einhandaxt', 'Two Hand Axe': 'Zweihandaxt', Crossbow: 'Armbrust', Talisman: 'Talisman', Staff: 'Zauberer-Stab', Wand: 'Zauberstab', Sceptre: 'Zepter', Flail: 'Flegel' };
const DMG_DE = { physical: 'Physisch', fire: 'Feuer', cold: 'Kälte', lightning: 'Blitz', chaos: 'Chaos' };

const blank = () => ({
  cls: null, asc: null, level: 0, points: 0, text: '',
  weapons: [], weaponsSet: false, hit: null,
  dmg: { physical: 0.5, fire: 0.5, cold: 0.5, lightning: 0.5, chaos: 0.5 }, dmgSet: false,
  style: { melee: 0.5, projectile: 0.5, minion: 0, totem: 0, trap: 0, warcry: 0, slam: 0.2, shapeshift: 0, curse: 0.2 }, styleSet: false,
  ail: { poison: 0.2, bleed: 0.2, ignite: 0.2, shock: 0.2, freeze: 0.2 },
  def: { life: 0.8, es: 0.4, evasion: 0.4, armour: 0.4, block: 0 }, defSet: false,
  tank: 0.45, tankSet: false, aoe: 0.5, speed: 0.5, mobility: 0.4, crit: 0.6, teleport: false,
  mainSkill: null, asked: [], done: false,
});

// Negation direkt vor dem Wort: "kein Feuer", "ohne Minions", "nicht tanky"
const NEG = /\b(kein|keine|keinen|keinem|ohne|nicht|no|not|without)\s+(?:\S+\s+)?$/i;
function hits(text, re) {
  const m = text.match(re);
  if (!m) return 0;
  return NEG.test(text.slice(0, m.index)) ? -1 : 1;
}

const W = '[\\wäöüß-]*';
const rx = (s) => new RegExp(s, 'i');

function applyClass(p, cls) {
  p.cls = cls;
  const c = CLASS_INFO[cls];
  if (!p.weaponsSet) p.weapons = [...c.weapons];
  if (!p.hit) p.hit = c.hit;
  if (!p.defSet) p.def = { life: 0.8, es: 0, evasion: 0, armour: 0, block: 0, ...c.def };
  if (!tree.classes.find((x) => x.n === cls)?.asc.includes(p.asc)) p.asc = null;
}

/** Liest Freitext (Deutsch/Englisch) und aktualisiert das Profil. Liefert erkannte Punkte zurück. */
function applyText(p, raw) {
  const t = ` ${raw} `;
  const found = [];
  const add = (s) => found.push(s);

  for (const c of tree.classes) for (const a of c.asc) {
    if (hits(t, rx(`\\b${a}\\b`)) > 0) { applyClass(p, c.n); p.asc = a; add(a); }
  }
  if (!p.asc || !found.length) for (const [n, c] of Object.entries(CLASS_INFO)) {
    if (hits(t, c.re) > 0) { applyClass(p, n); add(c.de); break; }
  }

  // Waffen
  const weps = [
    ['Dagger', 'dolch|dolche|dagger'], ['Claw', 'klaue|klauen|claw'], ['Quarterstaff', 'kampfst[aä]b|quarterstaff'],
    ['Bow', '\\bbogen|\\bbow\\b'], ['Crossbow', 'armbrust|crossbow'], ['Spear', 'speer|spear'], ['Wand', 'zauberst[aä]b|\\bwand\\b'],
    ['Flail', 'flegel|flail'], ['Talisman', 'talisman'], ['Staff', '(?<!kampf)(?<!zauber)\\bst[aä]b\\b|\\bstaff\\b'],
    ['Two Hand Mace', 'zweihandkolben|two.?hand(ed)? mace'], ['One Hand Mace', '(?<!zweihand)(streit)?kolben|(?<!hand |handed )\\bmace'],
    ['Two Hand Sword', 'zweihandschwert|two.?hand(ed)? sword'], ['One Hand Sword', '(?<!zweihand)schwert|(?<!hand |handed )\\bsword'],
    ['Two Hand Axe', 'zweihandaxt|two.?hand(ed)? axe'], ['One Hand Axe', '(?<!zweihand)\\b(einhand)?(axt|äxte)|(?<!hand |handed )\\baxe'],
  ].filter(([, r]) => hits(t, rx(r)) > 0).map(([w]) => w);
  if (weps.length) {
    p.weapons = weps; p.weaponsSet = true; weps.forEach((w) => add(WEAPON_DE[w]));
    p.hit = weps.some((w) => ['Wand', 'Staff', 'Sceptre'].includes(w)) ? 'spell' : 'attack';
  }

  // Schadensarten
  const kinds = { fire: 'feuer|fire|brenn|burn|ignite|entzünd', cold: 'kälte|kaelte|\\bcold|\\beis|\\bice\\b|frost|einfrier|freez', lightning: 'blitz|lightning|schock|shock|elektr', chaos: 'chaos|gift|poison|toxi', physical: 'physisch|physical|\\bphys\\b|blut(?!magier)|bleed' };
  const pos = [], neg = [];
  for (const [k, r] of Object.entries(kinds)) { const h = hits(t, rx(r)); if (h > 0) pos.push(k); if (h < 0) neg.push(k); }
  if (hits(t, /\belementar|\belemental/i) > 0) pos.push('fire', 'cold', 'lightning');
  if (pos.length) {
    for (const k of Object.keys(p.dmg)) p.dmg[k] = pos.includes(k) ? 1 : 0;
    p.dmgSet = true; [...new Set(pos)].forEach((k) => add(DMG_DE[k]));
  }
  neg.forEach((k) => { p.dmg[k] = 0; });
  const ails = { poison: 'gift|poison|toxi', bleed: 'blutung|bluten|bleed', ignite: 'entzünd|ignite|brenn|burn', shock: 'schock|shock', freeze: 'einfrier|freez|frost' };
  for (const [k, r] of Object.entries(ails)) if (hits(t, rx(r)) > 0) p.ail[k] = 1;
  if (p.dmgSet) {
    for (const [a, d] of [['shock', 'lightning'], ['freeze', 'cold'], ['ignite', 'fire'], ['bleed', 'physical']]) if (!p.dmg[d] && p.ail[a] < 1) p.ail[a] = 0;
    p.ail.shock = Math.max(p.ail.shock, p.dmg.lightning * 0.6);
    p.ail.freeze = Math.max(p.ail.freeze, p.dmg.cold * 0.6);
    p.ail.ignite = Math.max(p.ail.ignite, p.dmg.fire * 0.5);
    p.ail.poison = Math.max(p.ail.poison, p.dmg.chaos * 0.4);
  }

  // Spielstil
  const st = [
    ['minion', `minion|kreatur|beschwör|summon|skelett|diener|begleiter|companion`, 'Kreaturen'], ['totem', 'totem', 'Totems'], ['trap', '\\bfalle|\\btrap', 'Fallen'],
    ['projectile', `projektil|projectile|fernkampf|\\brange[d]?\\b|pfeil|arrow|geschoss|messer werf|wurfmesser`, 'Projektile'],
    ['melee', `nahkampf|melee|\\bstrike`, 'Nahkampf'], ['slam', `slam|\\bhieb|erdbeben|earthquake`, 'Slams'],
    ['warcry', 'kriegsschrei|warcry', 'Kriegsschreie'], ['shapeshift', `gestaltwandel|shapeshift|\\bbär|\\bbear|\\bwolf|wyvern|lindwurm`, 'Gestaltwandel'], ['curse', `\\bfl[uü]ch(?!t)|\\bcurse`, 'Flüche'],
  ];
  const got = st.filter(([, r]) => hits(t, rx(r)) > 0);
  if (got.some(([k]) => k === 'projectile') !== got.some(([k]) => k === 'melee')) { p.style.melee = 0; p.style.projectile = 0; }
  for (const [k, , l] of got) { p.style[k] = 1; p.styleSet = true; add(l); }
  for (const [k, r] of st) if (hits(t, rx(r)) < 0) p.style[k] = 0;
  if (hits(t, rx(`zauber(?!st|in\\b)${W}|\\bspell|caster|\\bcast`)) > 0) { p.hit = 'spell'; p.styleSet = true; add('Zauber'); }
  if (hits(t, rx('\\bangriff|\\battack')) > 0) p.hit = 'attack';

  // Fläche / Tempo / Mobilität
  if (hits(t, rx(`\\baoes?\\b|flächen|bildschirmweit|screen.?weit|screen.?wide|ganze[nr]? (bild)?(schirm|screen)|area|wirkungsbereich|explosion|explodier|clear`)) > 0) { p.aoe = 1; add('viel Fläche (AoE)'); }
  if (hits(t, rx(`single.?target|einzelziel|bossing|boss.?kill`)) > 0) { p.aoe = Math.min(p.aoe, 0.25); add('Einzelziel/Bosse'); }
  if (hits(t, rx(`schnell|\\bfast|\\bflott|speed|\\brasant|zack`)) > 0) { p.speed = 1; p.mobility = Math.max(p.mobility, 0.7); add('schnell'); }
  if (hits(t, rx(`impact|einschl[aä]g|wucht|one.?shot|big hit|dicke hits`)) > 0) { p.style.melee = Math.max(p.style.melee, 0.6); p.crit = Math.max(p.crit, 0.8); add('harte Einschläge'); }
  if (hits(t, rx(`teleport|\\bblink|\\bport(en|s)?\\b|\\bdash|\\bsprung|springen|mobil|beweglich`)) > 0) { p.mobility = 1; p.teleport = true; add('Teleport/Mobilität'); }
  const cr = hits(t, rx(`\\bcrit|\\bkrit`));
  if (cr) { p.crit = cr > 0 ? 1 : 0; add(cr > 0 ? 'Kritisch' : 'ohne Krit'); }

  // Überleben
  const tank = hits(t, rx(`\\btank|unsterblich|unkillable|viel (leben|life|aushalt)|robust|defensiv|\\bsicher|zäh|überleben|\\bhc\\b|hardcore`));
  const glass = hits(t, rx(`glass.?(c|k)ann?on|glas.?kanone|glaskanone|max(imaler)? (damage|schaden|dps)|nur schaden|full damage|voll auf schaden`));
  if (tank > 0 && glass <= 0) { p.tank = 0.95; p.tankSet = true; add('tanky'); }
  if (glass > 0 || tank < 0) { p.tank = 0.08; p.tankSet = true; add('Glass Cannon'); }
  if (hits(t, rx(`ausgewogen|balanced|mittel(ding|weg)|beides|allround`)) > 0 || (tank > 0 && glass > 0)) { p.tank = 0.45; p.tankSet = true; add('ausgewogen'); }

  // Verteidigungsart
  const dd = [['es', 'energieschild|energy shield|\\bes\\b|\\bci\\b', 'Energieschild'], ['evasion', 'ausweich|evasion|\\beva\\b', 'Ausweichen'], ['armour', 'rüstung|armou?r', 'Rüstung'], ['block', 'block', 'Block']].filter(([, r]) => hits(t, rx(r)) > 0);
  if (dd.length) {
    p.defSet = true;
    for (const k of ['es', 'evasion', 'armour']) p.def[k] = dd.some(([x]) => x === k) ? 1 : p.def[k] * 0.3;
    for (const [k, , l] of dd) { p.def[k] = 1; add(l); }
  }
  const lv = t.match(/\b(?:level|lvl|stufe)\s*(\d{1,3})\b/i);
  if (lv && +lv[1] <= 100) { p.level = +lv[1]; add(`Stufe ${lv[1]}`); }
  if (p.cls && !p.styleSet && !p.mainSkill) {
    // Waffe bestimmt grob Nah-/Fernkampf
    const ranged = p.weapons.length && p.weapons.every((w) => ['Bow', 'Crossbow', 'Wand', 'Staff'].includes(w));
    p.style.melee = ranged ? 0 : 0.8; p.style.projectile = ranged ? 0.9 : 0.4;
  }
  return found;
}

const QUESTIONS = [
  { id: 'cls', need: (p) => !p.cls, q: 'Mit welcher Klasse möchtest du spielen?', o: Object.entries(CLASS_INFO).map(([, c]) => [c.de, c.de]) },
  { id: 'style', need: (p) => !p.styleSet, q: 'Wie willst du Schaden machen?', o: (p) => [['Nahkampf', 'Nahkampf'], ['Projektile', 'Projektile'], ['Zauber', 'Zauber'], ['Kreaturen', 'Kreaturen beschwören'], ...(p.cls === 'Shadow' ? [['Fallen', 'Fallen']] : []), ['Egal', 'egal']] },
  { id: 'dmg', need: (p) => !p.dmgSet, q: 'Welche Schadensart gefällt dir?', o: [['Physisch', 'physisch'], ['Feuer', 'Feuer'], ['Kälte', 'Kälte'], ['Blitz', 'Blitz'], ['Chaos / Gift', 'Chaos und Gift'], ['Egal', 'egal']] },
  { id: 'tank', need: (p) => !p.tankSet, q: 'Eher viel aushalten oder maximaler Schaden?', o: [['Tanky', 'tanky'], ['Ausgewogen', 'ausgewogen'], ['Glass Cannon', 'Glass Cannon']] },
];

function nextQuestion(p) {
  const q = QUESTIONS.find((x) => x.need(p) && !(p.asked || []).includes(x.id));
  return q ? { id: q.id, text: q.q, options: (typeof q.o === 'function' ? q.o(p) : q.o).map(([label, value]) => ({ label, value })) } : null;
}

/** Ein Chat-Schritt: Text rein, neues Profil + Antwort raus. */
function chat(profile, text) {
  const p = { ...blank(), ...structuredClone(profile || {}) };
  const open = nextQuestion(p);
  const found = applyText(p, text);
  p.text = [p.text, text].filter(Boolean).join(' · ').slice(-600);
  const skip = /\b(egal|überspring|weiter|weiß nicht|weiss nicht|keine ahnung|skip|any)\b/i.test(text);
  if (open && skip && open.id !== 'cls') p.asked = [...p.asked, open.id];
  const q = nextQuestion(p);
  p.done = !q;
  let msg;
  if (found.length) msg = `Verstanden: ${[...new Set(found)].join(', ')}.`;
  else if (skip && open?.id !== 'cls') msg = 'Alles klar, das lasse ich offen.';
  else msg = 'Dazu habe ich nichts erkannt. Nenne zum Beispiel Klasse, Waffe, Schadensart, „viel Fläche“, „schnell“ oder „tanky“.';
  if (!q) msg += ` Dein Build steht: ${summary(p)}. Du kannst jederzeit weiterschreiben, um ihn zu ändern.`;
  return { profile: p, message: msg, question: q };
}

function summary(p) {
  const s = [];
  if (p.cls) s.push(CLASS_INFO[p.cls].de + (p.asc ? ` (${p.asc})` : ''));
  if (p.dmgSet) s.push(Object.entries(p.dmg).filter(([, v]) => v > 0.5).map(([k]) => DMG_DE[k]).join('/'));
  if (p.aoe > 0.8) s.push('viel Fläche');
  if (p.speed > 0.8) s.push('schnell');
  if (p.teleport) s.push('Teleport');
  s.push(p.tank > 0.75 ? 'tanky' : p.tank < 0.25 ? 'Glass Cannon' : 'ausgewogen');
  return s.filter(Boolean).join(', ');
}

/** Passende Fertigkeiten, getrennt nach Haupt-, Mobilitäts- und Dauerfertigkeiten. */
function suggestSkills(p) {
  if (!p.cls) return { main: [], move: [], buff: [] };
  const c = tree.classes.find((x) => x.n === p.cls);
  const attr = { str: c.str, dex: c.dex, int: c.int };
  const top = Math.max(...Object.values(attr));
  const usable = (s) => {
    if (!s.w || /Any/.test(s.w)) return s.w && p.hit === 'spell' ? 0.3 : 0.8;
    return p.weapons.some((w) => s.w.split(/,\s*/).some((x) => x === w || (x.includes(w) && !/Hand/.test(w)))) ? 1.3 : 0;
  };
  const out = [];
  for (const s of skills) {
    const has = (x) => s.tags.includes(x);
    let v = usable(s);
    if (!v || !s.tier) continue; // Stufe 0: nur über Gegenstände/Aszendenz erhältlich
    // Attributsanforderung passend zur Startklasse
    for (const a of ['str', 'dex', 'int']) if (s[a] >= 50) v *= attr[a] >= top ? 1.1 : attr[a] > 7 ? 1 : 0.35;
    const types = Object.keys(p.dmg).filter(has);
    if (types.length) v *= Math.max(0.15, ...types.map((x) => p.dmg[x])) * (p.dmgSet ? 1.4 : 1);
    if (has('attack') && p.hit === 'spell') v *= 0.25;
    if (has('spell') && !has('attack') && p.hit === 'attack') v *= 0.35;
    if (has('minion') || has('companion')) v *= p.style.minion * 1.8 || 0.02;
    else if (p.style.minion === 1 && !has('persistent')) v *= 0.6;
    if (has('totem')) v *= p.style.totem || 0.1;
    if (has('trap')) v *= Math.max(p.style.trap, 0.35);
    if (has('shapeshift')) v *= p.style.shapeshift || 0.1;
    if (has('melee')) v *= 0.35 + p.style.melee * 0.75;
    if (has('projectile')) v *= 0.35 + p.style.projectile * 0.75;
    v *= has('area') ? 0.7 + p.aoe * 0.7 : 1.15 - p.aoe * 0.55;
    if (has('slam') && p.speed > 0.8) v *= 0.7;
    const tp = /teleport|\bblink\b|\bdash/i.test(s.d);
    const move = has('travel') || tp;
    if (tp && p.teleport) v *= 1.5;
    out.push({ n: s.n, de: s.de, d: s.d, w: s.w, tier: s.tier, tags: s.tags, score: v, move, tp,
      buff: (has('persistent') || s.t === 'Buff') && !(has('minion') && p.style.minion), support: has('curse') || has('mark') || has('warcry') || s.t === 'Blocking' || has('meta') });
  }
  out.sort((a, b) => b.score - a.score);
  const main = out.filter((s) => !s.buff && !s.support && !s.tags.includes('travel')).slice(0, 5);
  return {
    main,
    move: out.filter((s) => s.move && !s.support && !main.includes(s)).slice(0, 3),
    buff: out.filter((s) => s.buff && !s.move).slice(0, 3),
  };
}

/** Hauptfertigkeit festlegen: schärft Waffe, Schadensart und Stil. */
function setMainSkill(profile, name) {
  const p = structuredClone(profile);
  const s = skills.find((x) => x.n === name);
  if (!s) return p;
  p.mainSkill = name;
  const has = (x) => s.tags.includes(x);
  const w = s.w.split(/,\s*/).filter((x) => WEAPON_DE[x]);
  if (w.length) p.weapons = w;
  p.hit = has('spell') && !has('attack') ? 'spell' : has('attack') ? 'attack' : p.hit;
  p.style.melee = has('melee') ? 1 : 0;
  p.style.projectile = has('projectile') ? 1 : 0;
  for (const k of ['totem', 'trap', 'slam', 'shapeshift', 'minion']) if (has(k)) p.style[k] = 1;
  p.styleSet = true;
  const types = Object.keys(p.dmg).filter(has);
  if (types.length && !p.dmgSet) { for (const k of Object.keys(p.dmg)) p.dmg[k] = types.includes(k) ? 1 : 0; p.dmgSet = true; } else types.forEach((k) => { p.dmg[k] = Math.max(p.dmg[k], 0.8); });
  if (has('area')) p.aoe = Math.max(p.aoe, 0.6);
  return p;
}

/** Aszendenzen nach passenden Knoten sortiert. */
function rankAscendancies(p) {
  const c = tree.classes.find((x) => x.n === p.cls);
  if (!c) return [];
  return c.asc.map((a) => {
    const ns = Object.values(tree.nodes).filter((n) => n.a === a && n.t === 'notable');
    const sc = ns.map((n) => n.s.reduce((x, l) => x + Math.min(3, Math.max(0, scoreTreeStat(l, p))), 0)).sort((x, y) => y - x);
    return { n: a, score: sc.slice(0, 4).reduce((x, y) => x + y, 0), nodes: ns.length };
  }).sort((a, b) => b.score - a.score);
}

module.exports = { blank, chat, summary, nextQuestion, suggestSkills, setMainSkill, rankAscendancies, CLASS_INFO, WEAPON_DE, DMG_DE };
