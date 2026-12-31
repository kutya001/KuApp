"""«Студия языка» в настоящем Chromium: знакомство, урок до конца, разбор ошибок, продолжение, все виды заданий, пропуск урока, тест уровня,
   «Мои слова», настройки, напоминание, замечания, «Назад», работа без сети; четыре размера и четыре темы. Группа studio в tests/browser_test.py."""
import json, os
import __main__ as T
from browser_battle import shot

# выполнить задание на экране; wrong — ответить неверно
SOLVE = """(wrong) => { const ev = window.__ev, q = s => document.querySelector(s), e = ev('Play.E'), B = ev('B');
  if (e.t === 'build' || e.t === 'listen') { const used = new Set(); let ws = ev('Course').pieces((e.x || B.byId.get(e.node).phrases[e.i]).en).map(w => w.toLowerCase()); if (wrong) ws = ws.slice(-1);
    for (const w of ws) { const k = e.tiles.findIndex((x, i) => !used.has(i) && x.toLowerCase() === w); if (k < 0) throw new Error('нет плитки ' + w + ' среди ' + e.tiles); used.add(k); q(`[data-t="${k}"]`).click(); } q('#pl-check').click(); }
  else if (e.t === 'pairs') { const f = (a, k) => [...document.querySelectorAll(`[data-${a}]`)].find(x => x.dataset[a] === k).click(); for (const k of e.words) { f('l', k); f('r', k); } }
  else if (['choose', 'hear', 'gap'].includes(e.t)) { const w = ev('Study').wordOf(B, e.word), a = e.t === 'gap' ? (e.g || B.byId.get(e.node).gaps[e.i]).a : e.dir === 'ru' ? w.en : w.ru, i = e.o.indexOf(a); q(`.opts [data-o="${wrong ? (i + 1) % e.o.length : i}"]`).click(); }
  else if (e.t === 'flip') { q('#pl-next').click(); q(wrong ? '#fl-no' : '#fl-yes').click(); }
  else if (e.t === 'form') { const i = e.o.indexOf(ev('Study').wordOf(B, e.word).forms[e.k]); q(`.opts [data-o="${wrong ? (i + 1) % e.o.length : i}"]`).click(); }
  else if (e.t === 'forms') { ev('Study').wordOf(B, e.word).forms.forEach((v, i) => { q('#f' + i).value = wrong ? 'zzz' : ev('Packs').variants(v).at(-1); q('#f' + i).dispatchEvent(new Event('input')); }); q('#pl-check').click(); }
  else if (e.t === 'sound' || e.t === 'ear') { const i = e.o.indexOf(B.byId.get(e.node).reads[e.i].en); q(`.opts [data-o="${wrong ? (i + 1) % e.o.length : i}"]`).click(); }
  else if (e.t === 'spell') { const H = ev('Hangul'), w = (e.word ? ev('Study').wordOf(B, e.word) : B.byId.get(e.node).reads[e.i]).en.replace(/[^가-힣]/g, ''), used = new Set(); let l = e.tiles.some(H.isLetter) ? H.letters(w) : [...w]; if (wrong) l = l.slice(0, 1);
    for (const x of l) { const k = e.tiles.findIndex((t, i) => !used.has(i) && t === x); used.add(k); q(`[data-t="${k}"]`).click(); } q('#pl-check').click(); }
  else if (e.t === 'type') { q('#inp').value = wrong ? 'zzz' : e.word ? ev('Study').wordOf(B, e.word).en : B.byId.get(e.node).phrases[e.i].en; q('#inp').dispatchEvent(new Event('input')); q('#pl-check').click(); }
  else if (e.t === 'dialog') { const n = B.byId.get(e.node); for (let g = 0; g < 60 && !q('#pl-next'); g++) { const o = [...document.querySelectorAll('#d-opt [data-o]')]; if (o.length) { const i = document.querySelectorAll('#talk .bub').length; o.find(b => e.o[i][+b.dataset.o] === n.lines[i].en).click(); } else q('#pl-d').click(); } }
  else if (e.t === 'read') { const n = B.byId.get(e.node); let i = 0; q('#pl-d').click(); while (!q('#pl-next')) { [...document.querySelectorAll('#r-q [data-o]')].find(b => e.o[i][+b.dataset.o] === n.qs[i].a).click(); i++; q('#pl-d').click(); } }
  else if (e.t === 'write') { q('#txt').value = 'My name is Anna.'; q('#pl-d').click(); }
  return e.t; }"""
