"""«Дурак» в настоящем Chromium: против компьютера, по сети втроём, четыре размера, оба вида графики, четыре темы.
   Запуск — через tests/browser_test.py: durak, duraknet, duraklook. Картинки: SHOTS=папка, один размер: SCREEN=390."""
import os
import __main__ as T
from browser_battle import sizes, shot

# что не помещается, что мельче 44 точек, что под стрелкой платформы, что на что налезло
FIT = """() => { const out = [], W = innerWidth, H = innerHeight, vis = e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const root = [...document.querySelectorAll('.ku-overlay.open')].pop() || document.querySelector('.s.on'), box = root.querySelector('.ku-card, .ku-body'), sc = e => { for (let p = e; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return true; } return false; };
  for (const e of root.querySelectorAll('button, .seat, .card, h1, h2, p, b, small, #stock, .r-code')) { if (!vis(e) || e.closest('#hero') || e.closest('em')) continue; const r = e.getBoundingClientRect(), id = (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 24); if (!r.width) continue;
    const card = e.classList.contains('card'); if (r.left < (card ? -60 : -1) || r.right > W + 1 || !sc(e) && (r.top < -1 || r.bottom > H + 1)) out.push(['за краем', id, r.left | 0, r.top | 0, r.right | 0, r.bottom | 0].join(' '));
    if (e.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5)) out.push('мелко ' + id); if (r.left < 60 && r.top < 60 && r.right > 4 && r.bottom > 4 && e.tagName !== 'P') out.push('под стрелкой ' + id);
    if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + id); }
  const hit = (a, b) => { a = a.getBoundingClientRect(); b = b.getBoundingClientRect(); return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3; };
  if (root.dataset.s === 'game') { const g = s => [...root.querySelectorAll(s)].filter(vis), P = [['.seat', '#btn-pause, .g-time, .g-st b, .card, .acts button'], ['.acts button', '.card'], ['.card.tb', '.card.hand'], ['.g-st b', '#btn-pause, .g-time']]; for (const [a, b] of P) for (const x of g(a)) for (const y of g(b)) if (hit(x, y)) out.push(`налезло: ${x.className || x.id} ${x.textContent.slice(0, 12)} на ${y.className || y.id} ${y.getAttribute('aria-label') || ''}`); }
  return [...new Set(out)]; }"""
CONTRAST = """() => { const nums = c => c.match(/[\\d.]+/g).map(Number), lum = v => { v = v.slice(0, 3).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, out = [];
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const bg = e => { const st = []; for (; e; e = e.parentElement) { if (e.classList.contains('ku-card')) { st.push(rgb(getComputedStyle(document.documentElement).getPropertyValue('--bg1'))); break; } const c = rgb(getComputedStyle(e).backgroundColor); if (e.id === 'durak') { st.push(rgb(getComputedStyle(document.documentElement).getPropertyValue('--felt'))); break; } if (c[3]) st.push(c); if (c[3] > .97) break; } let r = [255, 255, 255]; for (const c of st.reverse()) r = r.map((v, i) => v * (1 - c[3]) + c[i] * c[3]); return r; };
  const root = [...document.querySelectorAll('.ku-overlay.open')].pop() || document.querySelector('.s.on');
  for (const e of root.querySelectorAll('button, small, b, p, h2, .fan')) { if (!e.checkVisibility({ visibilityProperty: true }) || !e.textContent.trim() && !e.classList.contains('fan') || e.disabled || e.closest('em, .out')) continue; const s = getComputedStyle(e); if (s.backgroundImage !== 'none' || s.color === 'rgba(0, 0, 0, 0)' || s.webkitTextFillColor === 'rgba(0, 0, 0, 0)') continue; const c = rgb(s.color), b = bg(e), f = c.slice(0, 3).map((v, i) => v * c[3] + b[i] * (1 - c[3])), x = lum(f), y = lum(b), k = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); if (k < 4.5) out.push([k.toFixed(2), e.id || e.className || e.tagName, e.textContent.trim().slice(0, 20)].join(' ')); }
  return out; }"""


