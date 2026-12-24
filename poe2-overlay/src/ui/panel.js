'use strict';
let S, tab = 'build', tv = null, loot = [], fullTree = false;
const talk = [{ t: 'Beschreibe, was du spielen willst. Zum Beispiel: „Shadow, bildschirmweite Flächenschäden, schnelle Einschläge, Teleports“.' }];

const act = (name, ...a) => api[name](...a).then((s) => { if (s?.profile) { S = s; render(); if (s.note) note(s.note); } return s; }).catch((e) => note(`Fehler: ${e.message}`));
let noteTimer;
function note(t) { $('note').textContent = t; $('note').hidden = false; clearTimeout(noteTimer); noteTimer = setTimeout(() => { $('note').hidden = true; }, 6000); }

function go(t) {
  if (t === tab) return;
  if (t === 'tree') api.size(true); else if (tab === 'tree') api.size(false);
  tab = t; render();
}

async function say(text) {
  if (!text.trim()) return;
  talk.push({ t: text, me: true });
  const r = await act('chat', text);
  talk.push({ t: r.reply + (r.question ? ` ${r.question.text}` : '') });
  render(); $('say')?.focus();
}

function rBuild() {
  const p = S.profile, q = S.question;
  const skill = (s) => h('li.skill', null,
    h('div.grow', null, h('b', null, s.de || s.n), s.de && s.de !== s.n && h('span.mute.small', null, ` ${s.n}`), h('small', null, s.d.length > 150 ? `${s.d.slice(0, 147)}…` : s.d)),
    h('button', { 'aria-pressed': String(p.mainSkill === s.n), onclick: () => act('main', s.n) }, p.mainSkill === s.n ? 'Gewählt' : 'Wählen'));
  const dial = (k, a, b) => h('label.dial', null, h('span', null, a), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: p[k], 'aria-label': `${a} bis ${b}`, onchange: (e) => act('tune', k, +e.target.value) }), h('span', null, b));
  return [
    !S.seen && h('div.item', { style: 'margin-bottom:14px' }, h('b', null, 'Was dieses Programm liest'),
      h('ul.tips', null, h('li', null, `Die Zwischenablage, einmal pro Strg+C. So prüft es Gegenstände.`), h('li', null, `Den Bildschirm, einmal pro Druck auf ${S.settings.scanKey}. So bewertet es Loot.`), h('li', null, 'Die Logdatei des Spiels: Stufe und gesetzte Passivpunkte.')),
      h('p.small.mute', { style: 'margin-top:8px' }, 'Alles bleibt auf deinem PC. Nur Preise werden von poe2scout.com geladen. Es sendet keine Eingaben an das Spiel. Stelle das Spiel auf „Randloses Fenster“.'),
      h('button.primary', { onclick: () => act('seen') }, 'Verstanden')),
    h('div.chat', { role: 'log' }, talk.slice(-6).map((m) => h(m.me ? 'div.msg.me' : 'div.msg', null, m.t))),
    q && h('div', null, talk.length < 2 && h('p', { style: 'margin-top:12px' }, q.text), h('div.chips', null, q.options.map((o) => h('button', { onclick: () => say(o.value) }, o.label)))),
    h('form.say', { onsubmit: (e) => { e.preventDefault(); const i = $('say'), v = i.value; i.value = ''; say(v); } },
      h('input', { id: 'say', type: 'text', maxLength: 500, placeholder: 'Wunsch-Build beschreiben oder ändern', 'aria-label': 'Wunsch-Build beschreiben' }), h('button.primary', null, 'Senden')),
    p.cls && [
      h('h2', null, 'Feinabstimmung'), dial('tank', 'Glass Cannon', 'Tanky'), dial('aoe', 'Einzelziel', 'Fläche'), dial('mobility', 'Ruhig', 'Mobil'), dial('crit', 'Ohne Krit', 'Krit'),
      h('h2', null, 'Aszendenz'), h('div.chips', null, S.asc.map((a, i) => h('button', { 'aria-pressed': String(p.asc === a.n), onclick: () => act('asc', a.n) }, a.n + (i === 0 ? ' (passt am besten)' : '')))),
      h('h2', null, 'Hauptfertigkeit'), h('ul.list', null, S.skills.main.map(skill)),
      S.skills.move.length > 0 && [h('h2', null, 'Fortbewegung und Teleport'), h('ul.list', null, S.skills.move.map(skill))],
      S.skills.buff.length > 0 && [h('h2', null, 'Dauerhafte Verstärkungen'), h('ul.list', null, S.skills.buff.map((s) => h('li', null, h('b', null, s.de || s.n), h('div.mute.small', null, s.d))))],
      h('p', { style: 'margin-top:16px' }, h('button', { onclick: () => { talk.length = 1; act('reset'); } }, 'Build neu beginnen')),
    ],
  ];
}