# за краем, мельче 44 точек, под стрелкой платформы, прокрутка вбок
FIT = """() => { const out = [], W = innerWidth, H = innerHeight, top = !document.querySelector('#sheet').hidden ? '#sheet-box' : !document.querySelector('#arena').hidden ? '#arena' : !document.querySelector('#play').hidden ? '#play' : '#app', root = document.querySelector(top);
  const sc = e => { for (let p = e; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowY; if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return true; } return false; };
  for (const e of root.querySelectorAll('button, input, select, textarea, h1, h2, p, b, small, .bub')) { if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const r0 = e.getBoundingClientRect(), pad = parseFloat(getComputedStyle(e).paddingLeft), r = e.tagName === 'H1' ? { left: r0.left + pad, right: r0.right, top: r0.top, bottom: r0.bottom, width: r0.width, height: r0.height } : r0, id = (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 24); if (!r.width) continue;
    if (r.left < -1 || r.right > W + 1 || !sc(e) && (r.top < -1 || r.bottom > H + 1)) out.push(['за краем', id, r.left | 0, r.top | 0, r.right | 0, r.bottom | 0].join(' '));
    if (e.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5)) out.push(`мелко ${id} ${r.width | 0}×${r.height | 0}`); if (r.left < 58 && r.top < 58 && r.right > 4 && r.bottom > 4 && top !== '#sheet-box' && !e.closest('.bub, .para') && !(sc(e) && e.closest('#view, #pl-body, #ar-body')?.scrollTop > 0)) out.push('под стрелкой ' + id);
    if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + id); }
  return [...new Set(out)]; }"""
CONTRAST = """() => { const lum = v => { v = v.slice(0, 3).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, out = [];
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const bg = e => { const st = []; for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3]) st.push(c); if (c[3] > .97) break; } let r = [255, 255, 255]; for (const c of st.reverse()) r = r.map((v, i) => v * (1 - c[3]) + c[i] * c[3]); return r; };
  const root = document.querySelector(!document.querySelector('#sheet').hidden ? '#sheet-box' : !document.querySelector('#arena').hidden ? '#arena' : !document.querySelector('#play').hidden ? '#play' : '#app');
  for (const e of root.querySelectorAll('button, small, b, p, h1, h2, span')) { if (!e.checkVisibility({ visibilityProperty: true }) || ![...e.childNodes].some(n => n.nodeType === 3 && /[a-zа-я0-9]/i.test(n.data)) || e.disabled || e.closest('.later, .gone, :disabled')) continue; const c = rgb(getComputedStyle(e).color), b = bg(e), f = c.slice(0, 3).map((v, i) => v * c[3] + b[i] * (1 - c[3])), x = lum(f), y = lum(b), k = (Math.max(x, y) + .05) / (Math.min(x, y) + .05); if (k < 4.5) out.push(k.toFixed(2) + ' ' + (e.id || e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 20)); }
  return [...new Set(out)]; }"""
SIZES = [(360, 640), (390, 844), (844, 390), (1280, 800)]


async def t_studio(b):
    only = os.environ.get('SCREEN')
    for w, h in SIZES:
        if only and str(w) != only: continue
        tag = f'Студия {w}: '; c = await T.context(b, (w, h)); pg = await T.home(c); login = await T.register(pg, 'Ученик')
        f = await T.launch(pg, 'dictionary'); await f.wait_for_selector('[data-lang]'); ev = lambda s: f.evaluate('s => __ev(s)', s)
        async def fit(name): T.check(not (bad := await f.evaluate(FIT)), tag + name + ' — помещается', bad[:6]); await shot(pg, f"studio-{name.replace(' ', '_')}-{w}")
        async def fresh(**k):                                                     # чистое состояние: знакомство пройдено
            await f.evaluate("k => { localStorage.removeItem('lang_now'); __ev('(k) => { S = Object.assign(Study.fresh(), { on: true, start: today() }, k); save(); plan = null; }')(k); }", k); await ev("Play.P && Play.close(); go('today')")
        async def solve(wrong=False):
            t = await f.evaluate(SOLVE, wrong); n = f.locator('#pl-next'); await n.wait_for(timeout=4000); return t

        # знакомство: три шага, «Назад» возвращает на шаг
        await fit('язык'); await f.click('[data-lang=en]'); await f.wait_for_selector('[data-goal]'); await fit('зачем'); await f.click('[data-goal=travel]'); await f.wait_for_selector('[data-min="5"]'); await fit('минуты'); T.check(await f.evaluate('kuBack()') and await f.locator('[data-goal]').count() == 5, tag + '«Назад» к целям'); await f.click('[data-goal=travel]'); await f.click('.times [data-min="5"]'); await fit('начало'); await f.click('#f-zero')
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
        for t in ('today', 'path', 'sets', 'words', 'more'): await f.click(f'[data-tab={t}]'); await pg.wait_for_timeout(120); await fit('раздел ' + t)
        await f.click('[data-tab=path]'); T.check(await f.locator('.path li').count() >= 38 and await f.locator('[data-check]').count() >= 2, tag + 'курс: 34 урока, 4 по цели и проверки', await f.locator('.path li').count())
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

        await f.click('[data-tab=more]'); await f.click('#b-src'); T.check('CC BY-SA 4.0' in await f.inner_text('#sheet'), tag + 'источники названы'); await f.evaluate('kuBack()')
        # «Назад» с раздела — на «Сегодня», с него — выход
        await f.click('[data-tab=words]'); T.check(await f.locator('iframe').count() == 0 and await f.locator('[data-wt=own]').is_visible(), tag + '«Мои слова» внутри раздела, без окна'); T.check(await f.evaluate('kuBack()') and await ev('tab') == 'today' and not await f.evaluate('kuBack()'), tag + 'с первого раздела — выход')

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


