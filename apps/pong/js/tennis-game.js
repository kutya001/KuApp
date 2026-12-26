'use strict';
/* ═══ Настольный теннис: события движка TT → звук, эффекты, подсказки; тренировки «У стенки» и «Мишени» ═══ */
const isDrill = () => !!S && (S.mode === 'wall' || S.mode === 'targets');
const ttKmh = v => Math.round(v * 3.6);
const drillBest = mode => mode === 'wall' ? stats.wallBest : stats.targBest;

function startTennis() {
  const lv = settings.aiLevel, ch = settings.aiChar;
  begin({ tt: true, mode: 'tennis', rules: PC.rulesFor(settings.points, settings.winBy2, settings.games),
    sides: [{ kind: 'human' }, { kind: 'ai', skill: LEVEL_SKILL[lv], char: ch }],
    names: ['Вы', LEVEL_NAMES[lv]], title: 'НАСТОЛЬНЫЙ ТЕННИС', aiLevel: lv, aiChar: ch, skill: LEVEL_SKILL[lv] });
}
function startDrill(mode) {
  begin({ tt: true, mode, drill: mode, rules: { survival: true, every: 1 }, sides: [{ kind: 'human' }, { kind: 'none' }],
    names: ['Очки', mode === 'wall' ? 'Попытки' : 'Мячей'], title: mode === 'wall' ? 'У СТЕНКИ' : 'МИШЕНИ' });
}

