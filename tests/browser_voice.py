"""Озвучка в «Моём дневнике» и «Студии языка». voice — быстрые проверки: расчёт речи подменён коротким звуком, всё остальное настоящее.
   voicereal — настоящий голос целиком: скачивание, расчёт, звук. SCREEN=390 — один экран, SHOTS=папка — снимки."""
import __main__ as T, gzip, json, os

FAKE = """self.onmessage = ({ data: d }) => { if (d.t === 'drop') return; if (d.t === 'load') return postMessage({ id: d.id, chip: false });
  const n = 8000 * (self.len || .5) | 0, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (a, s) => [...s].forEach((c, i) => v.setUint8(a + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  if (/ломается/.test(d.text.normalize('NFC'))) return postMessage({ id: d.id, error: 'сбой расчёта' }); setTimeout(() => postMessage({ id: d.id, wav: b, sec: n / 8000, ms: 1 }, [b]), 20); };"""
# что просили произнести; голос устройства молчит, но отмечается
SPY = """window.__asks = []; window.__dev = []; const pm = Worker.prototype.postMessage; Worker.prototype.postMessage = function (d, ...a) { if (d?.t) __asks.push(d); return pm.call(this, d, ...a); };
  if (window.speechSynthesis) { speechSynthesis.speak = u => { __dev.push(u.text); setTimeout(() => u.onend?.(), 120); }; speechSynthesis.cancel = () => {}; }"""
FIT = """s => { const out = []; for (const e of document.querySelectorAll(s + ' button')) { if (!e.checkVisibility()) continue; const r = e.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth + 1 || r.width < 39.5 || r.height < 43.5 || e.scrollWidth > e.clientWidth + 1) out.push([e.textContent.trim().slice(0, 20) || e.title, r.left | 0, r.top | 0, r.width | 0, r.height | 0].join(' ')); } return out; }"""
BODY = '## События\\nПроснулся в 7:30. Заплатил 1 250 сомов за хлеб.\\n\\n- [ ] Позвонить в 2027 году\\n- Встретил [[Тимур|Тимура]]\\n\\nВечером читали сказку.'


async def fake(c, slow=0):
    part = gzip.compress(b'x' * 50, mtime=0); man = {'id': 'test', 'bytes': len(part) * 2, 'files': {'wasm': {'size': 50, 'parts': [['a.bin', len(part)]]}, 'vec': {'size': 50, 'parts': [['b.bin', len(part)]]}}}; c.fails = 0; c.got = []
    async def files(r):
        n = r.request.url.rsplit('/', 1)[1]; c.got.append(n)
        if n == 'manifest.json': return await r.fulfill(json=man)
        if n == 'LICENSE.txt': return await r.continue_()
        if n == 'b.bin' and c.fails: c.fails -= 1; return await r.abort()
        await r.fulfill(body=part, content_type='application/octet-stream')
    await c.route('**/shared/voice/*', files); await c.route('**/ku-voice-worker.js', lambda r: r.fulfill(body=FAKE, content_type='text/javascript')); await c.add_init_script(SPY)


