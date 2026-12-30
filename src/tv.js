/* Официальный виджет TradingView Advanced Chart. Работает во фрейме TradingView, поэтому наши рисунки и линейка в нём недоступны. */
const TV_INTERVAL = { '1s': '1', // секунд в бесплатном виджете нет
  '1m': '1', '3m': '3', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '4h': '240', '1d': 'D', '1w': 'W' };
const isDark = hex => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114 < 128; };

class TvChart {
  constructor(box, onFail) {
    this.box = box; this.onFail = onFail; this.key = '';
    document.addEventListener('themechange', () => { if (this.args) this.open(...this.args, 400); });
  }
  open(symbol, tf, delay = 150) { // задержка, чтобы не грузить виджет на каждую монету при листании стрелками
    this.args = [symbol, tf]; clearTimeout(this.timer); this.timer = setTimeout(() => this.mount(), delay);
  }
  mount() {
    const [symbol, tf] = this.args, c = chartColors(), key = [symbol, tf, c.bg].join(); if (key === this.key) return;
    this.key = key;
    const host = document.createElement('div'), inner = document.createElement('div'), s = document.createElement('script');
    host.className = 'tradingview-widget-container'; inner.className = 'tradingview-widget-container__widget';
    s.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js'; s.async = true;
    s.textContent = JSON.stringify({
      autosize: true, symbol: `BINANCE:${symbol}.P`, interval: TV_INTERVAL[tf], timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/UTC',
      theme: isDark(c.bg) ? 'dark' : 'light', backgroundColor: c.bg, gridColor: c.bg, style: '1', locale: 'ru',
      // только сам график: панели, легенда и объём TradingView скрыты
      hide_top_toolbar: true, hide_side_toolbar: true, hide_legend: true, hide_volume: true, withdateranges: false,
      save_image: false, allow_symbol_change: false, details: false, hotlist: false, calendar: false, support_host: 'https://www.tradingview.com',
    });
    s.onerror = () => { if (this.key === key) { this.key = ''; this.onFail(this.box); } };
    host.append(inner, s); this.box.replaceChildren(host);
  }
  close() { clearTimeout(this.timer); this.args = null; this.key = ''; this.box.replaceChildren(); }
}
