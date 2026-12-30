/* Связывает список, график, меню и горячие клавиши. */
const $id = id => document.getElementById(id), main = $id('main');
applyThemes();
$id('top').hidden = !store.get('panel', false);
const view = new ChartView(), draw = view.draw;
let tf = store.get('tf', '5m'); if (!TF[tf]) tf = '5m';
const list = new CoinList(openCoin);
let engine = store.get('engine2', 'own');
const tv = new TvChart($id('tvBox'), box => {
  const d = document.createElement('div'), b = document.createElement('button'); d.className = 'fail'; d.append('График TradingView не загрузился. Проверьте интернет или блокировщик рекламы.');
  b.className = 'btn'; b.textContent = 'Открыть свой график'; b.onclick = () => setEngine('own'); d.append(b); box.replaceChildren(d);
});
/* показать монету в выбранном графике, второй при этом ничего не загружает */
function showChart() {
  const c = list.coins.get(list.active); if (!c) return;
  if (engine === 'tv') { view.close(); tv.open(c.s, tf); } else { tv.close(); view.open(c.s, tf, c.tick); }
}
function syncEngine() {
  const own = engine === 'own'; $id('tvBox').hidden = own; $id('work').hidden = !own; $id('logBtn').hidden = true;
  document.querySelectorAll('#engine button').forEach(b => { b.classList.toggle('on', b.dataset.e === engine); b.setAttribute('aria-pressed', b.dataset.e === engine); });
}
function setEngine(e) { if (e === engine) return; store.set('engine2', engine = e); draw.setTool('cursor'); draw.select(null); syncEngine(); showChart(); }
document.querySelectorAll('#engine button').forEach(b => b.onclick = () => setEngine(b.dataset.e));
syncEngine();
const alerts = new Alerts(openCoin), imp = new Impulses(list, openCoin);
imp.onNew = e => alerts.add(e); imp.onUpdate = () => alerts.draw();
function setTab(t) {
  store.set('tab', t); $id('imp').hidden = t !== 'imp'; main.classList.toggle('imp', t === 'imp');
  for (const [id, k] of [['tabAll', 'all'], ['tabImp', 'imp']]) { $id(id).classList.toggle('on', k === t); $id(id).setAttribute('aria-pressed', k === t); }
  if (t === 'imp') $id('tabImp').classList.remove('new');
}
$id('tabAll').onclick = () => setTab('all'); $id('tabImp').onclick = () => setTab('imp'); setTab(store.get('tab', 'all'));

function openCoin(s) {
  const c = list.coins.get(s); if (!c) return;
  const was = main.classList.contains('open'); if (was && list.active === s) return;
  main.classList.add('open'); $id('chartPane').inert = false;
  $id('cSym').textContent = c.base; document.title = c.base + ' – pingScreener';
  const el = list.setActive(s); if (!was) requestAnimationFrame(() => el?.scrollIntoView({ block: 'center' }));
  store.set('last', s); showChart();
}
function closeCoin() { main.classList.remove('open'); $id('chartPane').inert = true; view.close(); tv.close(); draw.setTool('cursor'); draw.select(null); list.setActive(null); store.set('last', null); document.title = 'pingScreener'; }
list.ready = () => { const s = store.get('last', null); if (s) openCoin(s); };

function renderTfs() {
  $id('tfs').replaceChildren(...Object.keys(TF).map(k => {
    const b = document.createElement('button'); b.textContent = TF_NAME[k]; b.className = k === tf ? 'on' : '';
    b.onclick = () => { tf = k; store.set('tf', tf); renderTfs(); showChart(); }; return b;
  }));
}
renderTfs();
let logOn = false; // кнопка «Лог» пока скрыта
const syncLog = () => { $id('logBtn').setAttribute('aria-pressed', logOn); view.log(logOn); }; syncLog();
$id('logBtn').onclick = () => { store.set('log', logOn = !logOn); syncLog(); };
$id('closeChart').onclick = closeCoin;

/* всплывающие меню */
const pops = [...document.querySelectorAll('[data-pop]')];
const showPop = id => pops.forEach(b => { const on = b.dataset.pop === id; $id(b.dataset.pop).hidden = !on; b.setAttribute('aria-expanded', on); if (on && id === 'impPop') placeImpPop(); });
function placeImpPop() { // рядом с шестерёнкой, но всегда целиком на экране
  const p = $id('impPop'), r = $id('impGear').getBoundingClientRect();
  p.style.right = Math.max(6, innerWidth - r.right) + 'px'; p.style.top = Math.max(6, Math.min(r.bottom + 2, innerHeight - p.offsetHeight - 6)) + 'px';
}
pops.forEach(b => b.onclick = () => showPop($id(b.dataset.pop).hidden ? b.dataset.pop : null));
document.addEventListener('pointerdown', e => { if (!e.target.closest('.pop,[data-pop]')) showPop(null); }, true);

window.addEventListener('blur', () => showPop(null)); // клик внутри фрейма TradingView

/* клавиши: e.code, чтобы работало и в русской раскладке */
document.addEventListener('keydown', e => {
  const typing = e.target.matches('input,select'), open = main.classList.contains('open');
  if (e.key === 'Escape') { if (pops.some(b => !$id(b.dataset.pop).hidden)) showPop(null); else if (typing) e.target.blur(); else if (open && !draw.escape()) closeCoin(); return; }
  if (typing) return;
  if (e.code === 'Slash' && !e.ctrlKey) { e.preventDefault(); list.showPanel(true); $id('search').focus(); return; }
  if (!open) return;
  if (engine === 'tv' && !e.key.startsWith('Arrow')) return;
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); draw.undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list.step(e.key === 'ArrowDown' ? 1 : -1); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && draw.sel) draw.remove(draw.sel);
  else if (e.code === 'KeyM') draw.setMagnet(!draw.magnet);
  else if (e.code === 'Digit1') draw.setTool('hray');
  else if (e.code === 'Digit2') draw.setTool('vline');
});
list.start();
