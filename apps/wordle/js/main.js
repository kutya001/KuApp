'use strict';
/* ═══ Кнопки ═══ */
$('#btn-daily').addEventListener('click', () => { sfx.click(); startDaily(settings.len); });
$('#btn-free').addEventListener('click', () => { sfx.click(); startFree(settings.len, false); });
$('#btn-rules').addEventListener('click', () => { sfx.click(); openOv('ov-rules'); });
$('#btn-stats').addEventListener('click', () => { sfx.click(); openStats(); });
$('#btn-ach').addEventListener('click', () => { sfx.click(); openAch(); });
$('#btn-history').addEventListener('click', () => { sfx.click(); openHistory(); });
$('#btn-settings').addEventListener('click', () => { sfx.click(); openSettings(false); });
$('#btn-pause').addEventListener('click', () => { sfx.click(); pause(); });
$('#btn-result').addEventListener('click', () => { sfx.click(); showOver(null); });
$('#p-resume').addEventListener('click', () => { sfx.click(); resume(); });
$('#p-new').addEventListener('click', () => { sfx.click(); newWordFree(); });
$('#p-giveup').addEventListener('click', () => { sfx.click(); giveUp(); });
$('#p-rules').addEventListener('click', () => { sfx.click(); returnTo = 'ov-pause'; hideOv('ov-pause'); openOv('ov-rules'); });
$('#p-settings').addEventListener('click', () => { sfx.click(); returnTo = 'ov-pause'; hideOv('ov-pause'); openSettings(true); });
$('#p-menu').addEventListener('click', () => { sfx.click(); toMenu(); });
$('#o-main').addEventListener('click', () => { sfx.click(); if (!G) return; if (G.mode === 'daily') startFree(G.L, false); else startFree(G.L, true); });
$('#o-share').addEventListener('click', () => { sfx.click(); shareResult(); });
$('#o-view').addEventListener('click', () => { sfx.click(); closeOv('ov-over'); });
$('#o-menu').addEventListener('click', () => { sfx.click(); toMenu(); });

/* ═══ Смена дня, недоигранное, восстановление ═══ */
// недоигранное до полуночи слово дня — поражение (одна попытка в день); записи без попыток просто удаляются
const LOST_MSG = 'Недоигранное слово дня засчитано как поражение';
function settleStaleDaily() {
  const td = today();
  let lost = 0, changed = false;
  for (const L of LENS) {
    for (const date of Object.keys(daily[L]).sort()) {
      const r = daily[L][date];
      if (date >= td || r.r !== undefined) continue;
      if (G && G.mode === 'daily' && G.L === L && G.date === date && !G.over && screen === 'game') continue;   // играется прямо сейчас
      changed = true;
      if (!r.g.length) { delete daily[L][date]; continue; }
      const target = dailyWord(L, date);
      r.r = r.g[r.g.length - 1] === target ? r.g.length : 0;           // угадано, но итог не успел записаться — победа
      const rec = recOf('daily', L);
      if (!(rec.day && rec.day >= date)) {
        WE.addResult(rec, r.r > 0, r.r, date);
        const end = new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), 23, 59).getTime();
        hist.push({ t: end, m: 'daily', L, w: target, n: r.r, h: r.h, d: WE.dailyNumber(date),
          r: r.g.map(w => WE.packRes(WE.score(w, target))).join('.'), s: Math.round(r.t / 1000), gu: false });
        if (!r.r) lost++;
      }
    }
  }
  if (changed) { hist.sort((a, b) => b.t - a.t); saveDaily(); saveStats(); saveHist(); }
  return lost;
}
// партия сегодня закончена, а итог не записан (страница закрылась между попыткой и записью) — дописать
function recoverFinished() {
  const td = today();
  for (const L of LENS) {
    const r = daily[L][td];
    if (r && r.r === undefined && r.g.length) {
      const g = fillGame(blankGame('daily', L, dailyWord(L, td), { date: td, num: WE.dailyNumber(td) }), r);
      if (isDone(g)) { const keep = G; G = g; recordResult(isSolved(g), false, true); G = keep; }
    }
    const s = saves[L];
    if (s && s.g.length) {
      const g = fillGame(blankGame('free', L, s.w), s);
      if (isDone(g)) { const keep = G; G = g; recordResult(isSolved(g), false, true); G = keep; }
    }
  }
}
let lastDay = today();
setInterval(() => {
  const td = today();
  if (td !== lastDay) { lastDay = td; const n = settleStaleDaily(); if (n) toast(LOST_MSG, 'bad', 3000); if (screen === 'menu') refreshMenu(); }
  if (screen === 'menu' && !document.hidden) $('#daily-sub').textContent = dailyState(settings.len);
  if (isOpen('ov-over')) updateNext();
}, 1000);

// свернули вкладку / ушли из приложения — пауза и сохранение
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (screen === 'game' && G && !G.over && !busy && !ovStack.length && !dialogOpen()) pause();
    clockStop(); if (G && !G.over) persist();
  } else { if (screen === 'menu') refreshMenu(); resumeClock(); }
});
window.addEventListener('pagehide', () => { clockStop(); if (G && !G.over) persist(); });
if (sysReduce && sysReduce.addEventListener) sysReduce.addEventListener('change', applyLook);

/* ═══ Старт ═══ */
applyLook();
buildKbd();
{
  const lost = settleStaleDaily();
  recoverFinished();
  checkAch(true);                      // накопленное прежней версией и ранее — молча
  refreshMenu();
  if (lost) setTimeout(() => toast(LOST_MSG, 'bad', 3000), 600);
}

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  const top = ovStack.length ? ovStack[ovStack.length - 1].id : null;
  if (top && top !== 'ov-pause' && top !== 'ov-over') closeOv(top);
  else if (screen !== 'game') return false;
  else if (top) toMenu();                                   // пауза или итог
  else if (!busy) { pause(); if (!paused) toMenu(); }       // busy — строка ещё открывается, итог вот-вот запишется
  return true;
};
