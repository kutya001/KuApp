'use strict';
/* Окна: запись, правка, прежние версии, меню, Claude. Набранное сохраняется черновиком на устройстве, пока не записано. */
const Acts = {};
let sheetEl = null, came = null, inLeaf = false;      // inLeaf — нажали в панели графа: окно встанет на её место, граф останется виден
function shut() { if (!sheetEl) return false; const e = sheetEl; e.flush?.(); e.ed?.off(); e.remove(); sheetEl = null; if (e.ed && e.dirty) toast('Черновик остался на этом устройстве'); try { came?.focus({ preventScroll: true }); } catch {} return true; }
function sheet(title, body, cls = '') {
  hush(); KuVoice.pause(); if (!sheetEl) came = document.activeElement; sheetEl?.flush?.(); sheetEl?.ed?.off(); sheetEl?.remove(); const e = sheetEl = document.createElement('div'); const slot = inLeaf && graphOn && pick && duo(); e.className = slot ? 'bg slot' : 'bg';
  e.innerHTML = `<div class="sheet ${cls}" role="dialog" aria-modal="${!slot}" aria-label="${esc(title)}" tabindex="-1"><header><h2>${esc(title)}</h2><button type="button" class="ib" data-act="shut" aria-label="Закрыть">${ic('close')}</button></header><div class="in-sheet">${body}</div></div>`;
  e.addEventListener('pointerdown', x => { if (x.target === e) shut(); }); (slot ? $('#board') : document.body).append(e);
  (e.querySelector('[data-f]') || !cls.includes('page') && e.querySelector('textarea') || e.querySelector('.sheet')).focus({ preventScroll: true }); return e;
}
/** Кнопка на время записи недоступна; ошибка — словами в окне, текст остаётся. */
async function busy(btn, fn) {
  btn.disabled = true; try { return await fn(); }
  catch (e) { KuArcade.alert(e.code === 'OFFLINE' ? 'Нет связи. Текст остался на этом устройстве: откройте окно снова, когда появится интернет.' : e.message, { title: 'Не записано' }); }
  finally { btn.disabled = false; }
}
/* «Добавить»: первым — то, что нужно в открытом разделе, остальное рядом. */
const KINDS = [['day', 'Запись', 'cal'], ['task', 'Задача', 'tick'], ['note', 'По работе', 'work'], ['page', 'Заметка', 'note'], ['who', 'Человек', 'me']];
const kinds = k => `<div class="kinds" role="group" aria-label="Что добавить">${KINDS.map(x => `<button type="button" data-act="kind" data-k="${x[0]}" aria-pressed="${x[0] === k}">${ic(x[2])}<span>${x[1]}</span></button>`).join('')}</div>`;
Acts.kind = d => ({ day: () => Acts.add({ any: 1, day: today() }), task: () => Acts.newTask({ any: 1 }), note: () => Acts.newNote({ any: 1 }), page: () => Acts.edit({ secNew: sec === 'me' && !graphOn && self() ? 'me' : 'notes', any: 1 }), who: () => Acts.edit({ secNew: /family|people|places/.test(sec) ? sec : 'people', any: 1 }) })[d.k]();
const kindNow = () => graphOn ? 'day' : { main: 'day', day: 'day', task: 'task', work: Work.kind(), me: 'page', notes: 'page' }[sec] || 'who';
/** Записано; если из планов появились задачи — сказать об этом, рядом «Отменить». */
const said = (r, t) => toast(r.made ? `${t}. ${r.made > 1 ? `Планы стали задачами: ${r.made}` : 'План стал задачей'}` : t, r.made && r.id);
/** Черновик окна: ключ, поля. Возвращает сохранённое раньше. */
function drafts(el, key, collect, rev = 0) {
  let t = 0, off = false; const put = () => { clearTimeout(t); if (!off) Store.draft.set(key, { rev, ...collect() }); };
  el.addEventListener('input', () => { el.dirty = true; clearTimeout(t); t = setTimeout(put, 300); }); el.flush = () => el.dirty && put();
  return { now: put, drop: () => { off = true; el.dirty = false; clearTimeout(t); return Store.draft.set(key, null); } };
}

