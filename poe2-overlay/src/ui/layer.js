'use strict';
const timers = {};
function showFor(id, ms) {
  $(id).hidden = false; clearTimeout(timers[id]);
  timers[id] = setTimeout(() => { $(id).hidden = true; }, ms);
}
api.on('scan', (d) => {
  $('marks').replaceChildren(); clearTimeout(timers.marks);
  if (d.state === 'start') return; // erst nach der Aufnahme etwas anzeigen
  if (d.state === 'error') { $('toast').replaceChildren(h('b', null, 'Scan fehlgeschlagen'), d.text); showFor('toast', 4000); return; }
  const list = d.showJunk ? d.hits : d.hits.filter((x) => x.level !== 'junk');
  $('marks').append(...list.map((m) => {
    const cls = [`l-${m.level}`, m.level, m.box.x + m.box.w > innerWidth - 340 && 'right'].filter(Boolean).join('.');
    return h(`div.mark.${cls}`, { style: `left:${m.box.x - 3}px;top:${m.box.y - 3}px;width:${m.box.w + 6}px;height:${m.box.h + 6}px` },
      h('span', null, m.level === 'junk' ? 'Irrelevant' : [LEVEL[m.level], m.why].filter(Boolean).join(': ')));
  }));
  if (!d.hits.length) { $('toast').replaceChildren(h('b', null, 'Keine Beschriftungen erkannt'), 'Sind die Itemnamen am Boden eingeblendet?'); showFor('toast', 2500); }
  timers.marks = setTimeout(() => $('marks').replaceChildren(), 6000);
});
api.on('item', (v) => {
  const c = $('card');
  c.replaceChildren(itemCard(v)); showFor('card', 9000);
  // Neben den Mauszeiger, aber immer ganz im Bild und möglichst auf der freien Seite
  const w = c.offsetWidth, hh = c.offsetHeight;
  c.style.left = `${v.x > innerWidth / 2 ? 24 : innerWidth - w - 24}px`;
  c.style.top = `${Math.max(16, Math.min(innerHeight - hh - 16, v.y - hh / 2))}px`;
});
api.on('next', (d) => {
  $('next').replaceChildren(h('b', null, d.list.length ? 'Nächste Punkte' : 'Noch kein Build gewählt'), d.target && h('p.small.mute', null, `Ziel: ${d.target}`),
    h('ol.steps', null, d.list.map((n) => h('li', null, h('div', null, n.t === 'attr' ? 'Attribut (Wegknoten)' : n.n, h('small', null, n.s.slice(0, 2).join(' · ')))))));
  showFor('next', 12000);
});
api.on('toast', (d) => { $('toast').replaceChildren(h('b', null, d.title), d.text || ''); showFor('toast', 4500); });
