'use strict';
/* ═══ Партия ═══ */
function begin(cfg) {
  AudioSys.init();
  closeAll();
  const W = cfg.tt ? new TT.World({ rules: cfg.rules, sides: cfg.sides, drill: cfg.drill, assist: settings.assist }) : new PC.World({
    rules: cfg.rules, sides: cfg.sides, obstacles: cfg.obstacles, powerups: cfg.powerups, retro: cfg.retro, arcade: cfg.arcade, simple: cfg.simple, firstServer: cfg.firstServer,
    serveSpeed: cfg.serveSpeed || 330, vmax: cfg.vmax || 800
  });
  S = {
    cfg, mode: cfg.mode, world: W, ended: false, playT: 0, newAch: [], names: cfg.names,
    g: { maxDef: 0, deuce: false }, goals: 0, bestBefore: stats.endless
  };
  Render.clear(); TR.clear(); T3.clear();
  Render.setRetro(cfg.retro);
  Render.setColors(null, cfg.oppColor);
  TR.setLook(cfg.look || {});
  $('screen-game').classList.toggle('tt', !!(cfg.tt || cfg.view3d)); $('screen-game').classList.toggle('retro', !!cfg.retro);
  $('g-title').textContent = cfg.title;
  $('hud-0-name').textContent = cfg.names[0];
  $('hud-1-name').textContent = cfg.names[1];
  if (cfg.oppColor) $('hud-1').style.setProperty('--opp', cfg.oppColor); else $('hud-1').style.removeProperty('--opp');
  paused = false; acc = 0; last = 0; hintKey = '';
  keys.clear(); touches.clear();
  showScreen('game');
  layout();
  requestAnimationFrame(layout);            // после показа экрана размеры точнее
  updateHud();
  if (cfg.mode !== 'survival' && cfg.mode !== 'campaign' && !cfg.drill && !cfg.retro && !cfg.simple) {
    const fs = W.score.matchFirst;
    Render.showBanner(cfg.mode === 'duo' ? `ПОДАЁТ ИГРОК ${fs + 1}` : fs === 0 ? 'ВАША ПОДАЧА' : 'ПОДАЁТ СОПЕРНИК', `Жребий · ${fmtFormat(cfg.rules.points, cfg.rules.games)}`, '#ffd60a', 1.6);
  }
  try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
}
function startMatch() {
  const lv = settings.aiLevel, ch = settings.aiChar;
  begin({ mode: 'match', rules: PC.rulesFor(settings.points, settings.winBy2, settings.games),
    sides: [{ kind: 'human' }, { kind: 'ai', skill: LEVEL_SKILL[lv], char: ch }],
    names: ['Вы', 'ИИ'], title: `С ЗАКРУТКОЙ · ${LEVEL_NAMES[lv].toUpperCase()}`, aiLevel: lv, aiChar: ch, skill: LEVEL_SKILL[lv] });
}
// внешность соперников турнира в объёмном виде
const TOUR_LOOK = [{ hair: '#2b211b' }, { hair: '#3b2418', long: true }, { hair: '#1f1a18', skin: '#dba57c' }, { hair: '#5a3320', long: true },
  { hair: '#8a5a2a', skin: '#efbf9b' }, { hair: '#1d1a1c', long: true }, { hair: '#8d9197', skin: '#d9a27a' }];
