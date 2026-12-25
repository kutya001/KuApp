'use strict';
/* ═══ Главные режимы: «Классика» (вид сверху) и «3D» (стол в перспективе) — одна и та же простая физика ═══
 * Ракетка только ездит за пальцем, мышью или клавишами; мяч вылетает сам. Очки, статистика, итоги — общие (game.js). */
// куда рисовать искры и подписи: у обоих видов одинаковый набор вызовов
const fx = () => S.cfg.view3d ? T3 : Render;

function startQuick(view3d) {
  const duo = settings.vs === 'duo', lv = settings.aiLevel, L = duo ? PC.SIMPLE_DUO : PC.SIMPLE[lv], name = view3d ? '3D' : 'КЛАССИКА';
  begin({ simple: true, view3d: !!view3d, mode: duo ? 'duo' : view3d ? 'table' : 'match', rules: PC.rulesFor(settings.points, settings.winBy2, settings.games),
    sides: [{ kind: 'human' }, duo ? { kind: 'human' } : { kind: 'ai', skill: L.skill, slip: L.slip, char: 'even' }],
    firstServer: duo ? null : 0,                               // первый мяч летит к компьютеру — есть время взять ракетку
    serveSpeed: L.serve, vmax: L.vmax, names: duo ? ['Игрок 1', 'Игрок 2'] : ['Вы', LEVEL_NAMES[lv]],
    title: duo ? name + ' · ВДВОЁМ' : name, aiLevel: lv, skill: LEVEL_SKILL[lv] });
}
// после партии: реванш или сразу другой вид с тем же соперником
const quickBtns = () => {
  const other = !S.cfg.view3d;
  return [['↻ Реванш', 'primary', () => startQuick(!other)], [other ? 'Сыграть в 3D' : 'Сыграть в «Классику»', '', () => startQuick(other)]];
};
// «3D»: эффекты и стук мяча о стол
function stepTable(dt) {
  T3.update(dt);
  if (T3.bounce(S.world)) sfx.table();
}
