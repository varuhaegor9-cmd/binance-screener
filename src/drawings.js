/* Рисование поверх графика: линии, лучи, магнит, линейка на колёсике. */
const TOOLS = {
  cursor: ['Курсор (Esc)', '<path d="M5 3l6 14 2-6 6-2z"/>'],
  trend: ['Линия', '<path d="M5 15L15 5"/><circle cx="4" cy="16" r="1.6"/><circle cx="16" cy="4" r="1.6"/>', 2],
  ray: ['Луч', '<path d="M5 15L18 2"/><circle cx="4" cy="16" r="1.6"/><circle cx="10.5" cy="9.5" r="1.6"/>', 2],
  hline: ['Горизонтальная линия', '<path d="M1 10h7M12 10h7"/><circle cx="10" cy="10" r="1.6"/>', 1],
  hray: ['Горизонтальный луч (1)', '<path d="M6 10h13"/><circle cx="4" cy="10" r="1.6"/>', 1],
  vline: ['Вертикальная линия (2)', '<path d="M10 1v7M10 12v7"/><circle cx="10" cy="10" r="1.6"/>', 1],
  rect: ['Прямоугольник', '<rect x="3" y="5" width="14" height="10"/>', 2],
};
/* что показано на панели; остальные инструменты готовы, достаточно дописать сюда их имя */
const TOOLBAR = ['hray', 'vline', 'magnet'];
const HIT_PX = 7;
const COLORS = ['#3d8bfd', '#f2b84b', '#2fb380', '#ef5b5b', '#b07cf0', '#8a929c'];

class Drawings {
  constructor(view) { // view: ChartView из chart.js
    this.v = view; this.wrap = view.wrap; this.items = []; this.undoStack = [];
    this.tool = 'cursor'; this.magnet = store.get('magnet', true); this.style = store.get('style', { color: COLORS[0], width: 2, dash: false });
    this.sel = null; this.draft = null; this.drag = null; this.ruler = null; this.snapDot = null; this.claimed = false; this.hidden = false;
    this.buildToolbar(); this.bind();
    const self = this;
    view.series.attachPrimitive({
      attached: p => { self.request = p.requestUpdate; },
      paneViews: () => [{ zOrder: () => 'top', renderer: () => ({ draw: t => t.useMediaCoordinateSpace(s => self.paint(s.context, s.mediaSize)) }) }],
      priceAxisViews: () => self.hidden ? [] : self.items.filter(d => d.type === 'hline' || d.type === 'hray').map(d => ({
        coordinate: () => self.v.priceToY(d.p[0].price) ?? -100, text: () => self.v.fmt(d.p[0].price), textColor: () => '#fff', backColor: () => d.color,
      })),
    });
  }
  redraw() { this.request?.(); }

  /* ---------- хранение ---------- */
  load(symbol) { this.symbol = symbol; this.items = store.get('draw.' + symbol, []); this.undoStack = []; this.draft = this.drag = this.ruler = null; this.select(null); }
  save() { store.set('draw.' + this.symbol, this.items); this.redraw(); }
  snapshot() { this.undoStack.push(JSON.stringify(this.items)); if (this.undoStack.length > 50) this.undoStack.shift(); }
  undo() { if (!this.undoStack.length) return; this.items = JSON.parse(this.undoStack.pop()); this.select(null); this.save(); }
  remove(d) { this.snapshot(); this.items = this.items.filter(x => x !== d); this.select(null); this.save(); }
  clear() { if (!this.items.length) return; this.snapshot(); this.items = []; this.select(null); this.save(); }

