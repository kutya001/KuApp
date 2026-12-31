"""«Шахматы» в настоящем Chromium: партии, часы, тренер, обучение, разбор, сеть вдвоём; четыре размера, оба вида графики, четыре темы.
   Запуск — через tests/browser_test.py: chess, chesslearn, chessnet, chesslook. Картинки: SHOTS=папка, один размер: SCREEN=390."""
import json
import __main__ as T
from browser_battle import sizes, shot
from browser_durak import CONTRAST as BASE

CONTRAST = BASE.replace("e.classList.contains('ku-card')", "e.matches('.ku-card, .ku-modal')")              # окна с прокруткой лежат на том же фоне, что и карточки

# что не помещается, что мельче 44 точек, что под стрелкой платформы, что на что налезло
FIT = """() => { const out = [], W = innerWidth, H = innerHeight, vis = e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }), ov = [...document.querySelectorAll('.ku-overlay.open')].pop(), root = ov || document.querySelector('.s.on');
  const roll = e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY + getComputedStyle(p).overflowX)) return true; return false; };
  for (const e of root.querySelectorAll('button, .frame, .side, .coach, .r-card, .r-graph, .g-note, h2, h3, p, b, small, textarea')) { if (!vis(e) || e.closest('.hero, .pcs')) continue; const r = e.getBoundingClientRect(), id = (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 24); if (!r.width) continue;
    if (!e.closest('.g-log') && (r.left < -1 || r.right > W + 1)) out.push('за краем ' + id); if (!roll(e) && (r.top < -1 || r.bottom > H + 1)) out.push(`ниже экрана ${id} ${r.bottom | 0}`); if (e.tagName === 'BUTTON' && !(W >= 820 && H > 500 && e.closest('.g-log')) && !(H < 500 && e.closest('.g-log')) && (r.width < 43.5 && !e.closest('.ku-seg') || r.height < 43.5)) out.push(`мелко ${id} ${r.width | 0}×${r.height | 0}`);
    if (r.left < 60 && r.top < 60 && r.right > 4 && r.bottom > 4 && !roll(e)) out.push('под стрелкой ' + id); if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + id); }
  const hit = (a, b) => { a = a.getBoundingClientRect(); b = b.getBoundingClientRect(); return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2; };
  if (!ov) { const P = [...root.querySelectorAll(':scope > .frame, :scope > .side, :scope > .g-log, :scope > .g-acts, :scope > .coach, :scope > .r-card, :scope > .r-graph, #btn-pause, .g-top h2')].filter(vis); P.forEach((a, i) => P.slice(i + 1).forEach(b => { if (hit(a, b) && !a.contains(b)) out.push(`налезло ${a.id || a.className} на ${b.id || b.className}`); })); } return [...new Set(out)]; }"""


async def fit(f, tag):
    await f.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().endTime === Infinity)", timeout=8000); bad = await f.evaluate(FIT); T.check(not bad, tag + 'всё помещается', bad)


async def opened(b, size, name=''):
    T.open_new(); c = await T.context(b, size); pg = await T.home(c)
    if name: await T.register(pg, name)
    f = await T.launch(pg, 'chess'); await pg.wait_for_timeout(300); return c, pg, f


async def spot(f, board, sq):
    """Середина клетки в координатах страницы."""
    return await f.evaluate("""([b, s]) => { const r = __ev(b).cell(__ev('C').sq(s)).getBoundingClientRect(); let o = [0, 0]; try { const q = frameElement.getBoundingClientRect(); o = [q.left, q.top]; } catch {} return [r.left + r.width / 2 + o[0], r.top + r.height / 2 + o[1]]; }""", [board, sq])


async def tap(pg, f, board, uci):
    for s in (uci[:2], uci[2:4]): await pg.mouse.click(*await spot(f, board, s))


async def drag(pg, f, board, uci):
    a, z = await spot(f, board, uci[:2]), await spot(f, board, uci[2:4]); await pg.mouse.move(*a); await pg.mouse.down(); await pg.mouse.move((a[0] + z[0]) / 2, (a[1] + z[1]) / 2, steps=4); await pg.mouse.move(*z, steps=3); await pg.mouse.up()