// где ракетка встретит мяч — кружок-подсказка (настройка «Помощь в ударах»)
function aimHint() {
  const W = S.world, st = W.st;
  if (!settings.assist || W.phase !== 'rally' || !st || (st.hitter === 0 && S.mode !== 'wall') || st.stage === 'towall') { TR.setHint(null); return; }
  const f = W.forecast(0, TT.HOME - 0.04);
  TR.setHint(f.lost || Math.abs(f.x) > 1.4 ? null : f);
}
const REASON = { 'Мимо ракетки': 'НЕ ОТБИТ', 'Двойной отскок': 'ДВА ОТСКОКА', 'Аут': 'АУТ', 'Сетка': 'СЕТКА', 'Не перелетел': 'НЕ ПЕРЕЛЕТЕЛ' };
function handleTT(evs) {
  const W = S.world, C = Render.COL;
  for (const e of evs) {
    switch (e[0]) {
      case 'serve': TR.setHint(null); updateHud(); break;
      case 'toss': sfx.click(); break;
      case 'robot': sfx.serve(); aimHint(); break;
      case 'launch': case 'hit': {
        const [, side, sp, x, y, z, inSp] = e;
        sfx.paddle(sp); if (!W.ai[side]) buzz(sp > 8 ? 22 : 12);
        TR.puff(x, y, z, sp > 8.5 ? 8 : 3);
        if (sp > 9.5) { TR.shake(3); if (side === 0) TR.float(x, y - 0.3, z + 0.3, ttKmh(sp) + ' км/ч', C.yellow, 16); }
        if (side === 0 && !isDrill()) {
          if (e[0] === 'hit') stats.hits++;
          stats.ttFast = Math.max(stats.ttFast, ttKmh(sp));
          if (W.rally > stats.longest) stats.longest = W.rally;
        }
        if (!isDrill() && W.rally >= 30) unlock('rally30');
        if (!isDrill() && W.rally >= 20 && W.rally % 10 === 0) TR.float(0, 0, 0.5, W.rally + ' УДАРОВ!', C.yellow, 18);
        aimHint();
        break;
      }
      case 'bounce': sfx.table(); TR.mark(e[1], e[2], 0.002); if (W.phase === 'rally') aimHint(); break;
      case 'floor': sfx.floor(); break;
      case 'net': sfx.net(); if (W.phase === 'rally') { TR.float(e[2], 0, 0.3, e[1] === 'cord' ? 'ТРОС!' : 'СЕТКА', C.text, 14); aimHint(); } break;
      case 'edge': if (W.phase === 'rally') TR.float(e[1], e[2], 0.25, 'РЕБРО!', C.yellow, 16); break;
      case 'let': Render.showBanner('ПЕРЕПОДАЧА', 'Мяч задел сетку при подаче — очко не считается', C.yellow, 1.1); break;
      case 'wall': sfx.table(); TR.mark(e[1], 0, e[2], true); aimHint(); break;
      case 'score': {
        const [, n, hit, x, y, z] = e;
        if (hit) { sfx.win(); buzz(20); } else if (S.mode === 'targets') sfx.wall();
        TR.float(x, y, z + 0.15, '+' + n + (hit && W.d.combo > 1 ? ` ×${W.d.combo}` : ''), hit ? C.yellow : C.text, hit ? 24 : 15);
        const best = drillBest(S.mode);
        if (!S.best && best > 0 && W.d.points > best) { S.best = true; TR.float(0, 0, 0.75, 'НОВЫЙ РЕКОРД!', C.yellow, 20); }
        if (hit && W.d.combo >= 3 && S.mode === 'targets') unlock('sniper');
        if (S.mode === 'wall' && W.d.points >= 100) unlock('wall100');
        popScore(0); updateHud();
        break;
      }
      case 'miss': sfx.lose(); buzz([30, 30, 30]); TR.setHint(null); TR.float(0, 0.6, 0.35, e[1].toUpperCase(), C.text, 18); updateHud(); break;
      case 'point': onPointTT(e[1], e[2]); break;
      case 'game': onGame(e[1], e[2], e[3]); break;
      case 'newgame': updateHud(); break;
      case 'end': if (isDrill()) endDrill(); else onEnd(); break;
    }
  }
}
function onPointTT(w, info) {
  const C = Render.COL;
  if (w === 0) sfx.win(); else sfx.lose();
  buzz(w === 0 ? 25 : [40, 30, 40]);
  TR.setHint(null);
  TR.float(0, 0, 0.55, info.ace ? (w === 0 ? 'ЭЙС!' : 'ЭЙС СОПЕРНИКА') : REASON[info.reason] || info.reason.toUpperCase(), w === 0 ? C.yellow : C.text, 24);
  popScore(w);
  pointStats(w, info);
  saveStats(); updateHud();
}
function endDrill() {
  if (S.ended) return;
  S.ended = true;
  const W = S.world, d = W.d, wall = S.mode === 'wall', key = wall ? 'wallBest' : 'targBest', dur = Math.round(S.playT);
  const best = d.points > stats[key];
  stats[wall ? 'wallRuns' : 'targRuns']++; stats.time += dur;
  if (best) stats[key] = d.points;
  if (!wall && d.points >= 300) unlock('marksman');
  matchLog.unshift({ t: Date.now(), mode: S.mode, opp: '', res: 'W', games: [0, 0], scores: [], dur, goals: d.points });
  if (matchLog.length > 40) matchLog.length = 40;
  saveHistory(); saveStats();
  KuArcade.finish('done', { score: d.points, mode: S.mode });
  const mode = S.mode, view = { title: wall ? 'ТРЕНИРОВКА ОКОНЧЕНА' : 'МЯЧИ КОНЧИЛИСЬ', cls: 'win', best: best && d.points > 0, big: String(d.points), games: '',
    sub: wall ? 'Каждый мяч в стенку — очко, в мишень — больше' : 'Чем меньше мишень и длиннее серия, тем больше очков',
    rows: [['Рекорд', stats[key]], wall ? ['Ударов', d.hits] : ['В мишень', `${d.hits} из ${d.total}`], ['Время', fmtDur(dur)]],
    btns: [['↻ Играть снова', 'primary', () => startDrill(mode)]] };
  if (best) sfx.victory(); else sfx.game();
  setTimeout(() => { if (S && S.ended && curScreen === 'game') showOver(view); }, 450);
}