  /* ---------- координаты ---------- */
  point(x, y, invert) {
    const l = this.v.xToLogical(x), bar = this.v.data[l];
    let price = this.v.yToPrice(y), snapped = false;
    if (this.magnet !== !!invert && bar) {
      let best = Infinity; // сильный магнит: ближайшая из цен свечи на любом расстоянии
      for (const p of [bar.o, bar.h, bar.l, bar.c]) { const d = Math.abs(this.v.priceToY(p) - y); if (d < best) { best = d; price = p; snapped = true; } }
    }
    return { t: this.v.logicalToT(l), price, snapped };
  }
  px(p) { const x = this.v.tToX(p.t), y = this.v.priceToY(p.price); return x == null || y == null ? null : { x, y }; }
  segments(d, w, h) {
    const a = this.px(d.p[0]), b = d.p[1] && this.px(d.p[1]); if (!a) return [];
    switch (d.type) {
      case 'hline': return [[0, a.y, w, a.y]];
      case 'hray': return [[a.x, a.y, Math.max(w, a.x), a.y]];
      case 'vline': return [[a.x, 0, a.x, h]];
      case 'trend': return b ? [[a.x, a.y, b.x, b.y]] : [];
      case 'ray': {
        const dx = b && b.x - a.x, dy = b && b.y - a.y, len = Math.hypot(dx, dy); if (!b || !len) return [];
        const k = (Math.abs(a.x) + Math.abs(a.y) + w + h) * 2 / len; return [[a.x, a.y, a.x + dx * k, a.y + dy * k]];
      }
      case 'rect': return b ? [[a.x, a.y, b.x, a.y], [b.x, a.y, b.x, b.y], [b.x, b.y, a.x, b.y], [a.x, b.y, a.x, a.y]] : [];
    }
    return [];
  }
  hit(x, y) {
    if (this.hidden) return null;
    if (this.sel) { // сначала ручки выбранной фигуры
      const i = this.sel.p.findIndex(p => { const q = this.px(p); return q && Math.hypot(q.x - x, q.y - y) < HIT_PX + 3; });
      if (i >= 0) return { d: this.sel, handle: i };
    }
    const { w, h } = this.v.size();
    for (let i = this.items.length - 1; i >= 0; i--) {
      const d = this.items[i];
      if (this.segments(d, w, h).some(([x1, y1, x2, y2]) => {
        const L = (x2 - x1) ** 2 + (y2 - y1) ** 2, t = L ? Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / L)) : 0;
        return Math.hypot(x1 + t * (x2 - x1) - x, y1 + t * (y2 - y1) - y) < HIT_PX;
      })) return { d };
    }
    return null;
  }

  /* ---------- отрисовка ---------- */
  paint(c, { width: w, height: h }) {
    if (!this.v.data.length) return;
    c.save();
    for (const d of this.hidden ? [] : this.draft ? [...this.items, this.draft] : this.items) {
      const s = this.segments(d, w, h); if (!s.length) continue;
      c.strokeStyle = d.color; c.lineWidth = d.width; c.setLineDash(d.dash ? [6, 5] : []);
      if (d.type === 'rect') { c.globalAlpha = .13; c.fillStyle = d.color; c.fillRect(s[0][0], s[0][1], s[0][2] - s[0][0], s[1][3] - s[1][1]); c.globalAlpha = 1; }
      c.beginPath(); s.forEach(([x1, y1, x2, y2]) => { c.moveTo(x1, y1); c.lineTo(x2, y2); }); c.stroke();
      if (d === this.sel || d === this.draft) {
        c.setLineDash([]); c.lineWidth = 1.5; c.fillStyle = chartColors().bg;
        for (const p of d.p) { const q = this.px(p); if (q) { c.beginPath(); c.arc(q.x, q.y, 5, 0, 7); c.fill(); c.stroke(); } }
      }
    }
    c.setLineDash([]);
    if (this.snapDot) { const q = this.px(this.snapDot); if (q) { c.strokeStyle = this.style.color; c.lineWidth = 2; c.beginPath(); c.arc(q.x, q.y, 6, 0, 7); c.stroke(); } }
    if (this.ruler) this.paintRuler(c, w, h);
    c.restore();
  }
  paintRuler(c, w, h) {
    const { a, b } = this.ruler, p = this.px(a), q = this.px(b); if (!p || !q) return;
    const up = b.price >= a.price, col = up ? chartColors().up : chartColors().down, data = this.v.data;
    c.fillStyle = c.strokeStyle = col; c.globalAlpha = .16; c.fillRect(p.x, p.y, q.x - p.x, q.y - p.y); c.globalAlpha = 1;
    c.lineWidth = 1; c.strokeRect(p.x, p.y, q.x - p.x, q.y - p.y);
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, sx = Math.sign(q.x - p.x) || 1, sy = Math.sign(q.y - p.y) || 1;
    c.beginPath(); c.moveTo(mx, p.y); c.lineTo(mx, q.y); c.moveTo(mx - 4, q.y - 6 * sy); c.lineTo(mx, q.y); c.lineTo(mx + 4, q.y - 6 * sy);
    c.moveTo(p.x, my); c.lineTo(q.x, my); c.moveTo(q.x - 6 * sx, my - 4); c.lineTo(q.x, my); c.lineTo(q.x - 6 * sx, my + 4); c.stroke();
    const la = this.v.tToLogical(a.t), lb = this.v.tToLogical(b.t), bars = Math.round(lb - la), diff = b.price - a.price;
    let vol = 0; for (let i = Math.max(0, Math.min(la, lb)); i <= Math.min(data.length - 1, Math.max(la, lb)); i++) vol += data[i].v;
    const sign = diff > 0 ? '+' : diff < 0 ? '−' : '';
    const lines = [`${sign}${Math.abs(diff / a.price * 100).toFixed(2)}%   ${sign}${this.v.fmt(Math.abs(diff))}`,
      `Свечей: ${bars}, ${bars < 0 ? '−' : ''}${fmtDur(Math.abs(b.t - a.t))}`, `Объём: ${fmtBig(vol)} $`];
    const f = i => `${i ? '' : '600 '}12px system-ui,sans-serif`;
    const bw = Math.max(...lines.map((s, i) => { c.font = f(i); return c.measureText(s).width; })) + 18, bh = 58;
    let y = up ? q.y - bh - 8 : q.y + 8; y = Math.max(4, Math.min(h - bh - 4, y));
    const x = Math.max(4, Math.min(w - bw - 4, mx - bw / 2)), k = chartColors();
    c.fillStyle = k.bg; c.beginPath(); c.roundRect(x, y, bw, bh, 5); c.fill(); c.stroke();
    c.textBaseline = 'middle'; c.textAlign = 'left';
    lines.forEach((s, i) => { c.font = f(i); c.fillStyle = i ? k.text : col; c.fillText(s, x + 9, y + 13 + i * 16); });
  }

  /* ---------- мышь ---------- */
  bind() {
    const el = this.v.el, pos = e => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const inside = ({ x, y }) => { const s = this.v.size(); return x >= 0 && y >= 0 && x <= s.w && y <= s.h; };
    const ready = () => this.v.data.length > 0;

    el.addEventListener('pointerdown', e => {
      this.claimed = false; const m = pos(e);
      if (e.button !== 0 || !e.isPrimary || !inside(m) || !ready()) return;
      if (this.tool !== 'cursor') {
        this.claimed = true;
        const { t, price } = this.point(m.x, m.y, e.ctrlKey);
        if (this.draft) { this.draft.p[1] = { t, price }; this.finish(); return; }
        const d = { type: this.tool, p: [{ t, price }], ...this.style };
        if (TOOLS[this.tool][2] === 2) { d.p.push({ t, price }); this.draft = d; this.downAt = m; this.redraw(); }
        else { this.draft = d; this.finish(); }
        return;
      }
      const hit = this.hit(m.x, m.y);
      this.select(hit?.d ?? null);
      if (hit) {
        this.claimed = true;
        this.drag = { ...hit, m, moved: false, from: hit.d.p.map(p => ({ l: this.v.tToLogical(p.t), y: this.v.priceToY(p.price) })) };
      }
    }, true);
    // график не должен сдвигаться, пока мы рисуем или тянем фигуру
    for (const n of ['mousedown', 'touchstart']) el.addEventListener(n, e => { if (this.claimed) { e.stopPropagation(); e.preventDefault(); } }, { capture: true, passive: false });

    window.addEventListener('pointermove', e => {
      const m = pos(e);
      if (this.drag) {
        const g = this.drag;
        if (!g.moved) { if (Math.hypot(m.x - g.m.x, m.y - g.m.y) < 3) return; this.snapshot(); g.moved = true; }
        if (g.handle != null) { const { t, price } = this.point(m.x, m.y, e.ctrlKey); g.d.p[g.handle] = { t, price }; }
        else { const dl = Math.round((m.x - g.m.x) / this.v.spacing()); g.d.p = g.from.map(f => ({ t: this.v.logicalToT(f.l + dl), price: this.v.yToPrice(f.y + m.y - g.m.y) })); }
        this.redraw(); return;
      }
      const over = ready() && inside(m) && el.contains(e.target);
      if (this.tool !== 'cursor' && ready()) {
        const p = this.point(m.x, m.y, e.ctrlKey), dot = over && p.snapped ? p : null;
        if (this.draft) this.draft.p[1] = { t: p.t, price: p.price };
        if (this.draft || dot || this.snapDot) { this.snapDot = dot; this.redraw(); }
      } else if (e.buttons === 0) this.wrap.classList.toggle('hover', over && !!this.hit(m.x, m.y));
    });
    const up = e => {
      if (this.drag) { if (this.drag.moved) this.save(); this.drag = null; }
      // линию можно и протянуть с зажатой кнопкой, и поставить двумя кликами
      if (this.draft && this.downAt) { const m = pos(e), far = Math.hypot(m.x - this.downAt.x, m.y - this.downAt.y) > 6; this.downAt = null; if (far) this.finish(); }
    };
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);

    // Линейка: нажать и держать колёсико
    el.addEventListener('mousedown', e => {
      if (e.button !== 1) return;
      e.preventDefault(); e.stopPropagation(); const m = pos(e);
      if (!inside(m) || !ready()) return;
      const p = this.point(m.x, m.y, e.ctrlKey); this.ruler = { a: p, b: p }; this.redraw();
    }, true);
    window.addEventListener('mousemove', e => {
      if (!this.ruler) return;
      if (!(e.buttons & 4)) { this.ruler = null; this.redraw(); return; }
      const m = pos(e), s = this.v.size(); this.ruler.b = this.point(Math.max(0, Math.min(s.w, m.x)), Math.max(0, Math.min(s.h, m.y)), e.ctrlKey); this.redraw();
    });
    const off = () => { if (this.ruler) { this.ruler = null; this.redraw(); } };
    window.addEventListener('mouseup', e => { if (e.button === 1) off(); }); window.addEventListener('blur', off);
    el.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
    el.addEventListener('contextmenu', e => { if (this.tool !== 'cursor') { e.preventDefault(); this.setTool('cursor'); } });
  }
  finish() {
    const d = this.draft; this.draft = null; this.downAt = null; this.snapshot(); this.items.push(d); this.hidden = false;
    this.setTool('cursor'); this.select(d); this.save();
  }

  /* ---------- панели ---------- */
  setTool(t) { this.tool = t; this.draft = this.snapDot = this.downAt = null; if (t !== 'cursor') this.select(null); this.wrap.classList.toggle('drawing', t !== 'cursor'); this.wrap.classList.remove('hover'); this.syncToolbar(); this.redraw(); }
  setMagnet(v) { this.magnet = v; store.set('magnet', v); this.syncToolbar(); }
  /* true, если Esc что-то отменил */
  escape() { if (this.tool !== 'cursor' || this.draft) { this.setTool('cursor'); return true; } if (this.sel) { this.select(null); return true; } return false; }
  buildToolbar() {
    const box = document.getElementById('tools'); this.btn = {};
    const add = (id, title, path, fn) => { if (!TOOLBAR.includes(id)) return; const b = document.createElement('button'); b.title = title; b.setAttribute('aria-label', title); b.innerHTML = `<svg viewBox="0 0 20 20">${path}</svg>`; b.onclick = () => { fn(); b.blur(); }; box.append(b); this.btn[id] = b; };
    for (const [id, [title, path]] of Object.entries(TOOLS)) add(id, title, path, () => this.setTool(this.tool === id ? 'cursor' : id));
    add('magnet', 'Сильный магнит вкл/выкл (M). Ctrl временно переключает', '<path d="M4 3v7a6 6 0 0 0 12 0V3h-4v7a2 2 0 0 1-4 0V3zM4 6.5h4M12 6.5h4"/>', () => this.setMagnet(!this.magnet));
    add('hide', 'Скрыть или показать рисунки', '<path d="M1.5 10S4.5 4.5 10 4.5 18.5 10 18.5 10 15.5 15.5 10 15.5 1.5 10 1.5 10z"/><circle cx="10" cy="10" r="2.5"/>', () => { this.hidden = !this.hidden; this.select(null); this.syncToolbar(); this.redraw(); });
    add('undo', 'Отменить (Ctrl+Z)', '<path d="M7 4L3 8l4 4M3 8h9a5 5 0 0 1 0 9H8"/>', () => this.undo());
    add('clear', 'Удалить все рисунки монеты', '<path d="M3 5h14M8 5V3h4v2M5 5l1 12h8l1-12M8.5 8.5v5M11.5 8.5v5"/>', () => this.clear());
    this.syncToolbar();
  }
  syncToolbar() {
    for (const id in TOOLS) this.btn[id]?.classList.toggle('on', id === this.tool);
    for (const [id, on] of [['magnet', this.magnet], ['hide', this.hidden]]) { this.btn[id]?.classList.toggle('on', on); this.btn[id]?.setAttribute('aria-pressed', on); }
  }
  select(d) {
    this.sel = d; const bar = document.getElementById('styleBar'); bar.hidden = !d; this.redraw(); if (!d) return;
    const set = o => { this.snapshot(); Object.assign(d, o); this.style = { color: d.color, width: d.width, dash: d.dash }; store.set('style', this.style); this.save(); this.select(d); };
    const mk = (title, html, on, fn) => { const b = document.createElement('button'); b.title = title; b.setAttribute('aria-label', title); b.innerHTML = html; b.classList.toggle('on', on); b.onclick = fn; return b; };
    const pick = document.createElement('input'); pick.type = 'color'; pick.value = d.color; pick.title = 'Другой цвет'; pick.onchange = () => set({ color: pick.value });
    bar.replaceChildren(...COLORS.map(c => mk('Цвет ' + c, `<i style="background:${c}"></i>`, c === d.color, () => set({ color: c }))), pick,
      ...[1, 2, 3].map(n => mk('Толщина ' + n, `<svg viewBox="0 0 20 20"><path style="stroke-width:${n * 1.3}" d="M3 10h14"/></svg>`, n === d.width, () => set({ width: n }))),
      mk('Пунктир', '<svg viewBox="0 0 20 20"><path stroke-dasharray="3 3.5" d="M3 10h14"/></svg>', d.dash, () => set({ dash: !d.dash })),
      mk('Удалить (Del)', '<svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15"/></svg>', false, () => this.remove(d)));
  }
}
