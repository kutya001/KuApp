'use strict';
/* Обзор: остатки, месяц, лимиты, крупные статьи, последние операции. Пока данных нет — первые шаги. */
const Home = { month: '' };
/** Острова Обзора: на телефоне идут столбиком, на компьютере — рядом (js/desk.js). */
function homeParts() {
  const D = Store.shown, now = FinCore.today(), cm = now.slice(0, 7), m = Home.month || cm, bal = FinCore.balances(D);
  let total = 0; for (const a of bal.values()) total += a;
  const list = [...bal].filter(([id, a]) => a || (id && refs().wallets.get(id) && !refs().wallets.get(id).off)).sort((a, b) => b[1] - a[1]);
  const mt = FinCore.months(D.tx).get(m) || { inc: 0, exp: 0 }, mine = D.tx.filter(x => x.d.startsWith(m)), net = mt.inc - mt.exp, calc = mine.reduce((r, x) => { if (x.t === 'a') r.a += x.a; else if (x.t === 'h') r.h += x.a; return r; }, { a: 0, h: 0 });
  // честное сравнение: прошлый месяц — до того же числа
  const pm = FinCore.addMonths(m, -1), upto = m === cm ? pm + now.slice(7) : pm + '-31'; let prev = 0;
  for (const x of D.tx) if (x.t === 'e' && x.d.startsWith(pm) && x.d <= upto) prev += x.a;
  const diff = prev > 0 ? Math.round((mt.exp - prev) / prev * 100) : null, byKind = FinCore.byKind(mine, m);
  const top = byKind.flatMap(k => k.items.map(i => ({ ...i, k: k.id }))).sort((a, b) => b.a - a.a).slice(0, Desk.on ? 8 : 5);
  const spent = new Map(byKind.map(k => [k.id, k.a])), lim = D.ref.kinds.filter(k => k.b > 0), alarms = autoAlarms(), trend = FinCore.balanceLine(D, cm).slice(-13), was = trend.at(-2)?.a;
  // свет за островами: слева приход, справа расход — чем больше сумма в этом месяце, тем он сильнее
  const all = mt.inc + mt.exp; document.body.style.setProperty('--inc-a', all ? (.08 + .2 * mt.inc / all).toFixed(3) : .18); document.body.style.setProperty('--exp-a', all ? (.08 + .2 * mt.exp / all).toFixed(3) : .18);
  return { list, cloud: Cloud.island(), plans: plansCard(),
    alarms: alarms.length ? `<button type="button" class="card row nav-row" data-act="go" data-page="auto">${ic('bell')}<span><b>${esc(alarms[0].n)}</b><small>${alarms.length > 1 ? `и ещё ${alarms.length - 1} по пробегу` : 'пора по пробегу'}</small></span>${ic('next')}</button>` : '',
    hero: `<button type="button" class="hero" data-act="go" data-page="rep" data-arg="line"><span class="lbl">Всего в кошельках</span><span class="big">${fmt(total)} <small>${esc(cur())}</small></span>${was !== undefined ? `<small>${total >= was ? '+' : ''}${fmtShort(round(total - was))} с начала месяца</small>` : ''}${Chart.spark(trend.map(r => r.a), 'net')}</button>`,
    month: `<section class="card"><div class="card-head">${stepper('homeMonth', monthName(m), m < cm)}</div>
        <dl class="trio${mt.inc >= 1e8 || mt.exp >= 1e8 ? ' long' : ''}"><div><dt>Доходы</dt><dd>${fmtShort(mt.inc)}</dd></div><div><dt>Расходы</dt><dd>${fmtShort(mt.exp)}</dd></div><div><dt>Итог</dt><dd class="${net < 0 ? 'bad' : net ? 'good' : ''}">${net > 0 ? '+' : ''}${fmtShort(net)}</dd></div></dl>
        ${diff !== null ? `<p class="hint">Расходы ${diff ? (diff > 0 ? 'больше' : 'меньше') + ` на ${Math.abs(diff)}%` : 'такие же'}, чем ${m === cm ? 'к этому дню прошлого месяца' : 'месяцем раньше'} (${fmtShort(prev)})</p>` : ''}${calc.a || calc.h ? `<p class="hint">${[calc.a && `Начислено ${fmtShort(calc.a)}`, calc.h && `удержано ${fmtShort(calc.h)}`, `выплачено ${fmtShort(mt.inc)}`].filter(Boolean).join(', ')}</p>` : ''}</section>`,
    limits: lim.length ? `<section class="card"><h3>Лимиты месяца</h3>${lim.map(k => { const a = spent.get(k.id) || 0, left = k.b - a;
        return `<button type="button" class="meter" data-act="openOps" data-k="${esc(k.id)}" data-m="${m}"><span class="line"><span>${esc(k.n)}</span><span class="sum">${fmtShort(a)} из ${fmtShort(k.b)}</span></span>${bar(a / k.b, left < 0 ? 'over' : a / k.b > .85 ? 'near' : '')}<small class="${left < 0 ? 'bad' : ''}">${left < 0 ? 'Превышен на ' + fmtShort(-left) : 'Осталось ' + fmtShort(left)}</small></button>`; }).join('')}</section>` : '',
    top: `<section class="card"><h3>Крупнейшие статьи</h3>${top.length ? top.map(t => `<button type="button" class="meter" data-act="openOps" data-l="items" data-k="${esc(t.k)}" data-i="${esc(t.id)}" data-m="${m}"><span class="line"><span>${esc(nameOf('items', t.id) || nameOf('kinds', t.k) || 'Без статьи')}</span><span class="sum">${fmtShort(t.a)}</span></span>${bar(t.a / top[0].a)}</button>`).join('') : '<p class="empty">В этом месяце расходов нет</p>'}</section>` };
}
Pages.home = {
  title: 'Мой учёт',
  draw(main) {
    if (Store.empty) return welcome(main);
    const P = homeParts();
    main.innerHTML = `<div class="cols"><div>${P.cloud}${P.alarms}
      ${P.hero}
      <div class="pairs wallets">${P.list.map(([id, a]) => `<button type="button" class="card" ${id ? `data-act="openRef" data-l="wallets" data-id="${esc(id)}"` : 'data-act="openOps" data-w="-"'}><small>${esc(walletName(id))}</small><b class="sum ${a < 0 ? 'bad' : ''}">${fmt(a)}</b></button>`).join('')}</div>
      ${P.month}${P.plans}${P.limits}
      </div><div>
      ${P.top}
      <section class="card"><div class="card-head"><h3>Последние операции</h3><button type="button" class="link" data-act="openOps">Все</button></div>
        <div class="rows">${Store.shown.tx.slice(-6).reverse().map(x => txRow(x, true)).join('') || '<p class="empty">Пока пусто — нажмите «+»</p>'}</div></section></div></div>`;
  }
};
Acts.homeMonth = d => { Home.month = FinCore.addMonths(Home.month || FinCore.today().slice(0, 7), +d.v); refresh(); };
function welcome(main) {
  main.innerHTML = `<div class="narrow"><section class="card start"><h3>Перенести учёт из Google Таблицы</h3>
    <ol><li>Откройте таблицу «Мой учёт» на Google Диске</li><li>Файл → Скачать → Microsoft Excel (.xlsx). В приложении на телефоне: ⋮ → Поделиться и экспортировать → Сохранить как → Excel</li><li>Выберите скачанный файл здесь — сначала покажем, что в нём нашлось</li></ol>
    <button type="button" class="btn main" data-act="pickFile">${ic('file')}Выбрать файл</button>
    <p class="hint">Файл читается прямо на устройстве. Если вы вошли в KuApp, записи сохранятся и в вашем облаке.</p></section>
    <section class="card start"><h3>Или начать с чистого листа</h3><p>Создадим два кошелька и обычные статьи расходов — всё можно переименовать.</p>
    <button type="button" class="btn" data-act="startFresh">Начать с нуля</button>
    <button type="button" class="link" data-act="restoreFile">Восстановить из резервной копии</button></section></div>`;
}
Acts.startFresh = () => { try { Store.save(FinCore.starter()); } catch (e) { KuArcade.alert(e.message, { title: 'Не сохранено' }); return; } go('home'); toast('Готово. Первая запись — кнопка «+»'); };
