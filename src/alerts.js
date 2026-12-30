/* Звуки импульсов и полоска: поверх страницы, а в программе для Windows (папка desktop) поверх всех окон. */
/* нота: [частота, начало, длительность, форма, частота в конце, громкость] */
const SOUNDS = {
  ping: ['Пинг', [[1320, 0, .4, 'sine']]],
  bell: ['Колокольчик', [[880, 0, .9, 'sine'], [2640, 0, .4, 'sine', 0, .3], [4400, 0, .2, 'sine', 0, .15]]],
  coin: ['Монетка', [[988, 0, .08, 'square', 0, .35], [1319, .08, .35, 'square', 0, .35]]],
  drop: ['Капля', [[1100, 0, .18, 'sine', 320]]],
  radar: ['Радар', [[520, 0, .28, 'sine', 1250], [520, .32, .28, 'sine', 1250]]],
  double: ['Двойной сигнал', [[740, 0, .1, 'triangle'], [740, .16, .14, 'triangle']]],
  knock: ['Стук', [[210, 0, .1, 'sine', 80, 1.6], [210, .15, .12, 'sine', 80, 1.6]]],
  alarm: ['Тревога', [[660, 0, .14, 'sawtooth', 0, .4], [880, .15, .14, 'sawtooth', 0, .4], [660, .3, .14, 'sawtooth', 0, .4], [880, .45, .16, 'sawtooth', 0, .4]]],
};
const ALERT_DEFAULT = { up: 'ping', down: 'drop', loud: 60, show: true, clear: 25, size: 15, pos: 'left', hold: 15, max: 4, side: 10, bottom: 10, mon: '' };
const PILL_CSS = `.pills{display:flex;flex-direction:column;gap:3px;font:15px system-ui,"Segoe UI",Roboto,sans-serif}
.pill{display:flex;align-items:center;gap:.5em;padding:.2em .65em .2em .45em;border:0;border-radius:2px;color:#fff;font:inherit;line-height:1.35;cursor:pointer;white-space:nowrap;font-variant-numeric:tabular-nums;text-shadow:0 0 2px #000,0 1px 2px #000}
.pill i{width:.72em;height:.72em;border-radius:50%;flex:none}`;

class Alerts {
  constructor(onOpen) {
    this.onOpen = onOpen; this.f = { ...ALERT_DEFAULT, ...store.get('alert', {}) }; this.items = []; this.played = 0; this.app = window.pingDesktop || null; this.n = 0;
    const st = document.createElement('style'); st.textContent = PILL_CSS; document.head.append(st);
    this.box = document.getElementById('pills');
    // браузер разрешает звук только после первого касания или клика
    const unlock = () => { this.ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); };
    for (const n of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(n, unlock, true);
    if (this.app) unlock();
    setInterval(() => this.expire(), 1000); this.bind(); this.draw();
  }
  /* новый импульс */
  add(e) {
    this.play(e.up ? this.f.up : this.f.down);
    if (this.f.show) { this.items.unshift({ e, t: Date.now(), key: String(++this.n) }); this.items.length = Math.min(this.items.length, 20); this.draw(); }
  }
  play(id) {
    const s = SOUNDS[id], c = this.ctx; if (!s || !c || c.state !== 'running' || Date.now() - this.played < 250) return;
    this.played = Date.now(); const out = c.createGain(); out.gain.value = (this.f.loud / 100) ** 2 * .6; out.connect(c.destination);
    for (const [f, at, dur, type, end, g = 1] of s[1]) {
      const o = c.createOscillator(), v = c.createGain(), t = c.currentTime + .01 + at; o.type = type; o.frequency.setValueAtTime(f, t); if (end) o.frequency.exponentialRampToValueAtTime(end, t + dur);
      v.gain.setValueAtTime(.0001, t); v.gain.exponentialRampToValueAtTime(g, t + .008); v.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(v).connect(out); o.start(t); o.stop(t + dur + .02);
    }
  }
  expire() { const n = this.items.length; if (this.f.hold) this.items = this.items.filter(x => Date.now() - x.t < this.f.hold * 1000); if (n !== this.items.length) this.draw(); }
  draw() {
    const f = this.f, box = this.box, list = (f.show ? this.items.slice(0, f.max) : []).reverse(), text = x => `${x.e.c.base} ${x.e.move.toFixed(2)}%`; // новый импульс внизу
    if (this.app) { this.app.overlay({ items: list.map(x => ({ key: x.key, s: x.e.c.s || '', text: text(x), up: x.e.up })), clear: f.clear, size: f.size, pos: f.pos, side: f.side, bottom: f.bottom, mon: f.mon }); return; }
    box.dataset.pos = f.pos; box.style.fontSize = f.size + 'px'; box.style.setProperty('--side', f.side + 'px'); box.style.setProperty('--bottom', f.bottom + 'px');
    box.replaceChildren(...list.map(x => {
      const b = document.createElement('button'), i = document.createElement('i'); b.className = 'pill'; i.style.background = x.e.up ? '#3ecf6e' : '#f0524f';
      b.style.background = `rgba(70,72,75,${1 - f.clear / 100})`; b.append(i, text(x)); b.onclick = () => this.pick(x.key); return b;
    }));
  }
  pick(key) { const x = this.items.find(y => y.key === key); if (!x) return; this.items = this.items.filter(y => y !== x); this.draw(); if (x.e.c.s) this.onOpen(x.e.c.s); }
  sample() { this.items = this.items.filter(x => x.e.c.s); this.items.unshift({ e: { c: { base: 'ПРИМЕР' }, up: true, move: 5.4 }, t: Date.now(), key: String(++this.n) }); this.draw(); }
  /* программа для Windows: список мониторов, на которые можно вывести импульсы */
  async monitors(list) {
    const sel = document.getElementById('aMon'), all = list || await this.app.displays();
    sel.replaceChildren(new Option('Основной', ''), ...all.map(d => new Option(d.name, d.id))); sel.value = all.some(d => d.id === this.f.mon) ? this.f.mon : '';
  }
  bind() {
    const $ = id => document.getElementById(id), fields = [...document.querySelectorAll('#impPop [data-a]')];
    for (const id of ['sndUp', 'sndDown']) $(id).append(new Option('Без звука', 'off'), ...Object.entries(SOUNDS).map(([k, v]) => new Option(v[0], k)));
    const sync = () => fields.forEach(i => { const v = this.f[i.dataset.a]; if (i.type === 'checkbox') i.checked = v; else if (i.id !== 'aMon') i.value = v; i.title = i.type === 'range' ? String(v) : ''; });
    fields.forEach(i => i.addEventListener(i.type === 'range' ? 'input' : 'change', () => {
      const k = i.dataset.a, d = ALERT_DEFAULT[k];
      this.f[k] = i.type === 'checkbox' ? i.checked : typeof d === 'number' ? Math.max(+i.min, Math.min(+i.max, i.value === '' || isNaN(i.value) ? d : +i.value)) : i.value;
      store.set('alert', this.f); if (i.type !== 'range') sync();
      if (k === 'up' || k === 'down') this.play(this.f[k]); else if (k === 'loud') this.play(this.f.up); else this.sample(); // сразу показать результат
    }));
    $('monRow').hidden = !this.app; $('getApp').hidden = !!this.app; if (this.app) { document.getElementById('overTitle').textContent = 'Полоска поверх всех окон'; this.monitors(); this.app.onDisplays(d => this.monitors(d)); this.app.onPick(k => this.pick(k)); }
    sync();
  }
}
