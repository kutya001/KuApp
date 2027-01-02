"""«Намаз»: разделы для чтения и тренажёр. SCREEN=390 — один экран. Содержание подменено нейтральным (BOOK и NAMAZ ниже), молитв в проверках нет.
   Человек — выдуманный скелет из tests/fixtures/namaz-body.mjs: точки идут тем же путём, что и с камеры. Группа namazreal — настоящая модель на выдуманной камере."""
import __main__ as T, json, os, pathlib, subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
SIZES = ((360, 640), (390, 844), (844, 390), (1280, 800))
BOOK = r"""'use strict'; const BOOK = (() => {
  const ar = 'اَبْجَدْ هَوَّزْ حُطِّي كَلِمَنْ', T = (n, k) => ({ title: 'Текст ' + n, ar: Array(k).fill(ar).join('\n'), tr: Array(k).fill('Пробная строка для показа,').join('\n'), ru: Array(k).fill('Здесь смысл этой строки.').join('\n'), src: ['a'] });
  const S = (n, k) => ({ n, title: 'Пример ' + n, name_ar: 'اَبْجَدْ', ayat: Array.from({ length: k }, (_, i) => ({ n: i + 1, ar, tr: 'Строка ' + (i + 1), ru: i % 2 ? '' : 'Смысл ' + (i + 1) })), src: ['a'] });
  const R = r => [{ rak: r, pose: 'stand', title: 'Стоя', texts: ['t1', 't2', { sura: 'choice' }] }, { rak: r, pose: 'bow', title: 'Поклон', texts: ['t3'] }, { rak: r, pose: 'stand', title: 'Выпрямиться', texts: ['t3'] }, { rak: r, pose: 'sujud', title: 'Саджда', texts: ['t3'] }, { rak: r, pose: 'sit', title: 'Посидеть', texts: ['t3'] }, { rak: r, pose: 'sujud', title: 'Вторая саджда', texts: ['t3'] }];
  const P = (name, kind, n) => ({ name, kind, raks: n, steps: [...Array.from({ length: n }, (_, i) => R(i + 1)).flat(), { rak: n, pose: 'sit', title: 'Сидя', texts: ['t1'] }, { rak: n, pose: 'salamR', title: 'Салям', texts: ['t3'] }, { rak: n, pose: 'salamL', title: 'Салям', texts: ['t3'] }] });
  return { sources: [{ id: 'a', name: 'Пробный источник', url: 'https://example.org/', license: 'CC BY' }], madhhab: 'Строка о порядке.',
    start: [1, 2, 3].map(i => ({ id: 's' + i, title: 'Глава <b>' + i, blocks: [{ kind: 'p', text: 'Обычный абзац. '.repeat(9), src: ['a'] }, { kind: 'list', items: ['Первое', 'Второе'], src: [] }, { kind: 'note', text: 'Пометка.', src: ['a'] }] })),
    wudu: { intro: 'Вступление.', steps: Array.from({ length: 9 }, (_, i) => ({ title: 'Шаг номер ' + (i + 1), text: 'Что сделать на этом шаге: пояснение в две строки, чтобы было видно размер.', count: i % 3 ? 3 : 0, kind: ['sunna', 'fard', ''][i % 3], src: ['a'] })), breaks: ['Первая причина'], dua: 't1' },
    texts: { t1: T(1, 2), t2: T(2, 7), t3: T(3, 1) }, suras: [S(1, 7), S(108, 3), S(112, 4), S(113, 5), S(114, 6)],
    prayers: [{ id: 'one', title: 'Пробный', when: 'Когда-то.', parts: ['a', 'b'] }, { id: 'two', title: 'Второй', when: '', parts: ['b'] }], parts: { a: P('2 первых', 'sunna', 2), b: P('1 второй', 'fard', 1) } };
})(); if (typeof module !== 'undefined') module.exports = { BOOK };"""
FILM = r"""import fs from 'node:fs'; import { film } from './tests/fixtures/namaz-body.mjs';
const R = new Function(fs.readFileSync('apps/namaz/js/record.js', 'utf8') + '; return NamazRecord;')(), cam = { turn: 0, d: 2.9, h: 0.7, aspect: 0.75 }, rak = [['stand', 2600], ['bow', 2400], ['stand', 2200], ['sujud', 2600], ['sit', 2400], ['sujud', 2600]];
const rec = (plan, seed) => { const r = R.create(); r.start({ aspect: .75 }); for (const f of film(plan, cam, { seed })) r.push(f); return JSON.parse(r.export()); };
console.log(JSON.stringify({ all: rec([...rak, ...rak, ['sit', 2600], ['salamR', 2600], ['salamL', 2600], ['sit', 1600]], 3), stand: rec([['stand', 9000]], 5), one: rec([['stand', 2600], ['bow', 2400]], 7) }));"""
# видимые кнопки не меньше 44 px, ничего не шире экрана, контраст текста
LOOK = r"""() => { const out = [], top = !document.getElementById('sheet').hidden ? '#sheet-box' : Train.on ? '#les' : '#view', root = document.querySelector(top), name = e => (e.textContent.trim() || e.getAttribute('aria-label') || e.className).slice(0, 24);
  const msg = root.querySelector('.l-msg:not([hidden])'), rgb = s => { const m = s.match(/[\d.]+/g).map(Number); if (s.startsWith('color(')) return [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1]; return [m[0], m[1], m[2], m[3] ?? 1]; };
  const lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; }, mix = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3]));
  if (root.scrollWidth > root.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth) out.push('шире экрана');
  for (const e of root.querySelectorAll('button, summary, select')) { const r = e.getBoundingClientRect(); if (!r.width || msg && !msg.contains(e)) continue; if (r.width < 43.5 || r.height < 43.5) out.push(`мелко ${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}`); if (r.left < -1 || r.right > innerWidth + 1) out.push('за краем ' + name(e)); if (e.scrollWidth > e.clientWidth + 1) out.push('обрезано ' + name(e));
    if (document.documentElement.classList.contains('ku-embedded') && r.left < 62 && r.top < 62 && r.bottom > 12 && root.scrollTop < 1) out.push('под кнопкой платформы ' + name(e)); }
  for (const e of root.querySelectorAll('b, p, small, h1, h2, h3, span, em, li, button, summary')) { if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !e.getClientRects().length || e.closest(':disabled') || msg && !msg.contains(e)) continue;
    const st = getComputedStyle(e), px = parseFloat(st.fontSize); if (px < 13) out.push('мелкий текст ' + name(e)); const layers = []; for (let p = e; p; p = p.parentElement) { const c = rgb(getComputedStyle(p).backgroundColor); if (c[3] > 0) { layers.push(c); if (c[3] === 1) break; } }
    let bg = [255, 255, 255]; for (const c of layers.reverse()) bg = mix(c, bg); const fg = mix(rgb(st.color), bg), a = lum(fg), b = lum(bg), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); if (k < (px >= 24 || px >= 18.6 && +st.fontWeight >= 700 ? 3 : 4.5)) out.push(`контраст ${k.toFixed(1)} ${name(e)}`); }
  return [...new Set(out)].slice(0, 8); }"""
