/* Звуки импульсов и полоска поверх страницы (или поверх всех окон, если браузер умеет). */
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
const ALERT_DEFAULT = { up: 'ping', down: 'drop', loud: 60, show: true, clear: 25, size: 15, pos: 'left', hold: 15, max: 4 };
const PILL_CSS = `.pills{display:flex;flex-direction:column;gap:3px;font:15px system-ui,"Segoe UI",Roboto,sans-serif}
.pill{display:flex;align-items:center;gap:.5em;padding:.2em .65em .2em .45em;border:0;border-radius:2px;color:#fff;font:inherit;line-height:1.35;cursor:pointer;white-space:nowrap;font-variant-numeric:tabular-nums;text-shadow:0 0 2px #000,0 1px 2px #000}
.pill i{width:.72em;height:.72em;border-radius:50%;flex:none}`;

class Alerts {
  constructor(onOpen) {
    this.onOpen = onOpen; this.f = { ...ALERT_DEFAULT, ...store.get('alert', {}) }; this.items = []; this.played = 0;
    const st = document.createElement('style'); st.textContent = PILL_CSS; document.head.append(st);
    this.box = document.getElementById('pills');
    // браузер разрешает звук только после первого касания или клика
    const unlock = () => { this.ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); };
    for (const n of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(n, unlock, true);
    setInterval(() => this.expire(), 1000); this.bind(); this.draw();
  }
  /* новый импульс */
  add(e) {
    this.play(e.up ? this.f.up : this.f.down);
    if (this.f.show || this.pip) { this.items.unshift({ e, t: Date.now() }); this.items.length = Math.min(this.items.length, 20); this.draw(); }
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
    const f = this.f, box = this.pip ? this.pip.document.querySelector('.pills') : this.box; if (!box) return;
    this.box.dataset.pos = f.pos; box.style.fontSize = f.size + 'px'; if (this.pip) this.box.replaceChildren();
    const list = this.pip || f.show ? this.items.slice(0, f.max).reverse() : []; // новый импульс внизу
    box.replaceChildren(...list.map(x => {
      const d = box.ownerDocument, b = d.createElement('button'), i = d.createElement('i'); b.className = 'pill'; i.style.background = x.e.up ? '#3ecf6e' : '#f0524f';
      b.style.background = `rgba(70,72,75,${1 - f.clear / 100})`; b.append(i, `${x.e.c.base} ${x.e.move.toFixed(2)}%`);
      b.onclick = () => { this.items = this.items.filter(y => y !== x); this.draw(); if (x.e.c.s) { this.onOpen(x.e.c.s); window.focus(); } }; return b;
    }));
    if (this.pip && !list.length) box.textContent = 'Жду импульс';
  }
  sample() { this.items = this.items.filter(x => x.e.c.s); this.items.unshift({ e: { c: { base: 'ПРИМЕР' }, up: true, move: 5.4 }, t: Date.now() }); this.draw(); }
  /* отдельное окошко поверх других программ: Chrome и Edge на компьютере */
  async popout() {
    if (this.pip) { this.pip.close(); return; }
    try {
      const w = await documentPictureInPicture.requestWindow({ width: 240, height: 110 }), st = w.document.createElement('style'), box = w.document.createElement('div');
      st.textContent = PILL_CSS + 'html,body{height:100%;margin:0;background:#1a1b1c;color:#8b8d90}body{display:flex;align-items:flex-end;overflow:hidden}.pills{padding:6px;width:100%;box-sizing:border-box}'; box.className = 'pills';
      w.document.head.append(st); w.document.body.append(box); this.pip = w; this.syncPop();
      w.addEventListener('pagehide', () => { this.pip = null; this.syncPop(); this.draw(); }); this.draw();
    } catch { document.getElementById('popNote').textContent = 'Окно не открылось. Попробуйте ещё раз.'; }
  }
  syncPop() { document.getElementById('popout').textContent = this.pip ? 'Убрать окно' : 'Вывести поверх всех окон'; }
  bind() {
    const $ = id => document.getElementById(id), fields = [...document.querySelectorAll('#impPop [data-a]')];
    for (const id of ['sndUp', 'sndDown']) $(id).append(new Option('Без звука', 'off'), ...Object.entries(SOUNDS).map(([k, v]) => new Option(v[0], k)));
    const sync = () => fields.forEach(i => { const v = this.f[i.dataset.a]; if (i.type === 'checkbox') i.checked = v; else i.value = v; i.title = i.type === 'range' ? String(v) : ''; });
    fields.forEach(i => i.addEventListener(i.type === 'range' ? 'input' : 'change', () => {
      const k = i.dataset.a, d = ALERT_DEFAULT[k];
      this.f[k] = i.type === 'checkbox' ? i.checked : typeof d === 'number' ? Math.max(+i.min, Math.min(+i.max, i.value === '' || isNaN(i.value) ? d : +i.value)) : i.value;
      store.set('alert', this.f); if (i.type !== 'range') sync();
      if (k === 'up' || k === 'down') this.play(this.f[k]); else if (k === 'loud') this.play(this.f.up); else this.sample(); // сразу показать результат
    }));
    $('popout').onclick = () => this.popout(); if (!('documentPictureInPicture' in window)) { $('popout').hidden = true; $('popNote').textContent = 'Окно поверх других программ работает в Chrome и Edge на компьютере.'; }
    sync(); this.syncPop();
  }
}