/* ── Дополнить ── */
/** Слова из поля → Markdown под выбранный заголовок. */
function shape(text, h, day) {
  const lines = text.replace(/\r\n?/g, '\n').trim(), marked = /^\s*(#|[-*]\s|\d+\.\s|>)/m.test(lines);
  const body = marked || !day || !['События', 'Планы'].includes(h) ? lines : lines.split(/\n+/).map(l => (h === 'Планы' ? '- [ ] ' : '- ') + l.trim()).join('\n');
  return (h && !/^##\s/m.test(lines) ? '## ' + h + '\n' : '') + body;
}
Acts.add = async d => {
  if (!d.page && !d.day && !d.any) return kindNow() === 'task' ? Acts.newTask({}) : Acts.kind({ k: kindNow() });
  const page = d.page ? Store.get(d.page) : null; if (page && !page.day) return addTo(page);
  const start = page?.day || d.day || today(), key = 'day', old = await Store.draft.get(key), night = new Date().getHours() < 5 && (!d.day || d.any) && !page, y = new Date(); y.setDate(y.getDate() - 1); let h = old?.h || 'События';
  const el = sheet(d.any ? 'Добавить' : 'Запись', `${d.any ? kinds('day') : ''}${night ? `<div class="says">Уже за полночь. К какому дню это относится?<button type="button" data-set="${iso(y)}">Вчера, ${short(iso(y))}</button><button type="button" data-set="${today()}">Сегодня, ${short(today())}</button></div>` : ''}
    <label class="fld">День<input class="inp" type="date" id="a-day" max="${today()}" value="${start}"></label><div class="chips" role="group" aria-label="Куда записать">${DiaryText.DAY.map(x => `<button type="button" data-h="${x}" aria-pressed="${x === h}">${x}</button>`).join('')}</div>
    <textarea id="a-text" placeholder="Что было? Каждая строка станет отдельным пунктом." aria-label="Текст записи">${esc(old?.text || '')}</textarea><p class="soft" style="margin-top:8px">Допишется к этому дню, прежнее останется. Проще рассказать в чате с Claude: он сам разложит по местам.</p>
    <div class="acts"><button type="button" class="btn p" id="a-ok">Записать</button></div>`);
  const text = el.querySelector('#a-text'), day = el.querySelector('#a-day'), dr = drafts(el, key, () => ({ text: text.value, h }));
  el.addEventListener('click', e => { const b = e.target.closest('[data-h],[data-set]'); if (!b) return; if (b.dataset.set) day.value = b.dataset.set; else { h = b.dataset.h; el.querySelectorAll('[data-h]').forEach(x => x.setAttribute('aria-pressed', x === b)); } });
  const ok = el.querySelector('#a-ok'); ok.onclick = () => busy(ok, async () => {
    if (!text.value.trim()) { text.focus(); return toast('Напишите хотя бы слово'); } if (!day.value || day.value > today()) return toast('Выберите сегодняшний или прошедший день');
    const D = day.value, add = shape(text.value, h, true); dr.now();
    const r = await Store.save(() => { const p = Store.day(D); return [p ? whole(p, { body: DiaryText.merge(p.body, add, true) }) : { section: 'day', day: D, title: '', body: DiaryText.merge('', add, true) }]; }, 'Записано на сайте: ' + long(D), true);
    if (!r.ok) throw new Error('Этот день прямо сейчас меняют на другом устройстве. Попробуйте ещё раз.');
    await dr.drop(); if (sheetEl === el) shut(); sec = 'day'; q = null; month = D.slice(0, 7); if (!landed(r.pages?.[0].id)) { if (r.pages) cur = r.pages[0].id; view(duo() || document.body.dataset.view === 'list' ? 'list' : 'read'); } said(r, 'Записано');
  });
};
async function addTo(p) {
  const key = 'add' + p.id, old = await Store.draft.get(key), heads = DiaryText.parts(p.body).map(x => x.h).filter(Boolean); let h = heads.includes(old?.h) ? old.h : '';
  const el = sheet('Дополнить: ' + p.title, `${heads.length ? `<div class="chips" role="group" aria-label="Куда записать">${['', ...heads].map(x => `<button type="button" data-h="${esc(x)}" aria-pressed="${x === h}">${esc(x || 'В начало')}</button>`).join('')}</div>` : ''}<textarea id="a-text" placeholder="Что добавить?" aria-label="Текст">${esc(old?.text || '')}</textarea><div class="acts"><button type="button" class="btn p" id="a-ok">Записать</button></div>`);
  const text = el.querySelector('#a-text'), dr = drafts(el, key, () => ({ text: text.value, h }));
  el.addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b) { h = b.dataset.h; el.querySelectorAll('[data-h]').forEach(x => x.setAttribute('aria-pressed', x === b)); } });
  const ok = el.querySelector('#a-ok'); ok.onclick = () => busy(ok, async () => {
    if (!text.value.trim()) { text.focus(); return toast('Напишите хотя бы слово'); } dr.now();
    const r = await Store.save(() => { const x = Store.get(p.id); if (!x) throw new Error('Страницу удалили на другом устройстве.'); return [whole(x, { body: DiaryText.merge(x.body, shape(text.value, h)) })]; }, 'Дополнено на сайте: ' + p.title, true);
    if (!r.ok) throw new Error('Страницу прямо сейчас меняют на другом устройстве. Попробуйте ещё раз.'); await dr.drop(); if (sheetEl === el) shut(); draw(); toast('Записано');
  });
}