function startTour() {
  const i = tour.stage, o = PC.TOUR[i];
  begin({ tt: settings.tourKind === 'tennis', look: TOUR_LOOK[i], mode: 'tour', tourIdx: i, rules: PC.rulesFor(o.points, true, o.games),
    sides: [{ kind: 'human' }, { kind: 'ai', skill: o.skill, char: o.char }],
    names: ['Вы', o.name], title: `ТУРНИР · ${i + 1}/${PC.TOUR.length} · ${o.nick.toUpperCase()}`, skill: o.skill, oppColor: o.color });
}
function startLevel(i) {
  const L = PC.CAMPAIGN[i];
  lvSel = i;
  begin({ mode: 'campaign', levelIdx: i, rules: { points: L.target, winBy2: false, games: 1, every: 2 },
    sides: [{ kind: 'human' }, { kind: 'ai', skill: L.aiSkill, char: L.aiChar, w: L.aiW }],
    obstacles: L.obstacles, powerups: true, serveSpeed: L.serve, vmax: L.vmax,
    names: ['Вы', 'ИИ'], title: `КАМПАНИЯ · УР. ${i + 1}`, skill: L.aiSkill });
}
const SURV = { skill0: 0.05, skillStep: 0.065, serve0: 300, serveStep: 10, serveMax: 480 };
function startSurvival() {
  begin({ mode: 'survival', rules: { survival: true, every: 1 },
    sides: [{ kind: 'human' }, { kind: 'ai', skill: SURV.skill0, char: 'even' }], serveSpeed: SURV.serve0, vmax: 800,
    names: ['Вы', 'ИИ'], title: 'ВЫЖИВАНИЕ' });
}
// аркада с усилениями и ретро: с ИИ или вдвоём
function startVariant(kind) {
  const lv = settings.aiLevel, ch = settings.aiChar;
  begin({ mode: kind, [kind]: true, rules: PC.rulesFor(settings.points, settings.winBy2, settings.games),
    sides: [{ kind: 'human' }, { kind: 'ai', skill: LEVEL_SKILL[lv], char: ch }], serveSpeed: kind === 'retro' ? 340 : 330,
    names: ['Вы', 'ИИ'], title: kind === 'retro' ? 'РЕТРО-ПОНГ' : 'АРКАДА', aiLevel: lv, aiChar: ch, skill: LEVEL_SKILL[lv] });
}
function startDuo() {
  const v = settings.duoKind;
  begin({ mode: 'duo', retro: v === 'retro', arcade: v === 'arcade', serveSpeed: v === 'retro' ? 340 : 330, rules: PC.rulesFor(settings.points, settings.winBy2, settings.games),
    sides: [{ kind: 'human' }, { kind: 'human' }], names: ['Игрок 1', 'Игрок 2'], title: 'ВДВОЁМ' });
}
const vsAI = () => S && S.mode !== 'duo';

