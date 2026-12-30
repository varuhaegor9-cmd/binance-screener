/* Темы сайта и графика. Чтобы добавить свою, допишите объект в нужный список. */
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('scr.' + k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('scr.' + k, JSON.stringify(v)); } catch {} },
};

const UI_THEMES = {
  graphite: { name: 'Графит', chart: 'graphite', dark: 1, bg: '#15171a', panel: '#1c1f23', line: '#2e3238', text: '#e3e5e8', muted: '#939aa3', hover: '#24282d', sel: '#2b3037', accent: '#e8b23a', up: '#36b37e', down: '#ef5b5b', star: '#e8b23a' },
  midnight: { name: 'Полночь', chart: 'midnight', dark: 1, bg: '#0c1322', panel: '#121b2e', line: '#23304a', text: '#dbe5f5', muted: '#8496b5', hover: '#18233a', sel: '#1d2c4a', accent: '#62a8ff', up: '#2fc7a0', down: '#ff6b7d', star: '#ffc857' },
  light: { name: 'Светлая', chart: 'light', bg: '#ffffff', panel: '#f5f6f8', line: '#dde0e5', text: '#1c2026', muted: '#656d78', hover: '#eef0f3', sel: '#e3ebfa', accent: '#1f5fd0', up: '#0b7f56', down: '#cc2f3c', star: '#d08a00' },
  sepia: { name: 'Бумага', chart: 'sepia', bg: '#f3ead9', panel: '#eadfc9', line: '#d3c4a6', text: '#3a2f20', muted: '#75664d', hover: '#e6d9bf', sel: '#dccba9', accent: '#9a4a12', up: '#3e6b2d', down: '#a8322a', star: '#b87400' },
  terminal: { name: 'Терминал', chart: 'terminal', dark: 1, bg: '#030503', panel: '#0a0f0a', line: '#1c2b1c', text: '#b8f0b8', muted: '#6d9a6d', hover: '#101a10', sel: '#152615', accent: '#5dff7a', up: '#5dff7a', down: '#ff5f52', star: '#f4e04d' },
  plum: { name: 'Слива', chart: 'plum', dark: 1, bg: '#1b1320', panel: '#241a2b', line: '#3c2d47', text: '#efe4f3', muted: '#a78fb3', hover: '#2d2136', sel: '#3a2947', accent: '#f08cc0', up: '#7fd1b9', down: '#ff7a8a', star: '#ffcf70' },
};

const CHART_THEMES = {
  auto: { name: 'Как у сайта' },
  graphite: { name: 'Графит', bg: '#15171a', grid: '#22262b', text: '#9aa1aa', up: '#36b37e', down: '#ef5b5b' },
  midnight: { name: 'Полночь', bg: '#0c1322', grid: '#172136', text: '#8496b5', up: '#2fc7a0', down: '#ff6b7d' },
  light: { name: 'Светлая', bg: '#ffffff', grid: '#eef0f3', text: '#565e69', up: '#0f9d6c', down: '#e0404d' },
  sepia: { name: 'Бумага', bg: '#f3ead9', grid: '#e5d9c1', text: '#6b5c44', up: '#5b8a47', down: '#b8483d' },
  terminal: { name: 'Терминал', bg: '#030503', grid: '#0f1a0f', text: '#6d9a6d', up: '#5dff7a', down: '#ff5f52' },
  plum: { name: 'Слива', bg: '#1b1320', grid: '#2a1f32', text: '#a78fb3', up: '#7fd1b9', down: '#ff7a8a' },
  mono: { name: 'Чёрно-белая', bg: '#0f0f10', grid: '#1d1d1f', text: '#9a9a9f', up: '#f2f2f2', down: '#55555c' },
  blueorange: { name: 'Сине-оранжевая', bg: '#12161c', grid: '#1f252e', text: '#95a0b0', up: '#4a9df0', down: '#f28c38' },
  custom: { name: 'Своя' },
};

let uiTheme = store.get('ui', 'graphite'); if (!UI_THEMES[uiTheme]) uiTheme = 'graphite';
let chartTheme = store.get('chart', 'auto'); if (!CHART_THEMES[chartTheme]) chartTheme = 'auto';
let customTheme = store.get('custom', { bg: '#101418', grid: '#1e252c', text: '#98a4b0', up: '#26a69a', down: '#ef5350' });

function chartColors(id = chartTheme) {
  if (id === 'auto') return CHART_THEMES[UI_THEMES[uiTheme].chart];
  return id === 'custom' ? customTheme : CHART_THEMES[id];
}

function candlesIcon(c) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
  s.setAttribute('width', 34); s.setAttribute('height', 24);
  const r = (x, y, w, h, f) => { const e = document.createElementNS(ns, 'rect'); Object.entries({ x, y, width: w, height: h, fill: f }).forEach(a => e.setAttribute(...a)); s.append(e); };
  r(0, 0, 34, 24, c.bg);
  [[5, 10, 9, c.up], [13, 5, 9, c.up], [21, 7, 8, c.down], [28, 12, 7, c.down]].forEach(([x, y, h, f]) => { r(x + 1, y - 2, 1, h + 4, f); r(x - 1, y, 5, h, f); });
  return s;
}

function applyThemes() {
  const t = UI_THEMES[uiTheme], st = document.documentElement.style;
  ['bg', 'panel', 'line', 'text', 'muted', 'hover', 'sel', 'accent', 'up', 'down', 'star'].forEach(k => st.setProperty('--' + k, t[k]));
  st.colorScheme = t.dark ? 'dark' : 'light';
  document.getElementById('ohlc').style.color = chartColors().text;
  document.dispatchEvent(new Event('themechange'));
  renderThemePicker();
}

function renderThemePicker() {
  const fill = (id, list, cur, colors, pick) => document.getElementById(id).replaceChildren(...Object.entries(list).map(([k, t]) => {
    const b = document.createElement('button'); b.className = 'sw'; b.setAttribute('aria-pressed', k === cur);
    b.append(candlesIcon(colors(k, t)), t.name); b.onclick = e => { e.stopPropagation(); pick(k); applyThemes(); }; return b;
  }));
  fill('uiThemes', UI_THEMES, uiTheme, (k, t) => t, k => store.set('ui', uiTheme = k));
  fill('chartThemes', CHART_THEMES, chartTheme, k => chartColors(k), k => store.set('chart', chartTheme = k));
  const box = document.getElementById('customColors'); box.hidden = chartTheme !== 'custom';
  box.querySelectorAll('input').forEach(i => {
    i.value = customTheme[i.dataset.c];
    i.oninput = () => { customTheme = { ...customTheme, [i.dataset.c]: i.value }; store.set('custom', customTheme); document.getElementById('ohlc').style.color = customTheme.text; document.dispatchEvent(new Event('themechange')); };
  });
}
