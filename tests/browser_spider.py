"""«Паук» в настоящем Chromium: меню, перенос пальцем и касанием, раздача, отмена, подсказка, рекорды, сохранение, конец партии, «Назад»;
   четыре размера, оба вида графики, четыре темы. Группа spider в tests/browser_test.py. Картинки: SHOTS=папка, один размер: SCREEN=390."""
import json
import __main__ as T
from browser_battle import sizes, shot

# что не помещается, мельче 44 точек, под стрелкой платформы, налезло; карты — не за краем, значение каждой открытой карты видно
FIT = """() => { const out = [], W = innerWidth, H = innerHeight, vis = e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const root = [...document.querySelectorAll('.ku-overlay.open')].pop() || document.querySelector('.s.on'), sc = e => { for (let p = e; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return true; } return false; };
  for (const e of root.querySelectorAll('button, .card, h1, h2, p, b, small')) { if (!vis(e) || e.closest('#hero')) continue; const r = e.getBoundingClientRect(), id = (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 24); if (!r.width) continue;
    if (r.left < -1 || r.right > W + 1 || !sc(e) && (r.top < -1 || r.bottom > H + 1)) out.push(['за краем', id, r.left | 0, r.top | 0, r.right | 0, r.bottom | 0].join(' '));
    if (e.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5)) out.push('мелко ' + id); if (r.left < 62 && r.top < 62 && e.tagName !== 'P') out.push('под стрелкой ' + id);
    if (e.tagName === 'BUTTON' && e.id !== 'stock' && e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + id); }
  const hit = (a, b) => { a = a.getBoundingClientRect(); b = b.getBoundingClientRect(); return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2; };
  if (root.dataset.s === 'game') { const g = s => [...root.querySelectorAll(s)].filter(vis); for (const [a, b] of [['.acts button, #btn-pause, #stock, .hud div', '#cards .card'], ['.acts button', '#stock, .acts button, .hud div, #btn-pause']]) for (const x of g(a)) for (const y of g(b)) if (x !== y && hit(x, y)) out.push(`налезло: ${x.id || x.textContent} на ${y.id || y.className} ${y.getAttribute('aria-label') || ''}`);
    for (const e of g('#cards .card[role=button]')) { const r = e.getBoundingClientRect(), t = e.querySelector('.ix').getBoundingClientRect(), n = [...g('#cards .card')].find(q => q._c === e._c && q._i === e._i + 1), y = n ? n.getBoundingClientRect().top : r.bottom; if (t.bottom > y + 1.5) out.push(`значение перекрыто: ${e.getAttribute('aria-label')} ${t.bottom | 0} > ${y | 0}`); if (t.height < 8.5) out.push(`значение мелкое: ${e.getAttribute('aria-label')} ${t.height.toFixed(1)}`); } }
  return [...new Set(out)]; }"""
CONTRAST = """() => { const lum = v => { v = v.slice(0, 3).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, out = [], css = n => getComputedStyle(document.documentElement).getPropertyValue(n);
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const bg = e => { const st = []; for (; e; e = e.parentElement) { if (e.classList.contains('ku-card') || e.id === 'spider') { st.push(rgb(css(e.id ? '--felt' : '--bg1'))); break; } const c = rgb(getComputedStyle(e).backgroundColor); if (c[3]) st.push(c); if (c[3] > .97) break; } let r = [255, 255, 255]; for (const c of st.reverse()) r = r.map((v, i) => v * (1 - c[3]) + c[i] * c[3]); return r; };
  const need = (f, b, id) => { const x = lum(f), y = lum(b), k = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); if (k < 4.5) out.push(k.toFixed(2) + ' ' + id); };
  for (const n of ['--blk', '--red-s', '--club', '--diam']) need(rgb(css(n)), rgb(css('--paper')), 'масть ' + n);
  const root = [...document.querySelectorAll('.ku-overlay.open')].pop() || document.querySelector('.s.on');
  for (const e of root.querySelectorAll('button, small, b, p, h1, h2')) { if (!e.checkVisibility({ visibilityProperty: true }) || !e.textContent.trim() || e.disabled || e.id === 'stock') continue; const s = getComputedStyle(e); if (s.backgroundImage !== 'none' || s.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || s.color === 'rgba(0, 0, 0, 0)') continue; const c = rgb(s.color), b = bg(e); need(c.slice(0, 3).map((v, i) => v * c[3] + b[i] * (1 - c[3])), b, (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 20)); }
  return out; }"""
