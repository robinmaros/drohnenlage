// Schnelltest des Parsers mit typischen Tafel-Formaten: node tools/flugplan/test.mjs
import assert from 'node:assert/strict';
import { parseBoard, merge, fmtFlight } from './scrape.mjs';

const table = `<html><body><table class="flights"><thead><tr><th>Zeit</th><th>Erwartet</th><th>Flug</th><th>Airline</th><th>Von</th><th>Status</th><th>Halle</th></tr></thead>
<tbody>
<tr><td>10:15</td><td>10:33</td><td>EW 471</td><td>Eurowings</td><td>London-Gatwick (LGW)</td><td>verspätet</td><td>Ankunft 3</td></tr>
<tr><td>10:30</td><td></td><td>TK1671</td><td>Turkish Airlines</td><td>Istanbul<br>IST</td><td></td><td>Ankunft 2</td></tr>
<tr><td>10:30</td><td></td><td>LH 6712</td><td>Lufthansa</td><td>Istanbul<br>IST</td><td></td><td>Ankunft 2</td></tr>
<tr><td>11:20</td><td>11:24</td><td>FR 4453</td><td>Ryanair</td><td>Sofia</td><td>gelandet</td><td>Ankunft 3</td></tr>
<tr><td>12:00</td><td></td><td>5X 123</td><td>UPS</td><td>Louisville</td><td></td><td></td></tr>
</tbody></table></body></html>`;
const a = parseBoard(table, 'ankuenfte');
console.log(a);
assert.equal(a.length, 3);
assert.equal(a[0].flug, 'EW 471'); assert.equal(a[0].erwartet, '10:33'); assert.equal(a[0].iata, 'LGW'); assert.equal(a[0].schengen, false); assert.equal(a[0].halle, 'Ankunft 3');
assert.equal(a[1].flug, 'TK 1671'); assert.deepEqual(a[1].flugAlle, ['TK 1671', 'LH 6712']); assert.equal(a[1].cc, 'TR');
assert.equal(a[2].iata, 'SOF'); assert.equal(a[2].schengen, true); assert.equal(a[2].status, 'gelandet');

const divs = `<div class="flight-list"><div class="flight-row"><span class="time">13:40</span><span class="flightno">XQ 115</span><span class="dest">Antalya</span><span class="airline">SunExpress</span><span class="status">Beginn Check-In</span><span>Terminal 2</span></div>
<div class="flight-row"><span class="time">14:35</span><span class="flightno">BA 999</span><span class="dest">London-Heathrow</span><span class="airline">British Airways</span><span class="status"></span><span>Terminal 2</span></div>
<div class="flight-row"><span class="time">14:45</span><span class="flightno">EW 824</span><span class="dest">Mailand-Malpensa</span><span class="airline">Eurowings</span><span class="status">Gate geschlossen</span><span>Terminal 1</span></div></div>`;
const d = parseBoard(divs, 'abfluege');
console.log(d);
assert.equal(d.length, 3);
assert.equal(d[0].iata, 'AYT'); assert.equal(d[0].status, 'Beginn Check-In'); assert.equal(d[0].halle, 'Terminal 2');
assert.equal(d[1].iata, 'LHR'); assert.equal(d[2].iata, 'MXP'); assert.equal(d[2].schengen, true);
assert.equal(fmtFlight('EW', '9'), 'EW 009');

// Zusammenführen: gerade verschwundener Flug wird als gelandet übernommen
const now = Date.now();
const iso = (t) => new Date(t).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' });
const past = iso(now - 30 * 60e3), fut = iso(now + 60 * 60e3);
const row = (s, flug) => ({ zeit: s.slice(11, 16), datum: s.slice(0, 10), erwartet: null, flug, status: null });
const m = merge([row(fut, 'EW 1')], [row(past, 'EW 2'), row(fut, 'EW 1')], 'ankuenfte', now);
assert.equal(m.length, 2); assert.equal(m[0].flug, 'EW 2'); assert.equal(m[0].status, 'gelandet');
console.log('Alle Tests bestanden');
