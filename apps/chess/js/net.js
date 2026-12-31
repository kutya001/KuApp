'use strict';
/* Экран игры по сети: ChessNet (online.js) ведёт партию с сервером, здесь она показывается тем же экраном, что и обычная. */
const netMeta = () => ({ color: settings.ncolor, base: settings.nbase, inc: settings.ninc });
function openNet() { setup('net'); listMine(); }
function openLobby() { if (!KuNet.isLoggedIn()) return toast('Для игры по сети войдите в аккаунт KuApp'); closeOv('ov-new'); ChessNet.lobby({ meta: netMeta, onStart: netStart }); }
/** Незаконченные партии по сети: в меню — счётчик, в окне — список. */
let mineList = []; async function findMine() { if (!KuNet.isLoggedIn()) { mineList = []; return; } try { mineList = await ChessNet.mine() || []; } catch (e) { mineList = []; } const n = mineList.filter(m => m.mine).length; $('btn-net').textContent = n ? `По сети (${n})` : 'По сети'; }
async function listMine() { await findMine(); const e = $('n-mine'); e.hidden = !mineList.length; e.innerHTML = mineList.length ? `<h3>Незаконченные партии</h3>${mineList.map(m => `<button class="ku-btn" data-id="${esc(m.id)}">${esc(m.name || 'Соперник')}<small>${m.mine ? 'ваш ход' : 'ход соперника'}, ${m.base ? `${m.base / 60} мин` : 'без часов'}</small></button>`).join('')}` : ''; }
$('n-mine').onclick = async e => { const b = e.target.closest('button'); if (!b) return; b.disabled = true; try { netStart(await ChessNet.resume(b.dataset.id)); } catch (x) { toast(x.message || 'Нет связи', 'bad'); listMine(); } };
function netStart(v) { if (!v) return; stopGame(); R = null; Q = null; closeAll(); G = fresh({ id: `net-${v.id}-${v.round}`, mode: 'net', net: v, me: v.me || 1, over: false }); load(G, []); show('game'); B.turn(G.me < 0); netDraw(v, true); }
function netDraw(v, first) {
  const g = G; if (!g || g.mode !== 'net' || !v) return; g.net = v; if (v.phase === 'wait') { paint(); g.note = { h: 'Ждём соперника', p: 'Партия начнётся сама, как только он войдёт.', a: [] }; return noteBar(); }
  const id = `net-${v.id}-${v.round}`; if (g.id !== id) { Object.assign(g, fresh({ id, mode: 'net', net: v, me: v.me }), { keep: 0 }); load(g, []); closeOv('ov-over'); B.turn(v.me < 0); } g.me = v.me; g.base = v.base; g.inc = v.inc; if (v.base && !g.clk) g.clk = [v.base * 1000, v.base * 1000];
  const same = g.ms.length <= v.moves.length && g.ms.every((m, i) => m === v.moves[i]), add = same ? v.moves.length - g.ms.length : -1; let mv; if (add) { if (add === 1) mv = ride(g.S, v.moves[v.moves.length - 1]); const hit = add === 1 && g.S.b[mv.t]; if (same) v.moves.slice(g.ms.length).forEach(m => push(g, m)); else load(g, v.moves); g.see = null; if (!first) { beep(C.check(g.S) ? 'check' : hit ? 'hit' : 'move'); if (add === 1) tellReader(`${v.by === v.me ? 'Ваш ход' : 'Ход соперника'}: ${sanAt(g, g.ms.length - 1)}`); } }
  g.over = v.phase === 'over'; g.note = offer(v); paint(mv); if (first && v.end) netEnd(v.end);
}
function offer(v) {
  if (v.phase === 'over') return v.again.foe && !v.again.me && !v.left ? { h: 'Соперник хочет реванш', p: 'Цвета поменяются.', a: [['Играть', () => ChessNet.rematch(), 1]] } : null;
  if (v.draw === 'foe') return { h: 'Соперник предлагает ничью', p: 'Ваш ход доской будет отказом.', a: [['Отказаться', () => ChessNet.draw(false)], ['Согласиться', () => ChessNet.draw(true), 1]] };
  if (v.back === 'foe') return { h: 'Соперник просит вернуть ход', p: 'Он хочет сыграть иначе.', a: [['Отказать', () => ChessNet.takeback(false)], ['Разрешить', () => ChessNet.takeback(true), 1]] }; return null;
}
function netEnd(e) {
  const g = G; if (!g || g.mode !== 'net' || !e || g.keep === g.id) return; g.keep = g.id; g.over = true; g.res = e.res; g.why = e.why; if (e.win !== 'abort') keep(g); paint(); const sign = e.gain < 0 ? '−' : '+';
  ending({ win: 'Победа!', loss: 'Поражение', draw: 'Ничья', abort: 'Партия отменена' }[e.win], reason(e.why, e.win === 'win'), e.win === 'abort' ? '' : `Рейтинг по сети ${e.elo} (${sign}${Math.abs(e.gain)})`, e.win); beep(e.win === 'loss' ? 'lose' : 'win');
}
function againNet() { const b = $('btn-again'); b.disabled = true; b.textContent = 'Ждём соперника'; ChessNet.rematch().then(ok => { if (!ok) { b.disabled = false; b.textContent = 'Реванш'; } }); }
ChessNet.on('state', v => netDraw(v)); ChessNet.on('end', e => netEnd(e)); ChessNet.on('error', e => { toast(e.message, 'bad'); if (G && G.mode === 'net' && !G.over) paint(); });
ChessNet.on('clock', c => { const g = G; if (!g || g.mode !== 'net') return; if (c.w !== null) { g.clk = [c.w, c.b]; clocks(); } const s = c.first !== null ? `Первый ход: ${time(c.first)}` : g.net.base === 0 && c.left ? `На ход ${c.left > 3600000 ? `${Math.ceil(c.left / 3600000)} ч` : time(c.left)}` : g.net.label || 'Партия по сети'; if ($('g-title').textContent !== s) $('g-title').textContent = s; });
ChessNet.on('peer', p => {
  const t = { join: 'Соперник вошёл, партия началась', start: 'Новая партия, цвета поменялись', nodraw: 'Соперник отказался от ничьей', noback: 'Соперник не разрешил вернуть ход', backed: 'Ход возвращён', leave: 'Соперник вышел' }[p.type]; if (t) toast(t); if (p.type === 'leave' && G && G.over) $('btn-again').hidden = true;
  if (p.type === 'again' && isOpen('ov-over')) { $('btn-again').textContent = 'Соперник ждёт: реванш'; } if (p.type === 'closed') { toast('Комната закрыта'); toMenu(); }
});
