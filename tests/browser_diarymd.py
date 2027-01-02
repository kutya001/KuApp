"""Группа diarymd для browser_test.py: дневник 9.11 — Markdown целиком, теги и панель редактора «Граф, содержание, сведения». Имена выдуманы. SCREEN=390 — один экран."""
import __main__ as T, os

BODY = """---
tags: [походы, лето/2026]
место: Турбаза
---

# Сборы #важно

Зовёт [[Тимур|Тимура]], будет ==холодно== и _ветрено_, см. https://example.com/a_b_c и `npm run все`.[^1]

> [!warning] Не забыть **спички**
> - [ ] спички
> - [x] фонарь
>
> ```sh
> echo "в блоке"  # примечание
> ```

> [!tip]- Свёрнутый совет
> спрятано внутри

- [ ] Палатка
- Пункт с абзацем

  и кодом внутри:

  ```
  - [ ] это не дело
  ```
  - вложенный

Код
---

```js
// Длинная строка: должна ездить вбок, а не раздвигать страницу — const очень = "длинное значение, которое не влезает";
const a = 1;
<img src=x onerror="window.pwned=1">
```

> Обычная цитата
> в две строки
>
> > и вложенная

| Кто | Сколько |
| --- | ---: |
| [[Тимур]] | `1|2` |

![Закат](https://example.com/sun.png) <script>window.pwned=1</script>

[^1]: Пояснение *к сноске*
"""
SEED = """async body => { const P = (section, title, o = {}) => ({ section, title, day: null, note: '', names: [], body: '', links: [], ...o });
  await Store.save(() => [P('people', 'Тимур', { note: 'Тренер', body: 'Любит [[Турбаза|турбазу]] #спорт' }), P('places', 'Турбаза'), P('notes', 'Сборы', { body }), P('notes', 'Бюджет', { body: '#дом/деньги\\n\\nСчитали с [[Тимур]]' }), P('notes', 'Ремонт', { body: 'Клеили обои #дом' }), P('notes', 'Тайна', { body: '#секрет [[Сборы]]', hidden: true }), P('day', 'Выезд', { day: today(), body: '## События\\n- Читал [[Сборы]] #лето\\n\\n## Планы\\n- [ ] Купить верёвку' })], 'тест'); }"""