async def t_korean(b):
    """Корейский: выбор языка, хангыль, сборка слов, чтение русскими буквами, отдельный прогресс, переключение, голос."""
    only = os.environ.get('SCREEN')
    for w, h in SIZES:
        if only and str(w) != only: continue
        tag = f'Корейский {w}: '; c = await T.context(b, (w, h)); await c.add_init_script("(() => { const v = [{ lang: 'ko-KR', name: 'Тест', voiceURI: 'ko' }, { lang: 'en-GB', name: 'Test', voiceURI: 'en' }], sy = window.speechSynthesis; if (!sy) return; window.__said = []; window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } }; sy.getVoices = () => window.__v || v; sy.speak = u => { __said.push([u.lang, u.text]); setTimeout(() => u.onend?.(), 5); }; })()")
        pg = await T.home(c); await T.register(pg, 'Ученик'); f = await T.launch(pg, 'dictionary'); await f.wait_for_selector('[data-lang]'); ev = lambda s: f.evaluate('s => __ev(s)', s)
        async def fit(name): T.check(not (bad := await f.evaluate(FIT)), tag + name + ' — помещается', bad[:6]); await shot(pg, f"korean-{name.replace(' ', '_')}-{w}")
        async def solve(wrong=False): t = await f.evaluate(SOLVE, wrong); await f.locator('#pl-next').wait_for(timeout=4000); return t
        async def start(goal): await f.wait_for_selector(f'[data-goal={goal}]'); await f.click(f'[data-goal={goal}]'); await f.click('.times [data-min="5"]'); await f.click('#f-zero'); await f.wait_for_selector('#play:not([hidden])')

        await f.click('[data-lang=ko]'); await f.wait_for_selector('[data-goal]'); T.check('корейский' in await f.inner_text('h1') and await f.evaluate('kuBack()') and await f.locator('[data-lang]').count() == 2, tag + 'выбран язык, «Назад» к выбору'); await f.click('[data-lang=ko]'); await start('talk')
        T.check(await ev('Play.E.node') == 'k0-01.1', tag + 'первая тема — буквы'); seen = set(); i = 0
        while await ev('!!Play.E'):
            t = await ev('Play.E.t')
            if t not in seen: seen.add(t); await fit('урок ' + t); await solve(t in ('sound', 'spell')); await fit('ответ ' + t)
            else: await solve()
            await f.click('#pl-next'); i += 1
            if i > 90: T.check(False, tag + 'урок не кончается'); break
        T.check({'intro', 'card', 'choose', 'sound', 'spell'} <= seen, tag + 'задания хангыля', sorted(seen)); T.check(await f.evaluate("__said.length > 5 && __said.every(x => x[0] === 'ko-KR')"), tag + 'голос корейский'); await f.click('#r-0'); T.check(await ev("Object.keys(JSON.parse(localStorage.getItem('lang_ko')).done).length") >= 1 and not await ev("JSON.parse(localStorage.getItem('lang_en') || '{}').on"), tag + 'прогресс корейского отдельно')

        # разделы и задания первого уровня
        for t in ('today', 'path', 'sets', 'words', 'more'): await f.click(f'[data-tab={t}]'); await pg.wait_for_timeout(120); await fit('раздел ' + t)
        await f.click('[data-tab=path]'); T.check(await f.locator('.path li').count() >= 38 and 'Хангыль' in await f.inner_text('#view'), tag + 'курс: 34 урока, 4 по цели и проверки', await f.locator('.path li').count())
        one = "e => { __ev('Play').lesson({ min: 5, day: 1, nodes: [], sec: 9, list: [e] }); }"; nid = await ev("B.nodes.find(n => n.unit === 'k1-02' && n.kind === 'step').id")
        for t in ('intro', 'say', 'build', 'gap'):
            await f.evaluate("([t, id]) => { const T = __ev('Study'), B = __ev('B'), n = B.byId.get(id), p = n.phrases[0]; __ev('Play').lesson({ min: 5, day: 1, nodes: [], sec: 9, list: [{ t, node: id, i: 0, tiles: t === 'build' ? [...__ev('Course').pieces(p.en), '은'] : undefined, o: t === 'gap' ? [n.gaps[0].a, ...n.gaps[0].o] : undefined }] }); }", [t, nid]); await fit('задание ' + t); T.check('·' not in await f.inner_text('#pl-body'), tag + t + ': точек частиц не видно')
            if t in ('intro', 'say'): T.check(await f.locator('#pl-body .pron').count() > 0, tag + t + ': чтение русскими буквами'); await f.locator('#pl-body .w').first.click(); T.check(await f.locator('#tip .pron').count() == 1 and len(await f.inner_text('#tip')) > 5, tag + t + ': подсказка по касанию', await f.inner_text('#tip')); await ev('Play.leave()')
            else: await solve(); T.check('·' not in await f.inner_text('#play'), tag + t + ': разбор без точек'); await ev('Play.leave()')
        for kind in ('dialog', 'read', 'write'):
            await f.evaluate("k => { const B = __ev('B'), n = B.nodes.find(n => n.kind === k); __ev('Play').lesson({ min: 5, day: 1, nodes: [n.id], sec: 60, list: [{ t: k, node: n.id, of: n.id, o: k === 'dialog' ? n.lines.map(l => l.who === 'B' ? [l.en, ...l.o] : null) : (n.qs || []).map(q => [q.a, ...q.o]) }] }); }", kind); await fit('задание ' + kind); await solve(); T.check('·' not in await f.inner_text('#play'), tag + kind + ': точек не видно'); await fit('задание ' + kind + ' конец'); await f.click('#pl-next'); await f.click('#r-0')

        # клавиатура по желанию, замечание, буквы вслух
        ty = "() => { const B = __ev('B'), w = [...B.words.values()].find(w => w.key.length > 2 && !w.key.includes(' ') && !w.letter); __ev('Play').lesson({ min: 5, day: 1, nodes: [], sec: 9, list: [{ t: 'type', word: w.key, tiles: [...w.en, '가'] }] }); }"
        await f.evaluate(ty); T.check(await ev('Play.E.t') == 'spell', tag + 'без клавиатуры слово собирается из слогов'); await fit('слоги'); await solve(); T.check(await f.locator('#pl-foot.good').count() == 1, tag + 'слово собрано'); await ev('Play.leave()'); await ev('S.set.keys = true'); await f.evaluate(ty); T.check(await f.locator('#inp').count() == 1, tag + 'с клавиатурой — ввод'); await solve()
        await f.click('#pl-menu') if await f.locator('#pl-menu').is_visible() else None; await f.click('#m-bad'); await f.fill('#rp', 'проверка ко'); await f.click('#rp-ok'); await f.wait_for_selector('#sheet', state='hidden'); r = T.sql("select item from private.lang_reports where note = 'проверка ко' order by id desc limit 1"); T.check(bool(r) and r[0].startswith('ko:k1-'), tag + 'замечание с пометкой языка', r); await ev('Play.leave()')
        await f.evaluate("() => __ev('Voice').say('ㅓ')"); T.check(await f.evaluate('__said.at(-1)[1]') == '어', tag + 'буква звучит в слоге')

        await f.evaluate("() => __ev('Play').lesson({ min: 5, day: 1, nodes: [], sec: 9, list: [{ t: 'hear', dir: 'en', word: 'ㅐ', o: [__ev(\"B.words.get('ㅐ').ru\"), 'а', 'и'] }] })"); T.check(await ev('Play.E.t') == 'choose', tag + 'неразличимое на слух не спрашиваем на слух'); await ev('Play.leave()')
        # второй язык рядом: прогресс не смешивается, выбор переживает закрытие
        await f.click('[data-tab=today]'); n = await ev('Object.keys(S.done).length'); await f.click('#b-lang'); await fit('смена языка'); await f.click('#sheet [data-lang=en]'); await start('it'); T.check(await ev('Play.E.node') == 'a0-01.1', tag + 'английский начинается с начала'); await ev('Play.leave()')
        await f.click('[data-tab=more]'); await f.click('[data-lang=ko]'); await f.wait_for_function("__ev('COURSE.code') === 'ko' && !!document.querySelector('#b-go')"); T.check(await ev('Object.keys(S.done).length') == n and await ev('S.goal') == 'talk', tag + 'корейский на месте')
        await pg.evaluate('closeApp()'); f = await T.launch(pg, 'dictionary'); await f.wait_for_selector('#b-go'); T.check(await ev('COURSE.code') == 'ko', tag + 'язык запомнен')
        await f.evaluate("() => { window.__v = [{ lang: 'ru-RU', name: 'Р', voiceURI: 'r' }]; __ev('Voice').reload(); __ev('go')('today'); }"); await f.click('#b-voice'); await fit('нет голоса'); T.check(await f.evaluate('kuBack()'), tag + 'как добавить голос')
        for th in ('light', 'dark', 'warm', 'neon'):
            await f.evaluate('t => KuTheme.set(t)', th); low = []
            for t in ('more', 'today'): await ev(f"go('{t}')"); low += await f.evaluate(CONTRAST)
            await f.evaluate(one, {'t': 'intro', 'node': nid}); low += await f.evaluate(CONTRAST); await shot(pg, f'korean-{th}-intro-{w}'); await ev('Play.leave()')
            await f.evaluate(one, {'t': 'sound', 'node': 'k0-02.1', 'i': 0, 'o': ['고기', '거기', '코기']}); await shot(pg, f'korean-{th}-sound-{w}'); await solve(True); low += await f.evaluate(CONTRAST); await ev('Play.leave()'); T.check(not low, tag + f'тема {th}: всё читается', low[:6])
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


