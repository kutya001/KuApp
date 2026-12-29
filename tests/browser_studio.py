"""«Студия языка» в настоящем Chromium: знакомство, урок до конца, разбор ошибок, продолжение, все виды заданий, пропуск урока, тест уровня,
   «Мои слова», настройки, напоминание, замечания, «Назад», работа без сети; четыре размера и четыре темы. Группа studio в tests/browser_test.py."""
import json, os
import __main__ as T
from browser_battle import shot

# выполнить задание на экране; wrong — ответить неверно
SOLVE = """(wrong) => { const ev = window.__ev, q = s => document.querySelector(s), e = ev('Play.E'), B = ev('B');
  if (e.t === 'build' || e.t === 'listen') { const used = new Set(), strip = w => w.replace(/^[^\\w'’]+|[^\\w'’]+$/g, '').toLowerCase(); let ws = B.byId.get(e.node).phrases[e.i].en.split(/\\s+/).map(strip).filter(Boolean); if (wrong) ws = ws.slice(-1);
    for (const w of ws) { const k = e.tiles.findIndex((x, i) => !used.has(i) && x.toLowerCase() === w); if (k < 0) throw new Error('нет плитки ' + w + ' среди ' + e.tiles); used.add(k); q(`[data-t="${k}"]`).click(); } q('#pl-check').click(); }
  else if (e.t === 'pairs') { const f = (a, k) => [...document.querySelectorAll(`[data-${a}]`)].find(x => x.dataset[a] === k).click(); for (const k of e.words) { f('l', k); f('r', k); } }
  else if (['choose', 'hear', 'gap'].includes(e.t)) { const w = B.words.get(e.word), a = e.t === 'gap' ? B.byId.get(e.node).gaps[e.i].a : e.dir === 'ru' ? w.en : w.ru, i = e.o.indexOf(a); q(`.opts [data-o="${wrong ? (i + 1) % e.o.length : i}"]`).click(); }
  else if (e.t === 'type') { q('#inp').value = wrong ? 'zzz' : e.word ? B.words.get(e.word).en : B.byId.get(e.node).phrases[e.i].en; q('#inp').dispatchEvent(new Event('input')); q('#pl-check').click(); }
  else if (e.t === 'dialog') { const n = B.byId.get(e.node); for (let g = 0; g < 60 && !q('#pl-next'); g++) { const o = [...document.querySelectorAll('#d-opt [data-o]')]; if (o.length) { const i = document.querySelectorAll('#talk .bub').length; o.find(b => e.o[i][+b.dataset.o] === n.lines[i].en).click(); } else q('#pl-d').click(); } }
  else if (e.t === 'read') { const n = B.byId.get(e.node); let i = 0; q('#pl-d').click(); while (!q('#pl-next')) { [...document.querySelectorAll('#r-q [data-o]')].find(b => e.o[i][+b.dataset.o] === n.qs[i].a).click(); i++; q('#pl-d').click(); } }
  else if (e.t === 'write') { q('#txt').value = 'My name is Anna.'; q('#pl-d').click(); }
  return e.t; }"""
# за краем, мельче 44 точек, под стрелкой платформы, прокрутка вбок
FIT = """() => { const out = [], W = innerWidth, H = innerHeight, top = !document.querySelector('#sheet').hidden ? '#sheet-box' : !document.querySelector('#play').hidden ? '#play' : '#app', root = document.querySelector(top);
  const sc = e => { for (let p = e; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return true; } return false; };
  for (const e of root.querySelectorAll('button, input, select, textarea, h1, h2, p, b, small, .bub')) { if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const r0 = e.getBoundingClientRect(), pad = parseFloat(getComputedStyle(e).paddingLeft), r = e.tagName === 'H1' ? { left: r0.left + pad, right: r0.right, top: r0.top, bottom: r0.bottom, width: r0.width, height: r0.height } : r0, id = (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 24); if (!r.width) continue;
    if (r.left < -1 || r.right > W + 1 || !sc(e) && (r.top < -1 || r.bottom > H + 1)) out.push(['за краем', id, r.left | 0, r.top | 0, r.right | 0, r.bottom | 0].join(' '));
    if (e.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5)) out.push(`мелко ${id} ${r.width | 0}×${r.height | 0}`); if (r.left < 58 && r.top < 58 && r.right > 4 && r.bottom > 4 && top !== '#sheet-box' && !e.closest('.bub, .para') && !(sc(e) && e.closest('#view, #pl-body')?.scrollTop > 0)) out.push('под стрелкой ' + id);
    if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + id); }
  return [...new Set(out)]; }"""
