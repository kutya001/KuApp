'use strict';
/* «Входящие»: присланное через «Поделиться», открытый файл .md или .txt. Лежит на устройстве (KuShare, platform/js/share.js), пока владелец не решит:
 * заметка, задача или в сегодняшний день. Само ничего не записывается. Первая часть — разбор присланного, без экрана; вторая — окна. */
globalThis.DiaryInbox = (() => {
  const CHARS = 200000, NOTE = 4000, HEAD = 120, n1 = s => String(s ?? '').replace(/\r\n?/g, '\n'), flat = s => String(s ?? '').replace(/[\s[\]|]+/g, ' ').trim();
  const BAD = {
    big: 'Файл больше одного мегабайта. Страница дневника вмещает до 200 тысяч знаков: разделите файл на части.', long: 'Здесь больше 200 тысяч знаков, страница дневника столько не вмещает. Разделите текст на части.',
    binary: 'Это не текст. Дневник принимает файлы .md и .txt.', empty: 'Файл пустой.'
  };
  /** Байты → текст. UTF-8 (с меткой и без), UTF-16 с меткой, windows-1251. Не текст — null. */
  function decode(data) {
    const b = new Uint8Array(data), by = (code, fatal) => new TextDecoder(code, { fatal }).decode(b), odd = s => (s.match(/[\0-\x08\x0e-\x1a\x1c-\x1f\x7f-\x9f\ufffd]/g) || []).length; let t = null;
    if (b[0] === 0xff && b[1] === 0xfe) t = by('utf-16le'); else if (b[0] === 0xfe && b[1] === 0xff) t = by('utf-16be');
    else if (b.includes(0)) return null;
    else try { t = by('utf-8', true); } catch { t = by('windows-1251'); if ((t.match(/[А-яЁёA-Za-z0-9\s.,!?:;()"'«»„“”…—–№%+*/=_#<>@&$~^{}\\[\]|`-]/g) || []).length < t.length * .9) return null; }
    return t.includes('\0') || odd(t) > t.length * .005 ? null : n1(t).replace(/^\ufeff/, '').replace(/[\0-\x08\x0e-\x1f\x7f]/g, '');
  }
  const bare = s => s.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  /** Свойства YAML в начале файла: название и теги берём, остальное остаётся в тексте как было. */
  function front(text) {
    const m = /^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text); if (!m || !/^[\w-]+:/m.test(m[1])) return { title: '', tags: [], text };
    let title = '', tags = [], list = false; const rest = [];
    for (const l of m[1].split('\n')) {
      let x; if (list && (x = /^\s*-\s+(.+)/.exec(l))) { tags.push(x[1]); continue; } list = false;
      if (!title && (x = /^title:\s*(.+)/i.exec(l)) && !/^[|>]/.test(x[1])) title = bare(x[1]);
      else if (x = /^tags?:\s*(.*)/i.exec(l)) { if (x[1].trim()) tags.push(...x[1].replace(/^\s*\[|\]\s*$/g, '').split(',')); else list = true; } else rest.push(l);
    }
    return { title, tags: [...new Set(tags.map(t => bare(t).replace(/^#/, '')).filter(Boolean))], text: (rest.some(l => l.trim()) ? '---\n' + rest.join('\n') + '\n---\n\n' : '') + text.slice(m[0].length).replace(/^\n+/, '') };
  }
  /** Файл → название и текст. Название: YAML title, иначе первый заголовок, иначе имя файла. Заголовок, ставший названием, из текста уходит. */
  function parse(name, text) {
    const f = front(n1(text)), L = f.text.split('\n'), words = s => flat(s.replace(/\*\*|__|`|~~/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')); let at = -1, end = 0, head = '', fence = '', lead = true;
    for (let i = f.text.startsWith('---\n') ? L.indexOf('---', 1) + 1 : 0; i < L.length && at < 0; i++) {
      const l = L[i], q = /^\s{0,3}(`{3,}|~{3,})/.exec(l); if (q) { fence = fence ? q[1][0] === fence[0] && q[1].length >= fence.length ? '' : fence : q[1]; lead = false; continue; } if (fence || !l.trim()) continue;
      const m = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l); if (m && (lead || m[1].length === 1)) { at = i; end = i + 1; head = words(m[2]); } else if (lead && /^ {0,3}=+\s*$/.test(L[i + 1] || '')) { at = i; end = i + 2; head = words(l); }
      lead = false;
    }
    const title = flat(f.title) || head || flat(String(name ?? '').replace(/^.*[\\/]/, '').replace(/\.(md|markdown|txt|text)$/i, '')) || 'Без имени';
    if (at >= 0 && head && flat(title).toLowerCase() === head.toLowerCase()) L.splice(at, end - at);
    return { title: title.slice(0, HEAD), text: L.join('\n').replace(/^\s*\n/, '').trimEnd(), tags: f.tags };
  }
  const URLS = /https?:\/\/[^\s<>"]+/g, same = (a, b) => flat(a).toLowerCase() === flat(b).toLowerCase();
  /** «Поделиться» из программы → название и текст. Android кладёт ссылку в text, а не в url. */
  function message(x) {
    let text = n1(x.text).trim(), title = flat(x.title), url = /^https?:\/\/\S+$/.test((x.url || '').trim()) ? x.url.trim() : ''; if (!url && x.url) text = (text + '\n' + x.url).trim();
    if (!url) { const l = [...new Set((text.match(URLS) || []).map(u => u.replace(/[.,;:!?»”]+$/, '')))]; if (l.length === 1) url = l[0]; }
    const rest = url ? text.split(url).join('').replace(/(^|[ \t]+)[.,;:]*$/gm, '').trim() : text, first = rest.split('\n')[0].trim(), cut = first.length > 80 ? first.slice(0, 80).replace(/\s+\S*$/, '') + '…' : first;
    if (/^https?:\/\//.test(title)) title = '';
    if (!url) { title ||= flat(cut); return { title: title.slice(0, HEAD) || 'Без названия', text: same(title, first) && rest.includes('\n') ? rest.slice(rest.indexOf('\n')).trim() : rest, tags: [] }; }
    let host = url; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch {}
    title = (title || flat(cut) || host).slice(0, HEAD); const body = same(rest, title) ? '' : same(first, title) ? rest.slice(first.length).trim() : rest;
    return { title, text: (body ? body + '\n\n' : '') + `[${title}](${url.replace(/\(/g, '%28').replace(/\)/g, '%29')})`, tags: [] };
  }
  /** Запись «Входящих» → { title, text, tags } или { bad }. Правка владельца главнее. */
  function open(u) {
    if (u.bad) return { title: u.name || '', text: '', tags: [], bad: u.bad }; let r;
    if (u.kind === 'file') { const t = decode(u.data); if (t === null) return { title: u.name, text: '', tags: [], bad: 'binary' }; if (!t.trim()) return { title: u.name, text: '', tags: [], bad: 'empty' }; r = parse(u.name, t); } else r = message(u);
    if (r.text.length > CHARS) return { ...r, text: '', bad: 'long' }; return { ...r, ...u.edit };
  }
  /** Что дописать в день. Одна строка — пункт «Событий». Длинное — под подзаголовком: чужие «## Мысли» не должны попасть в «Мысли» владельца. */
  function day({ title, text }) {
    const t = text.trim(), T = flat(title), one = !t.includes('\n') && !/^\s*(#|[-*>|]|\d+\.\s|`{3})/.test(t);
    if (!t || one) return '## События\n- ' + (!t ? T : !T || DiaryText.norm(DiaryText.plain(t)).startsWith(DiaryText.norm(T).replace(/…$/, '')) ? t : `${T}: ${t}`);
    let fence = ''; return `## События\n${T ? `### ${T}\n` : ''}` + t.split('\n').map(l => { const q = /^\s{0,3}(`{3,}|~{3,})/.exec(l); if (q) fence = fence ? '' : q[1]; return fence ? /^##\s/.test(l) ? ' ' + l : l : l.replace(/^#{1,2}(?=\s)/, '###'); }).join('\n');
  }
  /** Задача: название и примечание. Ссылка в примечании — обычным адресом: его видно целиком и легко скопировать. */
  function task({ title, text }) {
    const note = text.trim().replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, a, u) => same(a, title) ? u : `${a}: ${u}`); return { title: flat(title).slice(0, 200), note: same(note, title) ? '' : note };
  }
  /** Уже записано этим же нажатием? s — что и куда отправляли: связь оборвалась или страницу закрыли раньше ответа. */
  function done(s, S) {
    if (!s) return false; if (s.to === 'task') return S.tasks.some(t => t.title === s.title && (t.note || '') === s.note);
    if (s.to === 'note') return S.all.some(p => !p.day && !p.own && p.title === s.title && p.body.trim() === s.text.trim());
    const has = new Set((S.all.find(p => p.day === s.day)?.body || '').split('\n').map(l => l.trim())), L = day(s).split('\n').slice(1).map(l => l.trim()).filter(l => l && !/^[-*]\s+\[ \]/.test(l)); return L.length > 0 && L.every(l => has.has(l));
  }
  /** Название, которого ещё нет: «План», «План 2»… */
  function free(title, taken) { let t = title, n = 1; while (taken.has(DiaryText.norm(t))) t = `${title.slice(0, HEAD - 5)} ${++n}`; taken.add(DiaryText.norm(t)); return t; }
  return { CHARS, NOTE, BAD, decode, parse, message, open, day, task, done, free, flat };
})();

/* ── Экран ── */
if (globalThis.document) window.KuInbox = (() => {
  const D = DiaryInbox, LAST = 'kuapp_device_share', TO = [['note', 'Заметка'], ['task', 'Задача'], ['day', 'В сегодняшний день']];
  let box = [], lock = false, looking = Promise.resolve();
  const db = new Promise((ok, no) => { if (window.KuShare) return ok(KuShare); const s = document.createElement('script'); s.src = '../../platform/js/share.js'; s.onload = () => ok(KuShare); s.onerror = () => no(new Error('Не загрузилось хранилище присланного')); document.head.append(s); }); db.catch(() => {});
  const tags = () => typeof Tags === 'undefined' ? null : Tags, ready = () => !!Store.pid && /ok|offline/.test(Store.state) && !KuLock.on, host = () => { try { return window.parent !== window && window.parent.KuShare || null; } catch { return null; } };
  const last = () => { try { const v = localStorage.getItem(LAST); return TO.some(x => x[0] === v) ? v : 'note'; } catch { return 'note'; } }, remember = v => { try { localStorage.setItem(LAST, v); } catch {} };
  const label = u => u.kind === 'file' ? `Файл «${u.name}»` : /https?:\/\//.test(u.url + u.text) ? 'Ссылка' : 'Текст', count = n => `${n} ${plural(n, 'запись', 'записи', 'записей')}`;
  const offline = e => e.code === 'OFFLINE', world = () => ({ all: Store.all(), tasks: Store.tasks });
  /** Присланное с тегами: строка «#один #два» в начале текста и tags: из свойств собираются в поле. */
  const read1 = u => { const r = D.open(u), T = tags(); if (r.bad || u.edit || !T) return r; return { ...r, text: T.put(r.text, []), tags: [...new Set([...r.tags, ...T.split(r.text).own])] }; };
  /** Текст с тегами: у заметки их ставит Tags, в дне и задаче — одной строкой в конце. Набранную руками строку тегов не теряем. */
  const noted = (text, l) => { const T = tags(); return T ? T.put(text, [...new Set([...l, ...T.split(text).own])]) : l.length ? [text, l.map(t => '#' + t.replace(/\s+/g, '-')).join(' ')].filter(Boolean).join('\n\n') : text; }, tail = (text, l) => l.length ? [text, l.map(t => '#' + t.replace(/\s+/g, '-')).join(' ')].filter(Boolean).join(text.includes('\n') ? '\n\n' : ' ') : text;

  /** Перечитать «Входящие». Чужого аккаунта не видно; присланное до входа достаётся тому, кто вошёл. */
  const look = () => looking = looking.then(async () => {
    const S = await db, pid = Store.pid, list = pid ? (await S.list()).filter(u => !u.pid || u.pid === pid) : []; for (const u of list) if (!u.pid) { u.pid = pid; await S.save(u); }
    box = list; place(); const h = host(); if (h?.due && ready()) { h.due = false; if (box.length) show(); }
  }).catch(() => {});

  /* ── Строка на «Главном» и в «Заметках» ── */
  const L = $('#list'); let y = 0, at = '';
  L.addEventListener('scroll', () => { y = L.scrollTop; }, { passive: true });
  function place() {
    const here = q === null && !graphOn && (sec === 'main' || sec === 'notes') && !document.body.classList.contains('blanked'), n = box.length, wait = box.filter(u => u.wait).length;
    const row = n ? `<button type="button" class="lnb isle" data-act="inbox">${ic('save')}<span class="txt"><b>Вам прислали: ${n}</b><small>${wait ? 'Не записано: не было связи' : 'Решите, куда записать'}</small></span>${ic('next')}</button>` : '', file = sec === 'notes' ? `<button type="button" class="add" data-act="inboxFile">${ic('note')}Открыть файл .md или .txt</button>` : '', html = here ? row + file : Store.state === 'guest' && host()?.due ? '<div class="says">Присланное лежит на этом устройстве. Войдите, и оно откроется.</div>' : '';
    let e = L.querySelector(':scope>.inb'); if (!html) return e?.remove(); const keep = at === sec && y; at = sec;
    if (!e) { e = document.createElement('div'); e.className = 'inb'; const to = L.querySelector(':scope>.seg') || L.querySelector(':scope>.home')?.previousElementSibling || L.querySelector(':scope>.ptop'); to ? to.after(e) : L.prepend(e); if (keep) L.scrollTop = y; }
    if (e.html !== html) e.innerHTML = e.html = html;
  }
  new MutationObserver(place).observe(L, { childList: true });

  /* ── Окна ── */
  const show = () => { if (!box.length) { shut(); return toast('Всё разобрано'); } box.length === 1 ? one(box[0]) : many(); };
  function many() {
    const list = box.map(u => [u, read1(u)]), good = list.filter(x => !x[1].bad), el = sheet('Что прислали', `<p class="soft">Выберите запись, чтобы решить, куда её записать.</p><div class="isle lns inb-l">${list.map(([u, r], i) => `<button type="button" class="lnb" data-u="${u.id}" ${i ? '' : 'data-f'}>${ic(u.kind === 'file' ? 'note' : 'link')}<span class="txt"><b>${esc(r.title)}</b><small>${esc(label(u) + (r.bad ? ', не подходит' : u.wait ? ', ждёт связи' : ''))}</small></span>${ic('next')}</button>`).join('')}</div>
      <div class="acts">${good.length ? `<button type="button" class="btn p" id="i-all">Сохранить всё заметками: ${good.length}</button>` : ''}<button type="button" class="btn" data-act="shut">Решу позже</button></div>`);
    el.addEventListener('click', e => { const b = e.target.closest('[data-u]'); if (b) one(box.find(u => u.id === +b.dataset.u)); });
    const ok = el.querySelector('#i-all'); if (ok) ok.onclick = () => run(ok, () => all(good.map(x => x[0]), el));
  }
  function one(u) {
    const r = read1(u), from = u.from ? `<div class="says">Это прислал сайт ${esc(u.from)}. Если вы им не делились, удалите.</div>` : '', later = '<button type="button" class="btn" id="i-later">Решу позже</button><button type="button" class="btn bad" id="i-del">Удалить</button>', back = box.length > 1 ? `<button type="button" class="btn q" id="i-back">${ic('back')}Все присланные</button>` : '', what = `<p class="soft inb-w">${esc(`${label(u)}, ${near(iso(new Date(u.at)))}`)}</p>`;
    let to = last(), own = !!u.edit?.own, see = !own && (u.kind === 'file' || /\]\(http/.test(r.text)), mark = r.tags;
    const el = sheet('Что прислали', r.bad ? `${back}${what}${from}<h3 class="inb-h">${esc(r.title)}</h3><p>${D.BAD[r.bad]}</p><div class="acts">${later}</div>` : `${back}${what}${from}<div class="says" id="i-wait" ${u.wait ? '' : 'hidden'}>Не записано: не было связи. Когда интернет вернётся, нажмите «Сохранить».</div>
      <div class="seg" role="group" aria-label="Куда записать">${TO.map(x => `<button type="button" data-to="${x[0]}" aria-pressed="${x[0] === to}" ${x[0] === to ? 'data-f' : ''}>${x[1]}</button>`).join('')}</div>
      <label class="fld"><span>Название</span><input class="inp" id="i-title" maxlength="120" autocomplete="off" value="${esc(r.title)}"></label>
      <div class="inb-t"><span id="i-cap">Текст</span><button type="button" class="btn q" id="i-see"></button></div><div class="md inb-md" id="i-md" tabindex="0" role="region" aria-label="Текст"></div><textarea id="i-text" maxlength="${D.CHARS}" aria-labelledby="i-cap">${esc(r.text)}</textarea>
      <div id="i-tags"></div><p class="soft" id="i-hint"></p><div class="acts"><button type="button" class="btn p" id="i-ok">Сохранить</button>${later}</div>`);
    const S = s => el.querySelector(s), bk = S('#i-back'); if (bk) bk.onclick = () => { el.flush?.(); many(); };
    S('#i-later').onclick = () => { shut(); toast('Лежит на «Главном», пока не решите'); };
    S('#i-del').onclick = async () => { if (!await KuArcade.confirm('Удалится только присланное на этом устройстве. В самой программе всё останется.', { title: 'УДАЛИТЬ ПРИСЛАННОЕ?', ok: 'Удалить', cancel: 'Отмена', danger: true })) return; await away([u]); next(el, 'Удалено'); };
    if (r.bad) return;
    const title = S('#i-title'), text = S('#i-text'), now = () => ({ title: title.value, text: own ? text.value : r.text, tags: mark, own });      // own — текст правили руками: при смене вида записи его не пересобираем
    let t = 0; const put = () => { clearTimeout(t); t = 0; u.edit = now(); db.then(x => x.save(u)).catch(() => {}); };
    const touch = () => { clearTimeout(t); t = setTimeout(put, 300); }; text.addEventListener('input', () => { own = true; }); el.addEventListener('input', touch); el.flush = () => { if (t) put(); };
    const T = tags(), slot = S('#i-tags'); if (T) T.field(slot, { value: mark, onchange: v => { mark = v; touch(); } });
    const draw1 = () => {
      const read = see && to !== 'task'; if (!own) text.value = to === 'task' ? D.task({ title: title.value, text: r.text }).note : r.text; el.querySelectorAll('[data-to]').forEach(b => b.setAttribute('aria-pressed', b.dataset.to === to)); slot.hidden = to !== 'note' || !T; text.hidden = read; S('#i-md').hidden = !read; S('#i-see').hidden = to === 'task';
      S('#i-see').innerHTML = read ? ic('edit') + 'Править' : ic('eye') + 'Просмотр'; S('#i-cap').textContent = to === 'task' ? 'Примечание' : 'Текст';
      if (read) { const v = text.value; S('#i-md').innerHTML = md(v.slice(0, 20000)) + (v.length > 20000 ? '<p class="soft">Дальше текст не показан, но сохранится целиком.</p>' : '') || '<p class="soft">Текста нет</p>'; }
      S('#i-hint').textContent = to === 'day' ? `Допишется в «События», ${long(today())}. Дела вида «- [ ]» станут задачами.` : to === 'task' ? 'Срок и напоминание можно поставить потом, в самой задаче.' : 'Появится в разделе «Заметки».';
    };
    el.addEventListener('click', e => { const b = e.target.closest('[data-to]'); if (b) { to = b.dataset.to; remember(to); draw1(); } }); S('#i-see').onclick = () => { see = !see; draw1(); if (!see) text.focus(); };
    S('#i-md').addEventListener('click', e => { if (e.target.closest('[data-go]')) { e.preventDefault(); e.stopPropagation(); } });      // ссылка на страницу в просмотре не уводит из окна
    const ok = S('#i-ok'); ok.onclick = () => run(ok, async () => { clearTimeout(t); t = 0; const v = now(); u.edit = v; await save(u, to, v, el); }); draw1();
  }

  /* ── Запись ── */
  /** Одно сохранение за раз: второе нажатие, пока идёт первое, ничего не делает. */
  async function run(btn, fn) {
    if (lock) return; lock = true; btn.disabled = true;
    try { await fn(); } catch (e) { KuArcade.alert(offline(e) ? 'Нет связи. Присланное осталось на этом устройстве: когда интернет вернётся, откройте его и нажмите «Сохранить».' : e.message, { title: 'Не записано' }); } finally { lock = false; btn.disabled = false; }
  }
  const away = async l => { const ids = l.map(u => u.id); await (await db).drop(ids); box = box.filter(u => !ids.includes(u.id)); place(); };
  const next = (el, t, undo) => { if (sheetEl === el) { el.flush = null; if (box.length) show(); else shut(); } if (t) toast(t, undo); };
  /** Перед отправкой пометить на устройстве, что и куда уходит: после обрыва связи узнаем, дошло ли. Запись уже разобрали в другом окне — false. */
  async function begin(u, sent) { const S = await db; if (!await S.get(u.id)) return false; u.sent = sent; u.wait = false; return S.save(u); }
  const fail = async (u, e) => { if (offline(e)) { u.wait = true; await (await db).save(u); place(); const w = document.querySelector('#i-wait'); if (w) w.hidden = false; } throw e; };
  const fresh = async l => { if (l.some(u => u.sent)) await Store.pull(); };
  async function gone(el) { await look(); next(el, 'Это уже разобрали в другом окне'); }
  async function save(u, to, v, el) {
    const title = D.flat(v.title).slice(0, 120), text = to === 'note' ? noted(v.text.trim(), v.tags) : tail(v.text.trim(), v.tags); if (!title && to !== 'day') { el.querySelector('#i-title').focus(); return toast('Нужно название'); } if (!title && !text) return toast('Писать нечего');
    await fresh([u]); if (D.done(u.sent, world())) { await away([u]); return next(el, 'Это уже записано'); }
    if (to === 'task') {
      const x = D.task({ title, text }); if (x.note.length > D.NOTE) throw new Error('Примечание задачи вмещает 4000 знаков. Сократите текст или сохраните заметкой.');
      if (!await begin(u, { to, ...x })) return gone(el); const said = Store.quick({ ...x, day: '', time: '', remind: 'none', refs: [], page: null, list: null, home: '' });
      const r = await said.catch(e => fail(u, e)); await away([u]); draw(); return next(el, r.wait ? 'Нет связи. Задача на устройстве и запишется сама' : 'Добавлено в задачи', r.id);      // без связи задача уже в очереди Store и уйдёт сама
    }
    const day = today(), body = text; if (body.length > D.CHARS) throw new Error(D.BAD.long);
    if (to === 'note' && twin(title)) { el.querySelector('#i-title').focus(); throw new Error(`Страница «${twin(title).title}» уже есть. Измените название.`); }
    if (!await begin(u, to === 'note' ? { to, title, text: body } : { to, title, text, day })) return gone(el);
    try {
      const r = to === 'note' ? await Store.save(() => [page(title, body)], 'Создано на сайте: ' + title)
        : await Store.save(() => { const p = Store.day(day), add = D.day({ title, text }); return [p ? whole(p, { body: DiaryText.merge(p.body, add, true) }) : { section: 'day', day, title: '', body: DiaryText.merge('', add, true) }]; }, 'Записано на сайте: ' + long(day), true);
      if (!r.ok) throw new Error(to === 'note' ? 'Страница с таким названием уже есть. Измените название.' : 'Этот день прямо сейчас меняют на другом устройстве. Попробуйте ещё раз.');
      await away([u]); const id = r.pages?.at(-1).id; if (!box.length && id && sheetEl === el) { el.flush = null; shut(); go(id); } else next(el, ''); said1(r, to === 'note' ? 'Заметка сохранена' : 'Записано в сегодняшний день');
    } catch (e) { await fail(u, e); }
  }
  const said1 = (r, t) => toast(r.made ? `${t}. Появились задачи: ${r.made}` : t, r.id), page = (title, body) => ({ section: 'notes', day: null, title, note: '', names: [], body, years: '', sex: '', own: null, self: false, hidden: false });
  const twin = t => Store.all().find(p => !p.day && !p.own && p.section !== 'work' && DiaryText.norm(p.title) === DiaryText.norm(t));
  /** Все подходящие — заметками, по десять за раз. Занятое название получает номер. */
  async function all(list, el) {
    await fresh(list); const old = list.filter(u => D.done(u.sent, world())); if (old.length) await away(old); const taken = new Set(Store.all().filter(p => !p.day).map(p => DiaryText.norm(p.title))); let n = 0, rest = list.filter(u => !old.includes(u)), r = null;
    while (rest.length) {
      const part = [], put = []; for (const u of rest.slice(0, 10)) { const v = read1(u), title = D.free(D.flat(v.title).slice(0, 120) || 'Без названия', taken), body = noted(v.text.trim(), v.tags); if (await begin(u, { to: 'note', title, text: body })) { part.push(u); put.push(page(title, body)); } }
      rest = rest.slice(10); if (!part.length) continue;
      try { r = await Store.save(() => put, 'Создано на сайте из присланного: ' + put.length); if (!r.ok) throw new Error('Одно из названий уже занято. Сохраните записи по одной.'); } catch (e) { for (const u of part) await fail(u, e).catch(() => {}); throw e; }
      await away(part); n += part.length;
    }
    if (!n && !old.length) return gone(el); sec = 'notes'; tab.notes = 'plain'; q = null; view('list'); next(el, `Сохранено заметками: ${n + old.length}`, n === list.length && n <= 10 ? r?.id : 0);
  }

  /* ── Открыть файл ── */
  Object.assign(Acts, {
    inbox: () => look().then(show),
    inboxFile: () => {
      const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = '.md,.markdown,.txt,text/markdown,text/x-markdown,text/plain,application/octet-stream';
      i.onchange = async () => { try { const c = await (await db).files(i.files); if (c === 'full') return toast('Во «Входящих» нет места. Сначала разберите их'); if (c === 'empty') return; await look(); show(); } catch { toast('Файл не открылся. Попробуйте ещё раз'); } }; i.click();
    }
  });
  addEventListener('diary', () => look()); addEventListener('ku-unlock', () => look()); addEventListener('focus', () => look()); document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); }); look();
  return { look, get count() { return box.length; } };
})();