# Камера — нарисованный холст, распознавание — готовые точки; всё остальное настоящее
FAKE = r"""data => { window.camOn = 0; const cv = document.createElement('canvas'); cv.width = 480; cv.height = 640; const g = cv.getContext('2d'); let n = 0; window.camTick = setInterval(() => { g.fillStyle = n++ % 2 ? '#333' : '#343434'; g.fillRect(0, 0, 480, 640); }, 40);
  navigator.mediaDevices.getUserMedia = async o => { window.camAsk = o; if (window.camError) throw new DOMException('x', window.camError); const s = cv.captureStream(25), t = s.getVideoTracks()[0], stop = t.stop.bind(t); camOn++; t.stop = () => { camOn--; stop(); }; return s; };
  let open = false, k = 0; window.film = NamazRecord.read(JSON.stringify(data)).frames; Detector.open = async (m, tell) => { if (window.openError) throw Object.assign(new Error('x'), { code: window.openError }); tell(5e6, 1e7); open = true; return 'CPU'; }; Object.defineProperty(Detector, 'ready', { get: () => open, configurable: true }); Detector.detect = () => ({ pts: film[k++ % film.length].pts, world: [] }); }"""


def films(): return json.loads(subprocess.run(['node', '--input-type=module', '-e', FILM], cwd=ROOT, capture_output=True, text=True, check=True).stdout)