async def games(b, label, size):
    tag = f'Шахматы {label}: '; c, pg, f = await opened(b, size); ev = lambda s: f.evaluate('s => __ev(s)', s); until = lambda s, ms=9000: f.wait_for_function(f'__ev({json.dumps(s)})', timeout=ms); w = size[0]
    await fit(f, tag + 'меню — '); await shot(pg, f'chess-menu-{w}'); await f.click('#btn-ai'); await fit(f, tag + 'новая партия — '); await shot(pg, f'chess-new-{w}')
    await f.click('#n-lvl [data-v="2"]'); await f.click('#n-base [data-v="300"]'); await fit(f, tag + 'новая партия с часами — '); await f.click('#n-inc [data-v="3"]'); T.check('Ученик' in await f.inner_text('#lvl-n'), tag + 'уровень назван'); await f.click('#f-coach'); await f.click('#btn-start')
    T.check(await ev('[G.mode, G.lvl, G.me, G.base, G.inc, G.coach, G.clk.join()].join()') == 'ai,2,1,300,3,false,300000,300000', tag + 'партия по выбранным условиям')
    # касание, перетаскивание, чужое не двигается, ответ компьютера
    await pg.mouse.click(*await spot(f, 'B', 'e2')); T.check(await ev("[...document.querySelectorAll('#g-board .dot')].map(e => C.name(+e.dataset.i)).sort().join()") == 'e3,e4', tag + 'видны возможные ходы'); await pg.mouse.click(*await spot(f, 'B', 'e5')); T.check(await ev('G.ms.length + "," + B.sel') == '0,-1', tag + 'невозможный ход не сделан, выбор снят')
    await tap(pg, f, 'B', 'e2e4'); await until('G.ms.length === 2 && !G.busy'); T.check(await ev('G.S.s === 1 && B.b[C.sq("e4")] === 1'), tag + 'ход сделан, компьютер ответил')
    await tap(pg, f, 'B', 'e8e7'); T.check(await ev('G.ms.length') == 2, tag + 'чужой фигурой не пойти'); await drag(pg, f, 'B', 'd2d3'); await until('G.ms.length === 4 && !G.busy'); T.check(await ev('B.b[C.sq("d3")]') == 1, tag + 'фигуру можно перетащить')
    await ev("load(G, replay('e2e4 e7e5')); G.t = 0; paint()"); t = await ev('G.clk[0]'); await pg.wait_for_timeout(700); T.check(200 < t - await ev('G.clk[0]') < 1600, tag + 'часы идут у того, чей ход'); await f.click('#btn-pause'); await fit(f, tag + 'пауза — '); await pg.wait_for_timeout(200); t = await ev('G.clk[0]'); await pg.wait_for_timeout(600); T.check(await ev('G.clk[0]') == t, tag + 'на паузе часы стоят'); await f.locator('#ov-pause [data-close]').click()
    await fit(f, tag + 'партия — '); await shot(pg, f'chess-game-{w}')
    # просмотр прошлого хода, отмена, подсказка
    await f.click('#g-log [data-k="1"]'); T.check(await ev('G.see === 1 && B.b[C.sq("e5")] === 0'), tag + 'прошлый ход виден на доске'); await ev('kuBack()'); T.check(await ev('G.see === null && B.b[C.sq("e5")] === -1'), tag + '«Назад» возвращает к партии')
    await f.click('[data-a=undo]'); T.check(await ev('[G.ms.length, G.help].join()') == '0,true', tag + 'отмена вернула к вашему ходу'); await ev("load(G, replay('e2e4 g7g6 d1h5 a7a6')); G.asking = false; paint()"); await f.click('[data-a=hint]'); await until('G.hint === 1', 5000); T.check(await f.locator('#g-board .key').count() == 1, tag + 'подсказка сначала показывает фигуру'); await f.click('[data-a=hint]'); await until('B.a.length === 1', 5000); T.check(True, tag + 'потом ход')
    # сохранение: закрыли и вернулись
    await ev("load(G, replay('e2e4 e7e5 g1f3 b8c6')); G.clk = [200000, 210000]; Save.put(G)"); await ev('toMenu()'); T.check(await f.is_visible('#btn-continue'), tag + 'в меню «Продолжить»'); await fit(f, tag + 'меню с партией — '); await f.click('#btn-continue'); T.check(await ev('uciLine(G.ms)') == 'e2e4 e7e5 g1f3 b8c6' and 195000 < await ev('G.clk[0]') <= 200000, tag + 'партия продолжилась с теми же часами')
    # рокировка и превращение нажатиями
    await ev("Brain.drop(); G.busy = false; load(G, replay('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5')); G.see = null; paint()"); await tap(pg, f, 'B', 'e1g1'); T.check(await ev("B.b[C.sq('f1')] === 4 && B.b[C.sq('g1')] === 6"), tag + 'рокировка: король и ладья на местах')
    await ev("Brain.drop(); G.mode = 'two'; G.busy = false; G.over = false; load(G, replay('a2a4 b7b5 a4b5 a7a6 b5a6 h7h6 a6a7 h6h5')); paint()"); await tap(pg, f, 'B', 'a7b8'); await f.wait_for_selector('#ov-promo.open'); await fit(f, tag + 'выбор фигуры — '); await f.click('#promo-row [data-v="2"]'); T.check(await ev("B.b[C.sq('b8')]") == 2, tag + 'пешка стала выбранной фигурой')
    # тренер и итог
    await ev("settings.coach = true; settings.base = 0; begin('ai')"); await ev("Brain.drop(); G.busy = false; load(G, replay('e2e4 g7g6')); paint(); next()"); await tap(pg, f, 'B', 'd1h5'); await until('!!G.note'); T.check('забирает ферзя' in await f.inner_text('#g-note') and await ev('G.ms.length') == 2, tag + 'тренер предупредил', await f.inner_text('#g-note')); await fit(f, tag + 'тренер — '); await shot(pg, f'chess-coach-{w}')
    await f.locator('#g-note .primary').click(); T.check(await ev('G.note === null && B.b[C.sq("d1")] === 5'), tag + 'можно переходить'); await tap(pg, f, 'B', 'd2d4'); await until('G.ms.length === 4', 9000); T.check(True, tag + 'хороший ход тренер пропускает')
    r = await ev('Prog.cr'); await ev("Brain.drop(); G.coach = false; G.help = false; G.busy = false; G.lvl = 4; load(G, replay('e2e4 e7e5 f1c4 b8c6 d1h5 g8f6')); paint()"); await tap(pg, f, 'B', 'h5f7'); await f.wait_for_selector('#ov-over.open'); T.check('Победа' in await f.inner_text('#o-t') and 'мат' in await f.inner_text('#o-s') and await ev('Prog.cr') > r, tag + 'мат — победа, рейтинг вырос'); await fit(f, tag + 'итог — '); await shot(pg, f'chess-over-{w}')
    T.check(await ev('Save.get() === null && Past.all().length > 0 && Past.all()[0].res') == '1-0', tag + 'партия ушла в прошлые')
    # время вышло; у соперника один король — ничья
    await ev("settings.base = 180; begin('two'); load(G, replay('e2e4 e7e5')); G.clk = [40, 90000]"); await until('G.over'); T.check(await ev('[G.res, G.why].join()') == '0-1,time', tag + 'время вышло — поражение'); T.check(await ev("[bare(C.load('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'), -1), bare(C.load('4k3/7p/8/8/8/8/8/R3K3 w - - 0 1'), -1)].join()") == 'true,false', tag + 'один король выиграть по времени не может')
    # порченые данные не мешают запуску
    await ev("for (const k of [SET_KEY, SAVE_KEY, PROG_KEY, PAST_KEY]) localStorage.setItem(k, '{\"v\":1,\"moves\":\"e2e5\",\"own\":[1],\"pz\":7}')"); await pg.evaluate('closeApp()'); f = await T.launch(pg, 'chess'); T.check(await f.evaluate("__ev('scr === \"menu\" && Save.get() === null && Past.all().length === 0 && Prog.pr === 800')"), tag + 'испорченное сохранение заменено начальным')
    T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_chess(b):
    for k, s in sizes().items(): await games(b, k, s)


