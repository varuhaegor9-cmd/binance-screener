/* Скринер импульсов: монета попадает в список, если за короткое время прошла заданный процент. */
const IMP_WINDOWS = { 10: '10 сек', 30: '30 сек', 60: '1 мин', 180: '3 мин', 300: '5 мин' };
const IMP_DEFAULT = { move: 1.5, win: 60, dir: 'all', vol: 10, rvol: 0, again: 5 };

class Impulses {
  constructor(list, onOpen) {
    this.list = list; this.onOpen = onOpen; this.events = []; this.hist = new Map(); this.lastTick = 0;
    this.f = { ...IMP_DEFAULT, ...store.get('imp', {}) }; if (!IMP_WINDOWS[this.f.win]) this.f.win = 60;
    this.box = document.getElementById('impRows'); this.bind(); this.render();
    list.onPrice = (c, now) => this.tick(c, now);
    setInterval(() => this.render(), 5000);
  }
  /* вызывается на каждое обновление цены */
  tick(c, now = Date.now()) {
    if (now - this.lastTick > 15000) this.hist.clear(); // был обрыв связи: старые цены не сравниваем
    this.lastTick = now;
    let h = this.hist.get(c.s); if (!h) this.hist.set(c.s, h = []);
    h.push({ t: now, p: c.price });
    const cut = now - this.f.win * 1000; while (h.length > 1 && h[1].t <= cut) h.shift(); // h[0] = цена на начало окна
    let lo = h[0], hi = h[0]; for (const x of h) { if (x.p <= lo.p) lo = x; if (x.p >= hi.p) hi = x; }
    this.check(c, (c.price - lo.p) / lo.p * 100, lo, now); this.check(c, (c.price - hi.p) / hi.p * 100, hi, now);
  }
  check(c, move, from, now) {
    const f = this.f; if (Math.abs(move) < f.move || !move || (f.dir === 'up' && move < 0) || (f.dir === 'down' && move > 0) || (c.vol ?? 0) / 1e6 < f.vol) return;
    const up = move > 0, quiet = Math.max(f.again * 60, f.win) * 1000;
    let e = this.events.find(x => x.c === c && x.up === up && now - x.last < quiet);
    if (!e) {
      e = { c, up, t: now, move: 0, sec: 0, rvol: null, rvolAt: 0 }; this.events.unshift(e); this.events.length = Math.min(this.events.length, 50);
      if (document.getElementById('imp').hidden) document.getElementById('tabImp').classList.add('new');
    }
    e.last = now; if (Math.abs(move) > Math.abs(e.move)) { e.move = move; e.sec = Math.max(1, Math.round((now - Math.max(from.t, now - f.win * 1000)) / 1000)); }
    if (now - e.rvolAt > 20000) { e.rvolAt = now; this.volume(e); }
    this.soon();
  }
  /* во сколько раз минутный объём выше среднего за предыдущие 20 минут */
  async volume(e) {
    try {
      const b = await getBars(e.c.s, '1m', 22), base = b.slice(0, -2); if (!base.length) return;
      const avg = base.reduce((s, x) => s + x.v, 0) / base.length; if (avg > 0) { e.rvol = Math.max(e.rvol ?? 0, ...b.slice(-2).map(x => x.v / avg)); this.soon(); }
    } catch {}
  }
  pass(e) {
    const f = this.f; return Math.abs(e.move) >= f.move && (f.dir === 'all' || (f.dir === 'up') === e.up) && (e.c.vol ?? 0) / 1e6 >= f.vol && (!f.rvol || (e.rvol ?? 0) >= f.rvol);
  }
  soon() { this.timer ??= setTimeout(() => { this.timer = null; this.render(); }, 250); }
  render() {
    const ev = this.events.filter(e => this.pass(e)); let changed = false;
    // звук и полоска один раз на импульс, когда он прошёл все фильтры
    for (const e of ev) if (!e.told && Date.now() - e.t < 10000) { e.told = true; this.onNew?.(e); } else if (e.shown !== e.move) changed = true;
    ev.forEach(e => { e.shown = e.move; }); if (changed) this.onUpdate?.();
    const note = document.getElementById('impNote');
    note.hidden = ev.length > 0; note.textContent = `Пока тихо. Жду движение от ${this.f.move}% за ${IMP_WINDOWS[this.f.win]}.`;
    this.box.hidden = !ev.length;
    this.box.replaceChildren(...ev.map(e => {
      if (!e.el) {
        e.el = document.createElement('div'); e.el.className = 'irow'; e.el.tabIndex = 0; e.el.dataset.s = e.c.s;
        e.el.append(...[0, 1, 2, 3, 4].map(() => document.createElement('span')));
        e.el.children[0].textContent = new Date(e.t).toLocaleTimeString('ru-RU'); e.el.children[1].textContent = e.c.base;
      }
      const [, , m, s, v] = e.el.children;
      m.textContent = (e.up ? '+' : '') + e.move.toFixed(2) + '%'; m.className = e.up ? 'up' : 'down'; s.textContent = 'за ' + fmtDur(e.sec); v.textContent = e.rvol == null ? '–' : '×' + e.rvol.toFixed(1);
      e.el.classList.toggle('fresh', Date.now() - e.last < 15000); e.el.classList.toggle('active', e.c.s === this.list.active); return e.el;
    }));
  }
  bind() {
    const $ = id => document.getElementById(id), open = e => { const r = e.target.closest('.irow'); if (r) { this.onOpen(r.dataset.s); this.render(); } };
    this.box.addEventListener('click', open); this.box.addEventListener('keydown', e => { if (e.key === 'Enter') open(e); });
    $('impWin').append(...Object.entries(IMP_WINDOWS).map(([k, v]) => new Option(v, k)));
    const fields = [...document.querySelectorAll('#impPop [data-i]')], sync = () => fields.forEach(i => { i.value = this.f[i.dataset.i]; });
    const save = () => { store.set('imp', this.f); this.render(); };
    fields.forEach(i => i.onchange = () => {
      const k = i.dataset.i;
      if (k === 'dir') this.f.dir = i.value;
      else { const v = Number(i.value); this.f[k] = i.value === '' || !Number.isFinite(v) ? IMP_DEFAULT[k] : Math.max(k === 'move' ? .1 : 0, v); }
      if (k === 'win') this.hist.clear(); sync(); save();
    });
    $('impReset').onclick = () => { this.f = { ...IMP_DEFAULT }; this.hist.clear(); sync(); save(); };
    $('impClear').onclick = () => { this.events = []; this.render(); };
    sync();
  }
}