async def fit(f, tag):
    await f.wait_for_function("document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().endTime === Infinity)", timeout=8000); bad = await f.evaluate(FIT); T.check(not bad, tag + 'всё помещается', bad)


async def opened(b, size, net=False, name='Игрок'):
    T.open_new(); c = await T.context(b, size); pg = await T.home(c)
    if net: await T.register(pg, name)
    f = await T.launch(pg, 'durak'); await pg.wait_for_timeout(400); return c, pg, f


async def spot(f, c):
    """Точка на видимой части карты в координатах страницы."""
    return await f.evaluate("""c => { const e = document.querySelector(`.card.hand[data-c="${c}"]`), r = e.getBoundingClientRect(); let o = [0, 0]; try { const q = frameElement.getBoundingClientRect(); o = [q.left, q.top]; } catch {}
      for (let y = r.top + 8; y < r.bottom; y += 6) for (let x = r.left + 6; x < r.right; x += 4) { const t = document.elementFromPoint(x, y); if (t && t.closest('.card') === e) return [x + o[0], y + o[1]]; } return null; }""", c)


async def click(pg, f, c):
    await pg.wait_for_timeout(420)                                                   # карты долетели
    p = await spot(f, c); assert p, f'карта {c} не видна'; await pg.mouse.click(*p)


READY = "__ev('!!V && V.ready && !showing')"
# расклад: я хожу первым; «c» — номера карт (масть × 9 + старшинство), козырь ♥
DEAL = """(hands, o = {}) => { stopAll(); clearTable(); const F = { ...Durak.deal(hands.length, !!o.tr, Durak.shuffle(Math.random)), hands: hands.map(h => h.slice()), kn: hands.map(() => []), max: 6, trump: 27, ...o }; const used = new Set([...F.hands.flat(), ...F.tbl.flat()]), rest = []; for (let c = 0; c < 36; c++) if (!used.has(c) && c !== 27) rest.push(c);
  F.stock = o.deck ? [...rest.splice(0, o.deck - 1), 27] : []; F.bin = o.deck ? rest : [...rest, ...(used.has(27) ? [] : [27])]; F.disc = F.bin.length; F.att = o.att ?? 0; F.def = o.def ?? 1; F.turn = o.turn ?? F.att; F.lim = Math.min(6, F.hands[F.def].length + F.tbl.filter(p => p[1] !== null).length); G.F = F; G.names = ['Вы', ...BOTS].slice(0, F.n); G.bot = F.hands.map((_, i) => i > 0); G.off = F.hands.map(() => false); G.over = false; G.lvl = 'mid'; push({ ...base(), F: Durak.copy(F) }, 60); }"""


