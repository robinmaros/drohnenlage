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
/** Inhalt der Scheibe als SVG-Fragment (viewBox -226 -226 452 452). Jedes Feld trägt data-f, z. B. "T20". */
export function boardFace() {
  if (faceCache) return faceCache;
  let s = '<circle r="225.5" fill="#0d0c0b"/><circle r="224" fill="none" stroke="#3a352d" stroke-width="2"/>';
  ORDER.forEach((n, i) => {
    const a0 = i * 18 - 9, a1 = a0 + 18, dark = i % 2 === 0;
    const single = dark ? '#191714' : '#e9dcbf', ring = dark ? '#cf3327' : '#1b8a50';
    s += `<path data-f="${n}" d="${wedge(R.outerBull, R.trebleIn, a0, a1)}" fill="${single}"/>`
      + `<path data-f="${n}" d="${wedge(R.trebleOut, R.doubleIn, a0, a1)}" fill="${single}"/>`
      + `<path data-f="T${n}" d="${wedge(R.trebleIn, R.trebleOut, a0, a1)}" fill="${ring}"/>`
      + `<path data-f="D${n}" d="${wedge(R.doubleIn, R.doubleOut, a0, a1)}" fill="${ring}"/>`;
  });
  s += `<circle data-f="25" r="${R.outerBull}" fill="#1b8a50"/><circle data-f="Bull" r="${R.bull}" fill="#cf3327"/>`;
  s += '<g fill="none" stroke="#a49c8b" stroke-width=".9" pointer-events="none">';
  for (const r of [R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut]) s += `<circle r="${r}"/>`;
  for (let i = 0; i < 20; i++) s += `<path d="M${pt(R.outerBull, i * 18 - 9)}L${pt(R.doubleOut, i * 18 - 9)}"/>`;
  s += '</g><g class="num" fill="#efe4cb" text-anchor="middle" pointer-events="none">';
  ORDER.forEach((n, i) => { const [x, y] = pt(196, i * 18).split(' '); s += `<text x="${x}" y="${+y + 9}">${n}</text>`; });
  return faceCache = s + '</g>';
}
/** Pfad eines Feldes zum Hervorheben. */
export function fieldPath({ n, m }) {
  const c = r => `M0 ${-r}A${r} ${r} 0 1 1 0 ${r}A${r} ${r} 0 1 1 0 ${-r}Z`;
  if (n === 25) return m === 2 ? c(R.bull) : c(R.outerBull);
  const a = ORDER.indexOf(n) * 18 - 9;
  const w = (p, q) => wedge(p, q, a, a + 18);
  return m === 3 ? w(R.trebleIn, R.trebleOut) : m === 2 ? w(R.doubleIn, R.doubleOut) : w(R.outerBull, R.trebleIn) + w(R.trebleOut, R.doubleIn);
}
