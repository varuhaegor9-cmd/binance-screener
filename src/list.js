/* Список монет: данные, фильтры, сортировка, фоновый пересчёт NATR и ренджа. */
const COLS = [
  ['sym', 'Монета', 'sym'], ['price', 'Цена', 'wide'], ['chg', '24ч', ''], ['vol', 'Объём', ''], ['natr', 'NATR', ''], ['range', 'Рендж', ''], ['spark', 'Свечи', 'spark wide'],
];
class CoinList {
  constructor(onOpen) {
    this.onOpen = onOpen; this.coins = new Map(); this.order = []; this.active = null; this.scanId = 0;
    this.f = store.get('filters', {}); this.sort = store.get('sort', { k: 'vol', d: -1 }); this.fav = new Set(store.get('fav', []));
    this.m = { tf: '5m', natr: 14, range: 12, ...store.get('metrics', {}) }; if (!TF[this.m.tf] || this.m.tf === '1s') this.m.tf = '5m';
    this.q = ''; this.rows = document.getElementById('rows'); this.head(); this.bind();
    setInterval(() => { if (!document.hidden && !this.rows.matches(':hover')) this.refresh(); this.foot(); }, 2000);
    setInterval(() => this.pollTickers(), 10000);
  }
  async start() {
    this.empty('Загружаю список монет');
    try {
      const info = await api('/fapi/v1/exchangeInfo');
      for (const s of info.symbols) {
        if (s.contractType !== 'PERPETUAL' || s.status !== 'TRADING' || s.quoteAsset !== 'USDT') continue;
        this.coins.set(s.symbol, { s: s.symbol, base: s.baseAsset, quote: s.quoteAsset, tick: +(s.filters.find(f => f.filterType === 'PRICE_FILTER')?.tickSize ?? .01), price: null, chg: null, vol: null, natr: null, range: null });
      }
      this.tickers(await api('/fapi/v1/ticker/24hr'));
    } catch (e) {
      this.coins.clear(); this.status('err', 'Нет связи');
      this.empty((isNetError(e) ? 'Не удалось связаться с Binance. Если файл открыт в предпросмотре приложения, откройте его в браузере на компьютере. Если это уже браузер, биржа может быть недоступна в вашей сети или стране.' : e.message), () => this.start()); return;
    }
    this.ws = stream('!miniTicker@arr', a => { if (Array.isArray(a)) this.mini(a); });
    this.refresh(); this.scan(); this.ready?.();
  }
  tickers(a) { for (const x of a) this.set(x.symbol, +x.lastPrice, +x.priceChangePercent, +x.quoteVolume); }
  mini(a) { this.status('live', 'Онлайн'); for (const x of a) this.set(x.s, +x.c, +x.o ? (x.c - x.o) / x.o * 100 : 0, +x.q); }
  set(s, price, chg, vol) { const c = this.coins.get(s); if (!c) return; Object.assign(c, { price, chg, vol }); this.paint(c); this.onPrice?.(c); }
  async pollTickers() {
    if (!this.ws || document.hidden || this.ws.alive(8000)) return;
    try { this.tickers(await api('/fapi/v1/ticker/24hr')); this.status('live', 'Онлайн, раз в 10 с'); } catch { this.status('err', 'Нет связи'); }
  }

  /* Первый проход быстрый, дальше по одной монете каждые 250 мс: около 240 из 2400 разрешённых единиц лимита в минуту */
  async scan() {
    const id = ++this.scanId, { tf, natr, range } = this.m, limit = Math.min(99, Math.max(natr * 4, range) + 1);
    for (const c of this.coins.values()) { c.natr = c.range = null; c.seen = false; this.paint(c); }
    const one = async c => {
      try {
        const b = await getBars(c.s, tf, limit); if (id !== this.scanId) return;
        c.natr = calcNatr(b, natr); c.range = calcRange(b, range); c.closes = b.slice(-48).map(x => x.c); c.seen = true; this.paint(c); this.spark(c);
      } catch { await sleep(1000); }
    };
    const queue = [...this.coins.values()].sort((a, b) => b.vol - a.vol);
    await Promise.all(Array.from({ length: 8 }, async () => { while (queue.length && id === this.scanId) await one(queue.shift()); }));
    this.refresh();
    while (id === this.scanId) for (const c of [...this.coins.values()].sort((a, b) => a.seen - b.seen || b.vol - a.vol)) {
      while (document.hidden) await sleep(1000);
      if (id !== this.scanId) return; one(c); await sleep(250);
    }
  }

