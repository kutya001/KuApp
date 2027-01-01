"""«Мой учёт»: скрытый кошелёк уходит из выбора и списков, а операции, итоги и остатки прежние. Данные выдуманы."""
import os
import __main__ as T

SEED = """(() => { const S = FinCore.starter(), [a, b] = S.ref.wallets, now = FinCore.today(), cm = now.slice(0, 7), y = FinCore.addMonths(cm, -2); a.n = 'Кошель'; b.n = 'Кубышка'; a.def = 1; delete b.def; b.open = 100000;
  S.ref.parties.push({ id: 'p1', n: 'Ромашка' }, { id: 'p2', n: 'ТАЙНЫЙ' }); S.ref.items.push({ id: 'fu', n: 'Топливо', k: '' }, { id: 'se', n: 'Особая', k: '' });
  const t = (id, t, d, a, w, o) => S.tx.push({ id, t, d, a, w, w2: '', k: '', i: '', p: '', n: '', m: 'iah'.includes(t) ? d.slice(0, 7) : '', ...o });
  for (const m of [y, FinCore.addMonths(cm, -1), cm]) { t('a' + m, 'e', m + '-01', 12300, a.id, { i: S.ref.items[0].id, k: S.ref.items[0].k }); t('b' + m, 'e', m + '-01', 7777700, b.id, { i: 'se', p: 'p2', n: 'ТАЙНОЕ' }); t('f' + m, 'e', m + '-01', 6666600, b.id, { i: 'fu', n: 'Бензин-33 ТАЙНОЕ' });
    t('i' + m, 'i', m + '-01', 50000000, b.id, { p: 'p2', n: 'ТАЙНОЕ' }); t('c' + m, 'a', m + '-01', 900000, '', { p: 'p1' }); t('d' + m, 'i', m + '-01', 800000, b.id, { p: 'p1', n: 'ТАЙНОЕ' }); t('m' + m, 'm', m + '-01', 40000, b.id, { w2: a.id }); }
  S.plans.push({ id: 'pl', n: 'Аренда', a: 100000, ev: 1, m: cm, day: 28, w: b.id }); FinCore.sortTx(S.tx); Store.save(S); window.WID = [a.id, b.id]; go('home'); })()"""
# все суммы экранов: скрытие не должно менять ни одной (списки кошельков и карточка «Из каких кошельков» — отдельно)
SUMS = """(() => { const out = {}, see = n => { document.querySelectorAll('.blk[data-id=coutw]').forEach(e => e.remove()); out[n] = document.querySelector('main').innerText.replace(/\\s+/g, ' '); };
  go('home'); out.home = document.querySelector('.hero').innerText + [...document.querySelectorAll('.trio')].map(e => e.innerText); Board.show(FinCore.today().slice(0, 4)); see('reports');
  for (const t of ['', 'exp', 'inc', 'mov']) { Acts.openOps({ t }); see('ops ' + t); }
  for (const id of Object.keys(REPORTS)) for (const s of ['m', 'y', 'a']) for (const k of ['', 'out', 'in']) { go('reports', id); Board.act({ a: 'per', v: s }); Board.act({ a: 'side', v: k }); see(id + ' ' + s + ' ' + k); } Board.act({ a: 'reset' });
  return out; })()"""


async def t_finhide(b):
    for w, h in T.SIZES4:
        c = await T.context(b, (w, h)); pg = await T.home(c); f = await T.launch(pg, 'finance'); ev = f.evaluate; tag = f'Скрытый кошелёк {w}×{h}: '; await f.wait_for_function("typeof Store !== 'undefined' && typeof Pages.reports === 'object'")
        quiet = lambda: pg.wait_for_timeout(250); text = lambda: f.inner_text('main'); await ev(SEED); await quiet(); full = await ev(SUMS); desk = await ev('Desk.on')
        shot = lambda n: pg.screenshot(path=os.environ['SHOTS'] + f'/finhide-{w}-{n}.png') if os.environ.get('SHOTS') else quiet()
        await ev("go('home')"); T.check('Кубышка' in await text(), tag + 'пока не скрыт — на главной')
        # скрываем как человек: справочник → кошелёк → «Изменить» → отметка
        await ev("go('list', 'wallets'); Acts.editRef({ l: 'wallets', id: WID[1] })"); await f.check('#r-off'); await shot('sheet'); await f.click('#r-ok'); await quiet(); T.check('Кубышка' in await text(), tag + 'в справочнике остался'); await shot('list')
        now = await ev(SUMS); bad = [k for k in full if full[k] != now[k]]; T.check(not bad and len(full) > 30, tag + 'операции, итоги и отчёты не изменились', bad[:8])
        await ev("Acts.openOps({ t: 'exp' })"); await f.wait_for_function("document.querySelector('main').innerText.includes('Особая')", timeout=5000); t = await text(); T.check('Кубышка' in t and t.count('Особая') == 3, tag + 'старые операции на месте, с названием кошелька', t[:300])
        await ev("$('toast').className = ''; go('home')"); await quiet(); t = await text(); await shot('home'); cards = await ev("[...document.querySelectorAll('main [data-l=wallets], main [data-page=list]')].map(e => e.innerText).join('|')")
        T.check('Скрытые кошельки' in cards and 'Кубышка' not in cards and 'Кошель' in cards, tag + 'на главной — строка «Скрытые кошельки»', cards)
        await f.locator('main [data-page=list]', has_text='Скрытые кошельки').first.click(); await quiet(); T.check(await ev("page === 'list' && pageArg === 'wallets'") , tag + 'строка ведёт в справочник')
        await ev("go('reports', 'dash'); Board.act({ a: 'per', v: 'a' })"); await quiet(); t = await text(); await shot('flow'); T.check('Скрытые кошельки' in t and 'Кубышка' not in t, tag + 'на дэшборде — одной строкой')
        T.check(await ev("(() => { const q = crossOf('d', FinCore.today()); return q.items.every(x => x.w !== WID[1]) && q.items.some(x => x.w === FinCore.OFF) && crossName('w', 'out', FinCore.OFF) === 'Скрытые кошельки'; })()"), tag + 'в сводной таблице — одной группой')
        await ev("Board.act({ a: 'dim', v: 'w' })"); t = await f.locator('.sheet').last.inner_text(); T.check('Кубышка' not in t and 'Скрытые кошельки' in t, tag + 'в отборе дэшборда его нет', t); await ev('while (sheets.length) sheets.at(-1).close()')
        if not desk: await ev("Acts.openOps({}); Acts.opsFilter()"); T.check('Кубышка' not in await f.locator('#f-w').inner_text(), tag + 'в отборе его нет'); await ev('sheets.at(-1).close()')
        for t in ('e', 'i', 'm'): await ev(f"openEntry(null, '{t}')"); await quiet(); T.check('Кубышка' not in await f.locator('.sheet').last.inner_text(), tag + f'в новой записи его нет ({t})'); await ev('while (sheets.length) sheets.at(-1).close()')
        await ev("go('list', 'wallets'); Acts.editRef({ l: 'wallets', id: WID[1] })"); await f.uncheck('#r-off'); await f.click('#r-ok'); await quiet(); await ev("go('home')"); T.check('Кубышка' in await text() and 'Скрытые кошельки' not in await text() and await ev(SUMS) == full, tag + 'вернули — как было')
        T.check(not pg.errs, tag + 'без ошибок', pg.errs[:3]); await c.close()