async def computer(b, label, size):
    tag = f'Дурак {label}: '; c, pg, f = await opened(b, size); ev = lambda s: f.evaluate('s => __ev(s)', s); deal = lambda a: ev(f'({DEAL})({a})'); w = size[0]
    await fit(f, tag + 'меню — '); await shot(pg, f'durak-menu-{w}'); await f.click('#seg-n [data-v="4"]'); await f.click('#seg-tr [data-v="1"]'); await f.click('#seg-lvl [data-v=easy]'); await f.click('#btn-ai'); await pg.wait_for_timeout(900)
    T.check(await ev("[G.F.n, G.F.tr, G.lvl, G.F.hands.map(h => h.length).join('')].join()") in ('4,true,easy,6666', '4,true,easy,5666', '4,true,easy,6566', '4,true,easy,6656', '4,true,easy,6665'), tag + 'сдали четверым по шесть'); await fit(f, tag + 'начало — '); await shot(pg, f'durak-start-{w}')
    # подкидной ход: не та карта, смена карты под пальцем, ответ компьютера
    await deal('[[1, 2, 10, 19, 28], [3, 5, 12, 30, 33], [4, 13, 22, 8]], { deck: 8 }'); await f.wait_for_function(READY, timeout=8000); await pg.wait_for_timeout(700); a, z = await spot(f, 19), await spot(f, 1)
    await pg.mouse.move(*a); await pg.mouse.down(); T.check(await ev('held') == 19, tag + 'карта поднимается под пальцем'); await pg.mouse.move(*z, steps=6); T.check(await ev('held') == 1, tag + 'карту можно сменить, не отрывая палец', await ev('held')); await pg.mouse.up()
    T.check(await ev('G.F.tbl.length && G.F.tbl[0][0]') == 1, tag + 'отпустили — карта на столе'); await f.wait_for_function(READY, timeout=9000); st = await ev('JSON.stringify([G.F.tbl, G.F.take, G.F.turn])'); T.check(st == '[[[1,3]],false,0]', tag + 'компьютер побил младшей', st)
    await click(pg, f, 2); await pg.wait_for_timeout(100); T.check(await ev("G.F.tbl.length") == 1, tag + "восьмёрку подкинуть нельзя: на столе её нет")
    # перевод и побить: одна карта — два смысла
    await deal('[[28, 10, 0, 6, 15], [1, 20, 21, 22, 23], [4, 13, 24, 8, 17]], { tr: true, deck: 6, att: 2, def: 0, turn: 0, tbl: [[19, null]] }'); await f.wait_for_function(READY, timeout=8000); await fit(f, tag + 'отбиваюсь — '); await click(pg, f, 6); await pg.wait_for_timeout(80); T.check(await ev('G.F.tbl.length === 1 && G.F.tbl[0][1] === null'), tag + 'неподходящей картой не побить')
    await click(pg, f, 28); await pg.wait_for_timeout(450); T.check(await f.locator('#a-beat').is_visible() and await f.locator('#a-move').is_visible(), tag + 'козырной семёркой можно побить или перевести'); await fit(f, tag + 'выбор — '); await shot(pg, f'durak-choice-{w}')
    await f.click('#a-move'); T.check(await ev('[G.F.att, G.F.def, G.F.tbl.length].join()') == '0,1,2', tag + 'перевёл на следующего')
    # две непобитые: сначала карта, потом какую бить
    await deal('[[8, 35, 10], [1, 20, 21], [4, 13, 24]], { deck: 6, att: 2, def: 0, turn: 0, tbl: [[2, null], [11, null]] }'); await f.wait_for_function(READY, timeout=8000); await click(pg, f, 35); await pg.wait_for_timeout(450); T.check(await f.locator('#tip').is_visible() and await f.locator('.card.aim').count() == 2, tag + 'просит выбрать, какую побить'); await fit(f, tag + 'цель — ')
    await f.locator('.card.tb[data-i="1"]').click(position={'x': 12, 'y': 14}); T.check(await ev('JSON.stringify(G.F.tbl)') == '[[2,null],[11,35]]', tag + 'побита выбранная', await ev('JSON.stringify(G.F.tbl)')); await f.wait_for_function(READY, timeout=8000); await f.click('#a-take'); T.check(await ev('G.F.take || G.F.hands[0].length > 3'), tag + '«Беру»')
    # большая рука и полный стол
    await deal('[[...Array(8).keys(), 9, 10, 11, 12, 13, 14, 18, 19, 20, 21, 28, 29], [22, 30], [23, 31, 32]], { att: 1, def: 0, turn: 0, max: 6, tbl: [[24, 25], [16, 17], [33, 34], [15, null]] }'); await f.wait_for_function(READY, timeout=8000); await pg.wait_for_timeout(400); await fit(f, tag + 'двадцать карт на руках — '); await shot(pg, f'durak-many-{w}')
    T.check(all([await spot(f, k) for k in (0, 7, 14, 29)]), tag + 'до каждой карты можно дотянуться')
    # пауза, сохранение
    await deal('[[1, 2, 10, 19, 28], [3, 5, 12, 30, 33], [4, 13, 22, 8]], { deck: 8 }'); await f.wait_for_function(READY, timeout=8000); await click(pg, f, 10); await f.wait_for_function(READY, timeout=9000); await f.click('#btn-pause'); await fit(f, tag + 'пауза — '); was = await ev('JSON.stringify(G.F)'); await pg.wait_for_timeout(1200); T.check(await ev('JSON.stringify(G.F)') == was, tag + 'на паузе никто не ходит')
    await f.click('#ov-pause [data-open=ov-rules]'); await fit(f, tag + 'правила — '); await f.click('#ov-rules [data-close]'); await f.click('#ov-pause [data-open=ov-set]'); await fit(f, tag + 'настройки — '); await f.locator('label:has(#s-snd)').click(); await f.click('#ov-set [data-close]'); await f.click('#btn-quit')
    await pg.evaluate('closeApp()'); f = await T.launch(pg, 'durak'); await pg.wait_for_timeout(400); ev = lambda s: f.evaluate('s => __ev(s)', s); T.check(await f.locator('#btn-continue').is_visible(), tag + 'есть «Продолжить»'); await fit(f, tag + 'меню с «Продолжить» — '); await f.click('#btn-continue'); await pg.wait_for_timeout(200)
    T.check(await ev('JSON.stringify(G.F.hands)') == T.json.dumps(T.json.loads(was)['hands'], separators=(',', ':')) and await ev('settings.snd') is False, tag + 'партия и настройки на месте'); deal = lambda a: ev(f'({DEAL})({a})')
    # конец: победа, поражение, ничья — по одному разу
    await f.evaluate("() => { window.__fin = []; const o = KuArcade.finish; KuArcade.finish = (...a) => { __fin.push(a[0]); return o(...a); }; }")
    await deal('[[1], [0, 9], [10, 11]]'); await f.wait_for_function(READY, timeout=8000); await click(pg, f, 1); await f.wait_for_selector('#ov-over.open', timeout=40000); await fit(f, tag + 'победа — '); await shot(pg, f'durak-win-{w}'); T.check(await f.evaluate('__fin') == ['win'] and await ev('Save.get()') is None, tag + 'победа записана один раз', await f.evaluate('__fin')); T.check('первым' in await f.inner_text('#o-t'), tag + 'вышел первым', await f.inner_text('#o-t'))
    await f.click('#btn-again'); await pg.wait_for_timeout(300); await deal('[[0, 9], [1]], { att: 1, def: 0 }'); await f.wait_for_function(READY, timeout=8000); await f.click('#a-take'); await f.wait_for_selector('#ov-over.open', timeout=9000); T.check(await f.evaluate('__fin') == ['win', 'loss'] and 'в дураках' in await f.inner_text('#o-t'), tag + 'проигрыш', await f.evaluate('__fin')); await fit(f, tag + 'проигрыш — ')
    await f.click('#btn-again'); await pg.wait_for_timeout(300); await deal('[[1], [2]]'); await f.wait_for_function(READY, timeout=8000); await click(pg, f, 1); await f.wait_for_selector('#ov-over.open', timeout=9000); T.check((await f.evaluate('__fin'))[-1] == 'draw', tag + 'ничья')
    # «Назад» — по шагу
    await f.click('#btn-again'); await pg.wait_for_timeout(700); T.check(await f.evaluate('kuBack()') and await f.locator('#ov-pause.open').count() == 1 and await f.evaluate('kuBack()') and await ev('scr') == 'menu' and not await f.evaluate('kuBack()'), tag + '«Назад» идёт по шагу')
    # целые партии сами по себе: простой ход за меня, экран не ломается
    await ev("settings.calm = true; settings.n = 3; settings.tr = true; settings.lvl = 'mid'; startAI(); window.__auto = setInterval(() => { if (V && V.ready && G && !G.over && !paused()) act(Durak.auto(G.F, 0)); }, 30)"); await f.wait_for_selector('#ov-over.open', timeout=90000); await ev('clearInterval(__auto)'); T.check(await ev('document.querySelectorAll(".card").length') < 45, tag + 'доиграна целая партия, лишних карт на экране нет', await ev('document.querySelectorAll(".card").length')); T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def keyboard(b):
    tag = 'Дурак, клавиатура: '; c, pg, f = await opened(b, (1280, 800)); ev = lambda s: f.evaluate('s => __ev(s)', s); await f.focus('#btn-ai'); await pg.keyboard.press('Enter'); await pg.wait_for_timeout(300)
    await ev(f'({DEAL})([[1, 2, 10, 28], [3, 5, 12, 30]], {{ deck: 8 }})'); await f.wait_for_function(READY, timeout=8000); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowRight'); T.check(await ev('document.activeElement.dataset.c') == '2', tag + 'стрелки выбирают карту', await ev('document.activeElement.dataset.c')); await pg.keyboard.press('Enter'); T.check(await ev('G.F.tbl[0][0]') == 2, tag + 'Enter кладёт'); await f.wait_for_function(READY, timeout=9000)
    await ev(f'({DEAL})([[1, 2, 10, 28], [3, 5, 12, 30]], {{ deck: 8, att: 1, def: 0, turn: 0, tbl: [[23, null]] }})'); await f.wait_for_function(READY, timeout=8000); await ev('document.activeElement.blur()'); await pg.keyboard.press(' '); T.check(await ev('G.F.hands[0].includes(23) || G.F.take'), tag + 'пробел — «Беру»'); await pg.keyboard.press('p'); T.check(await f.locator('#ov-pause.open').count() == 1, tag + 'P — пауза'); T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_durak(b):
    for label, size in sizes().items(): await computer(b, label, size)
    if os.environ.get('SCREEN', '1280') == '1280': await keyboard(b)