let treeData;
async function rTree(root) {
  if (!root.firstChild) {
    treeData ??= (await api.tree()).nodes;
    if (root.firstChild) return;
    const canvas = h('canvas');
    root.append(h('div.treebar', null, h('input.grow', { type: 'text', placeholder: 'Knoten oder Wert suchen, z. B. Poison', 'aria-label': 'Im Skilltree suchen', oninput: (e) => { const q = e.target.value.trim().toLowerCase(); tv.find = q.length > 1 ? (n) => n.n.toLowerCase().includes(q) || n.s.some((s) => s.toLowerCase().includes(q)) : null; tv.draw(); } }),
      h('button', { id: 'bNext', onclick: () => { fullTree = false; view(); } }, 'Nächste Punkte'), h('button', { id: 'bAll', onclick: () => { fullTree = true; view(); } }, 'Kompletter Plan')),
    h('div.treebody', null, canvas, h('aside', { id: 'steps' })));
    tv = new TreeView(canvas, (id) => act('node', id)); tv.load(treeData);
    tv.resize(); fillTree(); view();
    return;
  }
  fillTree();
}
function view() {
  const { order, start } = S.plan;
  $('bNext').setAttribute('aria-pressed', String(!fullTree)); $('bAll').setAttribute('aria-pressed', String(fullTree));
  if (start) { if (fullTree) tv.focus([start, ...order, ...S.allocated.filter((i) => !treeData[i]?.a)]); else tv.focus(order.slice(0, 6), 0.075); }
  fillTree();
}
function fillTree() {
  const { order, asc, keys, start, targets } = S.plan;
  tv.update({ allocated: S.allocated, order, asc, ascName: S.profile.asc, start });
  const li = (id) => { const n = treeData[id]; return h('li', null, h('div', null, h('button.link', { style: 'text-align:left', onclick: () => tv.focus([id], 0.12) }, n.t === 'attr' ? 'Attribut (Wegknoten)' : n.n), h('small', null, n.s.join(' · ')))); };
  $('steps').replaceChildren(...(start ? [
    h('div.legend', null, [['#e8be60', 'gesetzt'], ['#ffffff', 'nächste 5'], ['#5b9de6', 'geplant']].map(([c, t]) => h('span', null, h('i', { style: `background:${c}` }), t))),
    h('p.small.mute', null, `${S.allocated.length} gesetzt, ${order.length} geplant. ${S.status.log ? 'Neue Punkte erkennt das Programm über die Logdatei.' : 'Klicke Knoten an, wenn du sie gesetzt hast.'}`),
    h('div.row', { style: 'margin-bottom:10px' }, h('button', { onclick: () => act('fromLog') }, 'Aus Log einlesen'), h('button', { onclick: () => { $('pob').hidden = !$('pob').hidden; } }, 'PoB-Code'), S.allocated.length > 0 && h('button', { onclick: (e) => { if (e.target.dataset.ok) act('clearTree'); else { e.target.dataset.ok = 1; e.target.textContent = 'Wirklich leeren?'; } } }, 'Leeren')),
    h('form.row', { id: 'pob', hidden: true, onsubmit: (e) => { e.preventDefault(); act('pob', e.target.firstChild.value); } }, h('input.grow', { type: 'text', placeholder: 'Path-of-Building-Code einfügen', 'aria-label': 'Path-of-Building-Code' }), h('button.primary', null, 'Laden')),
    h('h2', null, fullTree ? 'Ziele der Reihe nach' : 'Nächste Punkte'),
    h('ol.steps', null, (fullTree ? targets.map((t) => t.id) : order.slice(0, 12)).map(li)),
    asc.length > 0 && [h('h2', null, `Aszendenz ${S.profile.asc}`), h('ol.steps', null, asc.map(li))],
    keys.length > 0 && [h('h2', null, 'Schlüsselfertigkeiten, die passen könnten'), h('p.small.mute', null, 'Sie haben starke Nachteile und sind deshalb nie automatisch im Plan.'), h('ul.list', null, keys.map((k) => h('li', null, h('button.link', { onclick: () => tv.focus([k.id], 0.1) }, k.n), h('div.small.mute', null, k.why))))],
  ].flat(9).filter(Boolean) : [h('p', null, 'Wähle zuerst im Reiter „Build“ eine Klasse.')]));
}