async def t_namaz(b):
    T.sql("insert into private.access_rules values ('namaz', true, true) on conflict do nothing"); film = films(); only = os.environ.get('SCREEN')
    juma = (ROOT / 'apps/namaz/js/data.js').read_text('utf-8')
    for w, h in SIZES:
        if only and str(w) != only: continue
        tag = f'Намаз {w}: '; c = await T.context(b, (w, h)); await c.route('**/apps/namaz/js/book.js', lambda r: r.fulfill(body=BOOK, content_type='text/javascript'))
        asked = []; c.on('request', lambda r: asked.append(r.url)); pg = await T.home(c); f = await T.launch(pg, 'namaz'); ev = f.evaluate; f.set_default_timeout = None; pg.set_default_timeout(7000)
        text = lambda s: f.locator(s).first.inner_text()
        async def shot(n):
            if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + f'/namaz-{w}-{n}.png')
        async def look(n): await pg.wait_for_timeout(60); bad = await ev(LOOK); T.check(not bad, tag + n + ': вёрстка', bad); await shot(n)
        async def back(): return await pg.evaluate("document.getElementById('app-iframe').contentWindow.kuBack()")
        # разделы: каждый открывается нажатием, возвращается «Назад»
        T.check(await f.locator('.tile').count() == 5 and await text('h1') == 'Намаз', tag + 'пять разделов'); await look('главная')
        await f.click('[data-s=start]'); await look('начало пути'); T.check(await text('.row b') == 'Глава <b>1', tag + 'чужая разметка — просто текст'); await f.locator('.row').nth(0).click(); await look('глава'); await f.click('[data-a=chap]'); T.check('2' in await text('h1'), tag + 'следующая глава')
        T.check(await back() and await back() and not await back(), tag + '«Назад»: глава → список → главная → выход')
        # омовение
        await f.click('[data-s=wudu]'); await look('омовение'); big = await f.locator('[data-a=wudu]').last.bounding_box(); T.check(big['height'] >= 90 and big['width'] >= 120, tag + 'омовение: большая кнопка', big)
        for _ in range(8): await f.locator('[data-a=wudu]').last.click()
        T.check('Шаг 9 из 9' in await text('.one'), tag + 'омовение: листается до конца'); await f.locator('[data-a=wudu]').last.click(); T.check('завершено' in await text('.one'), tag + 'омовение: конец'); await look('омовение, конец'); await f.locator('[data-a=wudu]').last.click()
        swipe = "dx => { const t = x => new Touch({ identifier: 1, target: $('view'), clientX: x, clientY: 300 }); $('view').dispatchEvent(new TouchEvent('touchstart', { touches: [t(200)], changedTouches: [t(200)] })); $('view').dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(200 + dx)] })); }"
        await ev(swipe, -120); a = await text('.one'); await ev(swipe, 120); T.check('Шаг 2' in a and 'Шаг 1' in await text('.one'), tag + 'омовение: пальцем'); await f.click('[data-s=wudulist]'); await look('омовение списком'); await f.locator('[data-a=wuduat]').nth(3).click(); T.check('Шаг 4' in await text('.one'), tag + 'из списка — к шагу'); await back()
        # суры
        await f.click('[data-s=suras]'); await look('суры'); await f.locator('.row').nth(2).click(); await look('сура'); T.check(await f.locator('.ayat .t-ar[dir=rtl]').count() == 4 and await f.locator('.ayat .t-ru').count() == 2, tag + 'пустой смысл не показан'); T.check('Amiri Quran' in await ev("getComputedStyle(document.querySelector('.ayat .t-ar')).fontFamily") and await ev("document.fonts.check('20px \"Amiri Quran\"', 'ابجد')"), tag + 'арабский шрифт загружен')
        await f.click('[data-a=show][data-v=ar]'); T.check(await f.locator('.ayat .t-ar').count() == 0, tag + 'арабский выключается'); await f.click('[data-a=show][data-v=ar]'); z = await ev("getComputedStyle(document.querySelector('.ayat')).fontSize"); await f.locator('[data-a=size]').last.click(); T.check(await ev("getComputedStyle(document.querySelector('.ayat')).fontSize") > z, tag + 'размер растёт')
        await f.click('[data-a=hide]'); T.check(await f.locator('.veil').count() == 4 and 'Строка' not in await text('.ayat'), tag + 'заучивание прячет текст'); await look('заучивание'); await f.locator('.veil').first.click(); T.check(await f.locator('.veil').count() == 3 and 'Строка 1' in await text('.ayat'), tag + 'нажатие открывает аят')
        await f.click('[data-a=learn]'); T.check(await ev("localStorage.namaz_learned") == '{"112":1}', tag + 'отметка «выучил» сохранена'); await back(); T.check('Выучено: 1 из 5' in await text('.lead'), tag + 'отметка в списке'); await back()
        # джума без текстов
        await f.click('[data-s=juma]')
        if 'ready: false' in juma: T.check('Тексты ещё не добавлены' in await text('.page'), tag + 'джума честно пишет, что текстов нет')
        else: T.check(await f.locator('.row').count() == 4, tag + 'джума: четыре режима')
        await look('джума'); await back()
        # порядок и тренажёр кнопками
        await f.click('[data-s=prayers]'); await look('намазы'); await f.locator('.row').first.click(); await look('намаз'); await f.click('[data-s=order]'); await look('порядок'); T.check(await f.locator('.step').count() == 15, tag + 'порядок: все шаги'); await f.locator('[data-a=part]').nth(1).click(); T.check(await f.locator('.step').count() == 9, tag + 'порядок: другая часть'); await back()
        T.check(not any('mediapipe' in u for u in asked), tag + 'до тренажёра распознавание не качается'); await f.click('[data-s=prep]'); await f.wait_for_function("$('need').textContent.includes('МБ')"); await look('подготовка'); T.check(not any('.bin' in u for u in asked), tag + 'на подготовке скачан только список'); T.check('для заучивания' in await text('.note'), tag + 'назначение сказано')
        await f.select_option('[data-sura="0"]', '114'); await f.click('[data-v=hand]'); await look('занятие'); T.check(await ev("getComputedStyle($('les')).backgroundColor") == 'rgb(0, 0, 0)' and await text('.l-pose') in ('Стоя', 'СТОЯ'), tag + 'чёрный экран, поза сверху'); px = await ev("parseFloat(document.querySelector('.l-text').style.fontSize)"); T.check(px >= 34, tag + 'текст крупный', px)
        T.check(await ev("Train.state.steps[0].texts.some(t => t.title === 'Сура Пример 114')"), tag + 'выбранная сура в первом ракаате'); fit = []
        for i in range(70):
            r = await ev("(() => { const b = document.querySelector('.l-text'); return [b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1, Train.state.flow?.i, Train.state.phase, parseFloat(b.style.fontSize)]; })()"); fit.append(r)
            if r[2] == 'done': break
            await f.click('.l-ctl [data-a=next]')
        T.check(fit[-1][2] == 'done' and all(x[0] for x in fit), tag + 'весь намаз кнопками, текст всегда помещается', [x for x in fit if not x[0]][:3]); T.check(min(x[3] for x in fit) >= 30, tag + 'мельче 30 px не бывает', min(x[3] for x in fit)); await look('пройден'); await f.click('[data-a=over]')
        for _ in range(3): await f.click('.l-ctl [data-a=next]')
        await f.click('[data-a=prev]'); await f.click('[data-a=pause]'); T.check((await ev('Train.state.flow.paused')) and 'Продолжить' in await text('.l-ctl [data-a=pause]'), tag + 'пауза'); await f.click('[data-a=rakaat]'); T.check(await ev('Train.state.flow.i + Train.state.flow.j') == 0, tag + 'ракаат сначала'); await f.click('.l-ctl [data-a=pause]')
        await f.click('[data-a=opts]'); await look('настройки занятия'); await f.click('#sheet [data-v=ar]'); T.check(await f.locator('.l-text .t-ar').count() > 0, tag + 'арабский включается на ходу'); await back(); await shot('два языка'); await ev('ACT.opts()'); await f.click('#sheet [data-v=ar]'); await back(); T.check(await ev('Train.on'), tag + '«Назад» закрыл только окно')
        await ev("Train.start({ prayer: 'one', k: 0 }, 'hand'); for (let i = 0; i < 12; i++) ACT.next()"); await back(); await f.wait_for_selector('.ku-dialog'); await pg.evaluate("document.getElementById('app-iframe').contentWindow.KuArcade.back()"); await pg.wait_for_timeout(50); T.check(await ev('Train.on && !Train.state.flow.paused'), tag + 'остался — занятие идёт дальше'); await back(); await f.click('.ku-dialog .primary'); await f.wait_for_function('!Train.on'); T.check(await f.locator('#les').is_hidden(), tag + 'вышел из занятия')
        # запись точек: весь намаз по позам
        await ev("s => Train.start({ prayer: 'one', k: 0 }, 'play', s, 0)", json.dumps(film['all'])); T.check(await ev('Train.state.phase') == 'done', tag + 'по записи точек намаз пройден целиком', await ev('(s => [s.phase, s.way, s.flow?.i, s.flow?.wait, s.last?.pose, s.last?.raw, s.last?.view, s.last?.body, Store.dev])(Train.state)')); await ev('Train.stop()')
        await ev("s => { Store.dev.debug = true; Train.start({ prayer: 'one', k: 0 }, 'play', s, 1); }", json.dumps(film['one'])); await f.wait_for_function("document.querySelector('.l-debug').textContent.includes('stand')"); T.check('корпус' in await text('.l-debug') and await ev("document.querySelector('.l-side .l-eye').offsetWidth > 40"), tag + 'отладка и окно со скелетом'); await shot('отладка'); await f.wait_for_function("Train.state.flow.i === 1"); T.check('Поклон'.lower() == (await text('.l-pose')).lower(), tag + 'поклон распознан — шаг сменился')
        await ev("Train.stop(); Store.dev.debug = false"); await ev("Train.start({ prayer: 'one', k: 0 }, 'play', '{}')"); T.check('не читается' in await text('.l-msg'), tag + 'чужой файл — понятный отказ'); await ev('Train.stop()')
        # камера: отказы
        await ev(FAKE, film['stand'])
        for err, word in (('NotAllowedError', 'запрещена'), ('NotFoundError', 'не найдена'), ('NotReadableError', 'занята')):
            await ev("e => { window.camError = e; Train.start({ prayer: 'one', k: 0 }, 'cam'); }", err); await f.wait_for_function("Train.state.phase === 'fail'"); T.check(word in await text('.l-msg h2'), tag + 'камера: ' + err)
        await look('камера занята'); await ev("window.camError = ''; window.openError = 'NET'"); await f.click('[data-a=retry]'); await f.wait_for_function("document.querySelector('.l-msg h2').textContent === 'Не скачалось'"); T.check(await ev('camOn') == 0, tag + 'при отказе камера выключена')
        await ev("window.openError = ''; Store.set.trial = false"); await f.click('[data-a=retry]'); await f.wait_for_function("document.querySelector('.m-num')?.textContent === '3'"); await look('мерка'); T.check(await ev("camAsk.audio === false && camOn === 1"), tag + 'микрофон не просим'); await f.wait_for_function("Train.state.phase === 'run'", timeout=12000)
        T.check(await ev("!!Store.dev.calib.front?.stand && !Store.dev.calib.side") and await ev("!!localStorage.kuapp_device_namaz && !localStorage.namaz_set.includes('calib')"), tag + 'мерка сохранена для вида спереди и только на устройстве'); await ev("ACT.next(); ACT.next()"); await pg.wait_for_timeout(900); await shot('с камерой')
        hide = "v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: v ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }"
        j = await ev('Train.state.flow.i + Train.state.flow.j'); await ev(hide, True); T.check(await ev('camOn') == 0 and await ev('Train.state.flow.paused'), tag + 'вкладка скрыта — камера выключена, пауза'); await ev(hide, False); await f.wait_for_function('camOn === 1'); T.check(await ev('Train.state.flow.i + Train.state.flow.j') == j, tag + 'вернулся на то же место')
        await ev('ACT.pause(); film.splice(0, film.length, { t: 0, pts: [] })'); await f.wait_for_function("document.querySelector('.l-state').classList.contains('warn')"); T.check('не видно' in await text('.l-state'), tag + 'ушёл из кадра — ждём', await text('.l-state')); i = await ev('Train.state.flow.i'); await pg.wait_for_timeout(700); T.check(await ev('Train.state.flow.i') == i, tag + 'без человека шаги не идут')
        await ev("ACT.next(); while (Train.state.flow.want !== 'sujud') ACT.next()"); await f.wait_for_function("/саджде/.test(document.querySelector('.l-state').textContent)"); await look('не видно в саджде'); big = await f.locator('.l-ctl .main').bounding_box(); T.check(big['width'] > 115 and big['height'] >= 64, tag + 'крупная кнопка «Вперёд»', big)
        await pg.evaluate('closeApp()'); await pg.wait_for_timeout(700)
        # темы
        f = await T.launch(pg, 'namaz'); ev = f.evaluate
        for th in ('light', 'dark', 'warm', 'neon'):
            await ev('t => KuTheme.set(t)', th)
            for s, a in (('home', {}), ('chapter', {'i': 0}), ('wudu', {'i': 1}), ('order', {'prayer': 'one'}), ('prep', {'prayer': 'one'}), ('sura', {'n': 112})):
                await ev("([s, a]) => { Nav.stack = [{ s: 'home' }]; if (s !== 'home') Nav.go(s, a); }", [s, a]); await pg.wait_for_timeout(60); bad = await ev(LOOK); T.check(not bad, tag + f'{th}, {s}', bad)
                if s in ('home', 'prep'): await shot(f'{th}-{s}')
            await ev("Train.start({ prayer: 'one', k: 0 }, 'hand')"); T.check(await ev("getComputedStyle($('les')).backgroundColor") == 'rgb(0, 0, 0)' and not await ev(LOOK), tag + th + ': занятие чёрное', await ev(LOOK)); await ev('Train.stop()')
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); T.check(not [u for u in asked if not u.startswith((T.URL, 'blob:', 'data:'))], tag + 'запросов наружу нет'); await c.close()