async def t_duraklook(b):
    """Оба вида графики в четырёх темах: слова читаются, карты видны."""
    for label, size in sizes().items():
        if size[0] not in (390, 1280): continue
        c, pg, f = await opened(b, size); ev = lambda s: f.evaluate('s => __ev(s)', s)
        for art in ('original', 'neon'):
            for t in ('neon', 'light', 'dark', 'warm'):
                tag = f'Дурак {label}, {art}, {t}: '; await f.evaluate('([a, t]) => { KuTheme.setArt(a); KuTheme.set(t); }', [art, t]); await ev('toMenu()'); await pg.wait_for_timeout(200); await f.wait_for_function("() => !document.getAnimations().some(a => a instanceof CSSTransition && a.playState === 'running')", timeout=8000); bad = await f.evaluate(CONTRAST)
                await ev('startAI()'); await ev(f'({DEAL})([[28, 10, 0, 6, 15], [1, 20, 21, 22, 23], [4, 13, 24, 8, 17]], {{ tr: true, deck: 6, att: 2, def: 0, turn: 0, tbl: [[19, null]] }})'); await f.wait_for_function(READY, timeout=8000); await pg.wait_for_timeout(450); bad += await f.evaluate(CONTRAST); await shot(pg, f'durak-look-{size[0]}-{art}-{t}')
                await f.click('#btn-pause'); await pg.wait_for_timeout(300); bad += await f.evaluate(CONTRAST); T.check(not bad, tag + 'текст контрастный', bad)
        T.check(not pg.errs, f'Дурак {label}, вид: без ошибок', pg.errs[:3]); await c.close()


