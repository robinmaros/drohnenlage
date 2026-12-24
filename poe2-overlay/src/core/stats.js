'use strict';
/**
 * Versteht Stat-Zeilen ("12% increased Area of Effect") und bewertet, wie gut sie zu
 * einem Build-Profil passen. Wird für Skilltree-Knoten und Ausrüstung gemeinsam benutzt.
 */

// ---------- Deutsch -> Englisch (Formulierungen des deutschen Clients) ----------
const EL = { Feuer: 'Fire', Kälte: 'Cold', Blitz: 'Lightning', Chaos: 'Chaos', physisch: 'Physical' };
const el = (s) => EL[s] || EL[s[0].toUpperCase() + s.slice(1)] || (/^physisch/i.test(s) ? 'Physical' : s);
const N = '([+-]?[\\d.,]+)';
const DE = [
  [`${N}% zu (Feuer|Kälte|Blitz|Chaos)widerstand`, (m) => `${m[1]}% to ${el(m[2])} Resistance`],
  [`${N}% zu maximalem (Feuer|Kälte|Blitz|Chaos)widerstand`, (m) => `${m[1]}% to Maximum ${el(m[2])} Resistance`],
  [`${N}% zu allen maximalen Elementarwiderständen`, (m) => `${m[1]}% to all Maximum Elemental Resistances`],
  [`${N}% zu allen Elementarwiderständen`, (m) => `${m[1]}% to all Elemental Resistances`],
  [`${N} zu maximalem Leben`, (m) => `${m[1]} to maximum Life`],
  [`${N} zu maximalem Mana`, (m) => `${m[1]} to maximum Mana`],
  [`${N} zu maximalem Energieschild`, (m) => `${m[1]} to maximum Energy Shield`],
  [`${N} zu maximalem Runenschutz`, (m) => `${m[1]} to maximum Runic Ward`],
  [`${N} zu Rüstung`, (m) => `${m[1]} to Armour`],
  [`${N} zu Ausweichwert`, (m) => `${m[1]} to Evasion Rating`],
  [`${N} zu Treffgenauigkeit`, (m) => `${m[1]} to Accuracy Rating`],
  [`${N} zu allen Attributen`, (m) => `${m[1]} to all Attributes`],
  [`${N} zu Stärke`, (m) => `${m[1]} to Strength`],
  [`${N} zu Geschick`, (m) => `${m[1]} to Dexterity`],
  [`${N} zu Intelligenz`, (m) => `${m[1]} to Intelligence`],
  [`${N} zu Wille`, (m) => `${m[1]} to Spirit`],
  [`${N} zur Betäubungsschwelle`, (m) => `${m[1]} to Stun Threshold`],
  [`${N} zur Stufe aller (Feuer|Kälte|Blitz|Chaos)zauber-?Fertigkeiten`, (m) => `${m[1]} to Level of all ${el(m[2])} Spell Skills`],
  [`${N} zur Stufe aller physischen ?Zauber-?Fertigkeiten`, (m) => `${m[1]} to Level of all Physical Spell Skills`],
  [`${N} zur Stufe aller Zauberfertigkeiten`, (m) => `${m[1]} to Level of all Spell Skills`],
  [`${N} zur Stufe aller Kreaturen-?Fertigkeiten`, (m) => `${m[1]} to Level of all Minion Skills`],
  [`${N} zur Stufe aller Nahkampf-?Fertigkeiten`, (m) => `${m[1]} to Level of all Melee Skills`],
  [`${N} zur Stufe aller Projektil-?Fertigkeiten`, (m) => `${m[1]} to Level of all Projectile Skills`],
  [`${N} zur Stufe aller Fallen-?Fertigkeiten`, (m) => `${m[1]} to Level of all Trap Skills`],
  [`${N}% zu Bonus für kritische Treffer`, (m) => `${m[1]}% to Critical Damage Bonus`],
  [`${N}% zu kritischer Trefferchance`, (m) => `${m[1]}% to Critical Hit Chance`],
  [`${N}% erhöhte Bewegungsgeschwindigkeit`, (m) => `${m[1]}% increased Movement Speed`],
  [`${N}% erhöhte Angriffsgeschwindigkeit`, (m) => `${m[1]}% increased Attack Speed`],
  [`${N}% erhöhte Zaubergeschwindigkeit`, (m) => `${m[1]}% increased Cast Speed`],
  [`${N}% erhöhte Projektilgeschwindigkeit`, (m) => `${m[1]}% increased Projectile Speed`],
  [`${N}% erhöhte kritische Trefferchance mit Angriffen`, (m) => `${m[1]}% increased Critical Hit Chance for Attacks`],
  [`${N}% erhöhte kritische Trefferchance von Zaubern`, (m) => `${m[1]}% increased Critical Hit Chance for Spells`],
  [`${N}% erhöhte kritische Trefferchance`, (m) => `${m[1]}% increased Critical Hit Chance`],
  [`${N}% erhöhter Bonus für kritische Treffer für Angriffsschaden`, (m) => `${m[1]}% increased Critical Damage Bonus for Attack Damage`],
  [`${N}% erhöhter Bonus für kritische Zaubertreffer`, (m) => `${m[1]}% increased Critical Spell Damage Bonus`],
  [`${N}% erhöhter Bonus für kritische Treffer`, (m) => `${m[1]}% increased Critical Damage Bonus`],
  [`${N}% erhöhte Seltenheit gefundener Gegenstände`, (m) => `${m[1]}% increased Rarity of Items found`],
  [`${N}% erhöhte Manaregenerations-?Rate`, (m) => `${m[1]}% increased Mana Regeneration Rate`],
  [`${N}% erhöhte Chance auf Schocken`, (m) => `${m[1]}% increased chance to Shock`],
  [`${N}% erhöhter Einfrierungsaufbau`, (m) => `${m[1]}% increased Freeze Buildup`],
  [`${N}% erhöhte Magnitude von Entflammbarkeit`, (m) => `${m[1]}% increased Flammability Magnitude`],
  [`${N}% erhöhte Blockchance`, (m) => `${m[1]}% increased Block chance`],
  [`${N}% erhöhte Betäubungsschwelle`, (m) => `${m[1]}% increased Stun Threshold`],
  [`${N}% erhöhte Energieschild-?Wiederaufladungsrate`, (m) => `${m[1]}% increased Energy Shield Recharge Rate`],
  [`${N}% erhöhtes maximales Leben`, (m) => `${m[1]}% increased maximum Life`],
  [`${N}% erhöhtes maximales Mana`, (m) => `${m[1]}% increased maximum Mana`],
  [`${N}% erhöhter maximaler Energieschild`, (m) => `${m[1]}% increased maximum Energy Shield`],
  [`${N}% erhöhter Energieschild`, (m) => `${m[1]}% increased Energy Shield`],
  [`${N}% erhöhter Ausweichwert`, (m) => `${m[1]}% increased Evasion Rating`],
  [`${N}% erhöhte Rüstung und Ausweichen`, (m) => `${m[1]}% increased Armour and Evasion`],
  [`${N}% erhöhte Rüstung und Energieschild`, (m) => `${m[1]}% increased Armour and Energy Shield`],
  [`${N}% erhöhte[rs]? Ausweichen und Energieschild`, (m) => `${m[1]}% increased Evasion and Energy Shield`],
  [`${N}% erhöhte Rüstung`, (m) => `${m[1]}% increased Armour`],
  [`${N}% erhöhter Wille`, (m) => `${m[1]}% increased Spirit`],
  [`${N}% erhöhter Zauberschaden`, (m) => `${m[1]}% increased Spell Damage`],
  [`${N}% erhöhter Elementarschaden mit Angriffsfertigkeiten`, (m) => `${m[1]}% increased Elemental Damage with Attacks`],
  [`${N}% erhöhter (Feuer|Kälte|Blitz|Chaos)schaden`, (m) => `${m[1]}% increased ${el(m[2])} Damage`],
  [`${N}% erhöhter physischer Schaden`, (m) => `${m[1]}% increased Physical Damage`],
  [`${N}% erhöhter Schaden mit Bogen-?Fertigkeiten`, (m) => `${m[1]}% increased Damage with Bow Skills`],
  [`${N}% vergrößerter Wirkungsbereich`, (m) => `${m[1]}% increased Area of Effect`],
  [`${N}% des physischen ?(?:Angriffss|S)chadens werden als (Leben|Mana) geraubt`, (m) => `Leeches ${m[1]}% of Physical Damage as ${m[2] === 'Leben' ? 'Life' : 'Mana'}`],
  [`Raubt ?${N}% des physischen ?Angriffsschadens als (Leben|Mana)`, (m) => `Leech ${m[1]}% of Physical Attack Damage as ${m[2] === 'Leben' ? 'Life' : 'Mana'}`],
  [`${N}% des erlittenen Schadens werden als (Leben|Mana) wiedergewonnen`, (m) => `${m[1]}% of Damage taken Recouped as ${m[2] === 'Leben' ? 'Life' : 'Mana'}`],
  [`Regeneriert ${N} Leben pro Sekunde`, (m) => `${m[1]} Life Regeneration per second`],
  [`Erhaltet ${N} (Leben|Mana) pro getötetem Gegner`, (m) => `Gain ${m[1]} ${m[2] === 'Leben' ? 'Life' : 'Mana'} per enemy killed`],
  [`Gewährt ${N} Leben pro getroffenem Gegner`, (m) => `Grants ${m[1]} Life per Enemy Hit`],
  [`Erhaltet Abwendungswert in Höhe von ${N}% des Ausweichwerts`, (m) => `Gain Deflection Rating equal to ${m[1]}% of Evasion Rating`],
  [`Fügt Angriffen ?${N} bis ${N} ?(Feuer|Kälte|Blitz|Chaos)schaden hinzu`, (m) => `Adds ${m[1]} to ${m[2]} ${el(m[3])} damage to Attacks`],
  [`Fügt Angriffen ?${N} bis ${N} ?physischen Schaden hinzu`, (m) => `Adds ${m[1]} to ${m[2]} Physical Damage to Attacks`],
  [`Fügt ${N} bis ${N} ?(Feuer|Kälte|Blitz|Chaos)schaden hinzu`, (m) => `Adds ${m[1]} to ${m[2]} ${el(m[3])} Damage`],
  [`Fügt ${N} bis ${N} ?physischen Schaden hinzu`, (m) => `Adds ${m[1]} to ${m[2]} Physical Damage`],
  [`Verursacht ?${N}% des Schadens als extra ?(Feuer|Kälte|Blitz|Chaos)schaden`, (m) => `Gain ${m[1]}% of Damage as Extra ${el(m[2])} Damage`],
  [`Kreaturen verursachen ${N}% erhöhten Schaden`, (m) => `Minions deal ${m[1]}% increased Damage`],
  [`Kreaturen haben ${N}% erhöhtes maximales Leben`, (m) => `Minions have ${m[1]}% increased maximum Life`],
  [`${N}% verringerte Attributanforderungen`, (m) => `${m[1]}% reduced Attribute Requirements`],
].map(([r, f]) => [new RegExp(`^${r}$`, 'i'), f]);