async def t_voice(b):
    check = T.check; only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS')
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Голос {w}×{h}: '; c = await T.context(b, (w, h)); await fake(c); pg = await T.home(c); await T.register(pg, 'Автор'); pg.set_default_timeout(8000); duo = w >= 800
        async def shot(n):
            if shots: await pg.wait_for_timeout(300); await pg.screenshot(path=f'{shots}/voice-{n}-{w}.png')
        f = await T.launch(pg, 'diary'); ev = f.evaluate; wait = f.wait_for_function; await f.wait_for_selector('nav [data-sec]')
        await ev("""async body => { const P = (section, title, o = {}) => ({ section, title, day: null, note: '', names: [], body: '', links: [], ...o }); await Store.save(() => [P('people', 'Тимур', { note: 'Тренер' }), P('day', 'Хороший день', { day: shift(0), body }), P('notes', 'Долгая заметка', { body: 'Предложение про лес. '.repeat(40) }), P('notes', 'Пустая'), P('notes', 'С ошибкой', { body: 'Первое хорошее. Тут ломается. Третье хорошее.' })], 'тест'); await Store.pull(); }""", BODY.replace('\\n', '\n'))
        open_ = lambda t: ev("t => { go(Store.all().find(p => p.title === t).id); }", t); hear = f.locator('[data-act=hear]:visible').first; asks = lambda: ev("__asks.filter(a => a.t === 'say').map(a => a.text.normalize('NFC'))"); bar = f.locator('#kv-bar')
        # первый раз: предлагаем голос, ничего не качаем без спроса
        await open_('Пустая'); check(await f.locator('[data-act=hear]:visible').count() == 0, tag + 'на пустой странице читать нечего'); await open_('Хороший день'); check(await hear.inner_text() == 'Слушать' and not c.got, tag + 'кнопка есть, лишнего не скачано', c.got)
        await shot('page'); await hear.click(); await f.wait_for_selector('#kv-sheet'); t = await f.inner_text('#kv-sheet'); check('131 МБ' in t and 'остаётся на вашем устройстве' in t and not c.got, tag + 'объяснили и спросили', t); await shot('offer')
        check(not (x := await ev(FIT, '#kv-sheet')), tag + 'окно помещается', x); check(await ev('kuBack()') and not await f.locator('#kv-sheet').count() and not await bar.count(), tag + '«Назад» закрывает окно, чтения нет')
        # голосом устройства
        await hear.click(); await f.click('[data-a=dev]'); await bar.wait_for(); await wait('__dev.length >= 3'); d = await ev('__dev'); check(d[1].startswith('Хороший день') and 'События' in d[2] and not c.got, tag + 'пока читает устройство', d); await f.click('[data-kv=close]'); check(not await bar.count() and await hear.inner_text() == 'Слушать', tag + 'закончить')
        # скачать: связь рвётся, продолжаем с того же места
        await ev('Acts.menu()'); await f.click('[data-act=voice]'); c.fails = 3; await f.click('[data-a=get]'); await f.wait_for_selector('.kv-bad', timeout=12000); check('продолжится' in await f.inner_text('.kv-bad') and not await ev('KuVoice.good()'), tag + 'обрыв связи — понятное сообщение')
        c.got.clear(); await f.click('[data-a=get]'); await f.wait_for_selector('.kv-list'); check(c.got == ['manifest.json', 'b.bin'] and await ev('KuVoice.good()'), tag + 'докачали только недостающее', c.got); await shot('voices'); check(not (x := await ev(FIT, '#kv-sheet')), tag + 'список голосов помещается', x)
        await f.click('[data-a=v5]'); await wait("__asks.some(a => a.t === 'say' && a.voice === 5)"); check(await f.get_attribute('[data-a=v5]', 'aria-pressed') == 'true', tag + 'голос выбран и звучит пример'); await f.click('#kv-sheet summary'); await f.click('[data-a=lic]'); await wait("/Use Restrictions/.test(document.querySelector('#kv-sheet pre').textContent)"); check(True, tag + 'условия использования открываются'); await f.click('#kv-sheet .kv-x')
        # хорошим голосом: порядок, слова вместо цифр, подсветка
        await ev('__asks.length = 0'); await hear.click(); await bar.wait_for(); check(await hear.inner_text() == 'Закончить', tag + 'кнопка на странице меняется'); await wait("document.querySelector('.kv-now')"); await shot('read'); check(not (x := await ev(FIT, '#kv-bar')), tag + 'полоса помещается', x)
        r = await ev("(() => { const b = document.querySelector('#kv-bar').getBoundingClientRect(), n = [...document.querySelectorAll('nav,#dock,#fab')].filter(e => e.checkVisibility({ visibilityProperty: true })).map(e => e.getBoundingClientRect()); return n.filter(x => x.left < b.right && x.right > b.left && x.top < b.bottom - 1 && x.bottom > b.top + 1).length; })()"); check(r == 0, tag + 'полоса не закрывает другие кнопки', r)
        await bar.wait_for(state='detached', timeout=15000); a = await asks(); check(len(a) == 8 and a[1] == 'Хороший день.' and a[3] == 'Проснулся в семь тридцать.' and a[4] == 'Заплатил тысяча двести пятьдесят сомов за хлеб.' and a[5] == 'Позвонить в две тысячи двадцать седьмом году.' and a[6] == 'Встретил Тимура.' and a[7] == 'Вечером читали сказку.', tag + 'страница прочитана по порядку', a)
        check(await ev("__asks.every(a => a.t !== 'say' || a.voice === 5)") and await ev('__dev.length') == len(d) and not await f.locator('.kv-now').count(), tag + 'выбранным голосом, подсветка снята'); n = len(a); await hear.click(); await wait('KuVoice.state.i > 1'); check(len(await asks()) == n, tag + 'второй раз не считаем заново'); await f.click('[data-kv=close]')
        # управление
        await open_('Долгая заметка'); await hear.click(); await wait('KuVoice.state.i >= 1'); await f.click('[data-kv=play]'); i = await ev('KuVoice.state.i'); await pg.wait_for_timeout(900); check(await ev('KuVoice.state.i') == i and await f.get_attribute('[data-kv=play]', 'aria-label') == 'Читать дальше', tag + 'пауза держит место')
        await f.click('[data-kv=next]'); await f.click('[data-kv=next]'); await f.click('[data-kv=prev]'); check(await ev('KuVoice.state.i') == i + 1, tag + 'вперёд и назад'); await f.click('[data-kv=play]'); await wait('i => KuVoice.state.i > i + 1', arg=i); await f.click('[data-kv=rate]'); check(await f.inner_text('[data-kv=rate]') == '1,2×', tag + 'скорость')
        check(len(await asks()) < n + 30, tag + 'готовим несколько фраз вперёд, а не всю страницу', len(await asks()))
        # ушли, открыли окно, закрыли кодом
        await ev("Acts.add({ any: 1, day: today() })"); await pg.wait_for_timeout(100); check(not await ev('KuVoice.state.on'), tag + 'открыли окно записи — пауза'); await ev('shut()'); await open_('Хороший день'); await wait('KuVoice.reading === null'); check(not await bar.count(), tag + 'ушли со страницы — чтение кончилось')
        await hear.click(); await bar.wait_for(); await ev("document.documentElement.setAttribute('data-locked', '')"); await wait('KuVoice.reading === null'); await ev("document.documentElement.removeAttribute('data-locked')"); check(True, tag + 'закрыли кодом — молчим')
        # расчёт сломался — дочитывает устройство
        await ev('__dev.length = 0'); await open_('С ошибкой'); await hear.click(); await bar.wait_for(state='detached', timeout=15000); check(any('ломается' in x for x in await ev('__dev')) and any('Третье' in x for x in await ev('__dev')), tag + 'сбой голоса — дочитало устройство', await ev('__dev'))
        check(not pg.errs, tag + 'дневник без ошибок', pg.errs[:3]); await ev('sessionStorage.clear()'); await pg.evaluate('goHome()') if await pg.evaluate("typeof goHome === 'function'") else None; await pg.goto(T.URL); await T.ready(pg)
        # «Студия»: тот же голос, выбор общий
        f = await T.launch(pg, 'dictionary'); ev = f.evaluate; await f.wait_for_selector('[data-lang]'); S = lambda s: ev('s => __ev(s)', s); await f.click('[data-lang=en]'); await f.click('[data-goal=travel]'); await f.click('[data-min="5"]')
        await S("(async () => { await loadCourse(); S = Object.assign(Study.fresh(), { on: true, start: today() }); save(); plan = null; go('today'); })()"); await ev('__asks.length = 0'); check(await S('KuVoice.good("en") && !Voice.missing()'), tag + 'в «Студии» голос уже есть')
        await S("Voice.say('I have 2 cats')"); await S("Voice.say('apple', true)"); a = await ev("__asks.filter(a => a.t === 'say').map(a => [a.text, a.lang, a.speed, a.voice])"); check(a == [['I have two cats.', 'en', 1, 5], ['apple.', 'en', .7, 5]], tag + 'английская фраза и медленное чтение', a)
        await S("(() => { const k = [...B.words.keys()].slice(0, 3), o = k.map(x => Study.wordOf(B, x).ru), node = B.words.get(k[0]).node; __asks.length = 0; Play.resume({ list: [{ t: 'hear', node, word: k[0], o }, { t: 'choose', node, word: k[1], dir: 'en', o }] }); })()"); await wait_len(f, 2); a = await ev("__asks.filter(a => a.t === 'say').map(a => a.text)"); check(len(a) == 2 and a[0] != a[1], tag + 'слово звучит, следующее готовится заранее', a); await S('Play.close()')
        await S("go('more')"); await f.locator('#b-who').scroll_into_view_if_needed(); check('Мужской 1' in await f.inner_text('#b-who'), tag + 'строка «Голос» в настройках'); await shot('studio'); await f.click('#b-who'); await f.wait_for_selector('.kv-list'); await f.click('[data-a=use]'); await f.click('#kv-sheet .kv-x'); await f.wait_for_function("/читает устройство/.test(document.querySelector('#b-who')?.textContent)"); check(not await S('KuVoice.good("en")'), tag + 'можно вернуться к голосу устройства')
        await f.click('#b-who'); await f.click('[data-a=del]'); await f.locator('.ku-dialog button', has_text='Удалить').click(); await f.wait_for_selector('[data-a=get]'); check(await ev("caches.keys().then(l => !l.some(x => x.startsWith('ku-voice')))"), tag + 'голос удаляется с устройства'); check(not pg.errs, tag + 'студия без ошибок', pg.errs[:3]); await c.close()


