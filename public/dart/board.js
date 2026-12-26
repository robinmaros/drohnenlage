// Geometrie der Dartscheibe. Maße in Millimetern, Ursprung = Bull, x nach rechts, y nach oben.
export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const R = { bull: 6.35, outerBull: 15.9, trebleIn: 99, trebleOut: 107, doubleIn: 162, doubleOut: 170, board: 225.5 };

/** Feld an einer Position. m = 1 einfach, 2 doppelt, 3 dreifach, 0 daneben. */
export function fieldAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= R.bull) return { n: 25, m: 2 };
  if (r <= R.outerBull) return { n: 25, m: 1 };
  if (r > R.doubleOut) return { n: 0, m: 0 };
  const deg = (Math.atan2(x, y) * 180 / Math.PI + 369) % 360;
  const n = ORDER[Math.floor(deg / 18) % 20];
  return { n, m: r >= R.doubleIn ? 2 : r >= R.trebleIn && r <= R.trebleOut ? 3 : 1 };
}

/** Abstand (mm) zum nächsten Draht, der die Wertung ändern würde. */
export function wireDistance(x, y) {
  const r = Math.hypot(x, y);
  let d = Math.min(...[R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut].map(q => Math.abs(r - q)));
  if (r > R.outerBull && r <= R.doubleOut) {
    const a = ((Math.atan2(x, y) * 180 / Math.PI + 369) % 18);
    d = Math.min(d, r * Math.sin(Math.min(a, 18 - a) * Math.PI / 180));
  }
  return d;
}

/** Mittelpunkt eines Feldes. */
export function centerOf(n, m) {
  if (!n) return { x: 0, y: 200 };
  if (n === 25) return m === 2 ? { x: 0, y: 0 } : { x: 0, y: 11 };
  const a = ORDER.indexOf(n) * 18 * Math.PI / 180;
  const r = m === 3 ? 103 : m === 2 ? 166 : 134;
  return { x: r * Math.sin(a), y: r * Math.cos(a) };
}

export const value = d => d.n * d.m;
export const label = d => !d || !d.m ? '0' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : ['', '', 'D', 'T'][d.m] + d.n;
export const parse = s => s === 'Bull' ? { n: 25, m: 2 } : /^[DT]/.test(s) ? { n: +s.slice(1), m: s[0] === 'D' ? 2 : 3 } : { n: +s, m: +s ? 1 : 0 };

