'use strict';
/** Zeichnet den Skilltree auf eine Zeichenfläche: ziehen, zoomen, Knoten anklicken. */
class TreeView {
  constructor(canvas, onNode) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.onNode = onNode;
    this.z = 0.03; this.x = 0; this.y = 0; this.set = new Set(); this.plan = new Map(); this.find = null;
    let drag = null, moved = false;
    canvas.addEventListener('pointerdown', (e) => { drag = [e.offsetX, e.offsetY]; moved = false; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      if (drag) {
        const dx = e.offsetX - drag[0], dy = e.offsetY - drag[1];
        if (moved || Math.abs(dx) + Math.abs(dy) > 4) { moved = true; this.x -= dx / this.z; this.y -= dy / this.z; drag = [e.offsetX, e.offsetY]; this.draw(); }
      } else this.hover(e);
    });
    canvas.addEventListener('pointerup', (e) => { if (drag && !moved) { const id = this.pick(e.offsetX, e.offsetY); if (id) this.onNode(id); } drag = null; });
    canvas.addEventListener('pointerleave', () => { $('tip')?.remove(); });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const wx = this.x + (e.offsetX - this.w / 2) / this.z, wy = this.y + (e.offsetY - this.h / 2) / this.z;
      this.z = Math.min(0.5, Math.max(0.008, this.z * Math.exp(-e.deltaY * 0.0014)));
      this.x = wx - (e.offsetX - this.w / 2) / this.z; this.y = wy - (e.offsetY - this.h / 2) / this.z;
      this.draw();
    }, { passive: false });
    new ResizeObserver(() => this.resize()).observe(canvas);
  }
  resize() {
    const r = this.c.getBoundingClientRect(); if (!r.width) return;
    const d = devicePixelRatio || 1; this.w = r.width; this.h = r.height;
    this.c.width = Math.round(r.width * d); this.c.height = Math.round(r.height * d); this.draw();
  }
  load(nodes) { this.nodes = nodes; }
  update({ allocated, order, asc, ascName, start }) {
    this.set = new Set(allocated); this.start = start; this.asc = ascName;
    this.plan = new Map([...order.map((id, i) => [id, i + 1]), ...asc.map((id, i) => [id, i + 1])]);
    this.draw();
  }
  focus(ids, z) {
    const p = ids.map((i) => this.nodes[i]).filter(Boolean); if (!p.length || !this.w) return;
    const xs = p.map((n) => n.x), ys = p.map((n) => n.y), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
    this.x = (a + b) / 2; this.y = (c + d) / 2;
    this.z = z || Math.min(0.12, Math.max(0.012, Math.min(this.w / (b - a + 1800), this.h / (d - c + 1800)))); this.draw();
  }
  visible(n) { return !n.a || n.a === this.asc; }
  radius(n) { return n.t === 'key' ? 95 : n.t === 'notable' ? 72 : n.t === 'socket' ? 62 : n.t === 'start' || n.t === 'ascstart' ? 110 : 42; }
  pick(px, py) {
    const wx = this.x + (px - this.w / 2) / this.z, wy = this.y + (py - this.h / 2) / this.z;
    let best = null, bd = 1e9;
    for (const id in this.nodes) { const n = this.nodes[id]; if (!this.visible(n)) continue; const d = Math.hypot(n.x - wx, n.y - wy); if (d < Math.max(this.radius(n) * 1.2, 7 / this.z) && d < bd) { bd = d; best = +id; } }
    return best;
  }
  hover(e) {
    const id = this.pick(e.offsetX, e.offsetY); let t = $('tip');
    this.c.style.cursor = id ? 'pointer' : 'grab';
    if (!id) { t?.remove(); return; }
    const n = this.nodes[id]; if (!t) { t = h('div', { id: 'tip' }); document.body.append(t); }
    const k = this.plan.get(id);
    t.replaceChildren(h('b', null, n.n), ...n.s.map((s) => h('div', null, s)), h('div.mute', null, this.set.has(id) ? 'Gesetzt. Klicken zum Entfernen.' : k ? `Schritt ${k} im Plan. Klicken, wenn gesetzt.` : 'Klicken, wenn gesetzt.'));
    t.style.left = `${Math.min(innerWidth - t.offsetWidth - 8, e.clientX + 16)}px`; t.style.top = `${Math.min(innerHeight - t.offsetHeight - 8, e.clientY + 16)}px`;
  }
  draw() {
    if (!this.nodes || !this.w) return;
    const g = this.g, d = devicePixelRatio || 1, z = this.z, N = this.nodes;
    const X = (n) => (n.x - this.x) * z + this.w / 2, Y = (n) => (n.y - this.y) * z + this.h / 2;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, this.w, this.h);
    const on = (id) => this.set.has(id) || id === this.start, planned = (id) => on(id) || this.plan.has(id);
    const lines = { base: new Path2D(), plan: new Path2D(), have: new Path2D() };
    for (const id in N) {
      const n = N[id]; if (!this.visible(n) || n.x_) continue;
      for (const o of n.c) { const m = N[o]; if (o < +id || !m || !this.visible(m) || m.x_ || (n.a || '') !== (m.a || '') || n.t === 'start' && m.t === 'ascstart') continue;
        const p = lines[on(+id) && on(o) ? 'have' : planned(+id) && planned(o) ? 'plan' : 'base']; p.moveTo(X(n), Y(n)); p.lineTo(X(m), Y(m)); }
    }
    g.lineWidth = Math.max(0.6, 12 * z); g.strokeStyle = '#30353d'; g.stroke(lines.base);
    g.lineWidth = Math.max(2, 26 * z); g.strokeStyle = '#4f8fd6'; g.stroke(lines.plan); g.strokeStyle = '#e8be60'; g.stroke(lines.have);
    const labels = [];
    for (const id in N) {
      const n = N[id]; if (!this.visible(n) || n.x_) continue;
      const x = X(n), y = Y(n); if (x < -20 || y < -20 || x > this.w + 20 || y > this.h + 20) continue;
      const k = this.plan.get(+id), has = on(+id), hit = this.find && this.find(n);
      const r = Math.max(has || k || hit ? 2.6 : 1, this.radius(n) * z);
      g.beginPath(); g.arc(x, y, r, 0, 7);
      g.fillStyle = has ? '#e8be60' : k ? (k <= 5 ? '#ffffff' : '#5b9de6') : n.t === 'notable' || n.t === 'key' ? '#6a707b' : '#444a54'; g.fill();
      if (hit) { g.lineWidth = 2; g.strokeStyle = '#ff8576'; g.beginPath(); g.arc(x, y, r + 4, 0, 7); g.stroke(); }
      if (k && k <= 5) labels.push([x, y, r, String(k)]);
      if (z > 0.09 && (n.t === 'notable' || n.t === 'key')) { g.fillStyle = '#c9ccd2'; g.font = '11px "Segoe UI", sans-serif'; g.textAlign = 'center'; g.fillText(n.n, x, y + r + 13); }
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [x, y, r, t] of labels) { g.font = '600 12px "Segoe UI", sans-serif'; g.fillStyle = '#0f1114'; g.beginPath(); g.arc(x + r + 7, y - r - 5, 9, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText(t, x + r + 7, y - r - 5); }
    g.textBaseline = 'alphabetic';
  }
}
