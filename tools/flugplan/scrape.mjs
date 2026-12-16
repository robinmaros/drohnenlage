#!/usr/bin/env node
// Holt die Ankunfts- und Abflugtafel des Flughafens Köln/Bonn und schreibt board.json für die Web-App.
// Aufruf: node tools/flugplan/scrape.mjs <ausgabe.json> [vorheriges-board-url-oder-datei]
// Läuft in GitHub Actions (alle 10 Minuten). Ohne Abhängigkeiten, Node 20+.
import { readFile, writeFile } from 'node:fs/promises';
import { AIRPORTS, COUNTRIES, SCHENGEN, AIRLINES, CARGO, cityToIata } from './daten.mjs';

const SOURCES = {
  ankuenfte: ['https://www.koeln.de/verkehr/ankunft-flughafen-koeln-bonn/'],
  abfluege: ['https://www.koeln.de/verkehr/abflug-flughafen-koeln-bonn/']
};
const QUELLE = 'koeln.de (Tafel Flughafen Köln/Bonn)';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const TZ = 'Europe/Berlin';

// ---------- Zeit ----------
const berlinParts = (d = new Date()) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
const offsetOf = (ds) => {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' }).formatToParts(new Date(ds + 'T12:00:00Z'));
  const m = ((p.find((x) => x.type === 'timeZoneName') || {}).value || 'GMT+1').match(/GMT([+-]\d+)/);
  const h = m ? parseInt(m[1], 10) : 1;
  return (h >= 0 ? '+' : '-') + String(Math.abs(h)).padStart(2, '0') + ':00';
};
const at = (ds, hhmm) => new Date(`${ds}T${hhmm}:00${offsetOf(ds)}`).getTime();
const addDays = (ds, n) => { const x = new Date(ds + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const isoBerlin = (d = new Date()) => { const p = berlinParts(d); const ds = `${p.year}-${p.month}-${p.day}`; return `${ds}T${String(+p.hour % 24).padStart(2, '0')}:${p.minute}:${p.second}${offsetOf(ds)}`; };
const today = () => { const p = berlinParts(); return `${p.year}-${p.month}-${p.day}`; };
// 12-Stunden-Regel: Datum so wählen, dass der Zeitpunkt am nächsten an jetzt liegt
const dateFor = (hhmm, now = Date.now()) => {
  const d = today();
  const t = at(d, hhmm);
  if (t < now - 12 * 3600e3) return addDays(d, 1);
  if (t > now + 12 * 3600e3) return addDays(d, -1);
  return d;
};

// ---------- HTML zerlegen ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß', eacute: 'é', egrave: 'è', ccedil: 'ç', ndash: '–', mdash: '—', rarr: '→' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
  return ENT[e] ?? m;
});
const clean = (html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, ' ');
const text = (s) => decode(s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const cellsOf = (chunk) => {
  const parts = chunk.split(/<\/(?:td|th|div|span|p|li|a|strong|b|em|small|time|dd|dt|h\d)>/i).map(text).filter(Boolean);
  const out = [];
  for (const p of parts) if (out[out.length - 1] !== p) out.push(p);
  return out;
};
const chunksOf = (html) => {
  const res = [];
  const trs = html.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
  res.push({ how: 'tr', list: trs });
  const lis = html.match(/<li\b[\s\S]*?<\/li>/gi) || [];
  res.push({ how: 'li', list: lis });
  // div-basierte Zeilen: an jedem öffnenden Tag mit "row|flight|item|entry" in der Klasse trennen
  const divs = html.split(/(?=<(?:div|article|a)\b[^>]*class="[^"]*(?:row|flight|item|entry|line)[^"]*")/i).slice(1);
  res.push({ how: 'div', list: divs.map((d) => d.slice(0, 4000)) });
  return res;
};

// ---------- Zeile deuten ----------
const RE_TIME = /^(?:ca\.?\s*)?([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*Uhr)?$/i;
const RE_TIME_IN = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;
const RE_FLIGHT = /^([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{1,4}[A-Z]?)$/;
const RE_FLIGHT_IN = /\b([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{1,4}[A-Z]?)\b/;
const RE_IATA = /^\(?([A-Z]{3})\)?$/;
const RE_IATA_IN = /\(([A-Z]{3})\)/;
const RE_HALL = /^(?:(?:Ankunft|Terminal|Halle|T)\s*\d+[A-Z]?)$/i;
const RE_STATUS = /gelandet|gestartet|gestrichen|annulliert|storniert|versp(ä|ae)tet|p(ü|ue)nktlich|boarding|check-?in|schalter|gate|anflug|abgehoben|abgeflogen|rollt|aufruf|geschlossen|umgeleitet|neue zeit|erwartet|landed|departed|cancel|delayed|on time|scheduled|airborne|diverted|final call/i;
const pad = (n) => String(n).padStart(2, '0');
const hm = (h, m) => pad(+h) + ':' + m;
export const fmtFlight = (carrier, num) => {
  const m = String(num).match(/^(\d+)([A-Z]?)$/);
  return m ? `${carrier} ${m[1].padStart(3, '0')}${m[2]}` : `${carrier} ${num}`;
};

export const parseRow = (cells) => {
  if (cells.length < 3) return null;
  const used = new Set();
  const times = [];
  cells.forEach((c, i) => { const m = c.match(RE_TIME); if (m) { times.push(hm(m[1], m[2])); used.add(i); } });
  if (!times.length) {
    // Zeiten innerhalb längerer Zellen ("Planm. 10:15 / Erw. 10:33")
    cells.forEach((c, i) => { const all = [...c.matchAll(RE_TIME_IN)]; if (all.length && c.length < 40) { all.forEach((m) => times.push(hm(m[1], m[2]))); used.add(i); } });
  }
  if (!times.length) return null;
  let carrier = '', num = '', flightIdx = -1;
  for (let i = 0; i < cells.length && flightIdx < 0; i++) {
    if (used.has(i)) continue;
    const m = cells[i].replace(/\u00a0/g, ' ').match(RE_FLIGHT);
    if (m && /[A-Z]/.test(m[1])) { carrier = m[1]; num = m[2]; flightIdx = i; }
  }
  if (flightIdx < 0) {
    for (let i = 0; i < cells.length && flightIdx < 0; i++) {
      if (used.has(i) || cells[i].length > 30) continue;
      const m = cells[i].match(RE_FLIGHT_IN);
      if (m && /[A-Z]/.test(m[1]) && !RE_HALL.test(cells[i])) { carrier = m[1]; num = m[2]; flightIdx = i; }
    }
  }
  if (flightIdx < 0) return null;
  used.add(flightIdx);
  let iata = '', status = null, halle = '';
  cells.forEach((c, i) => {
    if (used.has(i)) return;
    if (!iata && RE_IATA.test(c) && AIRPORTS[c.replace(/[()]/g, '')]) { iata = c.replace(/[()]/g, ''); used.add(i); return; }
    if (!halle && RE_HALL.test(c)) { halle = c.replace(/^T\s*(\d)/i, 'Terminal $1'); used.add(i); return; }
    if (!status && RE_STATUS.test(c) && c.length < 60) { status = c; used.add(i); }
  });
  const airlineName = AIRLINES[carrier] || '';
  const rest = cells.map((c, i) => (used.has(i) ? null : c)).filter((c) => c && c.length > 1 && !/^(ankunft|abflug|flug|zeit|von|nach|status|airline|fluggesellschaft|details?|mehr|info)$/i.test(c));
  let ort = '', airline = airlineName;
  for (const c of rest) {
    const inl = c.match(RE_IATA_IN);
    if (!iata && inl && AIRPORTS[inl[1]]) { iata = inl[1]; ort = c.replace(RE_IATA_IN, '').trim(); break; }
  }
  if (!ort) {
    const byCity = rest.find((c) => cityToIata(c));
    const notAirline = rest.filter((c) => !airlineName || c.toLowerCase() !== airlineName.toLowerCase());
    ort = byCity || (iata ? AIRPORTS[iata][0] : '') || notAirline[0] || '';
    if (!airline) airline = notAirline.find((c) => c !== ort) || carrier;
  }
  if (!iata && ort) iata = cityToIata(ort);
  return { zeit: times[0], erwartet: times[1] && times[1] !== times[0] ? times[1] : null, carrier, num, iata, ort, airline, status, halle };
};

const enrich = (p, kind) => {
  const ap = AIRPORTS[p.iata];
  const cc = ap ? ap[1] : '';
  return {
    zeit: p.zeit,
    datum: dateFor(p.zeit),
    erwartet: p.erwartet,
    flug: fmtFlight(p.carrier, p.num),
    airline: p.airline || AIRLINES[p.carrier] || p.carrier,
    ort: ap && (!p.ort || p.ort.length > 40) ? ap[0] : (p.ort || (ap ? ap[0] : 'unbekannt')),
    iata: p.iata || '',
    land: cc ? COUNTRIES[cc] || cc : 'unbekannt',
    cc,
    schengen: cc ? SCHENGEN.has(cc) : false,
    status: p.status || null,
    halle: p.halle || ''
  };
};

export const parseBoard = (html, kind) => {
  const h = clean(html);
  let best = [];
  for (const { list } of chunksOf(h)) {
    const rows = list.map(cellsOf).map(parseRow).filter(Boolean);
    if (rows.length > best.length) best = rows;
  }
  const seen = new Map();
  const out = [];
  for (const p of best) {
    if (CARGO.has(p.carrier)) continue;
    const r = enrich(p, kind);
    // Codeshares: gleiche Zeit + gleiches Ziel = ein Flug
    const key = r.datum + r.zeit + (r.iata || r.ort);
    if (seen.has(key)) { const f = seen.get(key); if (!f.flugAlle.includes(r.flug)) f.flugAlle.push(r.flug); continue; }
    if (out.some((x) => x.flug === r.flug && x.datum === r.datum)) continue;
    r.flugAlle = [r.flug];
    seen.set(key, r);
    out.push(r);
  }
  for (const r of out) if (r.flugAlle.length < 2) delete r.flugAlle;
  return out;
};

// ---------- Abruf ----------
const fetchText = async (url) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 25000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'de-DE,de;q=0.9', Accept: 'text/html,application/xhtml+xml' }, signal: ctl.signal, redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally { clearTimeout(t); }
};
const loadPrev = async (src) => {
  if (!src) return null;
  try {
    const txt = /^https?:/.test(src) ? await fetchText(src + (src.includes('?') ? '&' : '?') + 't=' + Date.now()) : await readFile(src, 'utf8');
    const b = JSON.parse(txt);
    return b && Array.isArray(b.ankuenfte) ? b : null;
  } catch (e) { console.log('Kein vorheriges Board:', e.message); return null; }
};

// Fehlende Flüge vom letzten Abruf übernehmen: frisch gelandet/gestartet oder am Ende der Tafel abgeschnitten
export const merge = (fresh, prevRows, kind, now = Date.now()) => {
  if (!prevRows || !prevRows.length) return fresh;
  const keys = new Set(fresh.map((r) => r.flug + '|' + r.datum));
  const lastPlan = fresh.length ? Math.max(...fresh.map((r) => at(r.datum, r.zeit))) : -Infinity;
  const kept = [];
  for (const r of prevRows) {
    if (r.vorschau || keys.has(r.flug + '|' + r.datum)) continue;
    const t = at(r.datum, r.erwartet || r.zeit);
    if (t <= now - 10 * 60e3 && t >= now - 12 * 3600e3) {
      const done = kind === 'ankuenfte' ? 'gelandet' : 'gestartet';
      kept.push({ ...r, status: r.status && /annull|gestrichen|storn|umgeleitet/i.test(r.status) ? r.status : done });
    } else if (at(r.datum, r.zeit) >= lastPlan && t > now) {
      kept.push(r);
    }
  }
  return [...fresh, ...kept].sort((a, b) => at(a.datum, a.zeit) - at(b.datum, b.zeit) || a.flug.localeCompare(b.flug));
};

const main = async () => {
  const [outFile, prevSrc] = process.argv.slice(2);
  if (!outFile) { console.error('Aufruf: scrape.mjs <ausgabe.json> [vorheriges-board]'); process.exit(2); }
  const prev = await loadPrev(prevSrc);
  const board = { fetchedAt: isoBerlin(), datum: today(), quelle: QUELLE, ok: true, ankuenfte: [], abfluege: [] };
  const errors = [];
  for (const kind of ['ankuenfte', 'abfluege']) {
    let rows = [];
    for (const url of SOURCES[kind]) {
      try {
        const html = await fetchText(url);
        rows = parseBoard(html, kind);
        console.log(`${kind}: ${url} → ${html.length} Zeichen, ${rows.length} Flüge`);
        if (!rows.length) console.log('Keine Zeilen erkannt. Seitenanfang (Text):\n' + text(clean(html)).slice(0, 3000));
        if (rows.length) break;
      } catch (e) { console.log(`${kind}: ${url} fehlgeschlagen: ${e.message}`); }
    }
    const hour = +berlinParts().hour % 24;
    if (!rows.length && hour >= 6 && hour < 22) errors.push(`${kind}: keine Daten`);
    board[kind] = merge(rows, prev && prev[kind], kind);
  }
  if (errors.length) {
    // Abruf gescheitert: alten Stand behalten, nur als Fehler markieren
    const keep = prev || board;
    const out = { ...keep, ok: false, fehlerAt: isoBerlin(), fehler: errors.join('; ') };
    await writeFile(outFile, JSON.stringify(out));
    console.log('Abruf fehlgeschlagen:', out.fehler);
    return;
  }
  await writeFile(outFile, JSON.stringify(board));
  console.log(`OK: ${board.ankuenfte.length} Ankünfte, ${board.abfluege.length} Abflüge → ${outFile}`);
};

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