function toEnglish(line) {
  for (const [re, f] of DE) {
    const m = line.match(re);
    if (m) return f(m);
  }
  return line;
}

const template = (line) => line.replace(/[+-]?\d+(?:[.,]\d+)?/g, '#').replace(/#\(#-#\)/g, '#').replace(/\(#[-–—]?#\)/g, '#').replace(/\+(?=#)/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Mittelwert aller Zahlen einer Zeile ("Adds 5 to 9" -> 7); Spannen "(5-9)" zählen mit dem Maximum. */
function valueOf(line) {
  const s = line.replace(/\((-?[\d.]+)[-–—](-?[\d.]+)\)/g, (_, a, b) => (Math.abs(+b) > Math.abs(+a) ? b : a));
  const nums = [...s.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => parseFloat(m[0].replace(',', '.')));
  if (!nums.length) return 1;
  if (/^adds # to #|# to # added/i.test(template(line)) && nums.length > 1) return (nums[0] + nums[1]) / 2;
  return nums[0];
}

// ---------- Voraussetzungen: was muss der Build nutzen, damit die Zeile etwas bringt? ----------
// Jede Regel liefert 0..1; die kleinste gewinnt.
const wpn = (p, ...w) => (p.weapons.length ? (p.weapons.some((x) => w.includes(x)) ? 1 : 0) : 0.3);
const dmg = (p, t) => p.dmg[t] || 0;
const TWO = ['Bow', 'Crossbow', 'Quarterstaff', 'Staff', 'Two Hand Mace', 'Two Hand Sword', 'Two Hand Axe', 'Talisman'];
const ONE = ['Dagger', 'Claw', 'Trap', 'Wand', 'Sceptre', 'Spear', 'Flail', 'One Hand Mace', 'One Hand Sword', 'One Hand Axe'];
const NEEDS = [
  [/\b(minions?|companions?|offerings?|command skills?|undead|spectres?|puppet master|reviv)/i, (p) => p.style.minion],
  [/\b(allies in your presence|presence area)/i, (p) => Math.max(0.15, p.style.minion)],
  [/\btotems?\b/i, (p) => p.style.totem],
  [/\bballista/i, (p) => p.style.totem * wpn(p, 'Bow', 'Crossbow')],
  [/\btraps?\b|throwing traps|detonat/i, (p) => p.style.trap],
  [/\bwarcr(y|ies)|glory|banner/i, (p) => p.style.warcry],
  [/\bgrenades?|bolt speed|crossbows?|\bbolts?\b/i, (p) => wpn(p, 'Crossbow')],
  [/\bbows?\b|\bquiver\b|\barrows?\b/i, (p) => wpn(p, 'Bow')],
  [/\bdaggers?\b/i, (p) => wpn(p, 'Dagger')],
  [/\bclaws?\b/i, (p) => wpn(p, 'Claw')],
  [/\bspears?\b/i, (p) => wpn(p, 'Spear')],
  [/\bquarterstaves|quarterstaff|tempest bell|\bcombo\b/i, (p) => wpn(p, 'Quarterstaff')],
  [/\bswords?\b/i, (p) => wpn(p, 'One Hand Sword', 'Two Hand Sword')],
  [/\baxes?\b/i, (p) => wpn(p, 'One Hand Axe', 'Two Hand Axe')],
  [/\bmaces?\b/i, (p) => wpn(p, 'One Hand Mace', 'Two Hand Mace')],
  [/\bflails?\b/i, (p) => wpn(p, 'Flail')],
  [/\bwands?\b/i, (p) => wpn(p, 'Wand')],
  [/\btwo.handed/i, (p) => wpn(p, ...TWO)],
  [/\bone.handed/i, (p) => wpn(p, ...ONE)],
  [/\bdual wield/i, (p) => (p.weapons.some((w) => ['Dagger', 'Claw', 'One Hand Sword', 'One Hand Axe', 'One Hand Mace'].includes(w)) ? 0.6 : 0)],
  [/\bunarmed|hollow palm/i, () => 0],
  [/\bshapeshift|bear form|wolf|wyvern|while shapeshifted/i, (p) => p.style.shapeshift],
  [/\bplants?\b|overgrow|\bcorpses?\b|\bjagged ground|fissures?|\bhazards?\b|ancestrally|buried blade|sand disk|\bremnants?\b|\barchon\b|\binvocat|\bmeta skills|triggered|channelling|\bsealed?\b|\bseals\b|\binfusions?\b|fragment skills|ready stance|readied|surrounded|in the past|combo|empowered|\bdecay\b|mage.?s legacy/i, () => 0.25],
  [/\bslam|aftershock/i, (p) => p.style.slam],
  [/\bambush|\bshades?\b|stealth|darkness/i, (p) => (p.cls === 'Shadow' ? 0.8 : 0)],
  [/\bimpales?\b|impaled/i, (p) => (dmg(p, 'physical') > 0.5 && p.hit === 'attack' ? 0.5 : 0)],
  [/\bcurses?\b/i, (p) => p.style.curse],
  [/\bmark(s|ed)?\b/i, () => 0.3],
  [/\bheralds?\b/i, () => 0.4],
  [/\brage\b/i, (p) => (p.style.melee && p.def.armour ? 0.6 : 0)],
  [/\bpoison|toxin|\bwither/i, (p) => p.ail.poison],
  [/\bbleed/i, (p) => p.ail.bleed],
  [/\bignit|flammab|burning/i, (p) => p.ail.ignite],
  [/\bshock/i, (p) => p.ail.shock],
  [/\bfreez|\bfrozen|\bchill/i, (p) => p.ail.freeze],
  [/\belectrocut/i, (p) => p.ail.shock * 0.5],
  [/\bfire\b/i, (p) => dmg(p, 'fire'), 'res'],
  [/\bcold\b/i, (p) => dmg(p, 'cold'), 'res'],
  [/\blightning\b/i, (p) => dmg(p, 'lightning'), 'res'],
  [/\bchaos\b/i, (p) => dmg(p, 'chaos'), 'res'],
  [/\bphysical\b/i, (p) => Math.max(dmg(p, 'physical'), p.hit === 'attack' ? 0.55 : 0), 'res'],
  [/\belemental\b/i, (p) => Math.max(dmg(p, 'fire'), dmg(p, 'cold'), dmg(p, 'lightning')), 'res'],
  [/\bspells?\b|cast speed|arcane surge/i, (p) => (p.hit === 'spell' ? 1 : p.hit ? 0 : 0.4)],
  [/\battacks?\b|accuracy/i, (p) => (p.hit === 'attack' ? 1 : p.hit ? 0 : 0.4), 'taken'],
  [/\bmelee\b/i, (p) => p.style.melee],
  [/\bprojectiles?\b|\bchain\b|\bfork\b|\bpierce/i, (p) => p.style.projectile],
  [/\bshields?\b/i, (p) => p.def.block, 'es'],
  [/thorns/i, (p) => (p.def.block || p.tank > 0.8 ? 0.4 : 0)],
  [/\bblock|parr(y|ied)/i, (p) => p.def.block],
  [/\bstun buildup|\bpin(ned)?\b|\bdaze|immobilis|knockback/i, (p) => (p.style.melee ? 0.35 : 0.15)],
  [/\bleech/i, (p) => (p.hit === 'attack' ? 0.7 : 0.2)],
];

/** Kategorie: [Name, Regex, Einheit (=1 Punkt im Skilltree), Rolle, Item-Gewicht, Profilfaktor] */
const off = (p) => 1.15 - p.tank * 0.6;
const def = (p) => 0.4 + p.tank * 0.9;
const CATS = [
  ['Widerstand', /\+?#% to (all )?(maximum )?(elemental|fire|cold|lightning|chaos).*resistance/i, 5, 0.85, (p) => 0.55 + p.tank * 0.5],
  ['Fertigkeitsstufe', /to level of all/i, 0.3, 1.0, off],
  ['Bewegungstempo', /increased movement speed/i, 2, 1.0, (p) => 0.5 + p.mobility * 0.8],
  ['Bewegungstempo', /reduced movement speed penalty/i, 5, 0.2, (p) => 0.3 + p.mobility * 0.7],
  ['Mehr Schaden', /as extra .*damage/i, 4, 0.9, off],
  ['Durchdringung', /penetrates?/i, 5, 0.8, off],
  ['Krit-Schaden', /critical (spell )?damage bonus|critical damage bonus/i, 10, 0.7, (p) => off(p) * p.crit],
  ['Krit-Chance', /critical (hit|strike) chance/i, 9, 0.75, (p) => off(p) * p.crit],
  ['Tempo', /increased (attack|cast|skill|attack and cast) speed/i, 3, 0.75, (p) => off(p) * (0.75 + p.speed * 0.6)],
  ['Wirkungsbereich', /area of effect|melee splash/i, 5, 0.6, (p) => 0.15 + p.aoe * 1.15],
  ['Projektile', /additional (projectile|arrow|bolt)|chance to (pierce|chain|fork)/i, 10, 0.8, (p) => off(p) * 0.9],
  ['Projektiltempo', /projectile speed/i, 10, 0.2, (p) => 0.2 + p.speed * 0.3],
  ['Leben', /maximum life(?! as)/i, 2, 1.0, (p) => def(p) * (0.35 + p.def.life * 0.65)],
  ['Energieschild', /energy shield/i, 12, 0.85, (p) => def(p) * p.def.es],
  ['Ausweichen', /evasion|deflection/i, 13, 0.7, (p) => def(p) * p.def.evasion],
  ['Rüstung', /armour(?!.*break)/i, 13, 0.7, (p) => def(p) * p.def.armour],
  ['Runenschutz', /runic ward/i, 13, 0.4, (p) => def(p) * 0.5],
  ['Block', /block chance|chance to block/i, 6, 0.6, (p) => def(p) * p.def.block],
  ['Schadensminderung', /less damage taken|physical damage reduction|damage is taken from mana|damage taken/i, 5, 0.5, def],
  ['Lebensraub', /leech/i, 10, 0.4, (p) => 0.4 + p.tank * 0.3],
  ['Regeneration', /life (regeneration|per second)|regenerate .*life|life regeneration/i, 10, 0.35, (p) => def(p) * 0.6],
  ['Leben zurück', /recouped|life per enemy|life on kill|life recovery/i, 8, 0.25, (p) => def(p) * 0.6],
  ['Wille', /spirit/i, 10, 0.55, () => 0.8],
  ['Beeinträchtigung', /(magnitude|chance to shock|freeze buildup|chance to inflict ailments|poison|bleed|ignite).*|magnitude of/i, 10, 0.45, (p) => off(p) * 0.8],
  ['Schaden', /damage/i, 10, 0.75, off],
  ['Genauigkeit', /accuracy/i, 10, 0.4, (p) => off(p) * 0.6],
  ['Abklingzeit', /cooldown recovery/i, 5, 0.35, (p) => 0.35 + p.mobility * 0.4],
  ['Attribute', /(strength|dexterity|intelligence|attribute)/i, 8, 0.3, () => 0.35],
  ['Mana', /mana/i, 12, 0.35, () => 0.4],
  ['Betäubungsschutz', /(stun|ailment|freeze) threshold/i, 15, 0.25, (p) => def(p) * 0.5],
  ['Dauer', /duration|slow/i, 12, 0.1, () => 0.25],
  ['Seltenheit', /rarity of items/i, 10, 0.2, () => 0.3],
  ['Fläschchen', /flask|charm/i, 15, 0.1, () => 0.2],
];

// "verringert" ist hier etwas Gutes
const GOOD_REDUCED = /reduced (movement speed penalty|slowing|effect of|magnitude of .* on you|mana cost|.*duration .*on you|critical damage bonus|attribute requirements|charm charges used|flask charges used|.*damage taken)|against you|less damage taken/i;
const COND = /\b(if|while|when|recently|during|against|per|for each|once)\b/i;

const OFFENCE = new Set(['Mehr Schaden', 'Durchdringung', 'Krit-Schaden', 'Krit-Chance', 'Tempo', 'Wirkungsbereich', 'Projektile', 'Projektiltempo', 'Beeinträchtigung', 'Schaden', 'Genauigkeit']);

/** Wie relevant ist die Zeile (0..~1.3) für das Profil? Vorzeichen negativ bei Nachteilen. */
function relevance(line, p) {
  const t = template(line);
  const cat = CATS.find((c) => c[1].test(t));
  if (!cat) return null;
  const isRes = cat[0] === 'Widerstand';
  let need = 1;
  for (const [re, f, tag] of NEEDS) {
    if (!re.test(t)) continue;
    if (tag === 'res' && !/penetrat/i.test(t) && (isRes || /taken|applies to|resistance/i.test(t))) continue;
    if (tag === 'taken' && !/accuracy|attack/i.test(t)) continue;
    if (tag === 'es' && !/\bshields?\b/i.test(t.replace(/energy shield/gi, ''))) continue;
    need = Math.min(need, f(p));
  }
  if (isRes && /chaos/i.test(t)) need = 0.7;
  if (isRes && /maximum/i.test(t)) need = 1.2;
  if (/minion|companion|allies/i.test(t) && p.style.minion === 0 && !/allies/i.test(t)) need = 0;
  let sign = 1;
  if (/\b(reduced|less|slower|lose|cannot|no longer)\b/i.test(t) && !GOOD_REDUCED.test(t)) sign = -1;
  // Wer Kreaturen kämpfen lässt, hat von eigenem Schaden wenig
  const minionLine = /minion|companion|offering|undead/i.test(t);
  if (p.style.minion === 1 && !minionLine && OFFENCE.has(cat[0])) need *= 0.25;
  const cond = (COND.test(t) ? 0.7 : 1) * (/sprinting/i.test(t) ? 0.4 : 1);
  return { cat: cat[0], unit: cat[2], item: cat[3], w: Math.max(0, cat[4](p)) * need * cond, sign };
}

/** Wie gut passen die Voraussetzungen einer Zeile (0..1), unabhängig vom Nutzen? */
function fit(line, p) {
  let need = 1;
  for (const [re, f, tag] of NEEDS) if (tag !== 'es' && re.test(line)) need = Math.min(need, f(p));
  return need;
}

const FLAT_UNIT = { Leben: 12, Energieschild: 18, Ausweichen: 45, 'Rüstung': 45, Mana: 25, 'Betäubungsschutz': 60, Genauigkeit: 60 };

/** Skilltree-Zeile: Kategorie und Punktwert. */
function treeStat(line, p) {
  const r = relevance(line, p);
  if (!r) return null;
  // "+20 to Armour" ist etwas anderes als "20% increased Armour"
  const flat = /^\+?#\s+to\b/i.test(template(line)) && FLAT_UNIT[r.cat];
  let v = Math.min(valueOf(line) / (flat || r.unit), 3.5);
  if (/from equipped|while on low|on low life|light radius/i.test(line)) v *= 0.5;
  return { cat: (/minion|companion|offering/i.test(line) ? 'K-' : '') + r.cat, v: r.sign * r.w * v };
}
const scoreTreeStat = (line, p) => treeStat(line, p)?.v || 0;

/** Gewicht einer Affix-Zeile auf Ausrüstung (0..~1.3), unabhängig vom Wurf. */
function itemWeight(line, p) {
  const r = relevance(line, p);
  if (!r || r.sign < 0) return 0;
  let w = r.item * r.w;
  // Schaden bleibt auf Waffen für jeden Build am wichtigsten
  if (/^adds # to #/i.test(template(line))) w *= 0.95;
  return w;
}

module.exports = { toEnglish, template, valueOf, relevance, fit, treeStat, scoreTreeStat, itemWeight };