async def t_diarymd(b):
    check = T.check; only = os.environ.get('SCREEN'); shots = os.environ.get('SHOTS')
    for (w, h) in ((390, 844), (360, 640), (844, 390), (1280, 800)):
        if only and str(w) != only: continue
        tag = f'Markdown {w}×{h}: '; c = await T.context(b, (w, h)); pg = await T.home(c); duo = w >= 800; roomy = w >= 1000; await T.register(pg, 'Автор'); pg.set_default_timeout(8000); f = await T.launch(pg, 'diary'); ev = f.evaluate; await T.d_days(f); await ev(SEED, BODY); K = pg.keyboard; wait = f.wait_for_function
        doc = lambda: ev('sheetEl.ed.view.state.doc.toString()'); calls = []; pg.on('request', lambda r: 'example.com' in r.url and calls.append(r.url))

        async def shot(n):
            if shots: await pg.wait_for_timeout(250); await pg.screenshot(path=f'{shots}/md-{n}-{w}.png')

        async def fit(n, root='document.body'):
            r = await ev("""root => { const R = eval(root), bad = []; if (document.documentElement.scrollWidth > innerWidth) bad.push('страница шире экрана');
              for (const e of R.querySelectorAll('button,input,.code,.call,.tbl,.yaml')) { if (!e.checkVisibility() || e.closest('.ed-tools,.chips.flt,.tagf-l,.tagf-h,.cm-line')) continue; const r = e.getBoundingClientRect(); if (!r.width) continue; if (r.left < -1 || r.right > innerWidth + 1) bad.push('вылезло: ' + e.outerHTML.slice(0, 90)); if (innerWidth < 1000 && e.matches('button') && !e.closest('.md p,.md li,.md h1,.md dd,.md .fn') && r.height < 43.5) bad.push('мелко: ' + r.height + e.outerHTML.slice(0, 90)); } return bad.slice(0, 5); }""", root)
            check(r == [], tag + n + ': всё на месте', r)

        async def edit(t):
            await ev("t => { go(Store.named(t).id); Acts.edit({ page: cur }); }", t); await f.wait_for_selector('.ed .cm-content'); await wait('() => sheetEl?.ed?.view')

        async def panel(t):
            if not await f.is_visible('.ed-side'): await f.click('[data-ed=side]')
            await f.click(f'.ed-side [data-side={t}]')

        # страница
        await ev("go(Store.named('Сборы').id)"); md = '#read .md'; await f.wait_for_selector(md + ' .code'); n = lambda s: f.locator(f'{md} {s}').count()
        check(await n('.code') == 3 and await n('.call') == 2 and await n('blockquote blockquote') == 1 and await n('.sub .code') == 1 and await n('mark') == 1 and await n('em') == 2 and await n('.yaml') == 1 and await n('.foots li') == 1 and await n('h2') == 1, tag + 'код, выносные блоки, цитаты, сноска, свойства', await f.inner_html(md))
        check(await n('[data-act=tick]') == 3 and 'это не дело' in await f.inner_text(md + ' .sub pre'), tag + 'в коде галочек нет'); check(await ev("window.pwned === undefined && !document.querySelector('.md img, .md script')") and not calls, tag + 'чужое не выполняется и само не грузится', calls); await fit('страница', "$('#read')"); await shot('page')
        r = await ev("""() => { const p = [...document.querySelectorAll('#read .md pre')].at(-1); p.scrollLeft = 200; return [p.scrollWidth > p.clientWidth || innerWidth > 1000, p.scrollLeft > 0 || innerWidth > 1000, p.closest('.code').getBoundingClientRect().right <= innerWidth]; }"""); check(all(r), tag + 'длинный код ездит вбок', r)
        await c.grant_permissions(['clipboard-read', 'clipboard-write']); await ev("window.copied = ''; navigator.clipboard.writeText = async t => { window.copied = t; }"); await f.locator(md + ' [data-act=copyCode]').nth(1).click(); check(await ev('copied') == '- [ ] это не дело' and 'скопирован' in await f.inner_text('#toast'), tag + 'код копируется как есть', await ev('copied'))
        d = f.locator(md + ' details.call'); check(not await f.is_visible(md + ' details .call-b'), tag + 'свёрнутый блок закрыт'); await d.locator('summary').click(); check(await f.is_visible(md + ' details .call-b'), tag + 'и раскрывается'); await f.locator(md + ' .fn button').click(); check(await ev("document.activeElement.dataset.foot") == '1', tag + 'сноска ведёт к тексту')
        if shots: await f.locator(md + ' .call').first.scroll_into_view_if_needed(); await shot('page2'); await f.locator(md + ' .code').last.scroll_into_view_if_needed(); await shot('page3'); await f.locator(md + ' .foots').scroll_into_view_if_needed(); await shot('page4')
        await f.locator(md + ' .c-warn [data-act=tick]').first.click(); await wait("Store.named('Сборы').body.includes('> - [x] спички')"); check(await ev("Store.named('Сборы').body.includes('- [ ] Палатка')"), tag + 'галочка в выносном блоке отмечает свою строку')

        # теги: из текста в список и обратно
        await f.locator(md + ' .htag', has_text='#важно').click(); await f.wait_for_selector('.tagh'); check('Сборы' in await f.inner_text('#list .lns') and await f.locator('#list .lnb').count() == 1, tag + 'нажали на тег — его страницы')
        check(await ev('kuBack()'), tag + '«Назад» с тега'); check(await ev("document.body.dataset.view") == 'read' if not duo else await f.locator('.trow').count() > 0, tag + '«Назад»: на телефоне к странице, на просторном к дереву')
        await ev("(sec = 'notes', Tags.open(''), tab.notes = 'tags', view('list'))"); r = await f.locator('.trow').evaluate_all("l => l.map(e => e.innerText.replace(/\\s+/g, ' ').trim())"); check(r == ['важно 1', 'дом 2', 'деньги 1', 'лето 2', '2026 1', 'походы 1', 'спорт 1'], tag + 'дерево тегов с числами, личное молчит', r); await fit('дерево тегов', "$('#list')"); await shot('tags')
        await f.locator('.trow', has_text='дом').click(); check(await f.locator('#list .lnb').count() == 2, tag + 'раздел вместе с подтегами'); await f.locator('.chips [data-act=tagGo]', has_text='деньги').click(); check(await f.locator('#list .lnb').count() == 1, tag + 'подтег уже'); await shot('tag'); await f.locator('#list .lnb').click(); check(await ev("Store.get(cur).title") == 'Бюджет' and await ev('sec') == 'notes', tag + 'страница из отбора'); await ev('kuBack()')
        await ev("(Store.priv = true, draw())"); check(await ev("Tags.all().some(t => t.tag === 'секрет')"), tag + 'показали личное — тег появился'); await ev("(Store.priv = false, draw())"); check(not await ev("Tags.all().some(t => t.tag === 'секрет')"), tag + 'скрыли — исчез')

        # новая заметка с тегом
        await ev("(Tags.open('дом'), view('list'))"); await f.locator('#list .add[data-act=edit]').click(); await wait('() => sheetEl?.ed?.view'); check(await f.locator('.ed-tags .tagc', has_text='#дом').count() == 1, tag + 'новая заметка сразу с этим тегом'); await f.fill('#e-title', 'Краны'); await f.click('.ed-tags input'); await f.wait_for_selector('.tagf-h button'); await fit('поле тегов', 'sheetEl'); await shot('field')
        await K.type('ден'); await f.locator('.tagf-h button', has_text='#дом/деньги').click(); await K.type('Срочно'); await K.press('Enter'); check((await doc()).startswith('#дом #дом/деньги #Срочно\n'), tag + 'теги стоят первой строкой', await doc()); await f.locator('.tagc', has_text='#Срочно').click(); await ev("sheetEl.ed.view.focus()"); await K.type('Купить кран'); await f.click('#e-ok'); await wait("!sheetEl && Store.named('Краны')"); check(await ev("Store.named('Краны').body") == '#дом #дом/деньги\n\nКупить кран', tag + 'сохранилось в одно место', await ev("Store.named('Краны').body"))
        await edit('Ремонт'); check(await f.locator('.ed-tags .tagc.fix').count() == 1, tag + 'тег из фразы виден, но полем не убирается'); await f.click('.ed-tags input'); await K.type('стены '); r = await doc(); check(r == '#стены\n\nКлеили обои #дом', tag + 'пробел добавляет тег', r); await ev('sheetEl.ed.view.focus()'); await K.press('Control+z'); check(await doc() == 'Клеили обои #дом', tag + 'Ctrl+Z отменяет и тег'); await wait("document.querySelectorAll('.ed-tags .tagc').length === 1")
        await ev("(v => { v.focus(); v.dispatch({ changes: { from: v.state.doc.length, insert: '\\n#' }, selection: { anchor: v.state.doc.length + 2 } }); })(sheetEl.ed.view)"); await K.type('спо'); await f.wait_for_selector('.cm-tooltip-autocomplete li'); await pg.wait_for_timeout(120); await K.press('Enter'); check((await doc()).endswith('#спорт'), tag + 'подсказка тега в тексте', await doc()); await ev('shut()'); await ev("Store.draft.set('edit' + Store.named('Ремонт').id, null)")

        # смешанный режим
        await edit('Сборы'); await ev('document.activeElement.blur()'); await wait("!document.querySelector('.cm-content').innerText.includes('[!warning]')"); t = await f.inner_text('.cm-content'); check('```' not in t and '> ' not in t and '[!tip]' not in t and '==' not in t and '- [ ] это не дело' in t and 'Совет' not in t and 'Свёрнутый совет' in t, tag + 'значки блоков спрятаны, код как есть', t); check(await f.locator('.cm-cb').count() >= 2 and await f.locator('.cm-call0').count() >= 1 and await f.locator('.cm-callt svg').count() >= 1, tag + 'код и выносные блоки нарисованы'); await shot('live')
        await ev("(v => { v.focus(); const i = v.state.doc.toString().indexOf('const a = 1'); v.dispatch({ selection: { anchor: i }, effects: CM.EditorView.scrollIntoView(i, { y: 'center' }) }); })(sheetEl.ed.view)"); await wait("document.querySelector('.cm-content').innerText.includes('```js')"); check(True, tag + 'курсор в коде — ограждение видно'); await shot('live-code')
        await ev("(v => { const i = v.state.doc.toString().indexOf('const a = 1;') + 12; v.dispatch({ selection: { anchor: i } }); })(sheetEl.ed.view)"); await K.press('Enter'); await K.type('- раз'); await K.press('Enter'); await K.type('два'); check('const a = 1;\n- раз\nдва\n' in await doc(), tag + 'в коде список сам не продолжается', (await doc())[-420:])
        for m in ('read', 'live'): await f.click(f'.ed-modes [data-mode={m}]')
        await ev("(v => v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: 'один\\nдва' }, selection: { anchor: 0, head: 8 } }))(sheetEl.ed.view)"); await f.click('[data-tool=code]'); check(await doc() == '```\nодин\nдва\n```', tag + 'кнопка «Код» — блок', await doc()); await ev("(v => v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: 'слово' }, selection: { anchor: 2 } }))(sheetEl.ed.view)"); await f.click('[data-tool=code]'); check(await doc() == '`слово`', tag + 'и слово внутри строки', await doc()); await f.click('[data-tool=code]'); await f.click('[data-tool=call]'); r = [await doc()]; await ev("sheetEl.ed.view.dispatch({ selection: { anchor: 5 } })"); await f.click('[data-tool=call]'); r.append(await doc()); check(r == ['> [!note]\n> слово', '> [!tip]\n> слово'], tag + 'кнопка «Выносной блок»', r); await ev('shut()'); await ev("Store.draft.set('edit' + Store.named('Сборы').id, null)")

        # панель: граф, содержание, сведения
        await ev("Store.draft.set('editor', null)"); await edit('Сборы'); check(await f.is_visible('.ed-side') == roomy, tag + 'панель: на компьютере открыта, на телефоне по кнопке'); await panel('net'); await f.wait_for_selector('.ed-net canvas'); t = await f.inner_text('.ed-nl'); check('Ссылается на' in t and 'Тимур' in t and 'Ссылаются сюда' in t and 'Тайна' not in t, tag + 'граф: куда и откуда', t)
        r = await ev("(c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 40; return [n, c.getAttribute('aria-label')]; })(document.querySelector('.ed-net canvas'))"); await pg.wait_for_timeout(300); check('страниц 2' in r[1], tag + 'точек столько, сколько связей', r); await fit('панель', 'sheetEl'); await shot('net')
        await ev("sheetEl.ed.view.dispatch({ changes: { from: sheetEl.ed.view.state.doc.length, insert: '\\nЕщё [[Бюджет]] и [[Никто]]' } })"); await wait("document.querySelector('.ed-nl').innerText.includes('Бюджет')"); check('Никто' in await f.inner_text('.ed-nl') and 'страниц 3' in await f.get_attribute('.ed-net canvas', 'aria-label'), tag + 'граф растёт по мере набора')
        await f.locator('.ed-nl [data-near]', has_text='Бюджет').click(); check('Считали' in await f.inner_text('.ed-card'), tag + 'точка показывает свою страницу'); await shot('card'); await f.click('.ed-card [data-open]'); await wait("!sheetEl && Store.get(cur).title === 'Бюджет'"); await edit('Сборы'); check('[[Никто]]' in await doc() and await f.locator('#e-reset').count() == 1, tag + 'ушли по графу — правка цела')
        await panel('toc'); r = await f.locator('.ed-side .toc').evaluate_all('l => l.map(e => e.innerText)'); check(r == ['Сборы #важно', 'Код'], tag + 'содержание', r); await shot('toc'); await f.locator('.ed-side .toc').last.click(); await pg.wait_for_timeout(250); check(await ev("(v => v.state.doc.lineAt(v.state.selection.main.head).text)(sheetEl.ed.view)") == 'Код' and (roomy or not await f.is_visible('.ed-side')), tag + 'переход к заголовку')
        await panel('info'); t = await f.inner_text('.ed-side'); check('2 из 3' in t and 'Знаков' in t and 'Читать' in t and '#лето/2026' in t and 'Изменена' in t and 'Создана' not in t, tag + 'сведения', t); await fit('сведения', 'sheetEl'); await shot('info')
        if roomy:
            await f.click('.ed-side [data-side=shut]'); await ev('shut()'); await edit('Сборы'); await f.wait_for_timeout(200); check(not await f.is_visible('.ed-side'), tag + 'скрыли — запомнилось'); await f.click('[data-ed=side]'); check('Знаков' in await f.inner_text('.ed-side'), tag + 'и вкладка тоже')
        else: check(await ev('kuBack()') and not await f.is_visible('.ed-side') and await ev('!!sheetEl'), tag + '«Назад» закрывает сначала панель')
        # телефон с открытой клавиатурой
        if w < 800:
            await ev("(() => { const v = new EventTarget(); Object.assign(v, { height: parent.innerHeight - 290, offsetTop: 0, scale: 1 }); shut(); Object.defineProperty(parent, 'visualViewport', { value: v, configurable: true }); })()"); await edit('Сборы'); await ev('sheetEl.ed.view.focus()'); await shot('kb'); r = await ev("[sheetEl.querySelector('.ed-cm').offsetHeight, document.querySelector('.ed-tags').checkVisibility()]"); check(r[0] > 130 and r[1] is False, tag + 'над клавиатурой остаётся текст', r)
            for t in ('net', 'toc', 'info'):
                await panel(t); r = await ev("(b => [b.top >= 0, innerHeight - b.bottom >= 289, document.querySelector('.ed-sb').clientHeight])(document.querySelector('.ed-side').getBoundingClientRect())"); check(r[0] and r[1] and r[2] > 110, tag + f'панель «{t}» над клавиатурой', r); await shot('kb-' + t)
            await ev('kuBack()'); await f.click('[data-ed=props]') if False else None; await ev("document.querySelector('.ed-tags input').focus()" ); await ev('shut()')
        else: await ev('shut()')
        await ev("Store.draft.set('edit' + Store.named('Сборы').id, null)")
        if shots and w in (390, 1280):
            for th in ('light', 'dark', 'warm', 'neon'):
                await pg.evaluate('t => KuTheme.set(t)', th); await wait("t => document.documentElement.dataset.theme === t", arg=th); await ev("go(Store.named('Сборы').id)"); await f.locator(md + ' .call').first.scroll_into_view_if_needed(); await shot('page-' + th); await edit('Сборы'); await panel('net'); await shot('ed-' + th); await ev('shut()')
        check(pg.errs == [], tag + 'ошибок нет', pg.errs); await c.close()
