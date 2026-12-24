'use strict';
const fs = require('fs');
const { norm, de } = require('./data');

const API = 'https://api.poe2scout.com/poe2/Leagues';
const MAX_AGE = 60 * 60 * 1000; // Quelle aktualisiert etwa stündlich
const deByNorm = new Map(Object.entries(de).map(([en, d]) => [norm(d), en]));

class Prices {
  constructor(file, fetchFn) {
    this.file = file; this.fetch = fetchFn; this.map = new Map(); this.byBase = new Map();
    this.time = 0; this.league = null; this.leagues = []; this.divine = 0; this.error = null;
    try { this.ingest(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { /* noch kein Zwischenspeicher */ }
  }

  ingest({ league, time, items, leagues }) {
    this.league = league; this.time = time; this.leagues = leagues || this.leagues;
    this.map.clear(); this.byBase.clear();
    for (const [name, base, price, cat] of items) {
      const e = { name, base, ex: price, cat, unique: !!base };
      const k = norm(name), old = this.map.get(k);
      if (!old || price > old.ex) this.map.set(k, e);
      if (base) { const b = norm(base); if (!this.byBase.has(b)) this.byBase.set(b, []); this.byBase.get(b).push(e); }
    }
    this.divine = this.map.get('divineorb')?.ex || 0;
  }

  async refresh(league, force) {
    if (!force && league === this.wanted && Date.now() - this.time < MAX_AGE) return false;
    try {
      const get = async (u) => {
        const r = await this.fetch(u, { headers: { 'User-Agent': 'poe2-build-overlay/1.0' }, signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      };
      const ls = await get(API);
      const leagues = ls.map((l) => l.Value);
      const cur = leagues.includes(league) ? league : (ls.find((l) => l.IsCurrent && !/^HC |hardcore/i.test(l.Value)) || ls[0]).Value;
      const raw = await get(`${API}/${encodeURIComponent(cur)}/Items`);
      const items = raw.filter((x) => Number(x.CurrentPrice) > 0).map((x) => (x.Name ? [x.Name, x.Type, +x.CurrentPrice, x.CategoryApiId] : [x.Text, null, +x.CurrentPrice, x.CategoryApiId]));
      if (!items.length) throw new Error('leere Preisliste');
      const data = { league: cur, time: Date.now(), items, leagues };
      this.ingest(data);
      this.wanted = league; this.error = null;
      fs.writeFileSync(this.file, JSON.stringify(data));
      return true;
    } catch (e) { this.error = e.message; return false; }
  }

  /** Preis zu englischem oder deutschem Namen. */
  get(name) {
    if (!name) return null;
    const k = norm(name);
    return this.map.get(k) || this.map.get(norm(deByNorm.get(k) || '')) || null;
  }

  uniquesOn(base) { return (this.byBase.get(norm(base)) || []).slice().sort((a, b) => b.ex - a.ex); }

  format(ex) {
    if (ex == null) return '';
    if (this.divine && ex >= this.divine * 0.8) { const d = ex / this.divine; return `${d >= 10 ? Math.round(d) : d.toFixed(1).replace('.', ',')} Divine`; }
    return `${ex >= 10 ? Math.round(ex) : ex.toFixed(1).replace('.', ',')} Exalted`;
  }

  names() { return [...this.map.values()].filter((e) => !e.unique).map((e) => e.name); }
}
module.exports = { Prices };
