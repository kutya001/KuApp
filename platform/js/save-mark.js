'use strict';
/* Видно, что прогресс сохраняется: значок на кнопке «←», короткая надпись рядом с ней и итог после выхода из приложения.
 * Работает для всех приложений сам: слушает записи приложения в localStorage и состояние облака (saves.js).
 * Приложение со своим хранилищем (КуКрафт, СтройМаркет, Конструктор) сообщает о записи через PlatformAPI.system.progress(). */
const SaveMark = (() => {
  const GAP = 60000;                        // обычное «сохранено» — не чаще раза в минуту, чтобы не мешать играть
  const runs = new Map();                   // id → { id, touched, pend, own, note, shown, bad }
  let run = null, tipT = 0;
  const ICON = { ok: 'check', busy: 'up', later: 'up', exit: 'up', guest: 'install', device: 'install', offline: 'alert', wait: 'alert', error: 'alert' };
  const data = id => NO_FULL.has(id);       // утилиты: там «данные», а не «прогресс»

  function kind(r) {
    if (!KuCloud.user) return r.touched ? 'device' : 'guest';
    const s = Saves.state;
    if (r.own === 'offline' || r.own === 'error') return r.own;
    if (s === 'offline' || s === 'error' || s === 'wait') return s;
    return s === 'busy' ? 'busy' : r.pend ? 'later' : r.own === 'device' ? 'exit' : 'ok';
  }
  const text = (r, k) => ({
    ok: data(r.id) ? 'Данные сохранены' : 'Прогресс сохранён', busy: 'Сохраняем…', later: 'Сохраняем…',
    exit: 'Сохранено здесь, в облако — при выходе', guest: `Без входа ${data(r.id) ? 'данные' : 'прогресс'} только на этом устройстве`,
    device: 'Сохранено на этом устройстве', offline: 'Нет сети: сохранено на устройстве',
    wait: 'Прогресс здесь и в облаке разный — спросим после выхода', error: 'В облако пока не сохранилось'
  })[k];

  function paint() {
    if (!run) return;
    const k = kind(run), d = $('save-dot');
    if (d.dataset.k !== k) { d.dataset.k = k; d.innerHTML = icon(ICON[k]); }
    const label = 'Закрыть приложение. ' + text(run, k);
    $('btn-float-back').title = label; $('btn-float-back').setAttribute('aria-label', label);
  }
  function tip(msg, k, ms = 2200) {
    const t = $('save-tip'); clearTimeout(tipT);
    t.dataset.k = k; t.innerHTML = `${icon(ICON[k])}<span>${esc(msg)}</span>`; t.hidden = false;
    tipT = setTimeout(hideTip, ms);
  }
  function hideTip() { clearTimeout(tipT); $('save-tip').hidden = true; }
  /** Надпись о состоянии: беда — сразу и один раз, обычное «сохранено» — изредка, после беды — сразу. */
  function tell(r) {
    paint();
    if (r !== run) return;
    const k = kind(r);
    if (k === 'offline' || k === 'error' || k === 'wait') { if (r.bad !== k) { r.bad = k; tip(text(r, k), k, 4000); } return; }
    if (!r.note || k === 'busy' || k === 'later') return;
    r.note = false;
    if (r.bad || Date.now() - r.shown > GAP) { r.bad = ''; r.shown = Date.now(); tip(text(r, k), k); }
  }

  /** Приложение открывается. */
  function start(id) { run = { id, touched: false, pend: false, own: '', note: false, shown: 0, bad: '' }; runs.set(id, run); hideTip(); paint(); }
  /** Приложение показалось на экране: сразу сказать, где хранится прогресс. */
  function hello() {
    if (!run || run.hello) return;
    run.hello = true;
    const k = kind(run);
    if (!KuCloud.user) tip(text(run, 'guest'), 'guest', 3500);
    else if (k === 'ok' || k === 'busy') tip(data(run.id) ? 'Данные сохраняются сами' : 'Прогресс сохраняется сам', 'ok');
    else tell(run);
  }
  /** Облако сменило состояние (saves.js). */
  function cloud(state) { if (!run) return; if (state === 'busy') run.pend = false; tell(run); }
  /** Приложение со своим хранилищем: saved — записано на сервер, device — пока только здесь, ok — отправлено, offline | error — не вышло. */
  function progress(id, state) {
    const r = runs.get(id); if (!r) return;
    if (state === 'saved' || state === 'device') r.touched = r.note = true;
    if (state === 'ok' && r.own) r.note = true;
    r.own = state === 'saved' || state === 'ok' ? '' : state;
    tell(r);
  }
  window.addEventListener('storage', e => {
    if (e.key === null) return;
    for (const r of runs.values()) if (SAVE_KEYS[r.id]?.some(p => e.key.startsWith(p))) { r.touched = r.note = r.pend = true; tell(r); }
  });

  function stop() { run = null; hideTip(); }
  /** Приложение закрыто, запись закончена: сказать, чем кончилось. */
  async function leave(r) {
    await new Promise(ok => setTimeout(ok, 150));                      // последние записи приложения ещё в пути
    if (runs.get(r.id) === r) runs.delete(r.id);
    if (!r.touched || appOpen()) return;
    const what = data(r.id) ? 'данные сохранены' : 'прогресс сохранён', s = r.own === 'offline' || r.own === 'error' ? r.own : Saves.state, name = appName(r.id);
    if (!KuCloud.user) toast(`${name}: ${what} на этом устройстве.${KuCloud.configured ? ' Войдите в аккаунт, чтобы не потерять.' : ''}`);
    else if (s === 'ok') toast(`${name}: ${what}`, 'ok');
    else if (s === 'offline') toast(`${name}: ${what} на устройстве. Отправим, когда появится сеть.`);
    else if (s === 'error') toast(`${name}: ${what} только на устройстве, в облако пока не вышло.`, 'err');
  }
  return { start, hello, cloud, progress, stop, leave, get run() { return run; }, get kind() { return run && kind(run); } };
})();
