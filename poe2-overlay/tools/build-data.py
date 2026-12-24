#!/usr/bin/env python3
"""Baut gamedata/*.json aus einem Checkout von PathOfBuilding-PoE2.

Aufruf:  python3 tools/build-data.py <PoB-PoE2>/src [Ordner mit poe2db-Seiten]
Braucht: pip install lupa
Der zweite Ordner ist optional und enthält gespeicherte deutsche poe2db-Seiten
(.json mit "markdown" oder .jsonl). Fehlt er, bleiben vorhandene deutsche Namen erhalten.
"""
import json, math, re, sys
from pathlib import Path
import lupa

SRC = Path(sys.argv[1])
DE_DIR = Path(sys.argv[2]) if len(sys.argv) > 2 else None
OUT = Path(__file__).resolve().parent.parent / 'gamedata'
OUT.mkdir(exist_ok=True)
lua = lupa.LuaRuntime(unpack_returned_tuples=True)
norm = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())


def load(path, *a):
    r = lua.execute((SRC / path).read_text('utf8'))
    return r(*a) if a else r


def keys(t):
    return sorted(k for k in t) if t else []


def save(name, data):
    p = OUT / name
    p.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), 'utf8')
    print(f'{name}: {len(data)} Einträge, {p.stat().st_size // 1024} KB')


# ---------- Deutsche Namen ----------
de = {}
if DE_DIR:
    docs = []
    for f in sorted(DE_DIR.iterdir()):
        txt = f.read_text('utf8')
        if f.suffix == '.jsonl':
            def walk(o):
                if isinstance(o, dict):
                    for k, v in o.items():
                        if k in ('markdown', 'content') and isinstance(v, str):
                            docs.append(v)
                        else:
                            walk(v)
                elif isinstance(o, list):
                    for v in o:
                        walk(v)
                elif isinstance(o, str) and '"markdown"' in o[:400]:
                    try:
                        walk(json.loads(o))
                    except ValueError:
                        pass
            for line in txt.splitlines():
                walk(json.loads(line))
        else:
            docs.append(json.loads(txt)['markdown'])
    link = re.compile(r'(?:\)|\[)([^\[\]()!\n]+)\]\(https://poe2db\.tw/de/([A-Za-z0-9_%\'-]+)\)')
    for d in docs:
        for text, slug in link.findall(d):
            de.setdefault(norm(slug), text.strip())
    print('deutsche Links:', len(de), 'aus', len(docs), 'Seiten')
else:
    old = OUT / 'names-de.json'
    if old.exists():
        de = {norm(k): v for k, v in json.loads(old.read_text('utf8')).items()}

names_de = {}


def german(name):
    g = de.get(norm(name))
    if g and g != name:
        names_de[name] = g
    return g


# ---------- Skilltree ----------
versions = sorted((p for p in (SRC / 'TreeData').iterdir() if re.fullmatch(r'\d+_\d+', p.name)),
                  key=lambda p: tuple(map(int, p.name.split('_'))))
tree = json.loads((versions[-1] / 'tree.json').read_text('utf8'))
c = tree['constants']
nodes = {}
for v in tree['nodes'].values():
    if v.get('isOnlyImage'):
        continue
    g = tree['groups'][v['group'] - 1] if isinstance(tree['groups'], list) else tree['groups'][str(v['group'])]
    r = c['orbitRadii'][v['orbit']]
    a = c['orbitAnglesByOrbit'][v['orbit']][v['orbitIndex']]
    t = ('start' if v.get('classesStart') else 'ascstart' if v.get('isAscendancyStart') else
         'key' if v.get('isKeystone') else 'notable' if v.get('isNotable') else
         'socket' if v.get('isJewelSocket') else 'attr' if v.get('isAttribute') else 'small')
    n = {'n': v['name'], 'x': round(g['x'] + r * math.sin(a)), 'y': round(g['y'] - r * math.cos(a)),
         't': t, 's': v['stats'], 'c': [e['id'] for e in v['connections']], 'i': v['stringId']}
    if v.get('ascendancyName'):
        n['a'] = v['ascendancyName']
    # Nicht mit normalen Punkten erreichbar: Questbelohnungen und Klassen-Sonderknoten
    if v.get('isQuestReward') or v.get('isQuestFlagNode') or v.get('unlockConstraint'):
        n['x_'] = 1
    if v.get('classesStart'):
        n['cls'] = v['classesStart']
    if v.get('isMultipleChoiceOption'):
        n['mc'] = 1
    nodes[v['skill']] = n
adj = {k: set() for k in nodes}
for k, n in nodes.items():
    for o in n['c']:
        if o in nodes:
            adj[k].add(o); adj[o].add(k)