# стол из заданных столбцов: карта — [старшинство 1…13, масть]; закрытые — down
SET = """(n, cols, o = {}) => { const used = new Set(), id = ([r, s]) => { for (let k = s; k < 8; k += n) { const c = k * 13 + r - 1; if (!used.has(c)) { used.add(c); return c; } } throw Error('нет карты ' + r); }; const S = Spider.start(n, Spider.shuffle());
  S.cols = Array.from({ length: 10 }, (_, i) => (cols[i] || []).map(id)); S.down = S.cols.map((c, i) => (o.down || [])[i] || 0); S.left = o.left ?? 0; const rest = S.deck.filter(c => !used.has(c)); if (S.left) S.deck = [...Array(104 - S.left * 10).fill(0), ...rest.slice(0, S.left * 10)];
  for (let k = 0; k < (o.done || 0); k++) S.done.push(Array.from({ length: 13 }, (_, i) => 1040 + k * 13 + 12 - i)); S.steps = o.steps || 0; stop(); clearTable(); G = { S, sec: o.sec || 0, over: false, plan: [] }; relayout(); }"""


async def fit(f, tag):
    await f.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().endTime === Infinity)", timeout=9000); await f.page.wait_for_timeout(330)
    bad = await f.evaluate(FIT); T.check(not bad, tag + 'всё помещается', bad[:8])


async def spot(f, c, i=None):
    """Точка на видимой полоске карты (столбец, место) в координатах страницы; без места — пустой столбец или нижняя карта."""
    return await f.evaluate("""([c, i]) => { const ev = __ev, n = ev(`G.S.cols[${c}].length`), e = n ? ev(`sprites.get(G.S.cols[${c}][${i ?? 'G.S.cols[' + c + '].length - 1'}])`) : ev(`slots[${c}]`), r = e.getBoundingClientRect(), q = frameElement ? frameElement.getBoundingClientRect() : { left: 0, top: 0 }; return [q.left + r.left + r.width / 2, q.top + r.top + Math.min(8, r.height / 3)]; }""", [c, i])


