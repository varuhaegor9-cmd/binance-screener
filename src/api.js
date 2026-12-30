/* Binance USDⓈ-M Futures: REST + WebSocket. Только публичные данные, ключи не нужны. */
const REST = 'https://fapi.binance.com';
const WS = 'wss://fstream.binance.com/market/ws/';
const TF = { '1s': 1, '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800 };
const TF_NAME = { '1s': '1с', '1m': '1м', '3m': '3м', '5m': '5м', '15m': '15м', '30m': '30м', '1h': '1ч', '4h': '4ч', '1d': '1д', '1w': '1н' };

let pausedUntil = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(path, params = {}, signal) {
  if (Date.now() < pausedUntil) await sleep(pausedUntil - Date.now());
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
  const r = await fetch(`${REST}${path}?${new URLSearchParams(params)}`, { signal });
  if (r.status === 429 || r.status === 418) { // лимит запросов: притормозить всё приложение
    pausedUntil = Date.now() + (Number(r.headers.get('Retry-After')) || 60) * 1000;
    throw new Error('Binance временно ограничил запросы');
  }
  if (!r.ok) throw new Error('Binance ответил ошибкой ' + r.status);
  return r.json();
}

// в предпросмотре приложений fetch подменён, и ошибка сети бывает не TypeError
const isNetError = e => e.name === 'TypeError' || /load failed|failed to fetch|networkerror/i.test(e.message);

const parseBar = k => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[7] });
const getBars = async (symbol, interval, limit, extra = {}, signal) =>
  (await api('/fapi/v1/klines', { symbol, interval, limit, ...extra }, signal)).map(parseBar);

/* Секундные свечи. У фьючерсов Binance их нет, поэтому собираем из сделок (aggTrades). */
const getTrades = async (symbol, extra, signal) => (await api('/fapi/v1/aggTrades', { symbol, limit: 1000, ...extra }, signal)).map(parseTrade);
const parseTrade = x => ({ id: x.a, t: Math.floor(x.T / 1000), p: +x.p, q: +x.q });
/* Дописывает сделку в массив свечей. Пустые секунды заполняются ценой закрытия. Возвращает индекс первой изменённой свечи. */
function addTrade(bars, { t, p, q }) {
  let last = bars[bars.length - 1], from = bars.length - 1;
  if (last && t < last.t) return -1;
  if (!last || t > last.t) {
    from = bars.length;
    if (last) for (let s = Math.max(last.t + 1, t - 600), c = last.c; s < t; s++) bars.push({ t: s, o: c, h: c, l: c, c, v: 0 });
    bars.push(last = { t, o: p, h: p, l: p, c: p, v: 0 });
  }
  last.h = Math.max(last.h, p); last.l = Math.min(last.l, p); last.c = p; last.v += p * q;
  return from;
}

/* Самовосстанавливающийся поток. alive() = были ли сообщения за последние ms. */
function stream(name, onData, onOpen) {
  let ws, closed = false, retry = 0, last = 0, timer;
  const open = () => {
    ws = new WebSocket(WS + name.split('/').map(encodeURIComponent).join('/').replace(/%40/g, '@').replace(/%21/g, '!'));
    ws.onopen = () => onOpen?.();
    ws.onmessage = e => { if (closed) return; last = Date.now(); retry = 0; onData(JSON.parse(e.data)); };
    ws.onclose = () => { if (!closed) timer = setTimeout(open, Math.min(30000, 1000 * 2 ** retry++)); };
  };
  open();
  return { alive: ms => Date.now() - last < ms, close() { closed = true; clearTimeout(timer); ws.close(); } };
}

/* NATR = ATR (сглаживание Уайлдера) / цена закрытия * 100 */
function calcNatr(b, n) {
  if (b.length < n + 1) return null;
  let atr = 0;
  for (let i = 1; i < b.length; i++) {
    const tr = Math.max(b[i].h, b[i - 1].c) - Math.min(b[i].l, b[i - 1].c);
    atr = i <= n ? atr + tr / n : (atr * (n - 1) + tr) / n;
  }
  return atr / b[b.length - 1].c * 100;
}
/* Рендж = (максимум - минимум) / минимум * 100 за последние n свечей */
function calcRange(b, n) {
  const w = b.slice(-n); if (!w.length) return null;
  const lo = Math.min(...w.map(x => x.l)), hi = Math.max(...w.map(x => x.h));
  return lo > 0 ? (hi - lo) / lo * 100 : null;
}

const decimals = tick => { const s = String(tick); return s.includes('e-') ? +s.split('e-')[1] : (s.split('.')[1] || '').length; };
const fmtBig = v => v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : v.toFixed(0);
function fmtDur(s) {
  s = Math.round(s); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s < 3600 ? s % 60 : 0;
  return [d && d + 'д', h && h + 'ч', m && m + 'м', sec && sec + 'с'].filter(Boolean).join(' ') || '0м';
}
