'use strict';
/* Разделы для чтения: начало пути, омовение, порядок намаза, суры. Работают без камеры и без сети. */

/* ── Главный экран ── */
SCREEN.home = {
  title: 'Намаз',
  html: () => `<nav class="tiles">${[
    ['start', '🌱', 'Начало пути', 'С чего начать в исламе и в намазе'], ['wudu', '💧', 'Омовение', 'Порядок по шагам'], ['prayers', '🧎', 'Намаз', BOOK.prayers.map(p => p.title).join(', ')],
    ['juma', '🕌', 'Джума-намаз', 'Пятничный намаз целиком и по частям'], ['suras', '📖', 'Суры', 'Читать и учить наизусть']
  ].map(([s, i, n, d]) => `<button type="button" class="tile" ${link(s)}><i aria-hidden="true">${i}</i><span><b>${n}</b><small>${esc(d)}</small></span>${IC.next}</button>`).join('')}</nav>`
};

/* ── Начало пути ── */
const blocks = l => l.map(b => b.kind === 'list' ? `<ul>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : `<p class="${b.kind === 'note' ? 'note' : ''}">${esc(b.text)}</p>${b.textId && Texts.open(b.textId) ? wholeText(Texts.open(b.textId), true) : ''}`).join('');
const blockSrc = l => l.map(b => [b.src, b.textId && BOOK.texts[b.textId]?.src]);
SCREEN.start = { title: 'Начало пути', html: () => `<ol class="rows">${BOOK.start.map((c, i) => `<li><button type="button" class="row" ${link('chapter', { i })}><em>${i + 1}</em><span><b>${esc(c.title)}</b></span>${IC.next}</button></li>`).join('')}</ol>${sources(srcOf(BOOK.start.map(c => blockSrc(c.blocks))))}` };
SCREEN.chapter = {
  title: a => BOOK.start[a.i].title,
  html: a => `<article class="text">${blocks(BOOK.start[a.i].blocks)}</article>${BOOK.start[a.i + 1] ? `<button type="button" class="btn wide" data-a="chap" data-v="${a.i + 1}">Дальше: ${esc(BOOK.start[a.i + 1].title)}</button>` : ''}${sources(srcOf(blockSrc(BOOK.start[a.i].blocks)))}`
};
ACT.chap = e => { Nav.top.a = { i: +e.dataset.v }; Nav.draw(); };

/* ── Омовение: один шаг на экран, большие зоны нажатия ── */
const wuduKind = k => KIND[k] ? `<span class="tag ${k}">${KIND[k]}</span>` : '';
SCREEN.wudu = {
  title: 'Омовение', tools: () => `<button type="button" class="chip" ${link('wudulist')}>${IC.list}Списком</button>`,
  html(a) {
    const w = BOOK.wudu, i = Math.min(a.i || 0, w.steps.length), n = w.steps.length, s = w.steps[i];
    return `<div class="steps" role="progressbar" aria-label="Шаг" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="${Math.min(i + 1, n)}">${w.steps.map((_, k) => `<i class="${k < i ? 'was' : k === i ? 'now' : ''}"></i>`).join('')}</div>
      <section class="one" aria-live="polite">${s ? `<div class="one-h"><span class="muted">Шаг ${i + 1} из ${n}</span>${wuduKind(s.kind)}${s.count ? `<span class="tag">${typeof s.count === 'number' ? `${s.count} ${many(s.count, 'раз', 'раза', 'раз')}` : esc(s.count)}</span>` : ''}</div><h2>${esc(s.title)}</h2><p>${esc(s.text)}</p>` : `<h2>Омовение завершено</h2>${dua()}`}</section>
      <div class="two"><button type="button" class="btn huge" data-a="wudu" data-v="-1"${i ? '' : ' disabled'}>${IC.back}Назад</button><button type="button" class="btn huge primary" data-a="wudu" data-v="1">${s ? 'Дальше' + IC.next : 'Сначала' + IC.again}</button></div>`;
  },
  ready() { Awake.on(); }, leave() { Awake.off(); }
};
const dua = () => { const d = BOOK.wudu.dua && Texts.open(BOOK.wudu.dua); return d ? wholeText(d, true) : ''; };
SCREEN.more = { title: a => BOOK.wudu.more[a.i].title, html: a => `<article class="text">${blocks(BOOK.wudu.more[a.i].blocks)}</article>${sources(srcOf(blockSrc(BOOK.wudu.more[a.i].blocks)))}` };
ACT.wudu = e => { const a = Nav.top.a, n = BOOK.wudu.steps.length, i = (a.i || 0) + +e.dataset.v; if (i < 0) return; a.i = i > n ? 0 : i; Nav.draw(); document.querySelector('[data-a=wudu][data-v="1"]').focus({ preventScroll: true }); };
SCREEN.wudulist = {
  title: 'Омовение списком',
  html: () => { const w = BOOK.wudu; return `${w.intro ? `<p class="lead">${esc(w.intro)}</p>` : ''}<ol class="rows">${w.steps.map((s, i) => `<li><button type="button" class="row" data-a="wuduat" data-v="${i}"><em>${i + 1}</em><span><b>${esc(s.title)}</b><small>${esc(s.text)}</small></span>${wuduKind(s.kind)}</button></li>`).join('')}</ol>${dua()}${w.breaks?.length ? `<h2>Что нарушает омовение</h2><ul class="text">${w.breaks.map(b => `<li>${esc(typeof b === 'string' ? b : b.text || b.title)}</li>`).join('')}</ul>` : ''}${w.more?.length ? `<ul class="rows gap">${w.more.map((m, i) => `<li><button type="button" class="row" ${link('more', { i })}><span><b>${esc(m.title)}</b></span>${IC.next}</button></li>`).join('')}</ul>` : ''}${sources(srcOf(w.src, w.breaksSrc, w.steps.map(s => s.src), BOOK.texts[w.dua]?.src))}`; }
};
ACT.wuduat = e => { Nav.back(); Nav.top.a = { i: +e.dataset.v }; Nav.draw(); };
{      // листание пальцем
  let x = 0, y = 0, on = false;
  $('view').addEventListener('touchstart', e => { on = Nav.top.s === 'wudu' && e.touches.length === 1; x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
  $('view').addEventListener('touchend', e => { if (!on) return; on = false; const t = e.changedTouches[0], dx = t.clientX - x; if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(t.clientY - y) * 1.5) return; document.querySelector(`[data-a=wudu][data-v="${dx < 0 ? 1 : -1}"]:not(:disabled)`)?.click(); }, { passive: true });
}

/* ── Намаз и джума ── */
/** Что можно пройти: { title, when, parts: [{ id, name, kind, raks, steps }], ready } */
const Plan = {
  prayer(id) { const p = BOOK.prayers.find(x => x.id === id); return { title: p.title, when: p.when, ready: true, parts: p.parts.map(k => ({ id: k, ...BOOK.parts[k] })) }; },
  juma(id) { const m = NAMAZ.modes.find(x => x.id === id) || NAMAZ.modes[0]; return { title: m.name, when: '', ready: NAMAZ.ready !== false, parts: m.parts.map(k => ({ id: k, ...NAMAZ.parts[k] })) }; },
  of: a => a.juma ? Plan.juma(a.juma) : Plan.prayer(a.prayer)
};
const partLine = p => [KIND[p.kind], p.raks ? raks(p.raks) : ''].filter(Boolean).join(' · ');
SCREEN.prayers = { title: 'Намаз', html: () => `<ul class="rows">${BOOK.prayers.map(p => { const l = Plan.prayer(p.id).parts; return `<li><button type="button" class="row" ${link('prayer', { prayer: p.id })}><span><b>${esc(p.title)}</b><small>${esc(l.map(x => x.name).join(' + '))}</small></span>${IC.next}</button></li>`; }).join('')}</ul>${BOOK.prayersNote ? `<p class="muted">${esc(BOOK.prayersNote)}</p>` : ''}${sources(srcOf(BOOK.prayersSrc, BOOK.prayers.map(p => p.src)))}` };
const soon = '<div class="empty"><b>Тексты ещё не добавлены</b><p>Порядок и тексты джума-намаза появятся здесь позже. Остальные разделы работают.</p></div>';
SCREEN.juma = { title: 'Джума-намаз', html: () => NAMAZ.ready === false ? soon : `<ul class="rows">${NAMAZ.modes.map(m => { const l = Plan.juma(m.id).parts; return `<li><button type="button" class="row" ${link('prayer', { juma: m.id })}><span><b>${esc(m.name)}</b>${l.length > 1 ? `<small>${esc(l.map(x => x.name).join(' + '))}</small>` : ''}</span>${IC.next}</button></li>`; }).join('')}</ul>` };
SCREEN.prayer = {
  title: a => Plan.of(a).title,
  html(a) { const p = Plan.of(a); return `${p.when ? `<p class="lead">${esc(p.when)}</p>` : ''}<ul class="parts">${p.parts.map(x => `<li><b>${esc(x.name)}</b><small>${esc(partLine(x))}</small></li>`).join('')}</ul><div class="stackb"><button type="button" class="btn big primary" ${link('prep', a)}>${IC.cam}Тренажёр</button><button type="button" class="btn big" ${link('order', a)}>${IC.book}Посмотреть порядок</button></div>${a.juma ? '' : sources(srcOf(BOOK.prayersSrc, p.parts.map(x => x.src)))}`; }
};
const howto = h => h ? `<p class="how">${esc(h.text)}</p>${h.women ? `<p class="how"><b>Женщинам:</b> ${esc(h.women)}</p>` : ''}` : '';
SCREEN.order = {
  title: a => Plan.of(a).title,
  html(a) {
    const p = Plan.of(a), k = Math.min(a.k || 0, p.parts.length - 1), part = p.parts[k]; let rak = null;
    return `${p.parts.length > 1 ? `<div class="chips">${p.parts.map((x, i) => `<button type="button" class="chip" data-a="part" data-v="${i}" aria-pressed="${i === k}">${esc(x.name)}</button>`).join('')}</div>` : ''}${showRow('read')}
      <div class="order">${part.steps.map((s, i) => `${s.rak && s.rak !== rak ? (rak = s.rak, `<h2>Ракаат ${s.rak}${part.raks ? ` из ${part.raks}` : ''}</h2>`) : ''}<section class="step">${fig(s.pose)}<div><h3>${esc(s.title || POSE[s.pose])}</h3>${s.note ? `<p class="how">${esc(s.note)}</p>` : ''}${s.note || a.juma ? '' : howto(BOOK.how?.[s.how])}${(s.texts || []).map(t => { const x = Texts.open(t, s.rak); return x ? `<details${s.texts.length < 3 ? ' open' : ''}><summary>${esc(x.title)}${times(x.count)}</summary>${wholeText(x)}</details>` : ''; }).join('')}</div></section>`).join('')}</div>${a.juma ? '' : sources(srcOf(part.src, part.steps.map(s => BOOK.how?.[s.how]?.src), part.steps.map(s => (s.texts || []).map(t => typeof t === 'string' ? BOOK.texts[t]?.src : Texts.pick(s.rak)?.src))))}`;
  }
};
ACT.part = e => { Nav.top.a.k = +e.dataset.v; Nav.draw(); };

/* ── Суры ── */
SCREEN.suras = { title: 'Суры', html: () => { const n = BOOK.suras.filter(s => Store.learned[s.n]).length; return `${n ? `<p class="lead">Выучено: ${n} из ${BOOK.suras.length}</p>` : ''}<ul class="rows">${BOOK.suras.map(s => `<li><button type="button" class="row" ${link('sura', { n: s.n })}><em>${s.n}</em><span><b>${esc(s.title)}</b><small>${Texts.piece(s) ? `сура ${s.n}, аят ${s.ayat[0].n}` : `${s.ayat.length} ${many(s.ayat.length, 'аят', 'аята', 'аятов')}`}</small></span>${s.name_ar ? `<span class="t-ar nm" lang="ar" dir="rtl">${esc(s.name_ar)}</span>` : ''}${Store.learned[s.n] ? `<span class="done" role="img" aria-label="Выучена">${IC.check}</span>` : ''}</button></li>`).join('')}</ul>${sources(srcOf(BOOK.suras.map(s => s.src)))}`; } };
SCREEN.sura = {
  title: a => Texts.sura(a.n).title,
  html(a) {
    const s = Texts.sura(a.n), i = BOOK.suras.indexOf(s), ok = !!Store.learned[s.n], go = (x, n) => x ? `<button type="button" class="btn" data-a="sura" data-v="${x.n}">${n}</button>` : '<span></span>';
    return `${showRow('read', s.ayat)}<div class="tools"><button type="button" class="chip" data-a="hide" aria-pressed="${!!a.hide}">${IC.eye}Заучивание</button><span class="size" role="group" aria-label="Размер текста"><button type="button" class="ib" data-a="size" data-v="-1" aria-label="Мельче">А−</button><button type="button" class="ib" data-a="size" data-v="1" aria-label="Крупнее">А+</button></span></div>
      ${a.hide ? '<p class="muted">Вспомните аят и нажмите на него, чтобы проверить себя.</p>' : ''}${s.n !== 1 && s.n !== 9 && !Texts.piece(s) && BOOK.texts.bismillah && Store.set.read.ar ? `<p class="t-ar basm" lang="ar" dir="rtl">${esc(BOOK.texts.bismillah.ar)}</p>` : ''}<ol class="ayat z${Store.set.size}">${s.ayat.map(x => a.hide && !a.seen?.includes(x.n) ? `<li><button type="button" class="veil" data-a="peek" data-v="${x.n}"><em>${x.n}</em>Показать аят</button></li>` : `<li${a.hide ? ` data-a="peek" data-v="${x.n}"` : ''}><em>${x.n}</em><div>${Texts.html(x, Store.set.read)}${x.fn && Store.set.read.ru ? `<p class="muted">${esc(x.fn)}</p>` : ''}</div></li>`).join('')}</ol>
      <button type="button" class="btn big wide${ok ? '' : ' primary'}" data-a="learn" aria-pressed="${ok}">${ok ? IC.check + 'Выучена' : 'Отметить: выучил'}</button><div class="two">${go(BOOK.suras[i - 1], 'Предыдущая')}${go(BOOK.suras[i + 1], 'Следующая')}</div>${sources(srcOf(s.src))}`;
  }
};
Object.assign(ACT, {
  sura(e) { Nav.top.a = { n: +e.dataset.v, hide: Nav.top.a.hide }; Nav.draw(); },
  hide() { const a = Nav.top.a; a.hide = !a.hide; a.seen = []; Nav.again(); },
  peek(e) { const a = Nav.top.a, n = +e.dataset.v; a.seen = a.seen?.includes(n) ? a.seen.filter(x => x !== n) : [...a.seen || [], n]; Nav.again(); },
  size(e) { const s = Store.set; s.size = Math.min(4, Math.max(0, s.size + +e.dataset.v)); Store.save(); Nav.again(); },
  learn() { const n = Nav.top.a.n; Store.learn(n, !Store.learned[n]); Nav.again(); }
});