async def learning(b, label, size):
    tag = f'Шахматы, обучение {label}: '; c, pg, f = await opened(b, size); ev = lambda s: f.evaluate('s => __ev(s)', s); until = lambda s, ms=9000: f.wait_for_function(f'__ev({json.dumps(s)})', timeout=ms); w = size[0]
    await f.click('#btn-learn'); await fit(f, tag + 'список уроков — '); await shot(pg, f'chess-learn-{w}'); await f.click('#l-list li button'); T.check(await ev('scr') == 'lesson', tag + 'урок открылся')
    # все шаги всех уроков: помещаются на экран и проходятся верными ответами
    bad = await f.evaluate("""async fit => { const out = [], check = __ev(fit), wait = ms => new Promise(r => setTimeout(r, ms)); __ev('settings.calm = true; settings.snd = false; globalThis.sleep0 = sleep; 1'); const FL = __ev('FLAT');
      for (const l of FL) { __ev(`startLesson('${l.id}')`); for (let i = 0; i < l.steps.length; i++) { __ev(`Q.i = ${i}; begin2()`); await new Promise(r => requestAnimationFrame(r)); const x = check(); if (x.length) out.push(`${l.id} ${i}: ${x[0]}`); const say = document.querySelector('.c-say'); if (say.scrollHeight > say.clientHeight + 2 && innerHeight > 500 && innerWidth > 380) out.push(`${l.id} ${i}: текст не влез`); } } return out; }""", '(' + FIT + ')')
    T.check(not bad, tag + 'все шаги помещаются', bad[:6])
    if size[0] == 390:
        solve = """async id => { const wait = ms => new Promise(r => setTimeout(r, ms)), E = __ev, until = async (s, ms = 9000) => { for (let t = 0; t < ms; t += 40) { if (E(s)) return true; await wait(40); } return false; }; E(`startLesson('${id}')`);
          for (let g = 0; g < 14; g++) { if (E("$('c-h').textContent") === 'Урок пройден') return ''; const t = E('step().t'), i = E('Q.i');
            if (t === 'show') await until("Q.btn.length > 1", 20000); else if (t === 'pick') for (const s of E('step().ok')) E(`T.tap(C.sq('${s}'))`);
            else if (t === 'go') { for (const s of E('step().stars')) { const k = E('Q.star'); for (let n = 0; n < 6 && E('Q.star') === k && !E('Q.wait'); n++) { const u = E(`(() => { const goal = C.sq('${s}'), q = [[Q.at, []]], seen = new Set([Q.at]); while (q.length) { const [at, p] = q.shift(); if (at === goal) return p[0]; const S = C.load(C.save(Q.S)); S.b[at === Q.at ? 127 : at] = 0; if (at !== Q.at) { S.b[at] = S.b[Q.at]; S.b[Q.at] = 0; const L = C.load(C.save(S)); if (!L) continue; for (const m of C.moves(L)) if (C.from(m) === at && !seen.has(C.to(m))) { seen.add(C.to(m)); q.push([C.to(m), [...p, C.uci(m)]]); } } else for (const m of C.moves(Q.S)) if (C.from(m) === at && !seen.has(C.to(m))) { seen.add(C.to(m)); q.push([C.to(m), [C.uci(m)]]); } } return ''; })()`); if (!u) return `${id} ${i}: нет пути`; E(`tryMove(C.sq('${u.slice(0, 2)}'), C.sq('${u.slice(2, 4)}'))`); await wait(30); } } }
            else if (t !== 'say') { const l = E("step().t === 'move' ? [step().ok[0]] : step().line"); for (let n = 0; n < l.length; n += 2) { if (!await until(`!Q.wait && (step().t === 'move' || Q.n === ${n})`)) return `${id} ${i}: не дождались хода ${n}`; const u = l[n]; E(`tryMove(C.sq('${u.slice(0, 2)}'), C.sq('${u.slice(2, 4)}'))`); if (u[4]) { await wait(30); E(`promoOk(${' nbrq'.indexOf(u[4]) + 1})`); } await wait(30); } }
            if (t !== 'say' && t !== 'show' && !await until("document.querySelector('#coach').classList.contains('ok')")) return `${id} ${i} ${t}: не засчитан — ${E("$('c-h').textContent + ': ' + $('c-p').textContent")}`; const last = E('Q.btn.length - 1'); E(`Q.btn[${last}][1]()`); await wait(20); } return `${id}: не кончается`; }"""
        ids = await ev('FLAT.map(l => l.id)'); bad = [r for r in [await f.evaluate(solve, i) for i in ids] if r]; T.check(not bad, tag + f'все уроки ({len(ids)}) проходятся', bad[:6]); T.check(await ev('Object.keys(Prog.les).length') == len(ids), tag + 'прогресс записан')
    # ошибка в уроке: сказано почему, ход возвращается
    await ev("(() => { const l = FLAT.find(l => l.steps.some(s => s.t === 'move' && s.no && Object.keys(s.no).length)), i = l.steps.findIndex(s => s.t === 'move' && s.no && Object.keys(s.no).length); startLesson(l.id); Q.i = i; begin2(); })()"); u = await ev('Object.keys(step().no)[0]'); await tap(pg, f, 'T', u); await f.wait_for_selector('#coach.no'); T.check(await f.inner_text('#c-p') == await ev(f"step().no['{u}']"), tag + 'объяснено, чем плох ход'); await fit(f, tag + 'ошибка — '); await shot(pg, f'chess-wrong-{w}'); await f.locator('#c-acts .primary').click(); T.check(await ev('C.save(Q.S) === C.save(C.load(step().fen)) && !Q.wait'), tag + 'ход возвращён')
    await ev('kuBack()'); T.check(await ev('scr') == 'learn', tag + '«Назад» — к списку')
    bad = await ev("(() => { const out = []; for (const l of FLAT) l.steps.forEach((s, i) => { if (s.t !== 'go') return; startLesson(l.id); Q.i = i; begin2(); const k = Q.S.b.findIndex((p, j) => !(j & 0x88) && p === -6 * Q.S.s); for (let at = 0; at < 120; at++) { if (at & 0x88 || Q.S.b[at] && at !== Q.at) continue; const p = Q.S.b[Q.at]; Q.S.b[Q.at] = 0; Q.S.b[at] = p; Q.at = at; if (T.o.moves(at).includes(k)) out.push(l.id + ' ' + i + ' ' + C.name(at)); } }); return out; })()"); T.check(not bad, tag + 'в упражнениях короля взять нельзя', bad[:5]); await ev("openLearn('les')")
    # дебют: по стрелкам, затем по памяти
    await f.click('#l-tab [data-v=op]'); await fit(f, tag + 'дебюты — '); await ev('startOpening(5, 0)'); await f.locator('#c-acts .primary').click(); await fit(f, tag + 'план дебюта — '); await f.locator('#c-acts .primary').click()
    for part in ('по стрелкам', 'по памяти'):
        for _ in range(16):
            await until("!Q.wait || document.querySelector('#coach').classList.contains('ok')")
            if await ev("document.querySelector('#coach').classList.contains('ok')"): break
            u = await ev('step().line[Q.n]'); await tap(pg, f, 'T', u); await pg.wait_for_timeout(60)
        T.check(await ev("document.querySelector('#coach').classList.contains('ok')"), tag + 'дебют ' + part + ' пройден', await f.inner_text('#coach')); await f.locator('#c-acts .primary').click()
    T.check(await ev("Prog.op['sicilian:0'] || Object.values(Prog.op)[0]") == 2, tag + 'дебют помечен как выученный')
    # задачи: неверный ход объяснён, верный меняет рейтинг
    await ev('openTasks()'); await fit(f, tag + 'задачи — '); await shot(pg, f'chess-tasks-{w}'); await f.click('[data-k=m1]'); await fit(f, tag + 'задача — '); r = await ev('Prog.pr'); u = await ev('Q.p.line[0]'); await tap(pg, f, 'T', u)
    if len(u) > 4: await f.click(f"#promo-row [data-v=\"{' nbrq'.index(u[4]) + 1}\"]")
    await f.wait_for_selector('#coach.ok'); T.check(await ev('Prog.pr') > r and await ev('Prog.pz[Q.id]') == 1, tag + 'задача решена, рейтинг вырос'); await fit(f, tag + 'решено — '); await f.locator('#c-acts .primary').click(); r = await ev('Prog.pr')
    await ev("(() => { const m = C.moves(Q.S).find(m => C.uci(m) !== Q.p.line[0] && !C.promo(m)); tryMove(C.from(m), C.to(m)); })()"); await f.wait_for_selector('#coach.no'); await until("!$('c-p').textContent.startsWith('Проверяю')"); T.check(len(await f.inner_text('#c-p')) > 5, tag + 'неверный ход объяснён', await f.inner_text('#c-p')); await fit(f, tag + 'неверно — '); await f.locator('#c-acts .primary').click(); u = await ev('Q.p.line[0]'); await tap(pg, f, 'T', u)
    if len(u) > 4: await f.click(f"#promo-row [data-v=\"{' nbrq'.index(u[4]) + 1}\"]")
    await f.wait_for_selector('#coach.ok'); T.check(await ev('Prog.pr') < r and await ev('Prog.pz[Q.id]') == 2, tag + 'с ошибкой рейтинг падает')
    # разбор: ошибки найдены, задачи из своих ошибок, запись партии
    await ev("Past.add({ id: 'проба', d: Date.now(), mode: 'ai', me: 1, lvl: 2, foe: '', res: '0-1', why: 'resign', moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5 e1g1 d7d6 f3g5 h7h6 d1h5 f6h5' }); openPast()"); await fit(f, tag + 'прошлые партии — '); await f.click('#past-l button'); await fit(f, tag + 'разбор идёт — '); await until('R && R.done', 40000)
    g = await ev('R.ms.map((m, i) => gradeOf(R, i)).join("")'); T.check(g[12] == '3' and g[13] == '0', tag + 'потеря ферзя — грубая ошибка', g); await ev('at(13)'); t = await f.inner_text('.r-card'); T.check('Грубая ошибка' in t and 'забирает ферзя' in t, tag + 'сказано, что потеряно', t); await fit(f, tag + 'разбор — '); await shot(pg, f'chess-review-{w}')
    await until('Prog.own.length > 0', 9000); T.check(await ev("Prog.own.some(q => q.id === 'проба:12')"), tag + 'ошибка стала задачей'); await f.click('#r-acts [data-a=more]'); await fit(f, tag + 'запись — '); T.check('7. Qh5 Nxh5' in (await f.input_value('#pgn-t')).replace('\n', ' '), tag + 'запись партии'); await ev('kuBack(); kuBack()'); T.check(await ev('scr') == 'past', tag + '«Назад» — к прошлым партиям')
    await f.click('#btn-import'); await f.fill('#pgn-t', '1. e4 e5 2. Кf3 Кq9'); await f.click('#btn-load'); T.check(await ev('scr') == 'past', tag + 'непонятная запись не загружается'); await f.fill('#pgn-t', '[White "Анна"]\n\n1. e4 e5 2. Nf3 Nc6 1-0'); await f.click('#btn-load'); T.check(await ev("scr + R.ms.length + $('r-title').textContent") == 'review4Анна — Чёрные', tag + 'чужая партия загружена')
    await ev('kuBack()'); T.check(await ev('Past.all().length') == 2, tag + 'обе партии в списке'); T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_chesslearn(b):
    for k, s in sizes().items(): await learning(b, k, s)