  /* фильтр и сортировка */
  pass(c) {
    const f = this.f, ok = (v, a, b) => (a == null || (v != null && v >= a)) && (b == null || (v != null && v <= b));
    return (!this.q || c.s.includes(this.q)) && (!f.fav || this.fav.has(c.s)) && ok(c.vol == null ? null : c.vol / 1e6, f.volMin, f.volMax) && ok(c.natr, f.natrMin, f.natrMax) && ok(c.range, f.rangeMin, f.rangeMax);
  }
  refresh() {
    if (!this.coins.size) return;
    const { k, d } = this.sort, list = [...this.coins.values()].filter(c => this.pass(c));
    list.sort((a, b) => k === 'sym' ? d * a.s.localeCompare(b.s) : a[k] == null ? (b[k] == null ? 0 : 1) : b[k] == null ? -1 : d * (a[k] - b[k]));
    const next = list.map(c => c.s);
    if (next.length !== this.order.length || next.some((s, i) => s !== this.order[i])) {
      const top = this.rows.scrollTop; this.rows.replaceChildren(...list.map(c => this.row(c))); this.rows.scrollTop = top; this.order = next;
    }
    const scanning = [...this.coins.values()].some(c => !c.seen);
    this.empty(list.length ? null : scanning && !this.q ? 'Считаю показатели. Подходящие монеты появятся здесь.' : 'Нет монет под эти условия. Ослабьте фильтры.'); this.foot();
  }
  foot() {
    this.panelBtn.classList.toggle('on', !!this.q || Object.values(this.f).some(v => v != null && v !== false));
    const all = this.coins.size, done = [...this.coins.values()].filter(c => c.seen).length; if (!all) return;
    document.getElementById('foot').textContent = (this.order.length === all ? String(all) : `${this.order.length} из ${all}`) + (done < all ? `, считаю: ${done}` : '');
  }

  /* строки */
  head() {
    const h = document.getElementById('head'); h.replaceChildren(this.panelButton(), ...COLS.map(([k, name, cls]) => {
      const s = document.createElement('span'); s.className = cls; if (k === 'spark') { s.textContent = ''; return s; }
      const b = document.createElement('button'), on = this.sort.k === k; b.textContent = name + (on ? (this.sort.d < 0 ? ' ↓' : ' ↑') : ''); b.className = on ? 'on' : '';
      b.onclick = () => { this.sort = { k, d: on ? -this.sort.d : k === 'sym' ? 1 : -1 }; store.set('sort', this.sort); this.head(); this.refresh(); this.rows.scrollTop = 0; };
      s.append(b); return s;
    }));
  }
  /* кнопка в углу таблицы открывает и прячет верхнюю панель */
  panelButton() {
    const b = this.panelBtn = document.createElement('button'), top = document.getElementById('top'); b.id = 'panelBtn'; b.title = 'Поиск и фильтры'; b.setAttribute('aria-label', b.title); b.setAttribute('aria-expanded', !top.hidden);
    b.innerHTML = '<svg viewBox="0 0 16 16"><path d="M1.5 3h13L10 8.5v5l-4-2v-3z"/></svg>'; b.onclick = () => this.showPanel(top.hidden); return b;
  }
  showPanel(on) { document.getElementById('top').hidden = !on; this.panelBtn.setAttribute('aria-expanded', on); store.set('panel', on); }
  row(c) {
    if (c.el) return c.el;
    const el = c.el = document.createElement('div'); el.className = 'row' + (c.s === this.active ? ' active' : ''); el.tabIndex = 0; el.dataset.s = c.s;
    const star = document.createElement('button'); star.className = 'star' + (this.fav.has(c.s) ? ' on' : ''); star.textContent = '★'; star.title = 'В избранное'; star.tabIndex = -1; el.append(star);
    c.cell = {}; for (const [k, , cls] of COLS) { const s = document.createElement('span'); s.className = cls; el.append(c.cell[k] = s); }
    c.cell.sym.textContent = c.base;
    this.paint(c); this.spark(c); return el;
  }
  paint(c) {
    if (!c.cell) return; const put = (k, t) => { if (c.cell[k].textContent !== t) c.cell[k].textContent = t; }, pct = v => v == null ? '–' : v.toFixed(2) + '%';
    put('price', c.price == null ? '–' : c.price.toFixed(decimals(c.tick))); put('vol', c.vol == null ? '–' : fmtBig(c.vol)); put('natr', pct(c.natr)); put('range', pct(c.range));
    put('chg', c.chg == null ? '–' : (c.chg > 0 ? '+' : '') + pct(c.chg)); c.cell.chg.className = c.chg >= 0 ? 'up' : 'down';
  }
  spark(c) {
    if (!c.cell || !c.closes?.length) return;
    const v = c.closes, lo = Math.min(...v), r = Math.max(...v) - lo || 1, pts = v.map((y, i) => `${(i / (v.length - 1 || 1) * 100).toFixed(1)},${(22 - (y - lo) / r * 20).toFixed(1)}`).join(' ');
    c.cell.spark.innerHTML = `<svg viewBox="0 0 100 24" preserveAspectRatio="none" class="${v.at(-1) >= v[0] ? 'up' : 'down'}"><polyline points="${pts}"/></svg>`;
  }
  setActive(s) {
    this.coins.get(this.active)?.el?.classList.remove('active'); this.active = s; const el = this.coins.get(s)?.el; el?.classList.add('active'); return el;
  }
  step(n) { if (!this.order.length) return; const i = this.order.indexOf(this.active), s = this.order[Math.max(0, Math.min(this.order.length - 1, i + n))]; if (s !== this.active) { this.onOpen(s); this.coins.get(s).el.scrollIntoView({ block: 'nearest' }); } }