CONTRAST = """() => { const lum = v => { v = v.slice(0, 3).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, out = [];
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const bg = e => { const st = []; for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3]) st.push(c); if (c[3] > .97) break; } let r = [255, 255, 255]; for (const c of st.reverse()) r = r.map((v, i) => v * (1 - c[3]) + c[i] * c[3]); return r; };
  const root = document.querySelector(!document.querySelector('#sheet').hidden ? '#sheet-box' : !document.querySelector('#play').hidden ? '#play' : '#app');
  for (const e of root.querySelectorAll('button, small, b, p, h1, h2, span')) { if (!e.checkVisibility({ visibilityProperty: true }) || ![...e.childNodes].some(n => n.nodeType === 3 && /[a-zа-я0-9]/i.test(n.data)) || e.disabled || e.closest('.later, .gone, :disabled')) continue; const c = rgb(getComputedStyle(e).color), b = bg(e), f = c.slice(0, 3).map((v, i) => v * c[3] + b[i] * (1 - c[3])), x = lum(f), y = lum(b), k = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); if (k < 4.5) out.push(k.toFixed(2) + ' ' + (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 20)); }
  return [...new Set(out)]; }"""
SIZES = [(360, 640), (390, 844), (844, 390), (1280, 800)]


async def t_studio(b):
    only = os.environ.get('SCREEN')
    for w, h in SIZES:
        if only and str(w) != only: continue
        tag = f'Студия {w}: '; c = await T.context(b, (w, h)); pg = await T.home(c); login = await T.register(pg, 'Ученик')
        f = await T.launch(pg, 'dictionary'); await f.wait_for_selector('[data-goal]'); ev = lambda s: f.evaluate('s => __ev(s)', s)
        async def fit(name): T.check(not (bad := await f.evaluate(FIT)), tag + name + ' — помещается', bad[:6]); await shot(pg, f"studio-{name.replace(' ', '_')}-{w}")
        async def fresh(**k):                                                     # чистое состояние: знакомство пройдено
            await f.evaluate("k => { localStorage.removeItem('lang_now'); __ev('(k) => { S = Object.assign(Study.fresh(), { on: true, start: today() }, k); save(); plan = null; }')(k); }", k); await ev("Play.P && Play.close(); go('today')")
        async def solve(wrong=False):
            t = await f.evaluate(SOLVE, wrong); n = f.locator('#pl-next'); await n.wait_for(timeout=4000); return t

        # знакомство: три шага, «Назад» возвращает на шаг
        await fit('зачем'); await f.click('[data-goal=travel]'); await f.wait_for_selector('[data-min="5"]'); await fit('минуты'); T.check(await f.evaluate('kuBack()') and await f.locator('[data-goal]').count() == 5, tag + '«Назад» к целям'); await f.click('[data-goal=travel]'); await f.click('.times [data-min="5"]'); await fit('начало'); await f.click('#f-zero')
        await f.wait_for_selector('#play:not([hidden])'); T.check(await ev('Play.E.t') == 'intro' and await ev('S.goal') == 'travel' and await ev('S.min') == 5, tag + 'с нуля — сразу первый урок')

        # первый урок: ошибка возвращается позже, прервались — продолжили с того же места
        seen, wrongs, i = set(), 0, 0
        while await ev('!!Play.E'):
            t = await ev('Play.E.t')
            if t not in seen: seen.add(t); await fit('урок ' + t)
            if t in ('choose', 'gap', 'build') and wrongs < 2 and not await ev('Play.E.again'):
                n0 = await ev('Play.P.list.length'); await solve(True); wrongs += 1; T.check(await ev('Play.P.list.length') == n0 + 1 and await f.locator('#pl-foot.miss .r').inner_text() != '', tag + f'ошибка ({t}): верный ответ и повтор позже'); await fit('ошибка ' + t)
            else: await solve()
            await f.click('#pl-next'); i += 1
            if i == 6:
                was = await ev('[Play.P.i, Play.P.list.length].join()'); T.check(await f.evaluate('kuBack()') and not await f.locator('#play').is_visible() and 'Продолжить' in await f.inner_text('#b-go'), tag + '«Назад» из урока: урок сохранён')
                await pg.evaluate('closeApp()'); f = await T.launch(pg, 'dictionary'); await f.wait_for_selector('#b-go'); await f.click('#b-go'); T.check(await ev('[Play.P.i, Play.P.list.length].join()') == was, tag + 'после закрытия продолжается с того же места')
            if i > 90: T.check(False, tag + 'урок не кончается'); break
        await fit('итог'); T.check(await ev('Object.keys(S.done).length') >= 1 and await ev('S.days[today()]') > 0 and await ev("localStorage.getItem('lang_now')") is None, tag + 'урок засчитан')
        await f.click('#r-1'); T.check(await ev('Play.P.min') == 3 and await ev('Play.E.t') is not None, tag + '«Ещё 3 минуты»'); await ev('Play.leave()')

        # разделы
        for t in ('today', 'path', 'words', 'more'): await f.click(f'[data-tab={t}]'); await pg.wait_for_timeout(120); await fit('раздел ' + t)
        await f.click('[data-tab=path]'); T.check(await f.locator('.path li').count() == 40, tag + 'путь: 34 урока, 4 по цели и 2 проверки', await f.locator('.path li').count())
        await f.locator('[data-unit]').nth(1).click(); await fit('окно урока'); T.check(await f.evaluate('kuBack()') and await f.locator('#sheet').is_hidden(), tag + '«Назад» закрывает окно')
        await f.click('[data-tab=today]'); await f.click('[data-now="15"]'); T.check(await ev('minutes()') == 15 and await ev('S.min') == 5 and '15' in await f.inner_text('#b-go'), tag + 'время только на сегодня')

        # остальные виды заданий: разговор, чтение, письмо, ввод, слух
        await fresh(goal='travel'); ids = await ev("['dialog','read','write'].map(k => B.nodes.find(n => n.kind === k).id)")
        for nid, kind in zip(ids, ('dialog', 'read', 'write')):
            await f.evaluate("id => __ev('Play').lesson({ min: 5, day: 1, nodes: [id], sec: 60, list: [{ t: __ev('B').byId.get(id).kind, node: id, of: id, o: __ev('B').byId.get(id).kind === 'dialog' ? __ev('B').byId.get(id).lines.map(l => l.who === 'B' ? [l.en, ...l.o] : null) : (__ev('B').byId.get(id).qs || []).map(q => [q.a, ...q.o]) }] })", nid); await fit('задание ' + kind)
            await solve(); await fit('задание ' + kind + ' конец'); await f.click('#pl-next'); T.check(await f.evaluate("id => id in __ev('S').done", nid), tag + kind + ': засчитано'); await f.click('#r-0')
        T.check('Anna' in await ev('Object.values(S.wr).join()'), tag + 'написанное сохранено')
        one = "e => { __ev('Play').lesson({ min: 5, day: 1, nodes: [], sec: 9, list: [e] }); }"
        await f.evaluate(one, {'t': 'type', 'node': 'a0-01.1', 'i': 0}); await fit('задание type'); en = await ev("B.byId.get('a0-01.1').phrases[0].en"); await f.fill('#inp', en.lower().replace("i'm", 'i am').rstrip('.!')); await f.press('#inp', 'Enter'); await f.wait_for_selector('#pl-foot.good'); T.check(True, tag + 'ввод: регистр, точка и полная форма не мешают')
        await f.click('#pl-next'); await f.click('#r-0'); await f.evaluate(one, {'t': 'type', 'node': 'a0-01.1', 'i': 0}); await f.click('#idk'); T.check(en in await f.inner_text('#pl-foot .r'), tag + '«Не помню» показывает ответ'); await ev('Play.leave()')

        # подсказка по касанию, «не могу слушать»
        await f.evaluate(one, {'t': 'say', 'node': 'a0-01.1', 'i': 0}); await f.locator('#pl-body .w').first.click(); T.check(await f.locator('#tip').is_visible() and len(await f.inner_text('#tip')) > 3, tag + 'слово можно нажать'); T.check(await f.evaluate('kuBack()') and await f.locator('#tip').is_hidden() and await f.locator('#play').is_visible(), tag + '«Назад» убирает подсказку'); await ev('Play.leave()')

        # «Уже знаю», проверка уровня и входной тест
        await f.click('[data-tab=path]'); await f.locator('[data-unit]').nth(0).click(); await f.click('#b-know')
        while await ev('!!Play.E'): await solve(); await f.click('#pl-next')
        await fit('урок знаком'); await f.click('#r-0'); T.check(await ev('unitDone(B.units[0])') and await ev('current().id') == 'a0-02', tag + 'шесть верных — урок отмечен')
        await f.locator('[data-unit]').nth(1).click(); await f.click('#b-know'); n = 0
        while await ev('!!Play.E'): await solve(n < 3); n += 1; await f.click('#pl-next')
        await f.click('#r-0'); T.check(not await ev('unitDone(B.units[1])') and n == 6, tag + 'три ошибки — урок остаётся')
        await f.click('[data-check=a0]'); n = 0
        while await ev('!!Play.E'): await solve(n % 7 == 6); n += 1; await f.click('#pl-next')
        await fit('уровень'); T.check(n == 20 and await ev('S.lvl.a0') == 90, tag + 'проверка уровня: 20 вопросов, 90 %', await ev('S.lvl')); await f.click('#r-0')
        await fresh(goal='it'); await ev('Play.place()'); n = 0
        while await ev('!!Play.E') and n < 30: await solve(int((await ev('Play.E.node')).split('.')[0][3:]) > 5 or (await ev('Play.E.node')).startswith('a1')); n += 1; await f.click('#pl-next')
        await fit('место'); await f.click('#r-0'); T.check(await ev('current().id') == 'a0-06' and n <= 18, tag + 'тест нашёл место: знает пять уроков', [await ev('current().id'), n])

        # «Мои слова» — прежний словарь поверх, «Назад» по шагам
        await f.click('[data-tab=words]'); await f.click('#b-own'); await f.wait_for_function("!!document.querySelector('#own iframe').contentWindow.navigate"); own = "document.querySelector('#own iframe').contentWindow"
        await pg.wait_for_timeout(700); await shot(pg, f'studio-own-{w}'); await f.evaluate(own + ".navigate('settings')"); T.check(await f.evaluate('kuBack()') and await f.locator('#own').is_visible(), tag + '«Назад» внутри «Моих слов»'); T.check(await f.evaluate('kuBack()') and await f.locator('#own').is_hidden(), tag + '«Мои слова» закрываются')
        T.check(await f.evaluate('kuBack()') and await ev('tab') == 'today' and not await f.evaluate('kuBack()'), tag + 'с первого раздела — выход')

        # настройки: цель меняет вставки, но не прогресс; напоминание; замечание к заданию
        await f.click('[data-tab=more]'); d0 = await ev('Object.keys(S.done).length'); await f.click('[data-goal=work]'); await f.wait_for_function("__ev('S.goal') === 'work' && __ev('B').units.some(u => u.id.startsWith('work'))"); T.check(await ev('Object.keys(S.done).length') == d0, tag + 'цель сменилась, пройденное на месте')
        await f.wait_for_function("document.getElementById('rem').textContent.includes('Telegram')"); await f.click('#t-slow'); T.check(await ev('S.set.slow') is True, tag + 'переключатель запомнен')
        await f.evaluate(one, {'t': 'say', 'node': 'a0-01.1', 'i': 0}); await f.click('#pl-menu'); await fit('меню урока'); await f.click('#m-bad'); await f.fill('#rp', 'проверка'); await f.click('#rp-ok'); await f.wait_for_selector('#sheet', state='hidden'); T.check(T.sql(f"select item, note from private.lang_reports where note = 'проверка' order by id desc limit 1") == ['a0-01.1:say0|проверка'], tag + 'замечание дошло до сервера'); await ev('Play.leave()')

        # испорченные сохранения и полный экран тем
        for bad in ('мусор', '[]', '{"on":true,"done":7,"w":{"x":1},"g":[],"days":null}'):
            await f.evaluate("v => { localStorage.setItem('lang_s', v); __ev('(v) => { S = Study.load(v); S.on = true; plan = null; }')(v); }", bad); await f.evaluate("localStorage.setItem('lang_now', '{\"list\":3}')"); await ev("go('today'); go('words'); go('path'); go('today')")
        await f.evaluate("localStorage.removeItem('lang_s')"); T.check(await f.locator('#b-go').is_visible(), tag + 'испорченное сохранение не мешает')
        for th in ('light', 'dark', 'warm', 'neon'):
            await f.evaluate('t => KuTheme.set(t)', th); await fresh(goal='talk', done={'a0-01.1': 1, 'a0-01.2': 1}, w={'hello': [3, 1, 0], 'yes': [1, 1, 0], 'no': [2, 1, 1], 'hi': [4, 90000, 0]}, days={}); low = []
            for t in ('path', 'words', 'more', 'today'): await ev(f"go('{t}')"); low += await f.evaluate(CONTRAST); await shot(pg, f'studio-{th}-{t}-{w}')
            await f.evaluate(one, {'t': 'choose', 'word': 'yes', 'dir': 'en', 'o': ['да', 'нет', 'привет']}); low += await f.evaluate(CONTRAST); await solve(True); low += await f.evaluate(CONTRAST); await shot(pg, f'studio-{th}-miss-{w}'); await ev('Play.leave()')
            await f.evaluate(one, {'t': 'intro', 'node': 'a0-02.1'}); low += await f.evaluate(CONTRAST); await shot(pg, f'studio-{th}-intro-{w}'); await ev('Play.leave()'); T.check(not low, tag + f'тема {th}: всё читается', low[:6])
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