function rGear() {
  const G = S.gear, v = S.item, RES = [['fire', 'Feuer'], ['cold', 'Kälte'], ['lightning', 'Blitz'], ['chaos', 'Chaos']];
  const any = G.rows.some((r) => !r.empty);
  return [
    h('h2', null, v ? 'Zuletzt geprüft' : 'Gegenstand prüfen'),
    v ? itemCard(v, v.slots.length > 0 && !v.compare?.same && h('div.row', { style: 'margin-top:12px' }, v.slots.map((s) => h('button.primary', { onclick: () => act('equip', s) }, v.slots.length > 1 ? `Trage ich als ${s}` : 'Trage ich'))))
      : h('p.mute', null, 'Fahre im Spiel mit der Maus über einen Gegenstand und drücke Strg+C. Mit „Trage ich“ merkt sich das Programm deine Ausrüstung.'),
    !S.status.copy && h('p.small.warn', null, 'Strg+C wird nicht mitgehört.'),
    h('p', { style: 'margin-top:8px' }, h('button.link', { onclick: () => act('paste') }, 'Aus Zwischenablage prüfen')),
    any && [h('h2', null, 'Widerstände durch Ausrüstung'), h('div.res', null, RES.map(([k, l]) => h('div', null, h('b', null, `${Math.round(G.res[k])} %`), l))),
      h('p.small.mute', { style: 'margin-top:6px' }, `Im Endgame brauchst du bei Feuer, Kälte und Blitz zusammen mit dem Skilltree etwa ${G.target} %, um 75 % zu erreichen (das Spiel zieht nach der Kampagne 60 % ab).`)],
    h('h2', null, 'Deine Ausrüstung'),
    any && h('p', null, h('b', null, 'Zuerst verbessern: '), G.order.join(', ')),
    h('table', null, h('tbody', null, G.rows.filter((r) => !r.skip).map((r) => h('tr', null,
      h('td.mute', null, r.slot),
      h('td', null, r.empty ? h('span.mute', null, 'Noch nicht erfasst') : [h('button.link', { style: 'text-align:left;padding-left:0', onclick: () => act('open', r.slot) }, r.name), h('div.small.mute', null, r.tips[0] || '')]),
      h('td.num', null, !r.empty && h(`span.g-${r.grade}`, null, r.rarity === 'unique' ? 'Einzigartig' : `${r.verdict} ${r.score}`)),
      h('td.num', null, !r.empty && h('button.icon', { 'aria-label': `${r.slot} entfernen`, title: 'Entfernen', onclick: () => act('unequip', r.slot) }, '✕')))))),
  ];
}

function rLoot() {
  const st = S.status;
  return [
    h('p', null, `Drücke ${S.settings.scanKey}, wenn etwas gedroppt ist. Das Programm markiert alle Namen am Boden.`),
    h('div.legend', null, Object.entries(LEVEL).map(([k, t]) => h('span', null, h('i', { style: `background:var(--${k})` }), t))),
    h('p.small.mute', null, st.prices ? `Preise: ${st.league}, Stand ${new Date(st.prices).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr, von poe2scout.com.` : 'Noch keine Preise geladen.', ' ', h('button.link', { onclick: () => act('prices') }, 'Aktualisieren')),
    st.priceError && h('p.small.warn', null, `Preise konnten nicht geladen werden (${st.priceError}). Wertangaben sind ${st.prices ? 'eventuell veraltet' : 'nicht möglich'}.`),
    h('h2', null, 'Letzter Scan'),
    loot.length ? h('ul.list', null, loot.map((l) => h('li.row', null, h('span.grow', null, l.name, h('div.small.mute', null, l.why)), h('b', { style: `color:var(--${l.level})` }, LEVEL[l.level])))) : h('p.mute', null, 'Noch nichts gescannt.'),
  ];
}

