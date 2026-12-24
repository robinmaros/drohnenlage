'use strict';
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', '..', 'gamedata');
const load = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');

const treeFile = load('tree.json');
const bases = load('bases.json');
const uniques = load('uniques.json');
const mods = load('mods.json');
const skills = load('skills.json');
const currency = load('currency.json');
const de = load('names-de.json');

const baseByNorm = new Map();
for (const b of bases) {
  b.de = de[b.n];
  baseByNorm.set(norm(b.n), b);
  if (b.de && !baseByNorm.has(norm(b.de))) baseByNorm.set(norm(b.de), b);
}
const uniqueByNorm = new Map();
for (const u of uniques) {
  u.de = de[u.n];
  uniqueByNorm.set(norm(u.n), u);
  if (u.de) uniqueByNorm.set(norm(u.de), u);
}
for (const s of skills) s.de = de[s.n];

/** Anzeigename: deutsch, falls bekannt. */
const label = (name) => de[name] || name;

module.exports = { tree: treeFile, bases, uniques, mods, skills, currency, de, norm, label, baseByNorm, uniqueByNorm };