/* ── Править и новая страница ── */
Acts.edit = async d => {
  if (d.page && Store.get(d.page)?.section === 'work') return Work.edit(Store.get(d.page));
  const p = d.page ? Store.get(d.page) : null, own = p?.own || d.own || 0, hash = !p && Tags.clean(d.tag), chap = !!own, section = p?.section || (d.secNew === 'self' ? 'me' : d.secNew), me = d.secNew === 'self', key = p ? 'edit' + p.id : 'new' + (own ? 'chapter' + own : d.secNew), old = await Store.draft.get(key), from = p || { title: me ? 'Обо мне' : '', note: '', names: [], body: hash ? `#${hash}\n\n` : '', section, rev: 0 };
  const v = old ? { ...from, ...old, names: old.names } : from, person = /family|people/.test(section) || p?.self || me;
  const name = d.any ? 'Добавить' : p ? 'Правка' : me ? 'О себе' : chap ? 'Новая глава: ' + nameOf(Store.get(own)) : NEW[section] || 'Новое место', call = p?.day ? 'Название дня' : person ? 'Имя' : 'Название';
  const el = sheet(name, Editor.form({ head: p || d.any ? '' : name, open: !p && !(section === 'notes' && !chap), top: `${d.any ? kinds(person ? 'who' : 'page') : ''}${old ? '<div class="says">Это ваш несохранённый текст<button type="button" id="e-reset">Сбросить</button></div>' : ''}`,
    title: `<input class="inp big" id="e-title" ${p ? '' : 'data-f'} maxlength="120" value="${esc(v.title)}" placeholder="${call}" aria-label="${call}">`,
    props: `${p?.day ? '' : `<label class="fld">${person ? 'Кто это' : 'О чём, одной строкой'}<input class="inp" id="e-note" maxlength="300" value="${esc(v.note)}"></label>`}
    ${p?.day || section === 'places' ? '' : `<div class="pair">${person ? `<label class="fld">Годы жизни<input class="inp" id="e-years" maxlength="20" value="${esc(v.years || '')}" placeholder="1958 или 1930–2004"></label><div class="fld">Пол<div class="chips two-b" id="e-sex">${[['m', 'Мужской'], ['f', 'Женский']].map(x => `<button type="button" data-x="${x[0]}" aria-pressed="${v.sex === x[0]}">${x[1]}</button>`).join('')}</div></div>` : `<label class="fld">${chap ? 'Годы' : 'Когда это было'}<input class="inp" id="e-years" maxlength="20" value="${esc(v.years || '')}" placeholder="${chap ? '2008–2015' : 'май 2019 или 2008–2015'}"></label>`}</div>`}
    ${p?.day ? '' : `<label class="fld">${person ? 'Как ещё называют, через запятую' : 'Другие названия, через запятую'}<input class="inp" id="e-names" value="${esc(v.names.join(', '))}"></label>${chap || me || p?.self ? '' : `<label class="fld">Раздел<select class="inp" id="e-sec">${[...SEC.filter(s => !/day|work|task/.test(s[0])), ['places', 'Места']].map(s => `<option value="${s[0]}" ${s[0] === v.section ? 'selected' : ''}>${s[1]}</option>`).join('')}</select></label>`}${me || p?.self ? '' : `<label class="check"><input type="checkbox" id="e-hid" ${v.hidden ? 'checked' : ''}><span><b>Личное</b><small>Не видно в списках, поиске и на графе, пока не включите показ. Claude не открывает без вашей прямой просьбы.</small></span></label>`}`}
    ${p ? '<button type="button" class="btn bad" id="e-del">Удалить</button>' : ''}`,
    text: `<textarea id="e-body" maxlength="200000" aria-label="Текст">${esc(v.body)}</textarea>`, ok: '<button type="button" class="btn p" id="e-ok">Сохранить</button>' }), 'page');
  const val = id => el.querySelector(id)?.value ?? '', take = () => ({ title: val('#e-title').trim(), note: val('#e-note').trim(), names: val('#e-names').split(',').map(x => x.trim()).filter(Boolean), body: val('#e-body').trim(), section: p?.day ? 'day' : val('#e-sec') || section, years: val('#e-years').trim(), sex: el.querySelector('#e-sex [aria-pressed=true]')?.dataset.x || '', own: own || null, self: me || !!p?.self, hidden: !!el.querySelector('#e-hid')?.checked }); el.querySelector('#e-sex')?.addEventListener('click', e => { const b = e.target.closest('button'); if (b) for (const x of b.parentNode.children) x.setAttribute('aria-pressed', x === b && x.getAttribute('aria-pressed') !== 'true'); });
  let base = old && p ? old.rev : from.rev; const dr = drafts(el, key, take, base); Editor.mount(el, { fresh: !p, page: p, section, tags: section === 'notes' });
  if (old) el.querySelector('#e-reset').onclick = async () => { await dr.drop(); shut(); Acts.edit(d); };
  const ok = el.querySelector('#e-ok'); ok.onclick = () => busy(ok, async () => {
    const x = take(); if (!x.title && !p?.day) { el.querySelector('#e-title').focus(); return toast(person ? 'Как зовут?' : 'Нужно название'); }
    const twin = p?.day ? null : Store.all().find(y => !y.day && y.section !== 'work' && y.id !== p?.id && (y.own || null) === x.own && DiaryText.norm(y.title) === DiaryText.norm(x.title)); if (twin) return toast(`Страница «${twin.title}» уже есть`);
    dr.now(); const send = b => Store.save(() => [...(p && x.section !== p.section ? Store.all().filter(c => c.own === p.id).map(c => whole(c, { section: x.section })) : []), p ? whole(p, { ...x, base: b, ...(x.years !== p.years ? { dates: DiaryDates.reset(p) } : {}) }) : d.about ? { ...x, links: [{ to: d.about, kind: 'about' }] } : x], (p ? 'Исправлено на сайте: ' : 'Создано на сайте: ') + (p?.day ? long(p.day) : x.title));
    let r = await send(base);
    if (!r.ok) {
      const now = p && Store.get(p.id); if (!now) throw new Error(p ? 'Страницу удалили на другом устройстве.' : 'Страница с таким названием уже есть.'); if (r.taken) throw new Error('Страница с таким названием уже есть.');
      if (!await KuArcade.confirm('Пока вы правили, её изменил Claude или другое устройство. Записать ваш вариант? Нынешний останется в прежних версиях.', { title: 'СТРАНИЦА ИЗМЕНИЛАСЬ', ok: 'Записать мой', cancel: 'Отмена' })) return;
      r = await send(now.rev); if (!r.ok) throw new Error('Страница снова изменилась. Попробуйте ещё раз.');
    }
    await dr.drop(); if (sheetEl === el) shut(); const id = r.pages.at(-1).id; if (landed(id)) return said(r, x.hidden && !Store.priv ? 'Сохранено. Страница личная: показать можно через «Ещё»' : 'Сохранено'); cur = id; if (!p?.day && !d.about) sec = x.section; if (x.hidden && !Store.priv) { cur = 0; view('list'); return toast('Сохранено. Страница личная: показать можно через «Ещё»'); } view('read'); said(r, 'Сохранено');
  });
  const del = el.querySelector('#e-del'); if (del) del.onclick = async () => {
    if (!await KuArcade.confirm(`«${headOf(p)}» исчезнет из дневника${Store.all().some(c => c.own === p.id) ? ' вместе с главами' : ''}. Вернуть можно 30 дней: «Ещё» → «Что менялось».`, { title: 'УДАЛИТЬ СТРАНИЦУ?', ok: 'Удалить', cancel: 'Отмена', danger: true })) return;
    busy(del, async () => { const now = Store.get(p.id), r = await Store.save(() => [whole(now || p, { gone: true }), ...Store.all().filter(c => c.own === p.id).slice(0, 50).map(c => whole(c, { gone: true }))], 'Удалено на сайте: ' + headOf(p)); if (!r.ok) throw new Error('Страница только что изменилась. Посмотрите её ещё раз.'); await dr.drop(); shut(); if (!landed(0)) { cur = 0; view('list'); } toast('Удалено', r.id); });
  };
};
/** Отметить дело прямо на странице. */
Acts.tick = async (d, btn) => {
  const p = Store.get(cur), n = +d.line, was = p.body.split('\n')[n];
  await busy(btn, async () => { const r = await Store.save(() => { const x = Store.get(p.id), l = (x?.body || '').split('\n'); if (l[n] !== was) throw new Error('Страница только что изменилась. Посмотрите её ещё раз.'); l[n] = was.replace(/\[([ xXхХ])\]/, (m, c) => c === ' ' ? '[x]' : '[ ]'); return [whole(x, { body: l.join('\n') })]; }, 'Отмечено дело: ' + headOf(p), true); if (!r.ok) throw new Error('Не получилось, попробуйте ещё раз.'); });
  draw(); $(`:is(#read,#card) [data-line="${n}"]`)?.focus({ preventScroll: true });
};