async def t_spider(b):
    for label, size in sizes().items():
        T.open_new(); T.sql("insert into private.access_rules values ('spider', true, true) on conflict do nothing"); w = size[0]; tag = f'Паук {label}: '; c = await T.context(b, size); pg = await T.home(c); f = await T.launch(pg, 'spider'); await pg.wait_for_timeout(500)
        async def ev(s): return await f.evaluate('s => __ev(s)', s)
        async def board(a): await ev(f'({SET})({a})'); await pg.wait_for_timeout(80)
        async def tap(col, i=None): await pg.mouse.click(*await spot(f, col, i)); await pg.wait_for_timeout(330)
        cols = lambda: ev('G.S.cols.map(c => c.length).join()')
        async def drag(a, z, stop=False):
            await pg.mouse.move(*a); await pg.mouse.down(); await pg.mouse.move((a[0] + z[0]) / 2, (a[1] + z[1]) / 2, steps=4); await pg.mouse.move(*z, steps=4)
            if not stop: await pg.mouse.up(); await pg.wait_for_timeout(330)
        await f.evaluate("() => { window.__fin = []; const o = KuArcade.finish; KuArcade.finish = (...a) => { __fin.push(a); return o(...a); }; }"); fin = lambda: f.evaluate('JSON.stringify(__fin)')

        # меню и раздача
        await fit(f, tag + 'меню — '); await shot(pg, f'spider-menu-{w}'); await f.click('#seg-n [data-v="2"]'); await f.click('#btn-new'); await pg.wait_for_timeout(1300)
        T.check(await cols() == '6,6,6,6,5,5,5,5,5,5' and await ev('G.S.n') == 2 and await f.locator('#cards .card').count() == 54, tag + 'сдано 54 карты, две масти'); await fit(f, tag + 'начало — '); await shot(pg, f'spider-start-{w}')
        T.check(await ev('G.sec') == 0, tag + 'до первого хода время стоит'); same = await ev('G.S.deck.join()')
        await f.click('#stock'); await pg.wait_for_timeout(900); T.check(await cols() == '7,7,7,7,6,6,6,6,6,6' and await f.inner_text('#h-score') == '499' and await f.locator('#stock .card').count() == 4, tag + 'раздача: по карте на столбец'); await pg.wait_for_timeout(700); T.check(await ev('G.sec') > .3, tag + 'время пошло')
        await f.click('#btn-undo'); await pg.wait_for_timeout(350); T.check(await cols() == '6,6,6,6,5,5,5,5,5,5' and await f.inner_text('#h-score') == '498' and await f.locator('#cards .card').count() == 54 and await f.locator('#btn-undo').is_disabled(), tag + 'отмена раздачи')

        # касание, перетаскивание, недопустимый ход
        await board('2, [[[2, 0], [8, 0], [7, 0], [6, 0]], [[9, 1]], [[9, 0]], [[7, 1]], [], [[13, 0]], [[13, 1]], [[12, 1]], [[1, 0]], [[4, 1]]], { down: [1], left: 2 }'); await tap(0, 3); T.check(await cols() == '1,1,4,1,0,1,1,1,1,1' and await ev('G.S.down[0]') == 0, tag + 'касание: вся цепочка — на свою масть, карта вскрылась', await cols())
        await f.click('#btn-undo'); await pg.wait_for_timeout(330); T.check(await cols() == '4,1,1,1,0,1,1,1,1,1' and await ev('G.S.down[0]') == 1, tag + 'отмена закрывает карту обратно')
        a, z = await spot(f, 0, 1), await spot(f, 1); await drag(a, z, True); T.check(await f.locator('.card.drag').count() == 3 and await f.locator('.can').count() == 3, tag + 'тянется цепочка, видно, куда можно', [await f.locator('.card.drag').count(), await f.locator('.can').count()]); await shot(pg, f'spider-drag-{w}'); await pg.mouse.up(); await pg.wait_for_timeout(330); T.check(await cols() == '1,4,1,1,0,1,1,1,1,1', tag + 'перетащили на чужую масть', await cols())
        await drag(await spot(f, 1, 2), await spot(f, 4)); T.check(await cols() == '1,2,1,1,2,1,1,1,1,1', tag + 'часть цепочки — в пустой столбец', await cols())
        was, n = await cols(), await ev('G.S.steps'); await drag(await spot(f, 5), await spot(f, 8)); T.check(await cols() == was and await ev('G.S.steps') == n, tag + 'нельзя — карта вернулась'); T.check(await ev("(() => { const e = sprites.get(G.S.cols[5][0]).getBoundingClientRect(); return Math.abs(e.left - layer.getBoundingClientRect().left - colX(5)) < 2; })()"), tag + 'на своё место')
        await tap(8); T.check(await ev('G.S.steps') == n + 1, tag + 'туз лёг на двойку'); await f.click('#btn-undo'); await pg.wait_for_timeout(300)

        # настоящий палец, а не мышь
        if w < 1000:
            from browser_games import Fingers
            await board('1, [[[8, 0], [7, 0]], [[9, 0]], [], [[8, 0]]]'); await Fingers(pg).tap(await spot(f, 0, 1)); await pg.wait_for_timeout(330); T.check(await cols() == '0,3,0,1,0,0,0,0,0,0', tag + 'палец: касание ходит', await cols())
            p, q = await spot(f, 1, 1), await spot(f, 2); await Fingers(pg).swipe(*p, q[0] - p[0], q[1] - p[1]); await pg.wait_for_timeout(330); T.check(await cols() == '0,1,2,1,0,0,0,0,0,0' and await ev('D') is None, tag + 'палец: перетащил в пустой столбец', await cols())

        # подсказка и раздача при пустом столбце
        await board('1, [[[5, 0], [9, 0]], [[13, 0]], [[11, 0]], [[7, 0]], [[3, 0]], [[1, 0]], [[13, 0]], [[11, 0]], [[7, 0]], []], { left: 2 }'); await f.click('#stock'); await pg.wait_for_timeout(300); t = await f.inner_text('.ku-toast'); T.check('пустой столбец' in t and await ev('G.S.left') == 2 and await f.locator('.slot.aim').count() == 1, tag + 'раздать нельзя, показан пустой столбец', t); await shot(pg, f'spider-nodeal-{w}')
        await f.click('#btn-hint'); await pg.wait_for_timeout(200); T.check(await f.locator('.card.pick').count() == 1 and await f.locator('.slot.aim').count() == 1 and 'Займите' in await f.inner_text('.ku-toast'), tag + 'подсказка: занять столбец'); await tap(0, 1); await f.click('#btn-hint'); await pg.wait_for_timeout(150); T.check(await f.locator('#stock.aim').count() == 1, tag + 'дальше подсказка — раздать')
        await board('2, [[[8, 0]], [[9, 0]], [[9, 1]], [[13, 0]], [[13, 0]], [[13, 0]], [[13, 1]], [[13, 1]], [[13, 1]], [[1, 0]]]'); await f.click('#btn-hint'); T.check(await ev('G.S.cols[1][0] === +document.querySelector("#cards .aim").dataset.c'), tag + 'подсказка — своя масть'); await shot(pg, f'spider-hint-{w}'); await tap(0); await f.click('#btn-hint'); await pg.wait_for_timeout(150); await shot(pg, f'spider-nomoves-{w}')
        await board('1, ' + json.dumps([[[13, 0]]] * 8 + [[[2, 0]], [[2, 0]]])); await f.click('#btn-hint'); await pg.wait_for_timeout(150); T.check('не видно' in await f.inner_text('.ku-toast'), tag + 'честно: ходов не видно')

        # длинные столбцы: пять закрытых и двадцать открытых; собранные ряды
        long = [[r, 0] for r in (3, 9, 2, 6, 11, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 13, 12, 11, 10, 9, 8, 7, 6, 5)]; await board('1, ' + json.dumps([long, [[r, 0] for r in (4, 8, 1, 10, 10, 9, 8, 7, 6, 5, 4, 3, 2)], [[1, 0]], [[12, 0], [5, 0], [10, 0]]]) + ', { down: [5, 4, 0, 1], left: 1, done: 3 }')
        await fit(f, tag + 'длинный столбец — '); await pg.wait_for_timeout(3200); await shot(pg, f'spider-long-{w}')

        # пауза, «Назад», сохранение
        await f.click('#btn-pause'); await fit(f, tag + 'пауза — '); await shot(pg, f'spider-pause-{w}'); s0 = await ev('G.sec'); await pg.wait_for_timeout(700); T.check(await ev('G.sec') == s0, tag + 'на паузе время стоит'); await f.click('#ov-pause [data-open=ov-rules]'); await fit(f, tag + 'правила — '); await shot(pg, f'spider-rules-{w}'); T.check(await f.evaluate('kuBack()') and await f.locator('#ov-pause.open').count() == 1, tag + '«Назад» закрывает правила'); await f.click('#ov-pause [data-open=ov-set]'); await fit(f, tag + 'настройки — '); await shot(pg, f'spider-set-{w}'); await f.locator('label:has(#s-snd)').click(); await f.click('#ov-set [data-close]'); await f.click('#ov-pause [data-close]')
        await f.evaluate("d => { __ev('stop()'); __ev('play')(__ev('Spider').start(2, d.split(',').map(Number)), 0); }", same); await pg.wait_for_timeout(1200); await f.click('#stock'); await pg.wait_for_timeout(800); h1 = await ev('G.S.hist.length'); await ev('act(Spider.moves(G.S)[0])'); await pg.wait_for_timeout(300); h2 = await ev('G.S.hist.length'); T.check([h1, h2] == [1, 2], tag + 'раздача и ход записаны', [h1, h2]); was = await ev('JSON.stringify([G.S.cols, G.S.down, G.S.steps])')
        T.check([await f.evaluate('kuBack()'), await f.evaluate('kuBack()'), await f.evaluate('kuBack()')] == [True, True, False], tag + '«Назад»: пауза, меню, выход'); await fit(f, tag + 'меню с «Продолжить» — '); await shot(pg, f'spider-cont-{w}'); await pg.evaluate('closeApp()')
        f = await T.launch(pg, 'spider'); await pg.wait_for_timeout(400); await f.click('#btn-continue'); await pg.wait_for_timeout(900); T.check(await ev('JSON.stringify([G.S.cols, G.S.down, G.S.steps])') == was and await ev('settings.snd') is False, tag + 'после перезахода партия и настройки на месте'); await f.click('#btn-undo'); h3 = await ev('G.S.hist.length'); T.check(h3 == 1, tag + 'и отмена тоже', h3); await f.evaluate("() => { window.__fin = []; const o = KuArcade.finish; KuArcade.finish = (...a) => { __fin.push(a); return o(...a); }; }")
        await f.click('#btn-pause'); await f.click('#btn-same'); await f.locator('.ku-dialog .ku-btn').first.click(); await pg.wait_for_timeout(1200); T.check(await ev('G.S.deck.join()') == same and await ev('G.S.steps') == 0 and await ev('G.sec') == 0 and await fin() == '[]', tag + 'заново та же раскладка, партией не считается')
        await f.click('#btn-pause'); await f.click('#btn-next'); await pg.wait_for_timeout(1200); T.check(await ev('G.S.deck.join()') != same and await fin() == '[]' and await ev('Stats.get(2).games') == 0, tag + 'партия без ходов не засчитана'); await f.click('#stock'); await pg.wait_for_timeout(800)
        await f.click('#btn-pause'); await f.click('#btn-next'); await f.wait_for_selector('.ku-dialog.open'); await f.locator('.ku-dialog .ku-btn').nth(1).click(); T.check(await fin() == '[]' and await ev('G.S.steps') == 1, tag + 'передумал сдаваться'); await f.click('#btn-next'); await f.locator('.ku-dialog .ku-btn').first.click(); await pg.wait_for_timeout(1200); T.check(await fin() == '[["loss",{"mode":"2 масти"}]]' and await ev('JSON.stringify(Stats.get(2))') == '{"games":1,"wins":0,"score":0,"steps":0,"sec":0}', tag + 'сданная партия — один раз', await fin())

        # победа: последний ряд уходит сам, рекорды
        win = lambda s, k: board('4, ' + json.dumps([[[r, 0] for r in range(13, 4, -1)], [[4, 0], [3, 0], [2, 0], [1, 0]]]) + f', {{ done: 7, steps: {s}, sec: {k} }}'); await win(90, 200); await tap(1, 0); await f.wait_for_selector('#ov-over.open', timeout=6000); await fit(f, tag + 'победа — '); await pg.wait_for_timeout(2500); await shot(pg, f'spider-win-{w}')
        r = json.loads(await fin()); T.check(len(r) == 2 and r[1] == ['win', {'score': 1209, 'mode': '4 масти'}] and await ev('Save.get()') is None, tag + 'победа записана один раз', r); T.check(await f.locator('#o-n').is_hidden(), tag + 'в первой победе рекорд не бьётся')
        await f.click('#btn-again'); await pg.wait_for_timeout(400); T.check(await ev('G.S.n') == 4 and await ev('G.S.steps') == 0, tag + 'новая партия той же сложности'); await win(70, 300); await tap(1, 0); await f.wait_for_selector('#ov-over.open', timeout=6000); T.check('рекорд' in (await f.inner_text('#o-n')).lower() and await ev('JSON.stringify(Stats.get(4))') == '{"games":2,"wins":2,"score":1229,"steps":71,"sec":200}', tag + 'рекорды: очки, ходы, время', await ev('JSON.stringify(Stats.get(4))'))
        T.check(await f.evaluate('kuBack()') and await ev('scr') == 'menu' and not await f.locator('#btn-continue').is_visible(), tag + 'после победы — меню, продолжать нечего')

        # испорченное сохранение, вкладка скрыта, без движения, клавиатура
        for bad in ('мусор', '{"v":1,"n":2,"deck":[1,2],"log":[],"steps":0}', '5'): await f.evaluate("v => { localStorage.setItem('spider_save', v); localStorage.setItem('spider_stats', v); localStorage.setItem('spider_settings', v); __ev('menuState()'); }", bad); T.check(not await f.locator('#btn-continue').is_visible(), tag + 'испорченное сохранение не мешает: ' + bad[:6])
        await f.click('#seg-n [data-v="1"]'); await pg.emulate_media(reduced_motion='reduce'); await f.click('#btn-new'); T.check(await f.evaluate("[...document.querySelectorAll('#cards .card')].every(e => getComputedStyle(e).transitionDuration === '0s') && !document.getAnimations().some(a => a.playState === 'running' && a.effect.target.closest('#cards'))"), tag + 'меньше движения — без полётов'); await f.click('#stock')
        await f.evaluate("() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); }"); s0 = await ev('G.sec'); await pg.wait_for_timeout(700); s1 = await ev('G.sec'); await f.evaluate('() => { delete document.hidden; }'); T.check(s1 == s0, tag + 'на скрытой вкладке время стоит')
        await board('1, [[[8, 0]], [[9, 0]], [[5, 0], [4, 0]], [[13, 0]]]'); await f.evaluate('document.activeElement.blur()'); await f.press('body', 'ArrowRight'); await f.press('body', 'ArrowRight'); await f.press('body', 'ArrowLeft'); await f.press(':focus', 'Enter'); T.check(await cols() == '0,2,2,1,0,0,0,0,0,0', tag + 'с клавиатуры: выбрать и сходить', await cols()); await f.press('body', 'z'); T.check(await cols() == '1,1,2,1,0,0,0,0,0,0', tag + 'Z — отмена')

        # графика и темы
        await pg.emulate_media(reduced_motion='no-preference'); await f.evaluate("d => __ev('play')(__ev('Spider').start(4, d.split(',').map(Number)), 0)", same); await ev('for (let i = 0; i < 3; i++) act({ deal: true })')
        for art in ('original', 'neon'):
            for th in ('light', 'dark', 'warm', 'neon'):
                await f.evaluate('([a, t]) => { KuTheme.setArt(a); KuTheme.set(t); }', [art, th]); await pg.wait_for_timeout(250); bad = await f.evaluate(CONTRAST); await shot(pg, f'spider-{art}-{th}-{w}')
                await ev('openPause()'); bad += await f.evaluate(CONTRAST); await ev("closeOv('ov-pause')"); await ev('toMenu()'); await pg.wait_for_timeout(150); bad += await f.evaluate(CONTRAST); await shot(pg, f'spider-{art}-{th}-menu-{w}'); await f.click('#btn-continue'); await pg.wait_for_timeout(900); T.check(not bad, tag + f'{art}, {th}: текст читается', bad[:6])
        await fit(f, tag + 'четыре масти — '); await f.evaluate("() => { KuTheme.setArt('original'); KuTheme.set('light'); }"); T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