function rOpts() {
  const s = S.settings, st = S.status, set = (k, v) => act('settings', { [k]: v });
  const f = (l, d, c) => h('label.field', null, h('span', null, l, d && h('small', null, d)), c);
  const box = (k) => h('input', { type: 'checkbox', checked: s[k], onchange: (e) => set(k, e.target.checked) });
  const KEYS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11'];
  const key = (k) => h('select', { onchange: (e) => set(k, e.target.value) }, KEYS.map((x) => h('option', { selected: s[k] === x }, x)));
  return [
    h('h2', null, 'Charakter'),
    f('Stufe', S.char ? `Wird für ${S.char} aus dem Log übernommen` : 'Wird automatisch übernommen, sobald du aufsteigst', h('input', { type: 'number', min: 0, max: 100, value: S.profile.level || '', placeholder: '–', onchange: (e) => act('level', +e.target.value) })),
    f('Passivpunkte im kompletten Plan', '99 Stufen plus Punkte aus Quests', h('input', { type: 'number', min: 1, max: 130, value: s.points, onchange: (e) => set('points', +e.target.value) })),
    h('h2', null, 'Tasten'),
    f('Loot scannen', null, key('scanKey')), f('Fenster ein/aus', null, key('panelKey')), f('Nächste Punkte einblenden', null, key('treeKey')),
    st.keyErrors.length > 0 && h('p.small.warn', null, `Nicht verfügbar, weil von einem anderen Programm belegt: ${st.keyErrors.join(', ')}`),
    f('Auch mit Alt scannen', 'Jeder Druck auf Alt löst genau einen Scan aus. Praktisch, wenn du damit im Spiel die Itemnamen einblendest.', box('altScan')),
    f('Gegenstände mit Strg+C prüfen', null, box('watchCopy')),
    h('h2', null, 'Loot'),
    f('Wertvoll ab', 'in Erhabenen Sphären (Exalted)', h('input', { type: 'number', min: 0, step: 0.5, value: s.minEx, onchange: (e) => set('minEx', +e.target.value) })),
    f('Irrelevantes auch markieren', null, box('showJunk')),
    f('Deutsche Itemnamen anzeigen', 'Erkannt werden immer beide Sprachen', box('german')),
    f('Liga für Preise', null, h('select', { onchange: (e) => set('league', e.target.value) }, h('option', { value: '', selected: !s.league }, 'Automatisch'), st.leagues.map((l) => h('option', { value: l, selected: s.league === l }, l)))),
    h('h2', null, 'Logdatei'),
    h('p.small.mute', { style: 'overflow-wrap:anywhere' }, st.log ? st.logPath : 'Client.txt nicht gefunden. Sie liegt im Spielverzeichnis im Ordner „logs“.'),
    h('div.row', null, h('button', { onclick: () => act('pickLog') }, 'Datei auswählen'), h('button', { onclick: () => api.quit() }, 'Programm beenden')),
    h('p.small.mute', { style: 'margin-top:20px' }, 'This product isn\'t affiliated with or endorsed by Grinding Gear Games in any way. Spieldaten: Path of Building Community, poe2db.tw. Preise: poe2scout.com.'),
  ];
}

const R = { build: rBuild, gear: rGear, loot: rLoot, opts: rOpts };
function render() {
  if (!S) return;
  $('sum').textContent = S.profile.cls ? S.summary : 'Build Overlay';
  $('sub').textContent = [S.profile.level ? `Stufe ${S.profile.level}` : '', S.profile.mainSkill].filter(Boolean).join(' · ');
  document.body.classList.toggle('narrow', innerWidth < 760);
  for (const b of $('tabs').children) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== tab;
  const root = $(tab);
  if (tab === 'tree') { rTree(root); return; }
  // Eingaben beim Neuzeichnen nicht verlieren
  const keep = $('say')?.value, foc = document.activeElement?.id === 'say', top = $(tab).parentElement.scrollTop;
  root.replaceChildren(...R[tab]().flat(9).filter(Boolean));
  if (keep && $('say')) $('say').value = keep; if (foc) $('say')?.focus();
  root.parentElement.scrollTop = top;
}
for (const b of $('tabs').children) b.addEventListener('click', () => go(b.dataset.tab));
$('hide').addEventListener('click', () => api.hide());
addEventListener('resize', () => document.body.classList.toggle('narrow', innerWidth < 760));
api.on('state', (s) => { S = s; render(); });
api.on('tab', go);
api.on('loot', (l) => { loot = l; if (tab === 'loot') render(); });
api.state().then((s) => { S = s; if (s.profile.cls) talk.push({ t: `Dein Build: ${s.summary}. Schreib mir, wenn du etwas ändern willst.` }); render(); });