/** Нажали на тег: в тексте, в списке или в дереве. На телефоне «Назад» вернёт к странице, где его нажали. */
Acts.tagGo = (d, b) => { const was = b?.closest('#read,#card') && !duo() ? cur : 0; shut(); hush(); graphOn = false; q = null; peek = false; sec = 'notes'; tab.notes = 'tags'; Tags.open(d.tag, was); view('list'); };
Acts.copyCode = async (d, b) => {
  const t = b.closest('.code').querySelector('code').textContent; let ok = true;
  try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; (sheetEl?.querySelector('.sheet') || document.body).append(a); a.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } a.remove(); b.focus({ preventScroll: true }); }
  toast(ok ? 'Код скопирован' : 'Не получилось скопировать: выделите текст вручную');
};
/** Сноска: к её тексту внизу страницы. */
Acts.foot = (d, b) => { const e = b.closest('.md')?.querySelector(`[data-foot="${+d.n}"]`); if (!e) return; e.scrollIntoView({ block: 'center', behavior: Motion.still() ? 'auto' : 'smooth' }); e.focus({ preventScroll: true }); };

/* ── Прежние версии и журнал ── */
const load = '<p class="soft">Загружаем…</p>', inSheet = (el, html) => { if (sheetEl === el) el.querySelector('.in-sheet').innerHTML = html; };
const secret = x => x.pages?.some(p => Store.secret(p.id)) || !Store.priv && x.tasks?.some(t => t.hidden), who = x => x.claude ? 'Claude' : 'Вы', what = n => esc(n.replace(/ на сайте(?=:)/, ''));
Acts.hist = async () => {
  const p = Store.get(cur), el = sheet('Прежние версии', load);
  try {
    const l = (await KuCloud.rpc('diary_log', { p_page: p.id, p_limit: 60 })), rows = l.map((x, i) => `<div class="ver"><div><b>${esc(when(x.at))}</b><br><small>${who(x)}. ${what(x.note)}</small></div>${x.before ? `<button type="button" class="btn" data-v="${i}">Что было до</button>` : ''}</div>`).join('');
    inSheet(el, rows + '<p class="soft" style="margin-top:10px">Хранятся тексты пятидесяти последних версий.</p>');
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-v]'); if (!b) return; const x = l[b.dataset.v], v = x.before;
      const s = sheet(`До ${when(x.at)}`, `<h3 style="margin-top:0">${esc(v.title || 'Без названия')}</h3><div class="md">${md(v.body) || '<p class="soft">Страница была пустая</p>'}</div><div class="acts"><button type="button" class="btn p" id="v-ok">Вернуть эту версию</button><button type="button" class="btn" data-act="hist">Назад к списку</button></div>`), ok = s.querySelector('#v-ok');
      ok.onclick = () => busy(ok, async () => { const now = Store.get(p.id); if (!now) throw new Error('Страницу удалили.'); const r = await Store.save(() => [whole(now, { title: v.title, note: v.note, names: v.names, body: v.body })], 'Возвращена версия на сайте: ' + headOf(p)); if (!r.ok) throw new Error(r.taken ? 'Страница с прежним названием уже есть.' : 'Страница только что изменилась. Попробуйте ещё раз.'); shut(); draw(); toast('Версия возвращена'); });
    });
  } catch (e) { inSheet(el, `<p>${esc(e.message)}</p>`); }
};
Acts.log = async () => {
  const el = sheet('Что менялось', load);
  try {
    const l = await KuCloud.rpc('diary_log', { p_limit: 60 });
    inSheet(el, l.length ? l.map(x => `<div class="ver"><div><b>${secret(x) ? 'Личная страница' : what(x.note)}</b><br><small>${who(x)}, ${esc(when(x.at))}${x.undone && !x.note.startsWith('Отменено') ? ', отменено' : ''}</small></div>${x.undone ? '' : `<button type="button" class="btn" data-act="undo" data-id="${x.id}">Отменить</button>`}</div>`).join('') : '<p>Пока ничего.</p>');
  } catch (e) { inSheet(el, `<p>${esc(e.message)}</p>`); }
};
Acts.undo = async (d, btn) => {
  if (!await KuArcade.confirm('Всё станет таким, каким было до этого действия.', { title: 'ОТМЕНИТЬ?', ok: 'Отменить действие', cancel: 'Нет' })) return;
  await busy(btn, async () => { await Store.undo(+d.id); draw(); toast('Отменено'); Acts.log(); });
};