async def t_chessnet(b):
    """Двое по сети: настройки, часы, ничья, возврат после закрытия, сдача, реванш, рейтинг."""
    tag = 'Шахматы по сети: '; c1, p1, f1 = await opened(b, (390, 844), 'Айдай'); c2, p2, f2 = await opened(b, (1280, 800), 'Тимур'); E = lambda f, s: f.evaluate('s => __ev(s)', s); until = lambda f, s, ms=15000: f.wait_for_function(f'__ev({json.dumps(s)})', timeout=ms)
    await f1.click('#btn-net'); await fit(f1, tag + 'окно — '); await f1.click('#n-color [data-v=w]'); await f1.click('#n-base [data-v="300"]'); await f1.click('#n-inc [data-v="3"]'); await f1.click('#btn-start'); await f1.locator('.kn-btn', has_text='Создать комнату').first.click(); await f1.wait_for_function("/^[A-Z0-9]{4,}$/.test((document.querySelector('.kn-code') || {}).textContent || '')", timeout=15000); code = await f1.inner_text('.kn-code')
    await f2.click('#btn-net'); await f2.click('#btn-start'); await f2.fill('.kn-inp[placeholder=КОД]', code); await f2.locator('.kn-btn', has_text='Войти').first.click()
    for f in (f1, f2): await until(f, "scr === 'game' && G && G.mode === 'net' && G.net.phase === 'play'")
    T.check([await E(f, 'G.me + "," + B.flip + "," + G.base') for f in (f1, f2)] == ['1,false,300', '-1,true,300'], tag + 'цвета и часы как выбрал хозяин', [await E(f, 'G.me + "," + B.flip + "," + G.base') for f in (f1, f2)])
    await tap(p2, f2, 'B', 'e7e5'); T.check(await E(f2, 'G.ms.length') == 0, tag + 'не в свою очередь не пойти')
    async def move(pg, f, g, u, n): await until(f, f'myTurn() && G.ms.length === {n}'); await tap(pg, f, 'B', u); await until(g, f'G.ms.length === {n + 1}')
    for i, u in enumerate(['e2e4', 'e7e5', 'g1f3', 'b8c6']): await move(*((p2, f2, f1) if i % 2 else (p1, f1, f2)), u, i)
    await fit(f1, tag + 'партия 390 — '); await fit(f2, tag + 'партия 1280 — '); await shot(p1, 'chess-net-390'); await shot(p2, 'chess-net-1280'); T.check(await E(f1, 'G.clk[0] < 303500 && G.clk[0] > 200000'), tag + 'часы идут с прибавкой', await E(f1, 'G.clk.join()'))
    await f1.click('[data-a=draw]'); await until(f2, '!!G.note'); T.check('ничью' in await f2.inner_text('#g-note'), tag + 'предложение ничьей пришло'); await fit(f2, tag + 'предложение — '); await f2.locator('#g-note button', has_text='Отказаться').click(); await until(f2, '!G.note'); T.check(not await E(f1, 'G.over'), tag + 'отказ — играем дальше')
    # закрыл приложение и вернулся
    await p1.evaluate('closeApp()'); f1 = await T.launch(p1, 'chess'); await f1.wait_for_function("document.querySelector('#btn-net').textContent.includes('(1)')", timeout=9000); await f1.click('#btn-net'); await f1.wait_for_selector('#n-mine button'); await fit(f1, tag + 'окно с партией — '); await f1.click('#n-mine button'); await until(f1, "scr === 'game' && G.ms.length === 4"); T.check(await E(f1, 'myTurn()'), tag + 'вернулся в ту же партию')
    await move(p1, f1, f2, 'f1c4', 4); await f2.click('[data-a=resign]'); T.check(await f2.inner_text('.ku-dialog p') == 'Партия закончится поражением.', tag + 'перед сдачей переспрашивает'); await f2.locator('.ku-dialog.open .ku-btn', has_text='Сдаться').click()
    for f in (f1, f2): await f.wait_for_selector('#ov-over.open', timeout=15000)
    T.check(['Победа' in await f1.inner_text('#o-t'), 'Поражение' in await f2.inner_text('#o-t')] == [True, True] and 'Рейтинг по сети 1220' in await f1.inner_text('#o-x') and '1180' in await f2.inner_text('#o-x'), tag + 'итог и рейтинг у обоих', [await f1.inner_text('#ov-over'), await f2.inner_text('#ov-over')]); await fit(f1, tag + 'итог — ')
    await f1.click('#btn-again'); await f2.wait_for_function("document.querySelector('#btn-again').textContent.includes('ждёт')", timeout=15000); await f2.click('#btn-again')
    for f in (f1, f2): await until(f, "G.net.round === 2 && G.net.phase === 'play' && !isOpen('ov-over')")
    T.check([await E(f, 'G.me') for f in (f1, f2)] == [-1, 1], tag + 'реванш: цвета поменялись'); await move(p2, f2, f1, 'd2d4', 0); T.check(await E(f1, "Past.all().length === 1 && Past.all()[0].mode === 'net'"), tag + 'сетевая партия в списке прошлых')
    T.check(not p1.errs and not p2.errs, tag + 'без ошибок', (p1.errs + p2.errs)[:3]); await c1.close(); await c2.close()