PACKS = T.ROOT / 'tests/fixtures/packs'
async def fake_packs(c, down=()):
    """Вместо настоящих наборов — маленькие образцы; перечень строится по ним же. down — наборы, которые «не скачиваются»."""
    index = {}
    for l in ('en', 'ko'):
        index[l] = []
        for p in sorted((PACKS / l).glob('*.txt'), key=lambda p: (not p.stem.startswith('words'), p.stem)):
            text = p.read_text(); h = [x.strip() for x in text.split('\n')[0][2:].split('|')]; kind = 'words' if h[0].startswith('words') else 'job' if h[0].startswith('job-') else {'grammar': 'grammar', 'irregular': 'forms'}.get(h[0], 'list')
            index[l].append({'id': h[0], 'kind': kind, 'title': h[1], 'about': h[2], 'icon': h[3], 'n': text.count('\n## ') if kind == 'grammar' else text.count('\n* '), 'parts': text.count('\n## ')})
    async def route(r):
        name = r.request.url.split('/packs/')[1].split('?')[0]
        if name == 'index.json': await r.fulfill(json=index)
        elif name in down or not (PACKS / name).exists(): await r.fulfill(status=404, body='')
        else: await r.fulfill(body=(PACKS / name).read_text(), content_type='text/plain; charset=utf-8')
    await c.route('**/apps/dictionary/packs/**', route)