/* ── Меню ── */
Acts.menu = () => { const b = (a, i, t, s = '', on = false) => `<button type="button" class="lnb" ${a} ${on ? 'aria-current="page"' : ''}>${ic(i)}<span class="txt"><b>${t}</b>${s ? `<small>${s}</small>` : ''}</span></button>`;
  sheet('Ещё', (wide.matches ? '' : SEC.filter(s => !TABS.includes(s[0])).map(s => b(`data-sec="${s[0]}"`, s[2], s[1], '', sec === s[0] && !graphOn)).join('') + b('id="net" data-act="net"', 'graph', 'Граф связей', '', graphOn) + b('data-act="line"', 'sort', 'Хронология') + '<hr>')
    + b('data-act="theme"', 'theme', 'Тема', KuTheme.list.find(t => t.id === KuTheme.get()).name) + b('data-act="voice"', 'sound', 'Голос', KuVoice.good() ? KuVoice.names[KuVoice.set.voice] : 'Кто читает записи вслух') + b('data-act="log"', 'hist', 'Что менялось', 'Отменить и вернуть, как было') + b('data-act="code"', 'lock', 'Код на вход', 'Спрашивать перед открытием') + b('data-act="claude"', 'chat', 'Рассказать через Claude', 'Записывает с ваших слов') + b('data-act="zip"', 'save', 'Выгрузить дневник', 'Все записи одним архивом') + (Store.hidden() ? b('data-act="priv"', 'me', Store.priv ? 'Скрыть личное' : 'Показать личное') : ''), 'pop'); };