/* ── Показатели ── */
function dots(n, won) { let h = ''; for (let i = 0; i < n; i++) h += `<i class="${i < won ? 'on' : ''}"></i>`; return h; }
function updateHud() {
  if (!S) return;
  const W = S.world, sc = W.score, o = sc.o;
  const surv = S.mode === 'survival', drill = isDrill();
  $('hud-0-pts').textContent = sc.pts[0];
  if (surv) {
    $('hud-0-name').textContent = 'Голы';
    $('hud-1-name').textContent = 'Сила ИИ';
    $('hud-1-pts').textContent = Math.round(W.ai[1].P.skill * 100) + '%';
  } else if (S.mode === 'wall') $('hud-1-pts').textContent = '♥'.repeat(W.d.lives) || '0';
  else if (drill) $('hud-1-pts').textContent = W.d.total - W.d.balls;
  else $('hud-1-pts').textContent = sc.pts[1];
  $('hud-0-gm').innerHTML = o.games > 1 ? dots(o.games, sc.games[0]) : '';
  $('hud-1-gm').innerHTML = o.games > 1 ? dots(o.games, sc.games[1]) : '';
  const serving = !drill && !W.selfServe && (W.phase === 'serve' || W.phase === 'rally') ? W.server : -1;
  $('hud-0').classList.toggle('on', serving === 0);
  $('hud-1').classList.toggle('on', serving === 1);
  let ml, mv;
  if (drill) { ml = 'Рекорд'; mv = Math.max(drillBest(S.mode), sc.pts[0]); }
  else if (S.mode === 'campaign') { ml = 'Цель'; mv = o.points; }
  else if (surv) { ml = 'Рекорд'; mv = Math.max(stats.endless, sc.pts[0]); }
  else if (o.games > 1) { ml = 'Партии'; mv = `${sc.games[0]} : ${sc.games[1]}`; }
  else { ml = 'Партия'; mv = `до ${o.points}`; }
  $('hud-mid-l').textContent = ml; $('hud-mid-v').textContent = mv;
  // подзаголовок: партия и особые моменты
  let sub;
  if (drill) sub = S.mode === 'wall' ? 'МЯЧ В СТЕНКУ — ОЧКО' : 'ПОПАДАЙТЕ В КРУГИ';
  else if (S.mode === 'campaign') sub = PC.CAMPAIGN[S.cfg.levelIdx].name.toUpperCase();
  else if (surv) sub = 'ДО ПЕРВОГО ПРОПУСКА';
  else sub = (o.games > 1 ? `ПАРТИЯ ${sc.gameNo} · ` : '') + `ДО ${o.points}` + (o.winBy2 ? '' : ' БЕЗ РАЗНИЦЫ');
  let tag = '';
  // метки — только пока партия идёт (после решающего очка счёт уже окончательный)
  if (!sc.over && !surv && !drill && !W.gameJustEnded && (W.phase === 'serve' || W.phase === 'rally' || W.phase === 'point')) {
    if (sc.deuce() && sc.pts[0] === sc.pts[1]) tag = '<span class="st-tag">БОЛЬШЕ-МЕНЬШЕ</span>';
    else {
      const mp = [0, 1].find(s => sc.matchPoint(s)), gp = [0, 1].find(s => sc.gamePoint(s));
      if (mp !== undefined) tag = `<span class="st-tag${mp === 1 ? ' c2' : ''}">МАТЧБОЛ</span>`;
      else if (gp !== undefined) tag = `<span class="st-tag${gp === 1 ? ' c2' : ''}">${o.games > 1 ? 'ГЕЙМБОЛ' : 'МАТЧБОЛ'}</span>`;
    }
  }
  $('g-sub').innerHTML = esc(sub) + tag;
}
function popScore(side) {
  const el = $(side === 0 ? 'hud-0-pts' : 'hud-1-pts');
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
function serveHint() {
  const W = S && S.world, el = $('game-hint');
  const key = W ? (W.simple ? W.score.pts.join() + W.score.gameNo : W.phase) + (W.pt ? W.pt.server : '') + S.mode : '';
  if (key === hintKey) return;
  hintKey = key;
  if (W && W.simple) {                                        // пока не разыграно первое очко — как водить ракетку
    if (W.score.pts[0] + W.score.pts[1] + W.score.gameNo > 1) { el.classList.add('off'); return; }
    el.textContent = S.mode === 'duo' ? (coarse() ? 'Каждый ведёт пальцем в своей половине экрана' : 'Игрок 1 — A D или W S · игрок 2 — стрелки')
      : coarse() ? 'Ведите пальцем в любом месте — ракетка повторит' : 'Ведите мышью или клавишами A D, стрелками';
    el.classList.remove('off'); return;
  }
  if (!W || W.phase !== 'serve' || S.cfg.retro || S.mode === 'targets') { el.classList.add('off'); return; }
  const s = W.pt.server, sc = W.score, every = sc.o.every;
  // номер подачи в серии: «1 из 2» (при «больше-меньше» и в выживании — по одной)
  const nth = every > 1 && !sc.deuce() && !sc.o.survival ? ` (${every - sc.servesLeft() + 1} из ${every})` : '';
  let t;
  if (S.cfg.tt && !W.ai[s]) t = coarse() ? `${S.mode === 'wall' ? 'Начало' : 'Ваша подача' + nth}: тап или взмах вверх` : `${S.mode === 'wall' ? 'Начало' : 'Ваша подача' + nth}: щелчок или пробел, в момент удара ведите мышь`;
  else if (W.ai[s]) t = `Подаёт соперник${nth} — готовьтесь`;
  else if (S.mode === 'duo') t = `Подаёт игрок ${s + 1}${nth}: ${coarse() ? 'тап в своей половине' : 'пробел, Enter или тап'}`;
  else t = coarse() ? `Ваша подача${nth}: тап по полю, ведите палец — закрутка` : `Ваша подача${nth}: щелчок, пробел или Enter`;
  el.textContent = t; el.classList.remove('off');
}
function serveLabel() {
  const W = S.world;
  if (W.phase !== 'serve' || W.selfServe || S.mode === 'targets') return '';
  if (S.mode === 'wall') return coarse() ? 'ТАП — НАЧАТЬ' : 'ЩЕЛЧОК — НАЧАТЬ';
  const s = W.pt.server;
  if (S.mode === 'duo') return `ПОДАЁТ ИГРОК ${s + 1}`;
  return s === 0 ? 'ВАША ПОДАЧА' : 'ПОДАЧА';
}

/* ── События мира → звук, эффекты, статистика ── */
function handleEvents(evs) {
  if (S.cfg.tt) { handleTT(evs); return; }
  const W = S.world, C = Render.COL;
  for (const e of evs) {
    switch (e[0]) {
      case 'serve': updateHud(); break;
      case 'launch': sfx.serve(); updateHud(); break;
      case 'hit': {
        const [, side, sp, , , x, y, inSp] = e;
        if (S.cfg.retro) sfx.retro(side); else if (Render.art === 'original') sfx.paddle(sp / 60); else sfx.hit(side, sp);
        fx().spray(x, y, side === 0 ? -1 : 1, side === 0 ? C.cyan : (S.cfg.oppColor || C.pink), 8);
        if (!W.ai[side]) buzz(12);
        if (!S.cfg.retro) fx().shake(Math.min(4, sp / 300) * (Render.art === 'original' ? 0.4 : 1));
        if (W.rally >= 30 && (W.rally === 30 || W.rally % 10 === 0)) fx().float(x, side === 0 ? y - 40 : y + 40, `${W.rally} УДАРОВ!`, C.yellow, 15);
        if (W.rally >= 30) unlock('rally30');
        if (vsAI() && side === 0) {
          stats.hits++;
          if (inSp > stats.fastest) stats.fastest = Math.round(inSp);
          if (inSp >= W.vmax - 1 && W.vmax >= 780) unlock('speed');    // мяч на предельной скорости
        }
        if (W.rally > stats.longest) stats.longest = W.rally;
        break;
      }
      case 'itemNew': sfx.click(); break;
      case 'item': {
        const [, type, x, y, side] = e, it = PC.ITEMS[type];
        sfx.power(); fx().float(PC.FW / 2, side === 0 ? y + 44 : y - 44, it.name + '!', C.yellow, 15, S.mode === 'duo' && side === 1);
        fx().burst(x, y, Render.ITEM_COL[type], 16, 160, 0.5);
        if (vsAI() && side === 0) { stats.items++; if (stats.items >= 50) unlock('items'); }
        break;
      }
      case 'shield': sfx.wall(); fx().float(e[2], e[1] === 0 ? e[3] - 40 : e[3] + 40, 'ЩИТ!', C.green, 17); break;
      case 'wall': if (S.cfg.retro) sfx.retro(2); else sfx.wall(); fx().burst(e[1], e[2], '#ffffff', 4, 90, 0.3); break;
      case 'obstacle': sfx.wall(); fx().burst(e[2], e[3], '#ffffff', 5, 100, 0.3); break;
      case 'brick': {
        sfx.brick(); fx().burst(e[2], e[3], e[4], 24, 220, 0.6); fx().shake(5);
        if (e[5] === 0) { stats.bricks++; if (stats.bricks >= 50) unlock('bricks'); }   // кирпич разбит вашим мячом
        break;
      }
      case 'powerSpawn': fx().float(e[2], e[3] - 10, e[1] === 'expand' ? '↔' : '●●●', e[1] === 'expand' ? C.blue : C.yellow, 16); break;
      case 'power': sfx.power(); fx().float(e[2], e[3] - 24, e[1] === 'expand' ? 'ШИРЕ!' : 'МУЛЬТИМЯЧ!', e[1] === 'expand' ? C.blue : C.yellow, 16); fx().burst(e[2], e[3], e[1] === 'expand' ? C.blue : C.yellow, 16, 160, 0.5); break;
      case 'expandEnd': sfx.wall(); break;
      case 'point': onPoint(e[1], e[2]); break;
      case 'game': onGame(e[1], e[2], e[3]); break;
      case 'newgame': updateHud(); break;
      case 'end': onEnd(); break;
    }
  }
}
function pointStats(w, info) {
  const sc = S.world.score;
  if (w === 0) {
    stats.ptsW++;
    if (info.ace) { stats.aces++; unlock('ace'); }
    if (info.curveWin) { stats.curveWins++; unlock('curve'); }
  } else stats.ptsL++;
  const def = sc.pts[1] - sc.pts[0];
  if (def > S.g.maxDef) S.g.maxDef = def;
  if (sc.o.points >= 11 && sc.pts[0] >= sc.o.points - 1 && sc.pts[1] >= sc.o.points - 1) S.g.deuce = true;
}
function onPoint(w, info) {
  const W = S.world, C = Render.COL, sc = W.score;
  const human = !W.ai[w], loserSide = 1 - w;
  if (S.cfg.retro) sfx.retro(3); else if (S.mode === 'duo' || human) sfx.win(); else sfx.lose();
  buzz(w === 0 || S.mode === 'duo' ? 25 : [40, 30, 40]);
  fx().flash(loserSide, w === 0 ? C.cyan : (S.cfg.oppColor || C.pink));
  if (!S.cfg.retro) fx().burst(PC.FW / 2, loserSide === 0 ? PC.FL - 10 : 10, w === 0 ? C.cyan : (S.cfg.oppColor || C.pink), 40, 260, 0.8);
  if (!S.cfg.retro) fx().shake(Render.art === 'original' ? 3 : 9);
  const fy = loserSide === 0 ? PC.FL - 110 : 110;
  const label = info.ace ? 'ЭЙС!' : info.curveWin ? 'ЗАКРУТКА!' : '+1';
  if (!S.cfg.retro) fx().float(PC.FW / 2, fy, label, w === 0 ? C.cyan : (S.cfg.oppColor || C.pink), info.ace || info.curveWin ? 22 : 20, S.mode === 'duo' && w === 1);
  popScore(w);
  // статистика и достижения (только против ИИ)
  if (vsAI()) pointStats(w, info);
  if (S.mode === 'survival' && w === 0) {
    S.goals = sc.pts[0];
    const skill = Math.min(1, SURV.skill0 + SURV.skillStep * S.goals);
    W.setAI(1, skill, 'even');
    W.serveSpeed = Math.min(SURV.serveMax, SURV.serve0 + SURV.serveStep * S.goals);
    if (S.goals >= 10) unlock('survivor');
    if (S.goals === S.bestBefore + 1 && S.bestBefore > 0) fx().float(PC.FW / 2, PC.FL / 2, 'НОВЫЙ РЕКОРД!', C.yellow, 20);
  }
  saveStats();
  updateHud();
}
function onGame(w, score, isMatch) {
  const C = Render.COL;
  if (vsAI() && S.mode !== 'survival') {
    if (w === 0) {
      if (S.mode !== 'campaign') stats.gamesW++;
      const o = S.world.score.o;
      if (S.g.deuce && o.points >= 11) unlock('deuce');
      if (S.g.maxDef >= 5) unlock('comeback');
      if (o.points >= 11 && score[1] === 0) unlock('shutout');
    } else if (S.mode !== 'campaign') stats.gamesL++;
  }
  S.g = { maxDef: 0, deuce: false };
  if (!isMatch) {
    sfx.game();
    const who = S.mode === 'duo' ? `ИГРОК ${w + 1}` : w === 0 ? 'ВАША' : S.names[1].toUpperCase();
    const t = S.mode === 'duo' || w === 1 ? `ПАРТИЯ — ${who}` : 'ПАРТИЯ ВАША!';
    const sc = S.world.score;
    Render.showBanner(t, `${score[0]} : ${score[1]} · по партиям ${sc.games[0]} : ${sc.games[1]}`, w === 0 ? C.cyan : (S.cfg.oppColor || C.pink), PC.BREAK_PAUSE + PC.POINT_PAUSE - 0.2);
  }
  saveStats();
}

/* ── Конец матча / уровня / выживания ── */
function onEnd() {
  if (!S || S.ended) return;
  S.ended = true;
  keys.clear();
  const W = S.world, sc = W.score, mode = S.mode, won = sc.winner === 0;
  stats.played++;
  stats.time += Math.round(S.playT);
  const dur = Math.round(S.playT);
  const entry = { t: Date.now(), mode, opp: '', res: won ? 'W' : 'L', games: sc.games.slice(), scores: sc.done.map(x => x.slice()), dur, goals: 0 };
  const view = { title: '', cls: 'win', best: false, big: '', games: '', sub: '', rows: [], btns: [] };
  const gamesLine = () => sc.done.length > 1 || sc.o.games > 1 ? sc.done.map(([a, b]) => `<b class="${a > b ? 'w' : 'l'}">${a}:${b}</b>`).join('<span>·</span>') : '';
  const rallyRow = () => W.longest >= 2 ? ['Лучший розыгрыш', `${W.longest} ${plural(W.longest, 'удар', 'удара', 'ударов')}`] : null;
  const fast = Math.max(W.stats[0].maxHit, W.stats[1].maxHit);
  const speedRow = () => fast > 0 ? ['Самый быстрый мяч', `${S.cfg.tt ? ttKmh(fast) : kmh(fast)} км/ч`] : null;
  const oppLine = () => LEVEL_NAMES[S.cfg.aiLevel] + (S.cfg.simple ? ' · без закрутки' : ' · ' + charName(S.cfg.aiChar));
  const timeRow = () => ['Время', fmtDur(dur)];

  if (['match', 'table', 'tour', 'tennis', 'arcade', 'retro'].includes(mode)) {
    if (won) {
      stats.wins++; stats.streak++; stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
      unlock('first_win');
      if (S.cfg.skill >= 2 / 3 - 1e-6) unlock('pro');
      if (S.cfg.skill >= 1 - 1e-6) unlock('master');
    } else stats.streak = 0;
    if (mode !== 'tour' && mode !== 'match') {
      if (mode === 'table') stats[won ? 'd3W' : 'd3L'][S.cfg.aiLevel]++;
      else if (mode === 'tennis') { stats[won ? 'ttW' : 'ttL'][S.cfg.aiLevel]++; if (won) unlock('tennis'); }
      else { stats[mode + (won ? 'W' : 'L')]++; if (won && mode === 'retro') unlock('retro'); }
      entry.opp = oppLine();
    } else if (mode === 'match') {
      if (won) { stats.freeW++; stats.aiW[S.cfg.aiLevel]++; } else { stats.freeL++; stats.aiL[S.cfg.aiLevel]++; }
      entry.opp = oppLine();
    } else {
      stats.tourMatches++;
      const i = S.cfg.tourIdx, o = PC.TOUR[i];
      entry.opp = `${o.name} «${o.nick}»`;
      if (won) {
        stats.tourWins++;
        tour.best = Math.max(tour.best, i + 1);
        if (i >= PC.TOUR.length - 1) { stats.titles++; tour.stage = 0; unlock('champ'); S.champion = true; }
        else tour.stage = i + 1;
        saveTour();
      }
    }
    view.title = S.champion ? '🏆 ВЫ ЧЕМПИОН!' : won ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ';
    view.cls = won ? 'win' : 'lose';
    view.big = sc.o.games > 1 ? `${sc.games[0]} : ${sc.games[1]}` : `${sc.done[0][0]} : ${sc.done[0][1]}`;
    view.games = gamesLine();
    if (mode === 'tour') {
      const o = PC.TOUR[S.cfg.tourIdx], nx = PC.TOUR[tour.stage], a = o.f ? 'а' : '';
      view.sub = S.champion ? 'Все соперники повержены — титул ваш!'
        : won ? `${o.name} повержен${a}. Следующий соперник — ${nx.name} «${nx.nick}».`
        : `${o.name} «${o.nick}» оказал${o.f ? 'ась' : 'ся'} сильнее. Попробуйте ещё раз!`;
    } else view.sub = `${oppLine()} · ${fmtFormat(sc.o.points, sc.o.games)}`;
    view.rows = [['Очки', `${W.stats[0].points} : ${W.stats[1].points}`], S.cfg.simple ? null : ['Эйсы', W.stats[0].aces], rallyRow(), speedRow(), timeRow()];
    if (mode === 'tour') {
      const ladder = () => { toMenu(); renderTour(); openOv('ov-tour'); };
      if (S.champion) view.btns = [['🏆 Турнирная лестница', 'primary', ladder]];
      else if (won) view.btns = [['Следующий соперник ▶', 'primary', () => startTour()], ['🏆 Турнирная лестница', '', ladder]];
      else view.btns = [['↻ Переиграть', 'primary', () => startTour()], ['🏆 Турнирная лестница', '', ladder]];
    } else if (S.cfg.simple) view.btns = quickBtns();
    else view.btns = [['↻ Реванш', 'primary', () => begin(S.cfg)], ['⚙ Настроить матч', '', () => { toMenu(); setupMode = mode; renderSetup(); openOv('ov-setup'); }]];
    if (won) sfx.victory(); else sfx.defeat();
  } else if (mode === 'campaign') {
    const i = S.cfg.levelIdx, L = PC.CAMPAIGN[i], lastLv = i >= PC.CAMPAIGN.length - 1;
    stats.campPlayed++;
    entry.opp = `Уровень ${i + 1} · ${L.name}`;
    if (won) {
      stats.wins++;
      stats.campaign = Math.max(stats.campaign, i + 1);
      if (stats.campaign >= PC.CAMPAIGN.length) unlock('campaign');
    }
    view.title = won ? (lastLv ? '🏆 КАМПАНИЯ ПРОЙДЕНА!' : 'УРОВЕНЬ ПРОЙДЕН!') : 'ВЫ ПРОИГРАЛИ';
    view.cls = won ? 'win' : 'lose';
    view.big = `${sc.pts[0]} : ${sc.pts[1]}`;
    view.sub = won ? (lastLv ? 'Все 10 уровней позади. ИИ повержен!' : `Уровень ${i + 1} · ${L.name}`) : `Уровень ${i + 1} · ${L.name}. Машина оказалась сильнее.`;
    const bricks = W.stats[0].bricks + W.stats[1].bricks;
    if (L.obstacles.some(o => o.type === 'brick')) view.rows.push(['Кирпичей разбито', bricks]);
    view.rows.push(rallyRow(), timeRow());
    const next = won && !lastLv ? i + 1 : won ? 0 : i;
    view.btns = won
      ? [[lastLv ? '↻ Кампания с начала' : `Уровень ${i + 2} ▶`, 'primary', () => startLevel(next)], ['↻ Повторить уровень', '', () => startLevel(i)], ['🎮 Уровни', '', () => { toMenu(); lvSel = next; renderLevels(); openOv('ov-levels'); }]]
      : [['↻ Повторить уровень', 'primary', () => startLevel(i)], ['🎮 Уровни', '', () => { toMenu(); lvSel = i; renderLevels(); openOv('ov-levels'); }]];
    if (won) sfx.victory(); else sfx.defeat();
  } else if (mode === 'survival') {
    const goals = sc.pts[0];
    stats.survRuns++;
    entry.goals = goals; entry.res = 'L'; entry.opp = `ИИ до ${Math.round(W.ai[1].P.skill * 100)}%`;
    if (goals > stats.endless) { stats.endless = goals; view.best = true; }
    view.title = 'ИГРА ОКОНЧЕНА'; view.cls = 'lose';
    view.big = String(goals);
    view.sub = `${plural(goals, 'Гол', 'Гола', 'Голов')} до первого пропуска`;
    view.rows = [['Рекорд', stats.endless], ['Сила ИИ в конце', Math.round(W.ai[1].P.skill * 100) + '%'], rallyRow(), timeRow()];
    view.btns = [['↻ Играть снова', 'primary', () => startSurvival()]];
    sfx.defeat();
  } else {
    stats.duo++;
    unlock('friends');
    entry.res = won ? 'P1' : 'P2'; entry.opp = 'Игрок 1 — Игрок 2';
    view.title = `ИГРОК ${sc.winner + 1} ПОБЕДИЛ!`; view.cls = sc.winner === 0 ? 'p1' : 'p2';
    view.big = sc.o.games > 1 ? `${sc.games[0]} : ${sc.games[1]}` : `${sc.done[0][0]} : ${sc.done[0][1]}`;
    view.games = gamesLine();
    view.sub = `Игрок ${sc.winner + 1} (${sideName(sc.winner)}) сильнее`;
    view.rows = [['Очки', `${W.stats[0].points} : ${W.stats[1].points}`], S.cfg.simple ? null : ['Эйсы', `${W.stats[0].aces} : ${W.stats[1].aces}`], rallyRow(), speedRow(), timeRow()];
    if (S.cfg.simple) view.btns = quickBtns();
    else view.btns = [['↻ Реванш', 'primary', () => begin(S.cfg)], ['⚙ Настроить', '', () => { toMenu(); setupMode = 'duo'; renderSetup(); openOv('ov-setup'); }]];
    sfx.victory();
  }
  if (mode === 'survival') KuArcade.finish('done', { score: sc.pts[0], mode });
  else if (mode !== 'duo') KuArcade.finish(won ? 'win' : 'loss');           // вдвоём на одном экране — без опыта
  matchLog.unshift(entry);
  if (matchLog.length > 40) matchLog.length = 40;
  saveHistory();
  saveStats();
  setTimeout(() => { if (S && S.ended && curScreen === 'game') showOver(view); }, 450);
}
// цвет ракетки словами — по виду графики
const sideName = i => Render.art === 'original' ? ['красная ракетка', 'синяя ракетка'][i] : ['бирюзовый', 'розовый'][i];
function fmtDur(s) { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; }
let overBtns = [];
function showOver(v) {
  const h = $('o-title');
  h.textContent = v.title; h.className = v.cls;
  $('o-best').hidden = !v.best;
  $('o-score').textContent = v.big;
  $('o-games').innerHTML = v.games || '';
  $('o-games').hidden = !v.games;
  $('o-sub').textContent = v.sub;
  const st = $('o-stats');
  st.textContent = '';
  for (const [l, val] of v.rows.filter(Boolean)) { const d = document.createElement('div'), b = document.createElement('b'); d.textContent = l; b.textContent = val; d.appendChild(b); st.appendChild(d); }
  $('o-ach').innerHTML = S.newAch.map(a => `<span>${a.icon} ${esc(a.title)}</span>`).join('');
  overBtns = v.btns;
  const ids = ['o-next', 'o-again', 'o-extra'];
  ids.forEach((id, i) => {
    const b = $(id), d = v.btns[i];
    b.hidden = !d;
    if (d) { b.textContent = d[0]; b.className = 'ku-btn' + (d[1] ? ' ' + d[1] : ''); }
  });
  openOv('ov-over');
}
['o-next', 'o-again', 'o-extra'].forEach((id, i) => $(id).addEventListener('click', () => { sfx.click(); const d = overBtns[i]; if (d) d[2](); }));
$('o-menu').addEventListener('click', () => { sfx.click(); toMenu(); });

function toMenu() {
  if (S && !S.ended) { stats.time += Math.round(S.playT); saveStats(); }
  S = null; paused = false;
  closeAll();
  keys.clear(); touches.clear();
  Render.clear(); TR.clear(); T3.clear();
  showScreen('menu');
}

/* ── Пауза ── */
function pause() {
  if (!S || paused || S.ended || curScreen !== 'game') return;
  paused = true;
  keys.clear();
  const W = S.world, sc = W.score;
  let info;
  if (isDrill()) info = `Очки: ${W.d.points} · рекорд: ${Math.max(drillBest(S.mode), W.d.points)}`;
  else if (S.mode === 'survival') info = `Голов: ${sc.pts[0]} · рекорд: ${Math.max(stats.endless, sc.pts[0])}`;
  else if (S.mode === 'campaign') info = `Уровень ${S.cfg.levelIdx + 1} · ${PC.CAMPAIGN[S.cfg.levelIdx].name} · счёт ${sc.pts[0]} : ${sc.pts[1]}`;
  else info = `Счёт ${sc.pts[0]} : ${sc.pts[1]}` + (sc.o.games > 1 ? ` · партии ${sc.games[0]} : ${sc.games[1]}` : '') + ` · ${S.names[1]}`;
  $('pause-info').textContent = info;
  openOv('ov-pause');
}
function resume() {
  if (!paused) return;
  closeAll();
  paused = false; last = 0;
  if (S && S.cfg.simple && S.world.phase === 'rally') S.hold = 0.6;
  try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
}
$('btn-pause').addEventListener('click', () => { sfx.click(); pause(); });
$('p-resume').addEventListener('click', () => { sfx.click(); resume(); });
$('p-restart').addEventListener('click', () => { sfx.click(); if (S) { const c = S.cfg; if (S && !S.ended) { stats.time += Math.round(S.playT); saveStats(); } begin(c); } });
$('p-menu').addEventListener('click', () => { sfx.click(); toMenu(); });
$('p-rules').addEventListener('click', () => { sfx.click(); closeOv('ov-pause'); returnTo = 'ov-pause'; openOv('ov-rules'); });
$('p-settings').addEventListener('click', () => { sfx.click(); closeOv('ov-pause'); returnTo = 'ov-pause'; renderSettings(); openOv('ov-settings'); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('pagehide', () => { if (S && !S.ended && S.playT > 0) { stats.time += Math.round(S.playT); S.playT = 0; saveStats(); } });