async def t_sets(b):
    """Наборы, грамматика и сравнение времён, быстрые игры, успехи, план курса с поиском и картой."""
    only = os.environ.get('SCREEN')
    for w, h in SIZES:
        if only and str(w) != only: continue
        tag = f'Наборы {w}: '; c = await T.context(b, (w, h)); await fake_packs(c, ('en/idioms.txt',)); await c.add_init_script("try { if (!localStorage.lang_cur) localStorage.lang_cur = 'en' } catch {}")
        pg = await T.home(c); await T.register(pg, 'Ученик'); f = await T.launch(pg, 'dictionary'); await f.wait_for_selector('[data-goal]'); ev = lambda s: f.evaluate('s => __ev(s)', s)
        async def fit(name): T.check(not (bad := await f.evaluate(FIT)), tag + name + ' — помещается', bad[:6]); await shot(pg, f"sets-{name.replace(' ', '_')}-{w}")
        async def solve(wrong=False): await f.evaluate(SOLVE, wrong)
        async def run(limit=60, wrong=lambda n: False):
            kinds, n = set(), 0
            while await ev('!!Play.E') and n < limit:
                t = await ev('Play.E.t')
                if t not in kinds: kinds.add(t); await fit('задание ' + t)
                bad = wrong(n); await solve(bad)
                if t != 'flip': await f.locator('#pl-next').wait_for(timeout=4000); await f.click('#pl-next')
                n += 1
            T.check(n < limit, tag + 'занятие кончается', n); return kinds
        await ev("Object.assign(S, { on: true, start: today() }); save(); go('today'); Sets.warm()"); await f.wait_for_function("__ev('Sets.list.length') > 0")

        # перечень и набор
        await f.click('[data-tab=sets]'); await f.wait_for_selector('[data-pack=words-1]'); await fit('перечень'); T.check(await f.locator('[data-pack]').count() == 5 and await f.locator('[data-pack=words-2]').count() == 0, tag + 'показаны только готовые наборы')
        await f.click('[data-pack=idioms]'); await f.wait_for_selector('#s-again'); await fit('нет файла'); T.check(await f.evaluate('kuBack()') and await f.locator('[data-pack]').count() == 5, tag + 'не скачался — спокойно назад')
        await f.click('[data-pack=words-1]'); await f.wait_for_selector('[data-sec]'); await fit('набор'); T.check(await f.locator('[data-sec]').count() == 2, tag + 'разделы на месте'); await f.click('[data-sec="0"]'); await fit('раздел')

        # изучение: семь новых слов, очки, продолжение
        await f.click('#s-go'); kinds = await run(wrong=lambda n: n == 5); await fit('итог набора'); T.check({'card', 'choose', 'pairs'} <= kinds, tag + 'виды заданий', sorted(kinds)); met = await ev("Packs.count(S, Sets.get('words-1').secs[0].items).met"); seen, back = await ev("(l => [l.length, l.filter(w => !Study.mem(S, w.key)[0]).every(w => Study.mem(S, w.key)[1] <= today() + 1)])(Sets.get('words-1').secs[0].items.filter(w => Study.mem(S, w.key)))"); T.check(seen == 7 and met >= 6 and back, tag + 'показано семь слов; слово с ошибкой придёт снова', [seen, met, back])
        T.check(await ev('Game.total(S)') > 15 and '＋' in await f.inner_text('.plus') and await f.locator('.got li').count() >= 1, tag + 'очки и награды в итоге'); T.check('"x":"' in await f.evaluate("localStorage.getItem('lang_en')"), tag + 'слова наборов записаны строкой')
        await f.click('#r-0'); T.check(await ev("Play.P.mode") == 'drill' and await ev("Play.P.list.some(e => e.t === 'card')"), tag + '«Продолжить» — следующие слова'); T.check(await f.evaluate('kuBack()') and await f.locator('#s-go').is_visible(), tag + '«Назад» — в раздел')
        for m in ('flip', 'type', 'hear' if await f.locator('[data-mode=hear]').count() else 'choose'): await f.click(f'[data-mode={m}]'); await run(wrong=lambda n: n == 1); await f.locator('#pl-foot button').last.click(); await f.wait_for_selector('[data-mode]')
        await f.locator('[data-word]').first.click(); await fit('слово'); await f.evaluate('kuBack()')
        await f.evaluate('kuBack()'); await f.click('[data-sec="1"]'); await f.click('#s-know'); await f.locator('[data-i]').nth(0).click(); await f.locator('[data-i]').nth(2).click(); await fit('что знаю'); await f.click('#s-ok'); T.check(await ev("Packs.count(S, Sets.get('words-1').secs[1].items).kept") == 2, tag + 'знакомые отмечены')

        # слово из набора приходит на повторение в уроке, а слово урока помнит силу из набора
        T.check(await ev("(() => { (S.w.water ? S.w : S.x).water = [2, today() - 1, 0]; const L = Study.lesson(S, B, 10, today(), Math.random); return L.list.some(e => e.word === 'water' && e.rev); })()"), tag + 'повторение общее с уроками')

        # быстрые игры
        await ev("Arena.start('speed', { id: 'words-1', title: 'x', items: Sets.get('words-1').items }, () => go('sets'))"); await fit('игра скорость')
        for _ in range(6): await f.evaluate("() => { const G = __ev('Arena.G'); document.querySelector(`#arena [data-k=\"${G.now.key}\"]`).click(); }"); await pg.wait_for_timeout(230)
        T.check(await ev('Arena.G.n') == 6 and await ev('Arena.G.extra') == 2, tag + 'серия верных добавляет время'); await ev('Arena.G.t = 100'); await f.wait_for_selector('#ar-again'); await fit('итог игры'); T.check(await ev("S.gm.best['speed:words-1'][0]") == 6, tag + 'рекорд записан'); T.check(await f.evaluate('kuBack()') and await f.locator('#arena').is_hidden(), tag + '«Назад» из игры')
        await ev("Arena.start('pairs', { id: 'words-1', title: 'x', items: Sets.get('words-1').items }, () => go('sets'))"); await fit('игра пары')
        for _ in range(3): await f.evaluate("() => { for (const l of [...document.querySelectorAll('#arena [data-l]')]) { l.click(); [...document.querySelectorAll('#arena [data-r]')].find(r => r.dataset.r === l.dataset.l).click(); } }")
        await f.wait_for_selector('#ar-again'); T.check(await ev("S.gm.best['pairs:words-1'][0]") < 0, tag + 'пары на время'); await f.evaluate('kuBack()')
        await ev("Arena.start('chain', { id: 'words-1', title: 'x', items: Sets.get('words-1').items }, () => go('sets'))")
        for _ in range(3): await f.evaluate("() => { const G = __ev('Arena.G'); [...document.querySelectorAll('#arena [data-k]')].find(b => b.dataset.k !== G.now.key).click(); }"); await pg.wait_for_timeout(1000)
        T.check(await f.locator('#ar-again').is_visible(), tag + 'три ошибки — конец'); await f.evaluate('kuBack()')

        # неправильные глаголы и отрасль
        await f.click('[data-pack=irregular]'); await f.click('[data-sec="1"]'); await f.click('#s-go'); kinds = await run(); T.check('form' in kinds, tag + 'формы глагола', sorted(kinds)); await f.locator('#pl-foot button').last.click()
        await ev("Play.drill([{ t: 'forms', word: 'irregular:be' }], { back: () => go('sets') })"); await fit('три формы'); await f.fill('#f0', 'was'); await f.fill('#f1', 'been'); await f.press('#f1', 'Enter'); await f.wait_for_selector('#pl-foot.good'); await f.click('#pl-next'); await f.locator('#pl-foot button').last.click()
        await f.click('[data-pack=job-it]'); await f.click('[data-sec="1"]'); await f.click('[data-mode=type]'); T.check(await ev('Play.E.t') == 'build', tag + 'рабочая фраза собирается из слов'); await run(); await f.locator('#pl-foot button').last.click(); await f.click('[data-tab=sets]')

        # грамматика: справочник, упражнения, сравнение
        await f.click('[data-pack=grammar]'); await fit('грамматика'); await f.click('[data-sec="0"]'); await fit('тема'); T.check(await f.locator('svg.scale').count() == 1, tag + 'время на шкале'); await f.click('#s-go'); kinds = await run(); T.check({'gap', 'build'} <= kinds, tag + 'упражнения темы'); await f.locator('#pl-foot button').last.click(); T.check(await ev("S.tp['grammar:Present Simple'][0]") == 100, tag + 'тема освоена')
        await f.click('#s-cmp'); await fit('сравнение'); await f.select_option('#c-b', '2'); T.check(await f.locator('svg.scale').count() == 2 and await f.input_value('#c-b') == '2', tag + 'два времени рядом'); await f.click('#s-go'); T.check(await ev("new Set(Play.P.list.map(e => e.topic)).size") == 2, tag + 'упражнения вперемешку'); await f.evaluate('kuBack()'); T.check(await f.locator('#c-a').is_visible(), tag + 'назад к сравнению')

        # успехи и цели
        await f.click('[data-tab=today]'); await fit('сегодня'); T.check(await f.locator('.goalsday li').count() == 4 and await f.locator('#b-set').count() == 1, tag + 'цели, испытание и начатый набор'); await f.click('#b-me'); await fit('успехи'); T.check(await f.locator('.achs > div').count() >= 30 and await f.locator('.achs .ok').count() == await ev('Game.list(S, Game.stats(S, today(), Wins.more())).filter(a => a.have >= a.need).length') > 0 and await f.locator('.recs p').count() >= 2, tag + 'достижения и рекорды', await f.locator('.achs .ok').count()); T.check(await f.evaluate('kuBack()') and await ev('sub') is None, tag + '«Назад» из успехов')

        # курс: план, пункты темы, поиск, карта
        await f.click('[data-tab=path]'); await fit('план'); await f.locator('[data-unit]').first.click(); await fit('урок по пунктам'); T.check(await f.locator('#sheet .pts li').count() > 6, tag + 'пункты каждой темы'); await f.evaluate('kuBack()')
        await f.fill('#p-q', 'coffee'); T.check(await f.locator('#p-body [data-unit]').count() >= 1, tag + 'поиск по плану'); await fit('поиск'); await f.locator('#p-body [data-unit]').first.click(); T.check(await f.locator('#sheet details[open]').count() == 1, tag + 'поиск открывает тему'); await f.evaluate('kuBack()'); T.check(await f.evaluate('kuBack()') and await f.input_value('#p-q') == '', tag + '«Назад» очищает поиск')
        last = await ev('B.units.at(-1).nodes[0].id'); await ev(f"Plan.unit(B.units.at(-1), '{last}')"); await f.locator(f'#sheet .topic [data-node="{last}"]').click(); T.check(await ev('Play.P.nodes[0]') == last, tag + 'можно открыть любой урок'); await ev('Play.leave()')
        await f.click('[data-tab=path]'); await f.click('[data-pm=map]'); await pg.wait_for_timeout(150); await fit('карта'); T.check(await f.locator('.stop').count() == await ev('B.units.length'), tag + 'карта: все уроки')

        # закрыли и открыли: всё на месте, начатые наборы подгрузились сами
        n = await ev('Object.keys(S.x).length'); await pg.evaluate('closeApp()'); f = await T.launch(pg, 'dictionary'); await f.wait_for_selector('#b-go'); await f.wait_for_function("__ev('B').extra.size > 0"); T.check(await ev('Object.keys(S.x).length') == n and n > 10, tag + 'после закрытия всё на месте', n)
        for th in ('light', 'dark', 'warm', 'neon'):
            await f.evaluate('t => KuTheme.set(t)', th); low = []
            for go in ("go('sets')", "Sets.show(Sets.get('words-1'))", "Sets.section(Sets.get('words-1'), Sets.get('words-1').secs[0])", "Sets.topic(Sets.get('grammar'), Sets.get('grammar').secs[0])", "Wins.view()", "go('path')", "go('today')"): await ev(go); low += await f.evaluate(CONTRAST); await shot(pg, f"sets-{th}-{''.join(x for x in go if x.isalpha())[:22]}-{w}")
            T.check(not low, tag + f'тема {th}: всё читается', low[:6])
        # корейский: свои наборы
        await ev("pickLang('ko')"); await ev("loadCourse()"); await f.wait_for_function("__ev('B.lang') === 'ko'"); await ev("Object.assign(S, { on: true }); save(); go('sets')"); await f.click('[data-pack=irregular]'); await f.click('[data-sec="0"]'); await f.click('#s-go'); await run(); await f.locator('#pl-foot button').last.click(); await f.click('[data-mode=type]'); await run(); await f.locator('#pl-foot button').last.click(); await fit('корейский раздел')
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()


