'use strict';
/** Baut Elemente ohne innerHTML: Spiel- und Preistexte können so nie als HTML wirken. */
function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return e;
}
const $ = (id) => document.getElementById(id);
const LEVEL = { value: 'Wertvoll', maybe: 'Evtl. wertvoll', good: 'Gut für dich', take: 'Mitnehmen', junk: 'Irrelevant' };

function itemCard(v, extra) {
  const mark = { good: '✓', ok: '•', none: '–' };
  return h('div.item', null,
    h('div.head', null,
      h('div', null, h('b', null, v.name), v.base && v.base !== v.name && h('div.mute.small', null, `${v.base}${v.slot ? ` · ${v.slot}` : ''}`), v.price && h('div', { style: 'color:var(--value)' }, `Preis: ${v.price.text}`)),
      h(`div.score.g-${v.grade}`, null, v.score != null && v.rarity !== 'unique' ? String(v.score) : '', h('small', null, v.verdict))),
    v.compare && h(`p.small.${v.compare.same ? 'mute' : v.compare.diff >= 6 ? 'g-good' : v.compare.diff <= -6 ? 'g-bad' : 'mute'}`, null, v.compare.text),
    v.market && h('p.small', { style: 'color:var(--maybe)' }, 'Mehrere hohe, gefragte Werte: Vor dem Wegwerfen auf der Handelsseite prüfen.'),
    v.dps && h('p.small.mute', null, `${v.dps.total} Schaden/s (physisch ${v.dps.phys}, elementar ${v.dps.ele}${v.dps.chaos ? `, Chaos ${v.dps.chaos}` : ''})`),
    v.lines.map((l) => h(`div.affix.${l.use}`, null, h('span', null, mark[l.use]), h('span', null, l.text), h('em', { title: 'Anteil am höchsten Wert, der auf deiner Stufe möglich ist' }, l.q != null && l.src === 'explicit' ? `${Math.min(100, l.q)} %` : ''))),
    v.uniqueNote && h('p.small.mute', null, v.uniqueNote),
    v.tips.length > 0 && h('ul.tips', null, v.tips.map((t) => h('li', null, t))),
    v.wanted?.length > 0 && v.rarity !== 'unique' && v.fit?.fit >= 0.5 && h('div.small', { style: 'margin-top:8px' }, h('b', null, 'Diese Affixe fehlen dir hier:'), v.wanted.map((w) => h('div.mute', null, `${w.text} (${w.kind})`))),
    extra);
}
