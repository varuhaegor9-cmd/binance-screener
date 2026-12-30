/* Свечной график: загрузка истории, живое обновление, преобразование координат. */
class ChartView {
  constructor() {
    const L = LightweightCharts;
    this.wrap = document.getElementById('chartWrap'); this.el = document.getElementById('chart'); this.data = []; this.step = 300; this.shift = 0; this.prec = 2;
    this.chart = L.createChart(this.el, {
      autoSize: true, crosshair: { mode: L.CrosshairMode.Normal }, localization: { locale: 'ru-RU' },
      timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 12, borderVisible: false }, rightPriceScale: { borderVisible: false, scaleMargins: { top: .1, bottom: .1 } },
    });
    this.series = this.chart.addSeries(L.CandlestickSeries, { borderVisible: false });
    this.vol = this.chart.addSeries(L.HistogramSeries, { priceScaleId: 'vol', priceFormat: { type: 'volume' }, visible: false, lastValueVisible: false, priceLineVisible: false });
    this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: .84, bottom: 0 } });
    this.draw = new Drawings(this);
    this.theme(); document.addEventListener('themechange', () => this.theme());
    this.chart.timeScale().subscribeVisibleLogicalRangeChange(r => { if (r && r.from < 50) this.loadOlder(); });
    this.chart.subscribeCrosshairMove(p => { this.hoverIdx = p.point && p.logical != null ? p.logical : null; this.legend(); });
    setInterval(() => this.poll(), 3000);
  }
  /* координаты */
  size() { return { w: this.chart.timeScale().width(), h: this.chart.paneSize().height }; }
  priceToY(p) { return this.series.priceToCoordinate(p); }
  yToPrice(y) { return +this.series.coordinateToPrice(y).toFixed(this.prec); }
  spacing() { const t = this.chart.timeScale(); return t.logicalToCoordinate(1) - t.logicalToCoordinate(0); }
  xToLogical(x) { return Math.round((x - this.chart.timeScale().logicalToCoordinate(0)) / this.spacing()); }
  tToLogical(t) {
    const d = this.data, n = d.length - 1;
    if (t <= d[0].t) return Math.floor((t - d[0].t) / this.step);
    if (t >= d[n].t) return n + Math.floor((t - d[n].t) / this.step);
    let lo = 0, hi = n; while (hi - lo > 1) { const m = lo + hi >> 1; d[m].t <= t ? lo = m : hi = m; } return lo;
  }
  logicalToT(l) { const d = this.data, n = d.length - 1; return l < 0 ? d[0].t + l * this.step : l > n ? d[n].t + (l - n) * this.step : d[l].t; }
  tToX(t) { return this.chart.timeScale().logicalToCoordinate(this.tToLogical(t)); }
  fmt(p) { return p.toFixed(this.prec); }

  /* данные */
  bar(b) { return { time: b.t + this.shift, open: b.o, high: b.h, low: b.l, close: b.c }; }
  volBar(b) { return { time: b.t + this.shift, value: b.v, color: (b.c >= b.o ? this.colors.up : this.colors.down) + '66' }; }
  setAll() { this.series.setData(this.data.map(b => this.bar(b))); this.vol.setData(this.data.map(b => this.volBar(b))); this.legend(); }
  async open(symbol, tf, tick) {
    this.close(); const ctl = this.ctl = new AbortController();
    this.symbol = symbol; this.tf = tf; this.step = TF[tf]; this.noMore = false; this.loading = false; this.hoverIdx = null;
    this.shift = this.step >= 86400 ? 0 : -new Date().getTimezoneOffset() * 60; // время на шкале местное
    this.prec = decimals(tick);
    this.data = []; this.setAll(); if (this.draw.symbol !== symbol) this.draw.load(symbol);
    this.series.applyOptions({ priceFormat: { type: 'price', precision: this.prec, minMove: tick } });
    this.chart.timeScale().applyOptions({ secondsVisible: tf === '1s' });
    this.message('Загрузка');
    try {
      const d = tf === '1s' ? await this.loadSeconds(symbol, ctl.signal) : await getBars(symbol, tf, 1000, {}, ctl.signal); if (ctl.signal.aborted) return;
      if (!d.length) return this.message('Нет данных по этой монете');
      // дождаться, пока панель графика выедет: на узком холсте библиотека сжимает свечи до минимума
      for (let w = -1, i = 0; i < 20 && (this.el.clientWidth !== w || w < 100); i++) { w = this.el.clientWidth; await sleep(50); }
      if (ctl.signal.aborted) return;
      this.data = d; this.message(null); this.setAll();
      this.chart.priceScale('right').applyOptions({ autoScale: true });
      this.chart.timeScale().applyOptions({ barSpacing: 7, rightOffset: 12 }); this.chart.timeScale().scrollToPosition(12, false);
      if (tf === '1s') return this.liveSeconds(symbol, ctl.signal);
      let first = true;
      this.ws = stream(`${symbol.toLowerCase()}@kline_${tf}`, m => { const k = m.k; if (k) this.push({ t: k.t / 1000, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.q }); },
        () => { if (!first) this.poll(true); first = false; });
    } catch (e) { if (e.name !== 'AbortError' && !ctl.signal.aborted) this.message('График не загрузился. ' + (isNetError(e) ? 'Нет связи с Binance.' : e.message), () => this.open(symbol, tf, tick)); }
  }
  close() { this.ctl?.abort(); this.catchUp = null; this.ws?.close(); this.ws = null; this.symbol = null; }
  push(b) {
    const n = this.data.length - 1, last = this.data[n]; if (n < 0 || b.t < last.t) return;
    if (b.t === last.t) this.data[n] = b; else this.data.push(b);
    this.series.update(this.bar(b)); this.vol.update(this.volBar(b)); this.legend();
  }
  /* ---- 1 секунда ---- */
  async loadSeconds(symbol, signal) {
    let tr = await getTrades(symbol, {}, signal);
    // активная монета делает 1000 сделок за минуту, поэтому берём до 5 порций, пока не наберётся 15 минут
    for (let i = 0; i < 4 && tr.length && tr[0].id > 0 && tr.at(-1).t - tr[0].t < 900; i++) tr = (await getTrades(symbol, { fromId: Math.max(0, tr[0].id - 1000) }, signal)).filter(x => x.id < tr[0].id).concat(tr);
    const bars = []; tr.forEach(x => addTrade(bars, x));
    this.firstId = tr[0]?.id; this.lastId = tr.at(-1)?.id; return bars;
  }
  liveSeconds(symbol, signal) {
    let queue = null; // пока догружаем пропуск, новые сделки ждут здесь
    const take = list => {
      let from = Infinity;
      for (const x of list) { if (x.id <= this.lastId) continue; this.lastId = x.id; const i = addTrade(this.data, x); if (i >= 0) from = Math.min(from, i); }
      for (let i = from; i < this.data.length; i++) { this.series.update(this.bar(this.data[i])); this.vol.update(this.volBar(this.data[i])); }
      if (from < Infinity) this.legend();
    };
    this.catchUp = async () => {
      if (queue || signal.aborted) return; queue = []; this.caughtAt = Date.now();
      try { for (let i = 0; i < 5; i++) { const tr = await getTrades(symbol, { fromId: this.lastId + 1 }, signal); if (signal.aborted) return; take(tr); if (tr.length < 1000) break; } } catch {}
      if (signal.aborted) return; const q = queue; queue = null; take(q);
    };
    this.caughtAt = Date.now();
    this.ws = stream(`${symbol.toLowerCase()}@aggTrade`, m => { if (m.a == null) return; const x = parseTrade(m); queue ? queue.push(x) : take([x]); }, () => this.catchUp());
  }

  /* запасной путь, если WebSocket молчит, и догрузка после обрыва */
  async poll(gap) {
    if (this.tf === '1s') { if (this.ws && !document.hidden && !this.ws.alive(10000) && Date.now() - this.caughtAt > 9000) this.catchUp?.(); return; }
    if (!this.symbol || !this.ws || !this.data.length || document.hidden || (!gap && this.ws.alive(8000))) return;
    const { signal } = this.ctl;
    try {
      const miss = Math.ceil((Date.now() / 1000 - this.data.at(-1).t) / this.step) + 1;
      const d = await getBars(this.symbol, this.tf, Math.min(1000, Math.max(2, miss)), {}, signal); if (!signal.aborted) d.forEach(b => this.push(b));
    } catch {}
  }
  async loadOlder() {
    if (this.loading || this.noMore || !this.symbol || !this.data.length) return;
    this.loading = true; const { signal } = this.ctl;
    try {
      if (this.tf === '1s') {
        const tr = this.firstId > 0 ? (await getTrades(this.symbol, { fromId: Math.max(0, this.firstId - 1000) }, signal)).filter(x => x.id < this.firstId) : []; if (signal.aborted) return;
        if (!tr.length) { this.noMore = true; return; }
        const old = []; tr.forEach(x => addTrade(old, x)); this.firstId = tr[0].id;
        const seam = this.data[0], b = old.at(-1); // общая секунда на стыке порций
        if (b.t === seam.t) { old.pop(); Object.assign(seam, { o: b.o, h: Math.max(b.h, seam.h), l: Math.min(b.l, seam.l), v: b.v + seam.v }); }
        this.data = old.concat(this.data); this.setAll(); return;
      }
      const d = await getBars(this.symbol, this.tf, 1000, { endTime: this.data[0].t * 1000 - 1 }, signal); if (signal.aborted) return;
      if (d.length < 1000) this.noMore = true;
      if (d.length) { this.data = d.concat(this.data); this.setAll(); }
    } catch { await sleep(2000); } finally { if (!signal.aborted) this.loading = false; }
  }

  /* вид */
  theme() {
    const c = this.colors = chartColors();
    this.chart.applyOptions({ layout: { background: { color: c.bg }, textColor: c.text }, grid: { vertLines: { visible: false }, horzLines: { visible: false } } });
    this.series.applyOptions({ upColor: c.up, downColor: c.down, wickUpColor: c.up, wickDownColor: c.down });
    if (this.data.length) this.vol.setData(this.data.map(b => this.volBar(b)));
    this.legend();
  }
  log(on) { this.chart.priceScale('right').applyOptions({ mode: on ? 1 : 0 }); }
  legend() {
    const b = this.data[this.hoverIdx] ?? this.data.at(-1), box = document.getElementById('ohlc'); if (!b) { box.textContent = ''; return; }
    const ch = (b.c - b.o) / b.o * 100, col = b.c >= b.o ? this.colors.up : this.colors.down;
    box.replaceChildren(...[['O', this.fmt(b.o)], ['H', this.fmt(b.h)], ['L', this.fmt(b.l)], ['C', this.fmt(b.c)], ['', (ch >= 0 ? '+' : '') + ch.toFixed(2) + '%'], ['Объём', fmtBig(b.v)]].map(([k, v]) => {
      const s = document.createElement('span'), i = document.createElement('span'); i.textContent = v; i.style.color = col; s.append(k ? k + ' ' : '', i); return s;
    }));
  }
  message(text, retry) {
    const m = document.getElementById('chartMsg'); m.hidden = !text; m.textContent = text || ''; m.style.color = chartColors().text;
    if (retry) { const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Повторить'; b.onclick = retry; m.append(b); }
  }
}
