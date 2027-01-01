"""«Мой учёт»: скрытый кошелёк исчезает со всех экранов, возвращается без потерь. Данные выдуманы."""
import os
import __main__ as T

SEED = """(() => { const S = FinCore.starter(), [a, b] = S.ref.wallets, now = FinCore.today(), cm = now.slice(0, 7), y = FinCore.addMonths(cm, -2); a.n = 'Кошель'; b.n = 'Кубышка'; a.def = 1; delete b.def; b.open = 100000;
  S.ref.parties.push({ id: 'p1', n: 'Ромашка' }, { id: 'p2', n: 'ТАЙНЫЙ' }); S.ref.items.push({ id: 'fu', n: 'Топливо', k: '' }, { id: 'se', n: 'Особая', k: '' });
  const t = (id, t, d, a, w, o) => S.tx.push({ id, t, d, a, w, w2: '', k: '', i: '', p: '', n: '', m: 'iah'.includes(t) ? d.slice(0, 7) : '', ...o });
  for (const m of [y, FinCore.addMonths(cm, -1), cm]) { t('a' + m, 'e', m + '-01', 12300, a.id, { i: S.ref.items[0].id, k: S.ref.items[0].k }); t('b' + m, 'e', m + '-01', 7777700, b.id, { i: 'se', p: 'p2', n: 'ТАЙНОЕ' }); t('f' + m, 'e', m + '-01', 6666600, b.id, { i: 'fu', n: 'Бензин-33 ТАЙНОЕ' });
    t('i' + m, 'i', m + '-01', 50000000, b.id, { p: 'p2', n: 'ТАЙНОЕ' }); t('c' + m, 'a', m + '-01', 900000, '', { p: 'p1' }); t('d' + m, 'i', m + '-01', 800000, b.id, { p: 'p1', n: 'ТАЙНОЕ' }); t('m' + m, 'm', m + '-01', 40000, b.id, { w2: a.id }); }
  S.plans.push({ id: 'pl', n: 'Аренда', a: 100000, ev: 1, m: cm, day: 28, w: b.id }); FinCore.sortTx(S.tx); Store.save(S); window.WID = [a.id, b.id]; go('home'); })()"""
# все экраны, где бывают суммы: что на них осталось от скрытого кошелька
LOOK = """(() => { const out = [], see = n => { const t = document.querySelector('main').innerText + ' ' + [...document.querySelectorAll('main select option')].map(o => o.textContent).join(' '); for (const w of ['Кубышка', 'ТАЙН', '77 777', '66 666', '500 000']) if (t.replace(/\\u00a0/g, ' ').includes(w)) out.push(n + ': ' + w); if (/NaN|undefined/.test(t)) out.push(n + ': NaN'); };
  for (const p of ['home', 'reports', 'plans', 'more', 'auto']) { go(p); see(p); }
  for (const t of ['', 'exp', 'inc', 'mov']) { Acts.openOps({ t }); see('ops ' + t); }
  for (const id of Object.keys(REPORTS)) for (const s of ['month', 'year', 'all']) for (const k of ['e', 'i']) { Rep.scope = s; Rep.m = FinCore.today().slice(0, 7); Rep.kind = k; go('rep', id); see(id + ' ' + s + ' ' + k); }
  return [...new Set(out)]; })()"""


async def t_finhide(b):
    for w, h in T.SIZES4:
        c = await T.context(b, (w, h)); pg = await T.home(c); f = await T.launch(pg, 'finance'); ev = f.evaluate; tag = f'Скрытый кошелёк {w}×{h}: '; await f.wait_for_function("typeof Store !== 'undefined' && typeof Pages.rep === 'object'")
        quiet = lambda: pg.wait_for_timeout(250); await ev(SEED); await quiet(); full = await ev(LOOK); T.check(any('home' in x for x in full) and len(full) > 20, tag + 'пока не скрыт — виден', len(full))
        was = await ev("JSON.stringify(Store.data.tx)"); mine = await ev('FinCore.balances(Store.data).get(WID[0])')
        # скрываем как человек: справочник → кошелёк → «Изменить» → отметка
        await ev("go('list', 'wallets')"); await quiet(); await ev("Acts.editRef({ l: 'wallets', id: WID[1] })"); await f.check('#r-off'); T.check('везде' in await f.locator('label', has=f.locator('#r-off')).inner_text(), tag + 'отметка говорит, что скроется везде')
        if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + f'/finhide-{w}-sheet.png')
        await f.click('#r-ok'); await quiet(); T.check('скрыт везде' in await f.inner_text('#toast'), tag + 'понятный ответ')
        T.check('Кубышка' in await f.inner_text('main'), tag + 'в справочнике остался')
        if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + f'/finhide-{w}-list.png')
        bad = await ev(LOOK); T.check(not bad, tag + 'ни на одном экране его нет', bad[:12])
        await ev("$('toast').className = ''; go('home')"); await quiet()
        if os.environ.get('SHOTS'): await pg.screenshot(path=os.environ['SHOTS'] + f'/finhide-{w}-home.png')
        T.check(await ev("FinCore.fmt(FinCore.balances(Store.data).get(WID[0]))") in await f.inner_text('.hero') and await ev('FinCore.balances(Store.data).get(WID[0])') == mine, tag + 'всего = остаток видимого кошелька')
        T.check(await ev("FinCore.settled(Store.shown).find(r => r.p === 'p1').debt") == 300000, tag + 'долг контрагента считается по всем выплатам')
        await ev("Acts.openOps({ t: 'mov' })"); await quiet(); T.check('Скрытый кошелёк' in await f.inner_text('main'), tag + 'перевод с ним виден без названия')
        # операция, фильтр, новая запись: названия нигде нет
        await ev("Acts.openOps({}); Acts.opsFilter()") if not await ev('Desk.on') else None
        if not await ev('Desk.on'): T.check('Кубышка' not in await f.locator('#f-w').inner_text(), tag + 'в отборе его нет'); await ev('sheets.at(-1).close()')
        await ev("openEntry(null, 'm')"); await quiet(); T.check('Кубышка' not in await f.locator('.sheet').last.inner_text(), tag + 'в новой записи его нет'); await ev('while (sheets.length) sheets.at(-1).close()')
        await ev("Acts.openOps({ w: WID[1] })"); await quiet(); t = await f.inner_text('main'); T.check('Кубышка' in t and 'ТАЙН' in t, tag + 'из справочника его операции открываются')
        # вернуть
        await ev("go('list', 'wallets'); Acts.editRef({ l: 'wallets', id: WID[1] })"); await f.uncheck('#r-off'); await f.click('#r-ok'); await quiet()
        T.check(await ev(LOOK) == full and await ev('JSON.stringify(Store.data.tx)') == was, tag + 'вернули — всё как было')
        if await ev('Desk.on'):      # отметка прямо в таблице; отбор по скрытому снимается
            await ev("Ops.f.w = WID[1]; go('list', 'wallets')"); await quiet(); r = f.locator('#g-wallets tbody tr', has_text='Кубышка'); await r.locator('td:has(.sr)').last.click(); await quiet()
            T.check(await ev("!!refs().wallets.get(WID[1]).off && !Ops.f.w") and not await ev(LOOK), tag + 'отметка в таблице скрывает так же')
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