async def t_chesslook(b):
    """Оба вида и четыре темы: читается, рисунок доски меняется сразу."""
    c, pg, f = await opened(b, (390, 844)); ev = lambda s: f.evaluate('s => __ev(s)', s); seen = set()
    await ev("Past.add({ id: 'проба', d: Date.now(), mode: 'ai', me: 1, lvl: 2, foe: '', res: '1-0', why: 'mate', moves: 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7', an: { v: [30, 30, 30, 20, 30, 0, 29999, 30000], b: ['e2e4', 'e7e5', 'g1f3', 'g8f6', 'g1f3', 'g7g6', 'h5f7', ''] } })")
    for art, themes in (('original', ('light', 'dark', 'warm', 'neon')), ('neon', ('light', 'neon'))):
        for th in themes:
            tag = f'Шахматы, вид {art}/{th}: '; await pg.evaluate("([a, t]) => { KuTheme.setArt ? KuTheme.setArt(a) : 0; KuTheme.set(t); }", [art, th]); await f.evaluate("([a, t]) => { document.documentElement.dataset.art = a; document.documentElement.dataset.theme = t; dispatchEvent(new Event('ku-art')); dispatchEvent(new Event('ku-theme')); }", [art, th]); await pg.wait_for_timeout(150)
            for name, js in (('меню', 'toMenu()'), ('новая партия', "setup('ai')"), ('партия', "closeAll(); settings.base = 300; settings.coach = false; begin('two'); load(G, replay('e2e4 d7d5 e4d5')); G.clk = [15000, 90000]; paint()"), ('уроки', "openLearn('les')"), ('дебюты', "openLearn('op')"), ('урок', 'startLesson(FLAT[1].id)'), ('задачи', 'openTasks()'), ('прошлые', 'openPast()'), ('разбор', "openReview('проба'); at(6)"), ('запись', 'openPgn()')):
                await ev(js); await f.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().endTime === Infinity)", timeout=8000); bad = await f.evaluate(CONTRAST); T.check(not bad, tag + name + ' читается', bad[:5]); await shot(pg, f'chess-{art}-{th}-{name}')
            await ev("closeAll(); begin('two')"); seen.add(await ev("(() => { const g = B.cv.getContext('2d'), s = B.cv.width / 8; return [...g.getImageData(s * 1.5 | 0, s * .5 | 0, 1, 1).data].join(); })()"))
    T.check(len(seen) >= 3, 'Шахматы: доска перерисована под вид и тему', seen); T.check(not pg.errs, 'Шахматы, вид: без ошибок', pg.errs[:3]); await c.close()