const pt = (r, deg) => { const a = deg * Math.PI / 180; return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`; };
const wedge = (r0, r1, a0, a1) => `M${pt(r0, a0)}L${pt(r1, a0)}A${r1} ${r1} 0 0 1 ${pt(r1, a1)}L${pt(r0, a1)}A${r0} ${r0} 0 0 0 ${pt(r0, a0)}Z`;

let faceCache = '';
const DEFS = `<defs><radialGradient id="bGlow" cx="50%" cy="28%" r="78%"><stop offset="0" stop-color="#fff3d6" stop-opacity=".34"/><stop offset=".45" stop-color="#fff3d6" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>
<radialGradient id="bRim" r="50%"><stop offset=".76" stop-color="#161311"/><stop offset=".95" stop-color="#0a0908"/><stop offset=".975" stop-color="#4a433a"/><stop offset="1" stop-color="#080706"/></radialGradient>
<radialGradient id="bLight" gradientUnits="userSpaceOnUse" r="170"><stop offset="0" stop-color="#f7ecd2"/><stop offset="1" stop-color="#dfcda5"/></radialGradient><radialGradient id="bDark" gradientUnits="userSpaceOnUse" r="170"><stop offset="0" stop-color="#26221e"/><stop offset="1" stop-color="#131110"/></radialGradient>
<radialGradient id="bRed" gradientUnits="userSpaceOnUse" r="170"><stop offset=".55" stop-color="#e2402f"/><stop offset="1" stop-color="#c22a20"/></radialGradient><radialGradient id="bGreen" gradientUnits="userSpaceOnUse" r="170"><stop offset=".55" stop-color="#1fa05c"/><stop offset="1" stop-color="#127443"/></radialGradient></defs>`;
/** Inhalt der Scheibe als SVG-Fragment (viewBox -226 -226 452 452). Jedes Feld trägt data-f, z. B. "T20". */
export function boardFace() {
  if (faceCache) return faceCache;
  let s = DEFS + '<circle r="225.5" fill="url(#bRim)"/>';
  ORDER.forEach((n, i) => {
    const a0 = i * 18 - 9, a1 = a0 + 18, dark = i % 2 === 0;
    const single = dark ? 'url(#bDark)' : 'url(#bLight)', ring = dark ? 'url(#bRed)' : 'url(#bGreen)';
    s += `<path data-f="${n}" d="${wedge(R.outerBull, R.trebleIn, a0, a1)}" fill="${single}"/>`
      + `<path data-f="${n}" d="${wedge(R.trebleOut, R.doubleIn, a0, a1)}" fill="${single}"/>`
      + `<path data-f="T${n}" d="${wedge(R.trebleIn, R.trebleOut, a0, a1)}" fill="${ring}"/>`
      + `<path data-f="D${n}" d="${wedge(R.doubleIn, R.doubleOut, a0, a1)}" fill="${ring}"/>`;
  });
  s += `<circle data-f="25" r="${R.outerBull}" fill="#1b9354"/><circle data-f="Bull" r="${R.bull}" fill="#dc3a2b"/>`;
  let w = '';
  for (const r of [R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut]) w += `<circle r="${r}"/>`;
  for (let i = 0; i < 20; i++) w += `<path d="M${pt(R.outerBull, i * 18 - 9)}L${pt(R.doubleOut + 6, i * 18 - 9)}"/>`;
  s += `<g fill="none" pointer-events="none"><g stroke="#000" stroke-opacity=".45" stroke-width="1.8" transform="translate(.7 1)">${w}</g><g stroke="#d2cabb" stroke-width=".95">${w}</g></g>`;
  s += '<circle r="170" fill="url(#bGlow)" pointer-events="none"/><circle r="213" fill="none" stroke="#8f8676" stroke-width="1.4" pointer-events="none"/><g class="num" fill="#f4ead3" text-anchor="middle" pointer-events="none">';
  ORDER.forEach((n, i) => { const [x, y] = pt(192, i * 18).split(' '); s += `<text x="${x}" y="${+y + 9}">${n}</text>`; });
  return faceCache = s + '</g>';
}
/** Kleine Scheibe für Spielkacheln: lit(feld) liefert eine Farbe oder nichts. */
export function miniBoard(lit) {
  let s = '<circle r="182" fill="#0b0a09"/>';
  ORDER.forEach((n, i) => {
    const a0 = i * 18 - 9, a1 = a0 + 18, d = i % 2 === 0;
    for (const [m, r0, r1] of [[1, R.outerBull, 96], [3, 94, 112], [1, 112, 152], [2, 150, 172]]) {
      s += `<path d="${wedge(r0, r1, a0, a1)}" fill="${lit(n, m) || (m === 1 ? (d ? '#1d1a17' : '#39332a') : d ? '#3f1a16' : '#16382a')}"/>`;
    }
  });
  return `<svg class="mini" viewBox="-184 -184 368 368" aria-hidden="true">${s}<circle r="24" fill="${lit(25, 1) || '#16382a'}"/><circle r="11" fill="${lit(25, 2) || '#5a211b'}"/></svg>`;
}
/** Pfad eines Feldes zum Hervorheben. */
export function fieldPath({ n, m }) {
  const c = r => `M0 ${-r}A${r} ${r} 0 1 1 0 ${r}A${r} ${r} 0 1 1 0 ${-r}Z`;
  if (n === 25) return m === 2 ? c(R.bull) : c(R.outerBull);
  const a = ORDER.indexOf(n) * 18 - 9;
  const w = (p, q) => wedge(p, q, a, a + 18);
  return m === 3 ? w(R.trebleIn, R.trebleOut) : m === 2 ? w(R.doubleIn, R.doubleOut) : w(R.outerBull, R.trebleIn) + w(R.trebleOut, R.doubleIn);
}
