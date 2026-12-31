'use strict';
/* ===== НАБОРЫ НА ЭКРАНЕ: перечень, разделы, слова, грамматика и сравнение времён =====
 * Перечень — packs/index.json, сам набор скачивается, когда его открыли, и дальше работает без сети. */
const Sets = (() => {
  const FILES = {}; let INDEX = null, busy = null;
  const GROUPS = [['words', 'Самые нужные слова', 'От частых к редким, по пятьдесят в разделе'], ['base', 'Глаголы, времена, выражения', ''], ['job', 'Отрасли', 'Слова и рабочие фразы для своего дела']], groupOf = c => c.kind === 'words' || c.kind === 'job' ? c.kind : 'base';
  const cards = () => (INDEX?.[COURSE.code] || []).filter(c => c.n > 0), key = id => COURSE.code + '/' + id, get = id => FILES[key(id)];
  const ruled = P => P.kind === 'grammar', unitName = P => ruled(P) ? ['тема', 'темы', 'тем'] : P.kind === 'words' || P.kind === 'job' || P.kind === 'forms' ? ['слово', 'слова', 'слов'] : ['выражение', 'выражения', 'выражений'];
  async function index() { if (!INDEX) { const r = await fetch('packs/index.json'); if (!r.ok) throw new Error('нет перечня'); INDEX = await r.json(); } return INDEX; }
  /** Скачать набор и добавить его слова к известным. */
  async function load(id) {
    const code = COURSE.code, k = code + '/' + id; if (!FILES[k]) { const r = await fetch(`packs/${k}.txt`); if (!r.ok) throw new Error(r.status + ' ' + k); FILES[k] = Packs.parse(await r.text(), id); }
    if (B?.lang === code) for (const w of FILES[k].items) if (!B.extra.has(w.key)) B.extra.set(w.key, w); return FILES[k];
  }
  /** Начатые наборы — в фоне, после первого экрана: их слова участвуют в повторении. Чего нет, пропускаем. */
  async function warm() { const code = COURSE.code; try { await index(); } catch { return; } const have = new Set(cards().map(c => c.id)), n = B.extra.size; for (const id of Object.keys(S.pk)) if (have.has(id)) { try { await load(id); } catch {} if (COURSE.code !== code) return; } if (B.extra.size !== n || cards().length) { plan = null; if (S.on && !sub && $('play').hidden && $('sheet').hidden && ['today', 'sets'].includes(tab)) { const y = $('view').scrollTop; TABS[tab](); $('view').scrollTop = y; } } }
  /** Набор, которым занимались последним: строка на «Сегодня». */
  function current() {
    const id = Object.entries(S.pk).sort((a, b) => b[1] - a[1])[0]?.[0], P = id && get(id); if (!P) { const c = cards()[0]; return c && Object.keys(S.done).length ? { icon: c.icon, title: c.title, text: 'Набор слов к урокам: по семь за раз', open: () => { go('sets'); pack(c.id); } } : null; }
    const s = Packs.nextSec(S, P); return s ? { icon: P.icon, title: P.title, text: `Дальше: ${s.title}. Пройдено ${Packs.progress(S, P).pct} %`, open: () => { go('sets'); section(P, s); } } : null;
  }

  function view() {
    if (!INDEX) { $('view').innerHTML = '<div class="page"><h1>Наборы</h1><p class="soft">Загружаю…</p></div>'; index().then(() => { if (tab === 'sets' && !sub) view(); }, () => { if (tab === 'sets' && !sub) { $('view').innerHTML = '<div class="page"><h1>Наборы</h1><p class="soft">Перечень не загрузился: нужна сеть.</p><button class="btn2" id="s-again">Попробовать ещё раз</button></div>'; $('s-again').onclick = view; } }); return; }
    const l = cards(); $('view').innerHTML = `<div class="page"><h1>Наборы</h1><p class="soft">${l.length ? 'Слова и правила по темам. Память у наборов и уроков общая: узнанное само вернётся на повторение.' : 'Наборы для этого языка готовятся. Пока занимайтесь по курсу.'}</p>
      ${GROUPS.map(([g, name, text]) => { const m = l.filter(c => groupOf(c) === g); return m.length ? `<h2>${name}</h2>${text ? `<p class="soft">${text}</p>` : ''}<div class="tiles">${m.map(tile).join('')}</div>` : ''; }).join('')}</div>`;
    $('view').querySelectorAll('[data-pack]').forEach(b => b.onclick = () => pack(b.dataset.pack));
  }
  const tile = c => { const P = get(c.id), p = P ? Packs.progress(S, P).pct : S.pk[c.id] ? null : 0; return `<button data-pack="${c.id}"><i>${esc(c.icon)}</i><b>${esc(c.title)}</b><small>${many(c.n, ...unitName(c))}${p ? `, ${p} %` : p === null ? ', начат' : ''}</small>${Plan.bar(p || 0)}</button>`; };

  /* ── Набор ── */
  async function pack(id) {
    page('<p class="soft">Загружаю…</p>', () => go('sets'), 'Наборы'); const my = busy = {}; let P; try { P = await load(id); } catch { if (busy === my) page('<h1>Не загрузилось</h1><p class="soft">Нужна сеть, чтобы скачать набор в первый раз. Потом он работает и без неё.</p><button class="btn2" id="s-again">Попробовать ещё раз</button>', () => go('sets'), 'Наборы'); if ($('s-again')) $('s-again').onclick = () => pack(id); return; }
    if (busy !== my || tab !== 'sets') return; show(P);
  }
  function show(P) {
    const p = Packs.progress(S, P), nx = Packs.nextSec(S, P), due = ruled(P) ? [] : P.items.filter(w => Study.mem(S, w.key)?.[0] && Study.mem(S, w.key)[1] <= today()), un = unitName(P);
    page(`<h1>${esc(P.icon)} ${esc(P.title)}</h1><p class="soft">${esc(P.about)}</p>
      <section class="card sum"><div><b>${p.pct} %</b><span>${ruled(P) ? `Освоено тем: ${p.kept} из ${p.all}` : `Знакомо ${p.met} из ${p.all}, в памяти ${p.kept}`}</span></div>${Plan.bar(p.pct)}${nx ? `<button class="big" id="s-go">${p.met ? 'Дальше' : 'Начать'}: ${esc(nx.title)}</button>` : '<p class="soft">Всё знакомо. Слова будут возвращаться на повторение.</p>'}</section>
      ${due.length ? `<button class="row" id="s-due"><i>🔁</i><span><b>Повторить ${many(Math.min(20, due.length), ...un)}</b><small>Пора освежить в памяти</small></span></button>` : ''}
      ${ruled(P) && P.secs.filter(t => tense(t.title)).length > 1 ? '<button class="row" id="s-cmp"><i>⚖️</i><span><b>Сравнить времена</b><small>Два времени на одной шкале, с примерами</small></span></button>' : ''}
      ${ruled(P) || P.items.length < 8 ? '' : '<div class="games" id="s-games"></div>'}
      ${P.items.length > 60 || ruled(P) && P.secs.length > 8 ? `<input id="s-q" type="search" placeholder="Найти в наборе" aria-label="Найти в наборе">` : ''}
      <div class="secs" id="s-list"></div>`, () => go('sets'), 'Наборы');
    const row = s => { const c = ruled(P) ? null : Packs.count(S, s.items), pc = c ? c.pct : S.tp[Packs.topicKey(P, s)]?.[0] || 0; return `<button data-sec="${s.id}" class="${c ? c.met === c.all ? 'full' : '' : pc >= 80 ? 'full' : ''}${s === nx ? ' cur' : ''}"><span><b>${esc(s.title)}</b><small>${c ? `${c.met} из ${c.all}` + (c.kept ? `, в памяти ${c.kept}` : '') : esc(s.when)}</small></span><em>${pc} %</em>${Plan.bar(pc)}</button>`; };
    const list = $('s-list'), fill = q => { if (!q) { list.className = 'secs'; list.innerHTML = P.secs.map(row).join(''); return; } if (ruled(P)) { list.innerHTML = P.secs.filter(t => (t.title + t.when + t.notes.join() + t.mark.join()).toLowerCase().includes(q)).map(row).join('') || '<p class="soft">Такой темы нет.</p>'; return; } const l = P.items.filter(w => (w.en + ' ' + w.ru + ' ' + (w.forms || []).join(' ')).toLowerCase().includes(q)).slice(0, 80); list.className = 'list'; list.innerHTML = l.map(w => wordRow(w, true)).join('') || '<p class="soft">Такого слова в наборе нет.</p>'; };
    fill(''); if ($('s-q')) $('s-q').oninput = e => fill(e.target.value.trim().toLowerCase());
    list.onclick = e => { const a = e.target.closest('[data-sec]'), w = e.target.closest('[data-word]'); if (a) { const s = P.secs[+a.dataset.sec]; ruled(P) ? topic(P, s) : section(P, s); } else if (w) wordSheet(B.extra.get(w.dataset.word)); };
    if (nx) $('s-go').onclick = () => ruled(P) ? topic(P, nx) : study(P, nx); if (due.length) $('s-due').onclick = () => start(P, due, 'learn', () => show(P)); if ($('s-cmp')) $('s-cmp').onclick = () => compare(P);
    if ($('s-games')) { const known = P.items.filter(w => !w.long && Study.mem(S, w.key)?.[0]); Arena.buttons($('s-games'), { id: P.id, title: P.title, items: known.length >= 8 ? known : P.items.filter(w => !w.long).slice(0, 50) }, () => show(P)); }
  }

  /* ── Раздел ── */
  const started = P => { S.pk[P.id] = today(); save(); };
  function start(P, items, mode, back, title, again) { started(P); const list = mode === 'learn' ? Packs.learn(B, S, items, today(), Math.random) : Packs.drill(B, S, items, mode, Math.random); Play.drill(list, { title: title || 'Готово', back, again }); }
  /** Учить раздел: по семь новых. Пока новые есть, «Продолжить» ведёт к следующим, потом — в следующий раздел. */
  function study(P, s) { if (!s.items.some(w => !Study.mem(S, w.key)?.[0])) { start(P, s.items, 'choose', () => section(P, s), s.title); return; } start(P, s.items, 'learn', () => section(P, s), s.title, () => { const n = s.items.some(w => !Study.mem(S, w.key)?.[0]) ? s : Packs.nextSec(S, P); if (n) study(P, n); else show(P); }); }
  function section(P, s) {
    const c = Packs.count(S, s.items), left = c.all - c.met, forms = P.kind === 'forms', modes = [['flip', '🃏', 'Карточки'], ['choose', '☑️', 'Выбор'], ['type', '⌨️', COURSE.code === 'ko' && !S.set.keys ? 'Сборка' : 'Ввод'], ...(Voice.missing() || !S.set.sound ? [] : [['hear', '🎧', 'На слух']]), ...(forms ? [['forms', '🌀', 'Формы']] : [])];
    page(`<h1>${esc(s.title)}</h1><section class="card sum"><div><b>${c.pct} %</b><span>Знакомо ${c.met} из ${c.all}, в памяти ${c.kept}</span></div>${Plan.bar(c.pct)}<button class="big" id="s-go">${left ? `Учить: ещё ${many(Math.min(Packs.NEW, left), 'новое', 'новых', 'новых')}` : 'Повторить раздел'}</button></section>
      <div class="modes">${modes.map(m => `<button data-mode="${m[0]}"><i>${m[1]}</i>${m[2]}</button>`).join('')}</div>${s.items.filter(w => !w.long).length >= 8 ? '<div class="games" id="s-games"></div>' : ''}
      ${left > 5 ? '<button class="btn2" id="s-know">Отметить, что уже знаю</button>' : ''}
      <div class="list" id="s-list">${s.items.map(w => wordRow(w, true)).join('')}</div>`, () => show(P), P.title);
    $('s-go').onclick = () => study(P, s); $('view').querySelectorAll('[data-mode]').forEach(b => b.onclick = () => start(P, s.items, b.dataset.mode, () => section(P, s), s.title)); if ($('s-know')) $('s-know').onclick = () => know(P, s);
    if ($('s-games')) Arena.buttons($('s-games'), { id: P.id, title: s.title, items: s.items.filter(w => !w.long) }, () => section(P, s)); $('s-list').onclick = e => { const b = e.target.closest('[data-word]'); if (b) wordSheet(B.extra.get(b.dataset.word)); };
  }
  /** Быстро отметить знакомые слова: они сразу в памяти, но в ближайшие недели придут на проверку. */
  function know(P, s) {
    const l = s.items.filter(w => !Study.mem(S, w.key)?.[0]), on = new Set(); page(`<h1>Что уже знаете?</h1><p class="soft">Отметьте знакомые слова. Мы проверим их в ближайшие три недели.</p><div class="picks">${l.map((w, i) => `<button data-i="${i}" aria-pressed="false"><b lang="${COURSE.code}">${esc(w.en)}</b><small>${esc(w.ru)}</small></button>`).join('')}</div><button class="big stick" id="s-ok" disabled>Отметьте слова</button>`, () => section(P, s), s.title);
    $('view').querySelector('.picks').onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; const i = +b.dataset.i; on.has(i) ? on.delete(i) : on.add(i); b.setAttribute('aria-pressed', on.has(i)); $('s-ok').disabled = !on.size; $('s-ok').textContent = on.size ? `Знаю ${many(on.size, 'слово', 'слова', 'слов')}` : 'Отметьте слова'; };
    $('s-ok').onclick = () => { let n = 0; for (const i of on) { const m = Study.meet(S, B, l[i].key, today()); m[0] = Study.KNOWN; m[1] = today() + 1 + n++ % 21; } started(P); plan = null; section(P, s); note(`Отмечено: ${n}`); };
  }
  function wordSheet(w) {
    if (!w) return; const m = Study.mem(S, w.key), left = m ? m[1] - today() : 0; openSheet(`<h2 lang="${COURSE.code}">${esc(w.en)}</h2>${COURSE.code === 'ko' && Packs.pron(w) ? `<p class="pron">${esc(Packs.pron(w))}</p>` : ''}<p>${esc(w.ru)}${w.pos ? ` <span class="soft">${Packs.POS[w.pos] || ''}</span>` : ''}</p>${w.forms ? `<p class="wl"><b>${[w.en, ...w.forms].map(esc).join(' — ')}</b></p>` : ''}${w.ex ? `<div class="bub"><span class="en" lang="${COURSE.code}">${esc(w.ex)}</span><small>${esc(w.exru)}</small></div>` : ''}<p class="soft">${!m ? 'Ещё не изучали' : left <= 0 ? 'Пора повторить' : `Повторим через ${many(left, 'день', 'дня', 'дней')}`}${m?.[2] ? `, ошибок: ${m[2]}` : ''}</p><button class="btn2" id="w-say">Послушать</button>`, b => { b.querySelector('#w-say').onclick = () => Voice.say(w.ex ? w.en + '. ' + w.ex : [w.en, ...(w.forms || [])].join(', ')); }); Voice.say(w.en);
  }

  /* ── Времена на шкале: d — точка, l — отрезок, r — повторяется, a — итог к моменту, p — намерение. Сейчас = 60 ── */
  const TENSE = {
    en: [['present perfect continuous', 'l', 28, 60, 'Началось раньше и длится до сих пор'], ['past perfect continuous', 'l', 10, 34, 'Длилось до другого события в прошлом', 34], ['future perfect continuous', 'l', 66, 90, 'Будет длиться до момента в будущем', 90], ['present continuous', 'l', 52, 68, 'Идёт прямо сейчас или в эти дни'], ['past continuous', 'l', 18, 42, 'Шло в тот момент в прошлом', 30], ['future continuous', 'l', 74, 94, 'Будет идти в тот момент', 84], ['present perfect', 'a', 32, 60, 'Случилось раньше, важен итог сейчас'], ['past perfect', 'a', 12, 36, 'Случилось раньше другого события в прошлом', 36], ['future perfect', 'a', 72, 90, 'Будет готово к моменту в будущем', 90], ['present simple', 'r', 8, 94, 'Бывает обычно, всегда, по расписанию'], ['past simple', 'd', 30, 30, 'Закончилось в прошлом, известно когда'], ['future simple', 'd', 82, 82, 'Решение, обещание или прогноз'], ['used to', 'r', 6, 40, 'Раньше бывало часто, теперь нет'], ['going to', 'p', 60, 84, 'План уже есть']],
    ko: [[/고 있었/, 'l', 18, 42, 'Шло в тот момент в прошлом', 30], [/고 있/, 'l', 52, 68, 'Идёт прямо сейчас'], [/았었/, 'd', 16, 16, 'Было давно и уже не так'], [/았|었/, 'd', 30, 30, 'Закончилось в прошлом'], [/거예요|ㄹ게|을게/, 'd', 82, 82, 'Будет: план или обещание'], [/겠/, 'p', 60, 84, 'Намерение или предположение'], [/려고/, 'p', 60, 84, 'Собираюсь сделать'], [/^[-(]*(아요|어요)|настоящ/i, 'r', 8, 94, 'Бывает обычно или происходит сейчас']]
  };
  const tense = title => TENSE[COURSE.code].find(t => typeof t[0] === 'string' ? title.toLowerCase().includes(t[0]) : t[0].test(title));
  function scale(t) {
    const [, k, a, b, , at] = t, X = v => 10 + v * 3, line = (p, q, c = 'on') => `<line class="${c}" x1="${X(p)}" x2="${X(q)}" y1="34" y2="34"/>`, dot = (v, c = 'on') => `<circle class="${c}" cx="${X(v)}" cy="34" r="7"/>`;
    const mark = k === 'd' ? dot(a) : k === 'l' ? line(a, b) + (at ? dot(at, 'at') : '') : k === 'r' ? Array.from({ length: Math.round((b - a) / 11) + 1 }, (_, i) => dot(a + i * (b - a) / Math.round((b - a) / 11))).join('') : k === 'a' ? line(a, b, 'dash') + dot(a) + `<path class="on" d="M${X(b) - 11} 27l9 7-9 7"/>` + (at ? dot(at, 'at') : '') : line(a, b, 'dash') + dot(b);
    return `<svg class="scale" viewBox="0 0 320 66" role="img" aria-label="${esc(t[4])}"><line x1="8" x2="312" y1="34" y2="34"/><line class="now" x1="${X(60)}" x2="${X(60)}" y1="14" y2="54"/>${mark}<text x="8" y="62">раньше</text><text x="${X(60)}" y="62" text-anchor="middle">сейчас</text><text x="312" y="62" text-anchor="end">потом</text></svg>`;
  }
  const lines = (l, sign) => l.map(e => `<div class="bub"><span class="en" lang="${COURSE.code}" data-en="${esc(Course.show(e[0]))}">${words(e[0])}</span><button class="ear1" data-say="${esc(e[0])}" aria-label="Послушать">🔊</button><small>${sign}${esc(e[1])}</small></div>`).join('');
  function topic(P, t) {
    const pc = S.tp[Packs.topicKey(P, t)]?.[0] || 0, T = tense(t.title);
    page(`<h1>${esc(t.title)}</h1><p>${esc(t.when)}</p>${T ? `<div class="card">${scale(T)}<p class="soft">${T[4]}</p></div>` : ''}
      ${t.form.length ? `<h2>Как строится</h2>${t.form.map(f => `<p class="formula">${esc(f)}</p>`).join('')}` : ''}
      <h2>Примеры</h2><div class="ex">${lines(t.plus, '')}${t.minus.length ? '<p class="ask">Отрицание</p>' + lines(t.minus, '') : ''}${t.ask.length ? '<p class="ask">Вопрос</p>' + lines(t.ask, '') : ''}</div>
      ${t.mark.length ? `<h2>Слова-подсказки</h2><p class="marks">${t.mark.map(m => `<span><b lang="${COURSE.code}">${esc(m[0])}</b> ${esc(m[1])}</span>`).join('')}</p>` : ''}
      ${t.notes.map(n => `<p class="rule">${esc(n)}</p>`).join('')}${t.traps.map(n => `<p class="trap"><b>Осторожно.</b> ${esc(n)}</p>`).join('')}
      ${T && P.secs.filter(x => tense(x.title)).length > 1 ? '<button class="btn2" id="s-cmp">Сравнить с другим временем</button>' : ''}<button class="big stick" id="s-go">Упражнения${pc ? `: лучший результат ${pc} %` : ''}</button>`, () => show(P), P.title);
    const go1 = () => { started(P); Play.drill(Packs.grammar(P, t, Math.random), { title: t.title, back: () => topic(P, t), again: () => { const n = Packs.nextSec(S, P); n && n !== t ? topic(P, n) : topic(P, t); } }); };
    $('s-go').onclick = go1; if ($('s-cmp')) $('s-cmp').onclick = () => compare(P, t); hearAll();
  }
  const hearAll = () => $('view').querySelectorAll('.ear1').forEach(b => b.onclick = () => Voice.say(b.dataset.say));
  function compare(P, a, b) {
    const l = P.secs.filter(x => tense(x.title)); a = a || l[0]; b = b && b !== a ? b : l.find(x => x !== a && Math.abs(l.indexOf(x) - l.indexOf(a)) === 1) || l.find(x => x !== a);
    const pick = (id, v) => `<select id="${id}" aria-label="Время">${l.map(x => `<option value="${x.id}"${x === v ? ' selected' : ''}>${esc(x.title)}</option>`).join('')}</select>`, side = (t, id) => `<section class="card cmp">${pick(id, t)}${scale(tense(t.title))}<p>${tense(t.title)[4]}</p>${t.form[0] ? `<p class="formula">${esc(t.form[0])}</p>` : ''}${lines(t.plus.slice(0, 2), '')}${t.mark.length ? `<p class="soft">${t.mark.slice(0, 4).map(m => esc(m[0])).join(', ')}</p>` : ''}</section>`;
    page(`<h1>Сравнение времён</h1><div class="pair2">${side(a, 'c-a')}${side(b, 'c-b')}</div><button class="big stick" id="s-go">Упражнения вперемешку</button>`, () => show(P), P.title);
    $('c-a').onchange = e => compare(P, P.secs[+e.target.value], b); $('c-b').onchange = e => { const n = P.secs[+e.target.value]; compare(P, n === a ? b : a, n); }; hearAll();
    $('s-go').onclick = () => { started(P); Play.drill(Study.mix([...Packs.grammar(P, a, Math.random, 7), ...Packs.grammar(P, b, Math.random, 7)], Math.random), { title: 'Сравнение времён', back: () => compare(P, a, b) }); };
  }
  /** Для достижений: закрытые разделы загруженных наборов. */
  const parts = () => Object.entries(FILES).filter(([k]) => k.startsWith(COURSE.code + '/')).flatMap(([, P]) => ruled(P) ? [] : P.secs).filter(s => s.items.length && s.items.every(w => Study.mem(S, w.key)?.[0] > 0)).length;
  return { view, warm, current, load, pack, show, section, topic, compare, parts, tense, scale, get, get list() { return cards(); } };
})();