  bind() {
    this.rows.addEventListener('click', e => {
      const r = e.target.closest('.row'); if (!r) return; const s = r.dataset.s;
      if (e.target.closest('.star')) { this.fav.has(s) ? this.fav.delete(s) : this.fav.add(s); store.set('fav', [...this.fav]); e.target.classList.toggle('on', this.fav.has(s)); if (this.f.fav) this.refresh(); return; }
      this.onOpen(s);
    });
    this.rows.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.s) this.onOpen(e.target.dataset.s); });
    const $ = id => document.getElementById(id), inputs = [...document.querySelectorAll('#filters input')];
    const sync = () => { inputs.forEach(i => { i.value = this.f[i.dataset.f] ?? ''; i.classList.toggle('on', i.value !== ''); }); $('favOnly').setAttribute('aria-pressed', !!this.f.fav); };
    const apply = () => { store.set('filters', this.f); this.refresh(); };
    inputs.forEach(i => i.oninput = () => { this.f[i.dataset.f] = i.value === '' ? null : +i.value; i.classList.toggle('on', i.value !== ''); apply(); });
    $('favOnly').onclick = () => { this.f.fav = !this.f.fav; sync(); apply(); };
    $('resetFilters').onclick = () => { this.f = {}; this.q = $('search').value = ''; sync(); apply(); };
    $('search').oninput = e => { this.q = e.target.value.trim().toUpperCase(); this.refresh(); };
    $('search').onkeydown = e => { if (e.key === 'Enter' && this.order[0]) { this.onOpen(this.order[0]); e.target.blur(); } };
    sync();
    // настройки расчёта
    $('mTf').append(...Object.keys(TF).filter(k => k !== '1s').map(k => new Option(TF_NAME[k], k)));
    const note = () => { const d = fmtDur(TF[this.m.tf] * this.m.range); $('calcNote').textContent = `NATR: ATR(${this.m.natr}) в процентах от цены. Рендж: расстояние от минимума до максимума за последние ${d}.`; $('rangeLegend').textContent = `Рендж за ${d}, %`; };
    $('mTf').value = this.m.tf; $('mNatr').value = this.m.natr; $('mRange').value = this.m.range; note();
    const num = (id, lo, hi, d) => { const v = Math.max(lo, Math.min(hi, Math.round(+$(id).value) || d)); $(id).value = v; return v; };
    for (const id of ['mTf', 'mNatr', 'mRange']) $(id).onchange = () => { this.m = { tf: $('mTf').value, natr: num('mNatr', 2, 50, 14), range: num('mRange', 1, 98, 12) }; store.set('metrics', this.m); note(); if (this.coins.size) this.scan(); };
  }
  status(s, t) { const e = document.getElementById('status'); e.dataset.s = s; e.textContent = t; }
  empty(t, retry) { const e = document.getElementById('empty'); e.hidden = !t; e.textContent = t || ''; if (retry) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Повторить'; b.onclick = retry; e.append(document.createElement('br'), b); } }
}