async def t_namazreal(b):
    """Настоящие библиотека и модель: скачать с проверкой, завести, посчитать кадр; потом без сети; испорченный файл; настоящее содержание."""
    T.sql("insert into private.access_rules values ('namaz', true, true) on conflict do nothing"); tag = 'Намаз, модель: '
    c = await T.context(b, (390, 844), sw='allow'); asked = []; c.on('request', lambda r: asked.append(r.url)); pg = await T.home(c); f = await T.launch(pg, 'namaz'); ev = f.evaluate; await ev('navigator.serviceWorker.ready.then(() => 1)')
    T.check(await ev("featurePolicy => document.featurePolicy ? document.featurePolicy.allowsFeature('camera') && document.featurePolicy.allowsFeature('screen-wake-lock') : true"), tag + 'фрейму платформы разрешены камера и «экран не гаснет»')
    run = """async () => { const t0 = performance.now(); let top = 0; const chip = await Detector.open('lite', (n, all) => { top = n / all; }); const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480; cv.getContext('2d').fillRect(0, 0, 640, 480); const ms = []; for (let i = 0; i < 12; i++) { const t = performance.now(), r = Detector.detect(cv, t); ms.push(performance.now() - t); if (!r || r.pts.length) return { bad: r }; } ms.sort((a, b) => a - b); return { chip, top, open: Math.round(t0 && performance.now() - t0), ms: Math.round(ms[6]) }; }"""
    r = await ev(run); print('   ', r); T.check(r.get('top') == 1 and r.get('ms'), tag + 'модель заведена, на пустом кадре человека нет', r)
    keys = await ev("caches.keys().then(l => Promise.all(l.map(async k => [k, (await (await caches.open(k)).keys()).filter(q => q.url.includes('mediapipe')).length])))"); T.check(dict(keys).get('ku-pose-1') == 5 and not any(n for k, n in keys if k.startswith('app-')), tag + 'файлы в своём кэше, не в кэше версии', keys)
    blocked = await ev("fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }).then(() => 'ушло', () => 'закрыто')"); T.check(blocked == 'закрыто' and not any('googleapis' in u for u in asked), tag + 'статистика библиотеки наружу не уходит')
    await ev('PoseFiles.left("lite")'); T.check(await ev("PoseFiles.left('lite')") == 0 and await ev("PoseFiles.left('full')") > 9e6, tag + 'сколько осталось скачать')
    for _ in range(120):      # платформа сохраняет приложения в фоне, по очереди
        if await pg.evaluate("(async () => { const k = (await caches.keys()).find(x => x.startsWith('app-')); return k ? (await (await caches.open(k)).keys()).filter(q => q.url.includes('/apps/namaz/')).length : 0; })()") >= 13: break
        await pg.wait_for_timeout(500)
    await c.set_offline(True); await pg.evaluate('closeApp()'); await pg.wait_for_timeout(500); f = await T.launch(pg, 'namaz'); ev = f.evaluate; T.check(await f.locator('.tile').count() == 5, tag + 'без сети приложение открывается'); r = await ev(run); T.check(r.get('ms'), tag + 'без сети модель работает', r)
    r = await ev("PoseFiles.get('full').then(() => 'ok', e => e.code)"); T.check(r == 'NET', tag + 'без сети вторая модель — понятный отказ', r); await c.set_offline(False); T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
    c = await T.context(b, (390, 844)); await c.route('**/mediapipe/loader-*', lambda r: r.fulfill(body=b'x' * 83504)); pg = await T.home(c); f = await T.launch(pg, 'namaz'); r = await f.evaluate("PoseFiles.get('lite').then(() => 'ok', e => e.code)"); T.check(r == 'BAD' and await f.evaluate("caches.open('ku-pose-1').then(c => c.keys()).then(l => !l.some(q => q.url.includes('loader')))"), tag + 'испорченный файл не запускается и не остаётся', r)
    # настоящее содержание: каждый экран рисуется, тексты шагов находятся
    r = await f.evaluate("""() => { const bad = []; for (const [s, l] of [['start', [{}]], ['chapter', BOOK.start.map((_, i) => ({ i }))], ['wudu', BOOK.wudu.steps.map((_, i) => ({ i }))], ['wudulist', [{}]], ['more', BOOK.wudu.more.map((_, i) => ({ i }))], ['prayers', [{}]], ['prayer', BOOK.prayers.map(p => ({ prayer: p.id }))], ['order', BOOK.prayers.flatMap(p => p.parts.map((_, k) => ({ prayer: p.id, k })))], ['prep', BOOK.prayers.map(p => ({ prayer: p.id }))], ['suras', [{}]], ['sura', BOOK.suras.map(x => ({ n: x.n }))]])
      for (const a of l) { try { Nav.stack = [{ s: 'home' }]; Nav.go(s, a); if (/undefined|NaN|\\[object/.test($('view').textContent) || $('view').scrollWidth > $('view').clientWidth) bad.push([s, a]); } catch (e) { bad.push([s, a, e.message]); } }
      for (const [id, p] of Object.entries(BOOK.parts)) for (const s of p.steps) for (const t of s.texts || []) if (!Texts.open(t, s.rak)?.units.length) bad.push([id, s.title, t]); return bad.slice(0, 8); }""")
    T.check(not r, 'Намаз, содержание: все экраны рисуются, все тексты шагов найдены', r)
    r = await f.evaluate("""() => { const see = (s, a) => { Nav.stack = [{ s: 'home' }]; Nav.go(s, a); return $('view').textContent; }, all = l => l.every(Boolean), has = BOOK.suras.find(s => s.ayat.some(a => a.fn)), T = BOOK.texts, out = {};
      out.more = all(BOOK.wudu.more.map(m => see('wudulist', {}).includes(m.title))); out.shahada = see('chapter', { i: BOOK.start.findIndex(c => c.blocks.some(b => b.textId === 'shahada')) }).includes(T.shahada.tr.split('\\n')[0]);
      out.fn = !has || see('sura', { n: has.n }).includes(has.ayat.find(a => a.fn).fn); out.warn = see('sura', { n: 1 }).includes(BOOK.warn); out.src = all(BOOK.prayersSrc.map(id => see('prayers', {}).includes(BOOK.sources.find(s => s.id === id).license) && see('prayer', { prayer: 'fajr' }).includes(BOOK.sources.find(s => s.id === id).name)));
      const o = see('order', { prayer: 'witr', k: 0 }); out.count = /· 3 раза/.test(o); out.how = o.includes(BOOK.how.bow.text); out.noru = o.includes(T.qunut.note);
      Train.start({ prayer: 'witr' }, 'hand'); let three = 0, tight = 0, wide = 0, n = 0; while (Train.state.phase === 'run' && n++ < 400) { const b = document.querySelector('.l-text'); three += /· 3 раза/.test(document.querySelector('.l-h').textContent); tight += b.classList.contains('tight'); wide += b.scrollWidth > b.clientWidth + 1; ACT.next(); } out.trainer = three >= 9 && !tight && !wide && n > 30 && n < 400; out.nums = [three, tight, wide, n]; Train.stop(); return out; }""")
    T.check(all(r.values()), 'Намаз, содержание: омовение, шахада, примечания, источники и повторы видны', r); await c.close()
