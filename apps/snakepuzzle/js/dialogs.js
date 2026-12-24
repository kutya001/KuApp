'use strict';
/* ═══ Окна: уровни, скины, настройки ═══ */
function buildLevels() {
  const box = $('lv-list'); box.textContent = '';
  CHAPTERS.forEach((ch, ci) => {
    const end = ci + 1 < CHAPTERS.length ? CHAPTERS[ci + 1].from : LEVELS.length;
    const h = document.createElement('h3'); h.textContent = 'Глава ' + (ci + 1) + ' · ' + ch.name; box.appendChild(h);
    const grid = document.createElement('div'); grid.className = 'lv-grid';
    for (let i = ch.from; i < end; i++) {
      const L = LEVELS[i], best = data.done[L.id], ok = unlocked(i), btn = document.createElement('button');
      btn.className = 'lv-btn' + (best != null ? ' done' : '') + (L.id === data.cur ? ' cur' : '');
      btn.disabled = !ok; btn.title = (i + 1) + '. ' + L.n;
      const nb = document.createElement('b'), sp = document.createElement('span');
      nb.textContent = i + 1; sp.textContent = !ok ? '🔒' : best != null ? '✓' + (best ? ' ' + best : '') : 'новый';
      btn.append(nb, sp);
      btn.onclick = () => startLevel(i, true);
      grid.appendChild(btn);
    }
    box.appendChild(grid);
  });
}
function drawSkinPreview(c, s) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), cs = 26, n = 5;
  c.width = Math.round(n * cs * dpr); c.height = Math.round(cs * 1.15 * dpr);
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, cs * 0.075 * dpr);
  const segs = []; for (let i = 0; i < n; i++) segs.push({ x: n - 1 - i, y: 0 });
  drawSnake(g, segs, segs, cs, s, 'R', 1, {});
}
function buildSkins() {
  const box = $('sk-grid'); box.textContent = '';
  const cur = skin();
  for (const s of SKINS) {
    const ok = skinOpen(s), btn = document.createElement('button'), c = document.createElement('canvas');
    const nm = document.createElement('span'), sm = document.createElement('small');
    btn.className = 'sk-card' + (cur === s ? ' on' : ''); btn.disabled = !ok;
    nm.textContent = s.name; sm.textContent = !ok ? '🔒 Пройдите уровень ' + (s.need + 1) : cur === s ? 'Выбран' : 'Выбрать';
    btn.append(c, nm, sm);
    btn.onclick = () => { data.skin = s.id; saveJSON(KEY_DATA, data); buildSkins(); refreshMenu(); };
    box.appendChild(btn); drawSkinPreview(c, s);
  }
}
function applySettings() { $('screen-game').classList.toggle('no-pad', !settings.pad); if (screen === 'game') requestAnimationFrame(layout); }
function syncSettings() { $('set-sound').checked = settings.sound; $('set-vibro').checked = settings.vibro; $('set-pad').checked = settings.pad; }
['sound', 'vibro', 'pad'].forEach(k => $('set-' + k).addEventListener('change', e => {
  settings[k] = e.target.checked; saveJSON(KEY_SET, settings); applySettings();
}));
$('set-reset').onclick = async () => {
  const ok = await KuArcade.confirm('Стереть пройденные уровни, рекорды и выбор скина? Настройки останутся.', { title: 'Сброс прогресса', ok: 'Стереть', danger: true });
  if (!ok) return;
  data = { v: 1, done: {}, rev: {}, cur: LEVELS[0].id, skin: 'green' };
  saveJSON(KEY_DATA, data); clearSave(); refreshMenu();
  KuArcade.toast('Прогресс сброшен');
};