AUTO = "window.__auto = setInterval(() => { if (V && V.ready && G && !G.over && !showing) { const F = Durak.copy(V.F), m = Durak.auto(F, G.me); if (Durak.legal(F, G.me).some(q => q.a === m.a && q.c === m.c && q.i === m.i)) act(m); } }, 40)"


async def t_duraknet(b):
    """По сети: трое людей и компьютер, чужих карт нет, уход и возвращение, итог, ещё партия."""
    tag = 'Дурак по сети: '; P = [await opened(b, s, True, n) for s, n in (((360, 640), 'Айдай'), ((1280, 800), 'Эрмек'), ((844, 390), 'Жибек'))]; E = lambda f, s: f.evaluate('s => __ev(s)', s); (c1, p1, f1), (c2, p2, f2), (c3, p3, f3) = P
    await f1.click('#seg-n [data-v="4"]'); await f1.click('#btn-net'); await f1.locator('.kn-btn', has_text='Создать комнату').first.click(); await f1.wait_for_function("__ev('scr') === 'room'", timeout=15000); code = await f1.inner_text('#r-code')
    T.check(await f1.locator('#r-go').is_disabled(), tag + 'одному начать нельзя'); await fit(f1, tag + 'стол ждёт — ')
    await p2.evaluate('Online.ping()'); await f1.wait_for_selector('#r-list button', timeout=20000); await f1.locator('#r-list div', has_text='Эрмек').locator('button').click(); await f1.wait_for_function("document.querySelector('#r-err').textContent.startsWith('Эрмек')", timeout=9000); T.check('позвали' in await f1.inner_text('#r-err'), tag + 'приглашение ушло', await f1.inner_text('#r-err')); await p2.evaluate('Online.ping()'); await p2.wait_for_selector('#invite:not([hidden]) [data-inv=yes]', timeout=15000); await p2.click('#invite [data-inv=yes]')
    for _ in range(60):
        f2 = next((q for q in p2.frames if 'apps/durak' in q.url), None)
        try:
            if f2 and await E(f2, "scr === 'room'"): break
        except Exception: pass
        await p2.wait_for_timeout(200)
    T.check(await E(f2, 'scr') == 'room', tag + 'по приглашению сел за стол')
    await f3.click('#btn-net'); await f3.fill('.kn-inp[placeholder=КОД]', code); await f3.locator('.kn-btn', has_text='Войти').first.click(); await f3.wait_for_function("__ev('scr') === 'room'", timeout=15000); await f1.wait_for_function("document.querySelectorAll('#r-seats li:not(.free)').length === 3", timeout=9000)
    for f, w in ((f1, 360), (f2, 1280), (f3, 844)): await fit(f, tag + f'стол {w} — ')
    await shot(p1, 'durak-room-360'); await shot(p2, 'durak-room-1280'); await shot(p3, 'durak-room-844'); T.check(not await f3.locator('#r-go').is_visible() and 'Айдай' in await f3.inner_text('#r-note'), tag + 'начинает только хозяин')
    # гость встал и сел снова
    await f3.click('#r-out'); await f1.wait_for_function("document.querySelectorAll('#r-seats li:not(.free)').length === 2", timeout=9000); await f3.click('#btn-net'); await f3.fill('.kn-inp[placeholder=КОД]', code); await f3.locator('.kn-btn', has_text='Войти').first.click(); await f1.wait_for_function("document.querySelectorAll('#r-seats li:not(.free)').length === 3", timeout=9000); T.check(True, tag + 'гость вышел и вернулся за стол')
    await f1.click('#r-go'); F = (f1, f2, f3)
    for f in F: await f.wait_for_function("__ev('scr === \"game\" && !!V')", timeout=15000)
    T.check([await E(f, 'G.me') for f in F] == [0, 1, 2] and await E(f1, 'G.names.length') == 4, tag + 'за столом трое и компьютер', [await E(f, 'G.me') for f in F]); await p1.wait_for_timeout(700)
    leak = [await E(f, "[V.F.hands.filter((h, i) => i !== G.me).flat().every(c => c === -1), 'hands' in NET.sess.room.state, V.F.hands[G.me].length >= 5].join()") for f in F]; T.check(leak == ['true,false,true'] * 3, tag + 'чужих карт не приходит', leak)
    for f, w in ((f1, 360), (f2, 1280), (f3, 844)): await fit(f, tag + f'игра {w} — ')
    await shot(p1, 'durak-net-360'); await shot(p3, 'durak-net-844')
    # третий закрыл приложение и вернулся в ту же партию
    r = await E(f3, 'NET.sess.room.id'); await p3.evaluate('closeApp()'); f3 = await T.launch(p3, 'durak'); await f3.wait_for_selector('#btn-resume-net:not([hidden])', timeout=9000); await fit(f3, tag + 'меню с возвращением — '); await f3.click('#btn-resume-net'); await f3.wait_for_function("__ev('scr === \"game\" && !!V')", timeout=9000); T.check(await E(f3, 'NET.sess.room.id') == r and await E(f3, 'G.me') == 2, tag + 'вернулся в ту же партию'); F = (f1, f2, f3)
    T.sql(f"begin; select set_config('kuapp.durak', 'on', true); update private.durak_hands set deck = jsonb_build_array(deck -> -1) where room_id = '{r}'; update private.rooms set state = state || '{{\"deck\":1}}', ver = ver + 1 where id = '{r}'; commit;")      # короткая колода: партия на минуту, а не на пять
    for f in F: await E(f, AUTO)
    for f in F: await f.wait_for_selector('#ov-over.open', timeout=150000)
    fool = {await E(f, 'V.F.fool') for f in F}; T.check(len(fool) == 1, tag + 'дурак у всех один', fool); T.check(T.sql('select counted from private.rooms where id = ' + f"'{r}'") == ['1'], tag + 'итог засчитан сервером')
    k = fool.pop(); t = [await f.inner_text('#o-t') for f in F]; T.check(all(('дураках' in t[i]) == (i == k) for i in range(3)), tag + 'итог у каждого свой', (k, t)); await fit(f1, tag + 'итог — '); await p1.wait_for_timeout(600); await shot(p1, 'durak-net-over-360')
    if k in (0, 1, 2): x = await F[(k + 1) % 3].inner_text('#o-xp'); T.check('Рейтинговый' in x, tag + 'победителю — рейтинговый опыт', x)
    # ещё партия: согласны все
    for f in F[:2]: await f.click('#btn-again')
    await p1.wait_for_timeout(500); T.check(await f1.locator('#ov-over.open').count() == 1 and 'Ждём' in await f1.inner_text('#btn-again'), tag + 'ждём третьего'); await f3.click('#btn-again')
    for f in F: await f.wait_for_function("__ev('G && !G.over && NET.round === 2')", timeout=9000)
    T.check(True, tag + 'новая партия у всех')
    # сдача: за вышедшего — компьютер; остался один — победа
    for f in F: await E(f, 'clearInterval(__auto)')
    await f3.click('#btn-pause'); await f3.click('#btn-giveup'); await f3.locator('.ku-dialog.open button', has_text='Сдаться').click(); await f1.wait_for_function("__ev('G.off[2]')", timeout=9000); T.check(await E(f1, 'G.over') is False and await E(f3, 'scr') == 'menu', tag + 'сдался — партия идёт дальше'); await f2.click('#btn-pause'); await f2.click('#btn-giveup'); await f2.locator('.ku-dialog.open button', has_text='Сдаться').click()
    await f1.wait_for_selector('#ov-over.open', timeout=9000); T.check(await f1.inner_text('#o-t') in ('Победа!', 'Вы вышли первым!') and 'вышли' in await f1.inner_text('#o-s'), tag + 'последнему — победа', await f1.inner_text('#ov-over')); await fit(f1, tag + 'итог после ухода — ')
    for _, p, _f in P: T.check(not p.errs, tag + 'без ошибок', p.errs[:3])
    for c, _, _f in P: await c.close()