for k in nodes:
    nodes[k]['c'] = sorted(adj[k])
classes = [{'n': x['name'], 'asc': [a['name'] for a in x['ascendancies']],
            'str': x['base_str'], 'dex': x['base_dex'], 'int': x['base_int']} for x in tree['classes']]
for x in classes:
    german(x['n'])
save('tree.json', {'version': versions[-1].name.replace('_', '.'), 'classes': classes, 'nodes': nodes})

# ---------- Itembasen ----------
bases, by_name = [], {}
tbl = lua.table()
for f in sorted((SRC / 'Data/Bases').glob('*.lua')):
    if f.stem == 'fishing':
        continue
    lua.execute(f.read_text('utf8'))(tbl)
for k, b in tbl.items():
    name = b['name'] or k
    if name in by_name:
        continue
    req = b['req'] or {}
    e = {'n': name, 't': b['type'], 'tags': [x for x in keys(b['tags']) if x != 'default']}
    if b['subType']:
        e['sub'] = b['subType']
    for a in ('level', 'str', 'dex', 'int'):
        if req[a] if a in list(req) else None:
            e[a] = req[a]
    g = german(name)
    by_name[name] = e
    bases.append(e)
save('bases.json', bases)

# ---------- Uniques ----------
uniques = []
for f in sorted((SRC / 'Data/Uniques').glob('*.lua')):
    try:
        t = lua.execute(f.read_text('utf8'))
    except Exception as ex:
        print('übersprungen', f.name, ex); continue
    if lupa.lua_type(t) != 'table':
        continue
    for raw in t.values():
        if not isinstance(raw, str):
            continue
        lines = [x.strip() for x in raw.strip().splitlines()]
        base = next((x for x in lines[1:6] if x in by_name), None)
        if not base:
            continue
        g = de.get(norm(lines[0]))
        gb = de.get(norm(base))
        if g and gb and g.endswith(gb) and len(g) > len(gb):
            de[norm(lines[0])] = g[:-len(gb)].strip()
        german(lines[0])
        uniques.append({'n': lines[0], 'b': base})
save('uniques.json', uniques)

# ---------- Affixe ----------
mods = []
for k, m in load('Data/ModItem.lua').items():
    lines = [m[i] for i in range(1, 6) if m[i]]
    w = [[a, 1 if b else 0] for a, b in zip(m['weightKey'].values(), m['weightVal'].values())]
    if not lines or not any(x[1] for x in w) or m['type'] not in ('Prefix', 'Suffix'):
        continue
    mods.append({'p': 1 if m['type'] == 'Prefix' else 0, 'g': m['group'], 'l': m['level'], 's': lines, 'w': w})
save('mods.json', mods)

# ---------- Fertigkeiten ----------
desc = {}
for f in ('act_dex', 'act_int', 'act_str', 'other'):
    txt = (SRC / f'Data/Skills/{f}.lua').read_text('utf8')
    for m in re.finditer(r'^skills\["([^"]+)"\] = \{(.*?)^\}', txt, re.S | re.M):
        d = re.search(r'\bdescription = "((?:[^"\\]|\\.)*)"', m.group(2))
        if d:
            desc[m.group(1)] = d.group(1).replace('\\n', ' ').replace('\\"', '"')
skills, seen = [], set()
for k, g in load('Data/Gems.lua').items():
    tags = keys(g['tags'])
    if 'support' in tags or 'grants_active_skill' not in tags or g['name'] in seen:
        continue
    if not (g['reqStr'] or g['reqDex'] or g['reqInt']):
        continue  # von Items/Ascendancys gewährt, nicht frei wählbar
    seen.add(g['name'])
    german(g['name'])
    skills.append({'n': g['name'], 't': g['gemType'], 'tags': [x for x in tags if x != 'grants_active_skill'],
                   'tier': g['Tier'] or 0, 'w': g['weaponRequirements'] or '', 'd': desc.get(g['grantedEffectId'], ''),
                   'str': g['reqStr'], 'dex': g['reqDex'], 'int': g['reqInt']})
save('skills.json', skills)

# ---------- Währung u. Ä. (nur Namen, Preise kommen live) ----------
cur = sorted({v for v in load('Data/CurrencyNames.lua').values() if isinstance(v, str)})
for x in cur:
    german(x)
save('currency.json', cur)
save('names-de.json', dict(sorted(names_de.items())))
miss = lambda xs: sum(1 for x in xs if x not in names_de)
print('ohne deutschen Namen: Basen', miss(b['n'] for b in bases), 'Uniques', miss(u['n'] for u in uniques),
      'Skills', miss(s['n'] for s in skills), 'Währung', miss(cur))
