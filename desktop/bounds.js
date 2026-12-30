/* Где стоит слой с импульсами: вся ширина выбранного монитора, нижняя часть над панелью задач. */
function overlayBounds(displays, primary, id) {
  const d = displays.find(x => String(x.id) === String(id)) || primary, a = d.workArea, h = Math.min(520, a.height);
  return { x: a.x, y: a.y + a.height - h, width: a.width, height: h };
}
const describe = (displays, primary) => [...displays].sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y).map((d, i) => ({
  id: String(d.id), name: `${i + 1}: ${Math.round(d.bounds.width * d.scaleFactor)}×${Math.round(d.bounds.height * d.scaleFactor)}${d.id === primary.id ? ', основной' : ''}`,
}));
/* данные приходят со страницы, поэтому берём только ожидаемые поля и пределы */
const num = (v, lo, hi, d) => Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d;
function clean(s) {
  s = s && typeof s === 'object' ? s : {};
  return {
    items: (Array.isArray(s.items) ? s.items : []).slice(0, 10).map(x => ({ key: String(x?.key).slice(0, 40), s: String(x?.s || '').slice(0, 40), text: String(x?.text).slice(0, 60), up: !!x?.up })),
    clear: num(s.clear, 0, 100, 25), size: num(s.size, 11, 60, 15), pos: ['left', 'center', 'right'].includes(s.pos) ? s.pos : 'left',
    side: num(s.side, 0, 3000, 10), bottom: num(s.bottom, 0, 400, 10), mon: String(s.mon || '').slice(0, 40),
  };
}
module.exports = { overlayBounds, describe, clean };