async def t_ownwords(b):
    """«Мои слова» внутри студии: прежние данные, добавление, правка, удаление, список, файл, темы, занятия, рейтинг, гость, без связи."""
    only = os.environ.get('SCREEN')
    for w, h in SIZES:
        if only and str(w) != only: continue
        tag = f'Мои слова {w}: '; T.sql("""delete from dict_words; insert into dict_categories (id,name,icon) values ('food','Еда','🍎'),('home','Дом','🏠') on conflict do nothing;
          insert into dict_languages (code,name) values ('ru','Русский'),('en','English') on conflict do nothing;
          insert into dict_words (category,lang_from,word_from,lang_to,word_to) values ('food','ru','Хлеб','en','Bread'),('food','ru','Сыр','en','Cheese'),('food','ru','Мёд','en','Honey'),('home','ru','Стол','en','Table'),('home','ru','<b>Окно</b>','en','Window'),('home','ru','Дверь','fr','porte')""")
        words = lambda: T.sql("select word_to from dict_words where lang_to = 'en' order by id"); c = await T.context(b, (w, h)); await c.add_init_script("try { if (!localStorage.lang_cur) { localStorage.lang_cur = 'en'; localStorage.lang_en = JSON.stringify({ v: 1, on: true, goal: 'talk', min: 5, done: {}, w: {}, g: {}, days: {} }); localStorage.wl_config = JSON.stringify({ langFrom: 'ru', langTo: 'en' }); localStorage.wl_progress = JSON.stringify({ 'ru_en_food_Хлеб': { known: 3, attempts: 4, lastSeen: 1 } }); } } catch {}")
        pg = await T.home(c)
        async def openit(): f = await T.launch(pg, 'dictionary'); await f.wait_for_selector('#b-go'); await f.click('[data-tab=words]'); await f.click('[data-wt=own]'); return f
        f = await openit(); await f.wait_for_selector('[data-edit]'); ev = lambda s: f.evaluate('s => __ev(s)', s)
        async def fit(name): T.check(not (bad := await f.evaluate(FIT)), tag + name + ' — помещается', bad[:6]); await shot(pg, f"own-{name.replace(' ', '_')}-{w}")
        T.check(await f.locator('[data-edit]').count() == 5 and '1' in await f.locator('.nums b').first.inner_text(), tag + 'гость видит слова и прежний прогресс'); T.check(await f.locator('.list b b').count() == 0, tag + 'разметка в слове не срабатывает'); await f.click('#o-add'); T.check(await f.locator('#sheet').is_hidden(), tag + 'гостю правка недоступна')
        await pg.evaluate('closeApp()'); await T.register(pg, 'Ученик'); f = await openit(); await f.wait_for_selector('[data-edit]'); await fit('список')
        await f.click('#o-add'); await fit('новое слово'); await f.fill('#oe-from', 'Чай'); await f.fill('#oe-to', 'Tea'); await f.click('#oe-ok'); await f.wait_for_function("document.querySelector('#oe-from').value === ''"); await f.evaluate('kuBack()'); T.check(words()[-1] == 'Tea', tag + 'слово добавлено', words())
        await f.locator('.own > div', has_text='Сыр').locator('[data-edit]').click(); await f.fill('#oe-to', 'Cheddar'); await f.click('#oe-ok'); await f.wait_for_selector('#sheet', state='hidden'); T.check('Cheddar' in words() and 'Cheese' not in words(), tag + 'правка попала в своё слово', words())
        await f.locator('.own > div', has_text='Мёд').locator('[data-edit]').click(); await fit('правка'); await f.click('#oe-del'); await f.locator('.ku-dialog .ku-btn.red').click(); await f.wait_for_selector('#sheet', state='hidden'); T.check('Honey' not in words(), tag + 'удалено нужное слово')
        await f.click('#o-more'); await fit('управление'); await f.click('#om-bulk'); await f.fill('#ob-text', 'Хлеб | loaf\nРыба | fish\nбез перевода\nСок\tjuice'); await f.click('#ob-ok'); await f.wait_for_selector('#sheet', state='hidden'); T.check({'loaf', 'fish', 'juice'} <= set(words()) and 'Bread' not in words() and len(words()) == 7, tag + 'списком: новые добавлены, изменённое обновлено', words())
        await ev("Own.take({ langFrom: 'ru', langTo: 'en', words: [{ wordFrom: 'Рыба', wordTo: 'fish' }, { wordFrom: 'Суп', wordTo: 'soup', category: 'food' }, { wordFrom: 5 }] })"); await pg.wait_for_timeout(500); T.check(words()[-1] == 'soup' and len(words()) == 8, tag + 'файл: повторы пропущены', words())
        await f.click('#o-more'); await f.click('#om-cats'); await fit('темы'); await f.click('#og-c'); await f.fill('#oo-name', f'Питомцы {w}'); await f.click('#oo-ok'); await f.wait_for_selector('#og-c'); T.check(f'Питомцы {w}' in T.sql('select name from dict_categories'), tag + 'тема добавлена'); await f.evaluate('kuBack()')
        await f.click('[data-cat=home]'); T.check(await f.locator('[data-edit]').count() == 2, tag + 'отбор по теме'); await f.click('[data-cat=""]'); await f.fill('#o-q', 'soup'); T.check(await f.locator('[data-edit]').count() == 1, tag + 'поиск'); await f.fill('#o-q', '')
        await f.click('[data-mode=choose]'); n = 0
        while await ev('!!Play.E') and n < 30: await f.evaluate(SOLVE, n == 0); await f.locator('#pl-next').wait_for(timeout=4000); await f.click('#pl-next'); n += 1
        await pg.wait_for_timeout(500); T.check(T.sql('select quizzes_done from dict_ratings') != [] and await ev("Own.prog['ru_en_food_Хлеб'].known") >= 2 and not await ev("Object.keys(S.x).some(k => k.startsWith('own'))"), tag + 'тест: рейтинг и прежний прогресс'); await f.click('#r-0'); T.check(await f.locator('[data-wt=own][aria-selected=true]').count() == 1, tag + 'после теста — снова мои слова')
        await f.click('[data-mode=flip]'); await fit('карточка'); await f.evaluate(SOLVE, False); await f.evaluate('kuBack()'); await f.click('[data-mode=type]'); await f.evaluate(SOLVE, False); await f.wait_for_selector('#pl-foot.good'); await f.evaluate('kuBack()')
        await f.click('#o-more'); await f.click('#om-top'); T.check('вы' in await f.inner_text('#sheet'), tag + 'рейтинг'); await f.evaluate('kuBack()'); await f.select_option('#o-pair', 'ru|fr'); T.check(await f.locator('[data-edit]').count() == 1 and await ev("JSON.parse(localStorage.wl_config).langTo") == 'fr', tag + 'другая пара языков')
        await pg.route('**/v1/**', lambda r: r.abort()); await pg.evaluate('closeApp()'); f = await openit(); await f.wait_for_selector('[data-edit]'); T.check(True, tag + 'без связи — сохранённая копия')
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close(); T.sql('delete from dict_ratings')