async def wait_len(f, n): await f.wait_for_function("n => __asks.filter(a => a.t === 'say').length >= n", arg=n)


async def t_voicereal(b):
    c = await T.context(b, (1280, 800), sw='allow'); pg = await T.home(c); await T.register(pg, 'Автор'); await pg.evaluate('navigator.serviceWorker.ready.then(() => 1)'); await pg.goto(T.URL); await T.ready(pg); pg.set_default_timeout(60000); f = await T.launch(pg, 'diary'); await f.wait_for_selector('nav [data-sec]'); ev = f.evaluate
    await ev('Acts.voice()'); await f.click('[data-a=get]'); await f.wait_for_selector('.kv-list'); T.check(await ev('KuVoice.good()'), 'Настоящий голос: скачан весь'); await f.click('#kv-sheet .kv-x')
    for text, lang, lo, hi in (('Сегодня мы ездили к озеру.', 'ru', 1, 4), ('Nice to meet you.', 'en', .6, 3), ('안녕하세요', 'ko', .5, 2.5)):
        r = await ev("""async ([t, lang]) => { let d = 0; const p = Audio.prototype, was = p.play; p.play = function () { this.addEventListener('loadedmetadata', () => { d = this.duration; }, { once: true }); return was.call(this); }; try { const ok = await KuVoice.say(t, { lang }); return { ok, d }; } finally { p.play = was; } }""", [text, lang]); T.check(r['ok'] and lo < r['d'] < hi, f'Настоящий голос: «{text}» произнесено', r)
    T.check(not pg.errs and not await ev('KuVoice.state.broken'), 'Настоящий голос: без ошибок', pg.errs[:3])
    await c.set_offline(True); await pg.goto(T.URL); await T.ready(pg); f = await T.launch(pg, 'diary'); await f.wait_for_function("typeof KuVoice === 'object'"); T.check(await f.evaluate("KuVoice.say('Связи нет, а голос есть.').catch(e => String(e))") is True, 'Настоящий голос: работает без сети', await f.evaluate('KuVoice.state')); await c.close()