Acts.voice = () => { shut(); KuVoice.sheet(); };
/** Прочитать страницу вслух; второе нажатие — закончить. */
Acts.hear = d => {
  const id = d.hear; if (KuVoice.reading === id) { KuVoice.close(); return; }
  if (!KuVoice.read(() => hearPage(id), { key: id, parts: '.dayh small,header h2,.md :is(p,li,h2,h3,h4,blockquote,tr)' })) toast(window.speechSynthesis || KuVoice.good() ? 'Читать здесь нечего' : 'На этом устройстве нет голоса'); hearMark();
};
Acts.theme = () => { shut(); KuArcade.theme(); };
Acts.priv = () => { Store.priv = !Store.priv; shut(); draw(); toast(Store.priv ? 'Личное видно, пока дневник открыт' : 'Личное скрыто'); };
Acts.code = () => { shut(); KuLock.settings(); };
Acts.zip = () => {
  const used = new Set(), name = s => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'Без названия', files = Store.all().map(p => {
    let f = p.day ? `Дни/${p.day.slice(0, 4)}/${p.day}` : Work.isNote(p) ? `Работа/${name(Store.get(p.own).title)}/${p.work.on || ''} ${name(p.title)}` : `${secName(p.section)}/${p.own && Store.get(p.own) ? name(Store.get(p.own).title) + '/' : ''}${name(p.title)}`; for (let n = 2, b = f; used.has(f.toLowerCase()); n++) f = `${b} ${n}`; used.add(f.toLowerCase());
    const tied = p.day ? '' : linksOf(p).map(l => { const o = other(l, p); return `- ${o.title}: ${[l.kind === 'about' ? 'заметка' : l.kind === 'place' ? l.word || 'место' : wordOf(l, o), l.since && 'с ' + l.since, l.note].filter(Boolean).join(', ')}`; }).join('\n');
    const words = p.words.length ? '\n\n---\n\n## Моими словами\n' + p.words.map(w => `\n**${new Date(w.at).toLocaleString('ru')}**\n${w.text}\n`).join('') : '';
    return [f + '.md', `# ${p.day ? long(p.day) + (p.title ? '. ' + p.title : '') : p.title}\n${[p.work.on && long(p.work.on), p.years, p.note].filter(Boolean).map(x => '\n' + x + '\n').join('')}\n${p.body}${tied ? '\n\n## Связи\n' + tied : ''}${words}\n`];
  });
  const pages = files.length; if (Store.tasks.length) files.push(['Задачи.md', Work.text()]);
  if (!files.length) return toast('Скачивать пока нечего');
  const a = document.createElement('a'); a.href = URL.createObjectURL(zipOf(files)); a.download = `Мой дневник ${today()}.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); shut(); toast('Скачано страниц: ' + pages);
};
Acts.claude = async () => {
  const el = sheet('Claude', load), url = location.origin + '/api/mcp'; let g = [], err = '';
  try { g = await KuCloud.rpc('connect_list'); } catch (e) { err = e.message; }
  const mine = g.filter(x => x.scope.includes('diary')), rest = g.length - mine.length;
  inSheet(el, `${err ? `<p>${esc(err)}</p>` : ''}${mine.map(x => `<div class="ver"><div><b>${esc(x.name)}</b><br><small>${x.scope.includes('finance') ? 'Мой учёт и Мой дневник' : 'Мой дневник'}, с ${esc(when(x.at))}</small></div><button type="button" class="btn bad" data-act="off" data-id="${x.id}" data-both="${x.scope.includes('finance') ? 1 : ''}">Отключить</button></div>`).join('')}
    ${rest ? '<div class="says">Есть подключение только к «Моему учёту». Чтобы открыть Claude и дневник, отключите KuApp в настройках коннекторов Claude, подключите снова и отметьте «Мой дневник».</div>' : ''}
    <h3>${mine.length ? 'Как подключить ещё' : 'Как подключить'}</h3><ol class="steps"><li>Скопируйте адрес.</li><li>На claude.ai откройте «Настройки» → «Коннекторы» и добавьте свой коннектор с этим адресом.</li><li>Нажмите «Подключить», войдите в KuApp, отметьте «Мой дневник» и выберите «Разрешить».</li></ol>
    <label class="fld">Адрес<input class="inp" id="c-url" readonly value="${esc(url)}"></label><div class="acts"><button type="button" class="btn p" data-act="copy">Скопировать адрес</button></div>
    <h3>Как рассказывать</h3><p>«Запиши в дневник: сегодня…», «Дополни вчерашний день», «Расскажу о маме», «Когда мы ездили на озеро?». Новое записывается сразу. Исправить и удалить Claude может только после вашего «да».</p>`);
};
Acts.copy = async () => { const i = $('#c-url'); try { await navigator.clipboard.writeText(i.value); } catch { i.select(); document.execCommand('copy'); } toast('Адрес скопирован'); };
Acts.off = async (d, btn) => {
  if (!await KuArcade.confirm(`Claude больше не увидит ${d.both ? 'ни дневник, ни учёт' : 'дневник'} и не сможет ничего записать. Уже записанное останется.`, { title: 'ОТКЛЮЧИТЬ ДОСТУП?', ok: 'Отключить', cancel: 'Отмена', danger: true })) return;
  busy(btn, async () => { await KuCloud.rpc('connect_revoke', { p_id: +d.id }); toast('Доступ отключён'); Acts.claude(); });
};
