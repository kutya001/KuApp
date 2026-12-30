'use strict';
/* ===== СТУДИЯ: данные и разделы «Сегодня», «Путь», «Слова», «Ещё» =====
 * Ключи: lang_en, lang_ko — всё об обучении этому языку, lang_now, lang_now_ko — начатый урок, lang_cur — выбранный язык. Они уходят в облако вместе с остальными сохранениями (platform/js/saves.js). */
try { if (window.parent !== window && window.parent.PlatformAPI) window.PlatformAPI = window.parent.PlatformAPI; } catch {}      // «Мои слова» живут на кадр глубже и ищут платформу у нас
const $ = id => document.getElementById(id);
/* Языки. levels: tag — как назвать уровень, end — «до конца …». Всё, что зависит от языка на экране, собрано здесь; разбор слов — в course.js и hangul.js. */
const COURSES = {
  en: { code: 'en', flag: '🇬🇧', name: 'Английский', by: 'по-английски', tts: 'en-GB', hello: 'Hello! Nice to meet you.', about: 'Готовы уровни A0 и A1', voice: 'английского голоса', what: 'английский', core: ['a0', 'a1-1', 'a1-2', 'a1-3'],
    levels: { a0: { tag: 'A0', name: 'Первые шаги', end: 'A0' }, a1: { tag: 'A1', name: 'Простое общение', end: 'A1' } }, soon: 'A2, B1 и B2', all: 'Уровень A1 пройден. Повторение продолжается, уровень A2 появится в одном из следующих обновлений.', known: 'Уровень A1 вы уже знаете',
    write: 'Проверьте: есть ли глагол в каждом предложении и точки в конце.', long: 'До уверенного B2 обычно уходит 500–600 часов. При получасе в день — больше трёх лет, при пяти минутах намного дольше.', first: 'Первое слово — через десять секунд' },
  ko: { code: 'ko', flag: '🇰🇷', name: 'Корейский', by: 'по-корейски', tts: 'ko-KR', hello: '안녕하세요! 만나서 반가워요.', about: 'Алфавит и первый уровень', voice: 'корейского голоса', what: 'корейский', core: ['k0', 'k1-1', 'k1-2', 'k1-3', 'k1-4'],
    levels: { k0: { tag: 'Хангыль', name: 'Читаю по-корейски', end: 'раздела «Хангыль»' }, k1: { tag: 'Уровень 1', name: 'Простое общение', end: 'первого уровня' } }, soon: 'Уровни 2, 3 и 4', all: 'Первый уровень пройден. Повторение продолжается, второй появится в одном из следующих обновлений.', known: 'Первый уровень вы уже знаете',
    write: 'Проверьте: стоит ли глагол в конце и есть ли вежливое 요.', long: 'Корейский далёк от русского: до свободного общения обычно уходит больше тысячи часов. Зато читать вы начнёте в первые же недели.', first: 'Начнём с алфавита: в нём 24 основные буквы' }
};
const LS_LANG = 'lang_cur'; let COURSE = COURSES.en, LS_S = 'lang_en', LS_NOW = 'lang_now';
const GOALS = { talk: ['💬', 'Общение', 'Знакомства, разговоры, переписка'], travel: ['✈️', 'Поездки', 'Аэропорт, гостиница, дорога'], work: ['💼', 'Работа', 'Встречи, письма, звонки'], it: ['💻', 'IT', 'Команда, ошибки, документация'], study: ['🎓', 'Учёба', 'Занятия, проекты, экзамены'] };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const many = (n, a, b, c) => { const d = Math.abs(n) % 100, e = d % 10; return n + ' ' + (d > 10 && d < 20 ? c : e === 1 ? a : e > 1 && e < 5 ? b : c); };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem(k); } catch {} } };

let S = null, B = null, FILES = {}, tab = 'today', query = '', noteT = 0;
/** Включить язык: у каждого свои уроки, слова и дни. Уроки после этого нужно загрузить. */
function pickLang(code) { COURSE = COURSES[code] || COURSES.en; const c = COURSE.code; LS_S = 'lang_' + c; LS_NOW = c === 'en' ? 'lang_now' : 'lang_now_' + c; Course.use(c); S = Study.load(store.get(LS_S)); plan = null; query = ''; if (typeof Voice !== 'undefined') Voice.reload(); }
let plan = null;
pickLang(store.get(LS_LANG));
async function switchLang(code) {
  const was = COURSE.code; if (code === was && B) { S.on ? go('today') : Start.show(1); return; }
  pickLang(code); try { await loadCourse(); store.set(LS_LANG, code); } catch { pickLang(was); await loadCourse().catch(() => {}); note('Нет сети: уроки этого языка ещё не загружены'); return; }
  if (S.on) { go('today'); note(COURSE.name + ': продолжаем'); } else Start.show(1);
}
const today = () => Study.dayOf(), minutes = () => S.today?.day === today() ? S.today.min : S.min;
function save() { if (!store.set(LS_S, JSON.stringify(S))) note('На устройстве нет места: прогресс не сохранился'); }
function note(t) { const n = $('note'); clearTimeout(noteT); n.textContent = t; n.classList.add('on'); noteT = setTimeout(() => n.classList.remove('on'), 3200); }

/* ── Загрузка курса ── */
async function loadCourse() {
  const dir = `courses/${COURSE.code}/`, names = [...COURSE.core, 'goal-' + S.goal];
  await Promise.all(names.filter(n => !FILES[dir + n]).map(async n => { const r = await fetch(dir + n + '.txt'); if (!r.ok) throw new Error(r.status + ' ' + n); FILES[dir + n] = Course.parse(await r.text(), n); }));
  B = Study.book(Course.order(COURSE.core.flatMap(n => FILES[dir + n]), FILES[dir + 'goal-' + S.goal]));
}
const core = () => B.units.filter(u => Study.level(u.id)), lvlOf = u => Study.level(u.id) || Study.level(u.after), unitsOf = l => B.units.filter(u => lvlOf(u) === l);
const doneIn = u => u.nodes.filter(n => n.id in S.done).length, unitDone = u => doneIn(u) === u.nodes.length;
const current = () => { const n = Study.next(S, B)[0]; return n ? B.unit.get(n.unit) : null; };
const KIND = { step: '', dialog: 'Разговор: ', read: 'Чтение: ', write: 'Письмо: ' };

/* ── Окно снизу ── */
let sheetBack = null;
function openSheet(html, after) { sheetBack = document.activeElement; $('sheet-box').innerHTML = `<button class="x" data-close aria-label="Закрыть">✕</button>${html}`; $('sheet').hidden = false; $('sheet-box').scrollTop = 0; after?.($('sheet-box')); $('sheet-box').querySelector('[data-close]').focus({ preventScroll: true }); }
function closeSheet() { if ($('sheet').hidden) return false; $('sheet').hidden = true; $('sheet-box').innerHTML = ''; sheetBack?.focus?.({ preventScroll: true }); return true; }
$('sheet').addEventListener('click', e => { if (e.target === $('sheet') || e.target.closest('[data-close]')) closeSheet(); });

/* ── Подсказка по касанию: перевод слова ── */
/** Текст, где слово можно нажать. */
const words = s => COURSE.code === 'ko' ? s.split(/(\s+)/).map(w => { const k = w.replace(/[^가-힣ㄱ-ㅣA-Za-z0-9·]/g, '').replace(/^·|·$/g, ''), t = esc(Course.show(w)); return k && hintOf(k) ? `<span class="w" data-w="${esc(k)}">${t}</span>` : t; }).join('') : s.split(/(\s+)/).map(w => { const k = w.toLowerCase().replace(/[’]/g, "'").replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''); return k && hintOf(k) ? `<span class="w" data-w="${esc(k)}">${esc(w)}</span>` : esc(w); }).join('');
const LITTLE = { a: 'один, какой-то', an: 'один, какой-то', the: 'тот самый', i: 'я', am: 'есть (я)', is: 'есть (он, она, оно)', are: 'есть (мы, вы, они)', not: 'не', to: 'к, в; перед глаголом', do: 'делать; слово-помощник', does: 'слово-помощник (он, она)' };
function hintOf(k) { if (COURSE.code === 'ko') { const t = Course.tokens(k), x = t.map(w => [w, B.hint.get(w)]).filter(y => y[1]); return t.length > 1 ? x.map(y => y.join(' ')).join(' + ') : x[0]?.[1] || ''; } const h = B.hint.get(k) || LITTLE[k]; if (h) return h; const t = Course.tokens(k); if (t.length > 1) { const x = t.map(w => B.hint.get(w) || LITTLE[w]).filter(Boolean); return x.length ? t.join(' ') + ': ' + x.join(' + ') : ''; } return ''; }
let tipT = 0;
function tip(el) {
  const t = $('tip'), key = el.dataset.w, multi = B.multi.find(m => (el.closest('[data-en]')?.dataset.en || '').toLowerCase().includes(m.key) && m.key.split(' ').includes(Course.show(key))); clearTimeout(tipT);
  t.innerHTML = `<b>${esc(multi ? multi.en : Course.show(key))}</b> ${COURSE.code === 'ko' ? `<span class="pron">${esc(Hangul.pron(multi ? multi.en : key))}</span>` : ''} ${esc(multi ? multi.ru : hintOf(key))}`; t.hidden = false; const r = el.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
  t.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; t.style.top = (r.top - h - 8 > 8 ? r.top - h - 8 : r.bottom + 8) + 'px'; tipT = setTimeout(hideTip, 3500);
}
function hideTip() { const t = $('tip'); if (t.hidden) return false; clearTimeout(tipT); t.hidden = true; return true; }
document.addEventListener('click', e => { const w = e.target.closest('.w'); if (w && !w.closest('button')) tip(w); else hideTip(); });

/* ── Разделы ── */
const TABS = { today: viewToday, path: viewPath, words: viewWords, more: viewMore };
function go(t) { tab = t; $('nav').hidden = false; document.querySelectorAll('#nav button').forEach(b => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.toggleAttribute('aria-current', on); }); TABS[t](); $('view').scrollTop = 0; }
$('nav').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); });

const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
function week() {
  const d = today(), dow = (new Date().getDay() + 6) % 7;
  return `<div class="week" aria-label="Занятия на этой неделе">${DAYS.map((n, i) => { const k = d - dow + i, sec = S.days[k] || 0; return `<span class="${sec ? 'did' : ''}${k === d ? ' now' : ''}${k > d ? ' later' : ''}"><i>${sec ? '✓' : ''}</i>${n}</span>`; }).join('')}</div>`;
}
const chips = (v, name) => `<div class="mins" role="radiogroup" aria-label="Минут в день">${Study.TIMES.map(m => `<button role="radio" aria-checked="${m === v}" data-${name}="${m}">${m}</button>`).join('')}</div>`;
/** Что войдёт в урок — словами. */
function menuOf(L) {
  const rev = L.list.filter(e => e.rev).length, ns = L.nodes.map(id => B.byId.get(id)), out = [];
  if (rev) out.push(['↻', 'Повторение', many(rev, 'вопрос', 'вопроса', 'вопросов')]);
  ns.slice(0, 3).forEach(n => out.push([{ step: '✦', dialog: '💬', read: '📖', write: '✍️' }[n.kind], (KIND[n.kind] || 'Новое: ') + n.title, n.kind === 'step' && n.words.length ? (n.words.every(w => w.letter) ? many(n.words.length, 'буква', 'буквы', 'букв') : many(n.words.length, 'слово', 'слова', 'слов')) : '']));
  if (ns.length > 3) out.push(['✦', `И ещё ${many(ns.length - 3, 'тема', 'темы', 'тем')}`, '']);
  if (L.list.some(e => e.opt && !e.rev)) out.push(['🎧', 'Закрепление на знакомых фразах', '']);
  return out;
}
function planFor(min) { const n = Object.keys(S.done).length + ':' + min + ':' + S.goal + ':' + Object.keys(S.days).length + ':' + (S.days[today()] || 0) + S.set.say + S.set.sound; if (plan?.key !== n) plan = { key: n, L: Study.lesson(S, B, min, today(), Math.random) }; return plan.L; }
function days(n) { return n < 14 ? many(n, 'день', 'дня', 'дней') : n < 60 ? 'примерно ' + many(Math.round(n / 7), 'неделя', 'недели', 'недель') : n < 700 ? 'примерно ' + many(Math.round(n / 30), 'месяц', 'месяца', 'месяцев') : 'больше двух лет'; }
function goalLine() {
  const u = current(); if (!u) return COURSE.all;
  const l = lvlOf(u), m = S.min; return `До конца ${COURSE.levels[l].end} — ${days(Study.forecast(S, B, l, m))}, если заниматься каждый день по ${many(m, 'минуте', 'минуты', 'минут')}.`;
}
function viewToday() {
  const u = current(), m = minutes(), did = S.days[today()] || 0, now = readNow(), L = planFor(m), total = Object.keys(S.days).length, hour = new Date().getHours();
  const hi = did ? 'На сегодня готово' : hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер', last = B.units.filter(unitDone).slice(-1)[0], check = Object.keys(COURSE.levels).find(l => unitsOf(l).every(unitDone) && !(S.lvl[l] >= 80));
  $('view').innerHTML = `<div class="page"><div class="head"><h1>${hi}</h1><button id="b-lang" aria-label="${COURSE.name}. Сменить язык">${COURSE.flag}</button></div>
    <section class="go">
      ${u ? `<p class="unit"><span>${esc(u.icon)}</span><b>${esc(u.title)}</b><small>${esc(u.can)}</small></p>` : '<p class="unit"><span>🏁</span><b>Все уроки пройдены</b><small>Сегодня повторяем, чтобы не забыть</small></p>'}
      <ul class="menu">${menuOf(L).map(x => `<li><i>${x[0]}</i><span>${esc(x[1])}</span><small>${x[2]}</small></li>`).join('')}</ul>
      <button class="big" id="b-go">${now ? 'Продолжить урок' : did ? `Ещё ${many(m, 'минута', 'минуты', 'минут')}` : `Начать · ${many(m, 'минута', 'минуты', 'минут')}`}</button>
      <div class="lbl">Сколько есть времени сейчас</div>${chips(m, 'now')}
    </section>
    ${COURSE.code !== 'en' && Voice.missing() ? `<button class="row" id="b-voice"><i>🔇</i><span><b>Нет ${COURSE.voice}</b><small>Уроки идут без звука. Как добавить голос</small></span></button>` : ''}
    ${check ? `<button class="row" id="b-check"><i>🏅</i><span><b>Проверка: ${COURSE.levels[check].tag}</b><small>20 вопросов по пройденному</small></span></button>` : ''}
    <section class="card">${week()}<p>${total ? `Всего ${many(total, 'день занятий', 'дня занятий', 'дней занятий')}, ${many(Study.learned(S), 'слово', 'слова', 'слов')} в памяти. Пропустили день — ничего не сгорит.` : 'Первое занятие появится здесь. Пропустить день не страшно: ничего не сгорает.'}</p></section>
    <section class="card">${last ? `<p class="can"><i>✓</i>${esc(last.can)}</p>` : ''}<p class="soft">${goalLine()}</p></section></div>`;
  $('b-go').onclick = () => { if (now) Play.resume(now); else { Play.lesson(L); plan = null; } };
  $('b-lang').onclick = langSheet; if ($('b-voice')) $('b-voice').onclick = voiceSheet;
  if (check) $('b-check').onclick = () => Play.check(check);
  $('view').querySelectorAll('[data-now]').forEach(b => b.onclick = () => { S.today = { day: today(), min: +b.dataset.now }; save(); if (now) store.del(LS_NOW); viewToday(); });
}
/** Начатый сегодня урок; испорченный или вчерашний не продолжаем. */
function readNow() {
  try { const p = JSON.parse(store.get(LS_NOW)); if (p && p.day === today() && Array.isArray(p.list) && p.i < p.list.length && p.i > 0 && p.list.every(e => (!e.node || B.byId.has(e.node)) && (!e.word || B.words.has(e.word)) && (!e.words || e.words.every(w => B.words.has(w))))) return p; } catch {} return null;
}
function viewPath() {
  const cur = current(); $('view').innerHTML = `<div class="page"><h1>Путь</h1><p class="soft">${goalLine()}</p>${Object.entries(COURSE.levels).map(([l, lv]) => { const us = unitsOf(l); return `<h2>${lv.tag}. ${lv.name}</h2><ol class="path">${us.map(u => {
    const n = doneIn(u), all = u.nodes.length; return `<li><button data-unit="${u.id}" class="${n === all ? 'full' : u === cur ? 'cur' : ''}"><i style="--p:${n / all}"><span>${esc(u.icon)}</span></i><span><b>${esc(u.title)}</b><small>${esc(u.can)}</small></span>${u.after ? `<em>${GOALS[S.goal][1]}</em>` : ''}</button></li>`; }).join('')}
    <li><button data-check="${l}" class="${S.lvl[l] >= 80 ? 'full' : ''}"><i style="--p:${(S.lvl[l] || 0) / 100}"><span>🏅</span></i><span><b>Проверка: ${lv.tag}</b><small>${S.lvl[l] ? `Лучший результат ${S.lvl[l]} %` : '20 вопросов по всему уровню'}</small></span></button></li></ol>`; }).join('')}
    <h2>${COURSE.soon}</h2><p class="soft">Эти уровни готовятся и появятся в следующих обновлениях.</p></div>`;
  $('view').querySelectorAll('[data-unit]').forEach(b => b.onclick = () => unitSheet(B.unit.get(b.dataset.unit)));
  $('view').querySelectorAll('[data-check]').forEach(b => b.onclick = () => Play.check(b.dataset.check));
  $('view').querySelector('.cur')?.scrollIntoView({ block: 'center' });
}
function unitSheet(u) {
  const full = unitDone(u), nx = u.nodes.find(n => !(n.id in S.done)), ws = u.nodes.flatMap(n => n.words || []);
  openSheet(`<h2>${esc(u.icon)} ${esc(u.title)}</h2><p class="soft">${esc(u.can)}</p><div class="steps">${u.nodes.map(n => `<button class="row" data-node="${n.id}"><i>${n.id in S.done ? '✓' : { step: '✦', dialog: '💬', read: '📖', write: '✍️' }[n.kind]}</i><span><b>${esc((KIND[n.kind] || '') + n.title)}</b><small>${n.id in S.done ? 'Пройдено, можно повторить' : n === nx ? 'Следующая тема' : ''}</small></span></button>`).join('')}</div>
    ${ws.length ? `<details><summary>${ws.every(w => w.letter) ? many(ws.length, 'буква', 'буквы', 'букв') : many(ws.length, 'слово', 'слова', 'слов')} урока</summary><p class="wl">${ws.map(w => `<b>${esc(w.en)}</b> ${esc(w.ru)}`).join('<br>')}</p></details>` : ''}
    ${full ? '' : '<button class="btn2" id="b-know">Я это знаю: проверить за 6 вопросов</button>'}`, box => {
    box.querySelectorAll('[data-node]').forEach(b => b.onclick = () => { closeSheet(); Play.lesson(Study.lesson(S, B, 5, today(), Math.random, b.dataset.node)); }); const k = box.querySelector('#b-know'); if (k) k.onclick = () => { closeSheet(); Play.skip(u); };
  });
}
function viewWords() {
  const due = Study.dueWords(S, B, today()).length, all = Object.keys(S.w).filter(k => B.words.has(k)).map(k => B.words.get(k)), good = Study.learned(S);
  $('view').innerHTML = `<div class="page"><h1>Слова</h1><div class="nums"><div><b>${good}</b><small>в памяти</small></div><div><b>${all.length - good}</b><small>учу</small></div><div><b>${due}</b><small>пора повторить</small></div></div>
    ${due ? `<button class="big" id="b-rep">Повторить ${many(Math.min(20, due), 'слово', 'слова', 'слов')}</button>` : ''}
    <button class="row" id="b-own"><i>📖</i><span><b>Мои слова</b><small>Свой словарь: карточки, тесты, рейтинг и другие языки</small></span></button>
    ${all.length ? `<input id="q" type="search" placeholder="Найти слово" value="${esc(query)}" aria-label="Найти слово"><div class="list" id="w-list"></div>` : '<p class="soft">Здесь соберутся слова из уроков. Начните первый — он займёт пару минут.</p>'}</div>`;
  const fill = () => { const q = query.trim().toLowerCase(), l = all.filter(w => !q || w.key.includes(q) || w.ru.toLowerCase().includes(q)).reverse(); $('w-list').innerHTML = l.slice(0, 300).map(w => `<button data-say="${esc(w.en)}" aria-label="Послушать ${esc(w.en)}"><i class="s${Math.min(4, S.w[w.key][0])}"></i><b>${esc(w.en)}</b><span>${esc(w.ru)}</span></button>`).join('') || '<p class="soft">Такого слова в уроках ещё не было.</p>'; };
  if (all.length) { fill(); $('q').oninput = e => { query = e.target.value; fill(); }; $('w-list').onclick = e => { const b = e.target.closest('[data-say]'); if (b) Voice.say(b.dataset.say); }; }
  if (due) $('b-rep').onclick = () => Play.repeat(); $('b-own').onclick = openOwn;
}
/** «Мои слова» — прежний «Словарь» со своими таблицами и ключами wl_*, открывается поверх. */
function openOwn() { const o = $('own'); o.innerHTML = '<iframe title="Мои слова" src="words.html"></iframe><button class="x" aria-label="Закрыть «Мои слова»">✕</button>'; o.hidden = false; o.querySelector('.x').onclick = closeOwn; }
function closeOwn() { if ($('own').hidden) return false; $('own').hidden = true; $('own').innerHTML = ''; return true; }

const toggle = (id, on, name, text) => `<button class="row sw" id="${id}" role="switch" aria-checked="${on}"><span><b>${name}</b><small>${text}</small></span><em></em></button>`;
function viewMore() {
  const v = Voice.list(); $('view').innerHTML = `<div class="page"><h1>Настройки</h1>
    <h2>Язык</h2>${langCards()}<h2>Зачем вам ${COURSE.what}</h2><div class="goals">${goalCards(S.goal)}</div>
    <h2>Минут в день</h2>${chips(S.min, 'min')}
    <h2>Напоминание в Telegram</h2><div class="card" id="rem"><p class="soft">Загружаю…</p></div>
    <h2>Звук и речь</h2>${toggle('t-sound', S.set.sound, 'Озвучивать фразы', Voice.missing() ? `На этом устройстве нет ${COURSE.voice}` : 'Читает голос вашего устройства')}
    ${toggle('t-slow', S.set.slow, 'Говорить медленнее', 'Для начала так проще расслышать')}${toggle('t-say', S.set.say, 'Просить повторять вслух', 'Выключите, если занимаетесь в дороге')}
    ${COURSE.code === 'ko' ? `<h2>Хангыль</h2>${toggle('t-pron', S.set.pron, 'Чтение русскими буквами', 'Только в первых десяти уроках: дальше оно мешает')}${toggle('t-keys', S.set.keys, 'Печатать на корейской клавиатуре', 'Иначе ответы собираются из плиток')}` : ''}
    ${v.length > 1 ? `<label class="field">Голос<select id="voice"><option value="">Выбрать автоматически</option>${v.map(x => `<option value="${esc(x.voiceURI)}"${x.voiceURI === S.set.voice ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}
    <h2>Обучение</h2><button class="row" id="b-place"><i>🎯</i><span><b>Определить мой уровень</b><small>Короткий тест найдёт, с какого урока продолжить</small></span></button>
    <button class="row" id="b-how"><i>💡</i><span><b>Как здесь учиться</b><small>Почему слова возвращаются и сколько нужно заниматься</small></span></button>
    ${KuCloud.isAdmin?.() ? '<button class="row" id="b-reps"><i>🛠️</i><span><b>Замечания к заданиям</b><small>Видит только администратор</small></span></button>' : ''}
    <button class="row bad" id="b-reset"><i>↺</i><span><b>Начать обучение заново</b><small>Сотрёт уроки этого языка. Другой язык и «Мои слова» останутся</small></span></button></div>`;
  bindLangs($('view'));
  $('view').querySelectorAll('[data-goal]').forEach(b => b.onclick = async () => { const was = S.goal; S.goal = b.dataset.goal; try { await loadCourse(); save(); plan = null; store.del(LS_NOW); viewMore(); note('Темы в пути изменены, пройденное на месте'); } catch { S.goal = was; note('Нет сети: уроки этой цели ещё не загружены'); } });
  $('view').querySelectorAll('[data-min]').forEach(b => b.onclick = () => { S.min = +b.dataset.min; delete S.today; store.del(LS_NOW); save(); const y = $('view').scrollTop; viewMore(); $('view').scrollTop = y; });
  for (const [id, k] of [['t-sound', 'sound'], ['t-slow', 'slow'], ['t-say', 'say'], ['t-pron', 'pron'], ['t-keys', 'keys']]) if ($(id)) $(id).onclick = () => { S.set[k] = !S.set[k]; save(); $(id).setAttribute('aria-checked', S.set[k]); if (k === 'slow' || k === 'sound') Voice.say(COURSE.hello); };
  if ($('voice')) $('voice').onchange = e => { S.set.voice = e.target.value; save(); Voice.say(COURSE.hello); };
  $('b-place').onclick = () => Play.place(); $('b-how').onclick = howSheet; if ($('b-reps')) $('b-reps').onclick = reportsSheet;
  $('b-reset').onclick = async () => { if (await KuArcade.confirm(`Сотрутся уроки, слова и дни занятий: ${COURSE.name.toLowerCase()}. Вернуть их будет нельзя.`, { title: 'Начать заново?', ok: 'Стереть', cancel: 'Отмена', danger: true })) { S = Study.fresh(); store.del(LS_NOW); save(); plan = null; Start.show(1); } };
  remind();
}
const langCards = () => `<div class="langs">${Object.values(COURSES).map(c => `<button data-lang="${c.code}" class="${c === COURSE && (S.on || B) ? 'on' : ''}" aria-pressed="${c === COURSE}"><i>${c.flag}</i><span><b>${c.name}</b><small>${c.about}</small></span></button>`).join('')}</div>`;
const bindLangs = box => box.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => { closeSheet(); switchLang(b.dataset.lang); });
const langSheet = () => openSheet(`<h2>Какой язык учим?</h2><p class="soft">У каждого языка свои уроки и слова: ничего не потеряется.</p>${langCards()}`, bindLangs);
const voiceSheet = () => openSheet(`<h2>Как добавить голос</h2><p>Слова произносит само устройство. Скачайте для него ${COURSE.what} голос — это бесплатно.</p><p><b>Android.</b> Настройки → поиск «Синтез речи» → шестерёнка → «Установка голосовых данных» → ${COURSE.name}.</p><p><b>iPhone.</b> Настройки → Универсальный доступ → Устный контент → Голоса → ${COURSE.name}.</p><p><b>Windows.</b> Параметры → Время и язык → Речь → Добавить голоса.</p><p class="soft">Потом откройте «Студию» заново. Названия пунктов на вашем устройстве могут немного отличаться.</p><button class="btn2" data-close>Понятно</button>`);
const goalCards = g => Object.entries(GOALS).map(([k, [i, n, t]]) => `<button data-goal="${k}" class="${k === g ? 'on' : ''}" aria-pressed="${k === g}"><i>${i}</i><b>${n}</b><small>${t}</small></button>`).join('');
/** Напоминание хранит сервер: оно приходит, даже когда приложение закрыто. */
async function remind(at) {
  const box = $('rem'); if (!box) return;
  if (!KuCloud.user) { box.innerHTML = '<p class="soft">Войдите в аккаунт KuApp, чтобы получать напоминания.</p>'; return; }
  let r; try { r = await KuCloud.rpc('lang_remind', { p_at: at ?? null }); } catch (e) { if (at !== undefined) note(e.message || 'Не получилось'); if (at === undefined) { if ($('rem')) $('rem').innerHTML = `<p class="soft">${e.hint === 'TELEGRAM_REQUIRED' ? 'Привяжите Telegram в профиле KuApp, и здесь можно будет выбрать время.' : 'Сейчас не загрузилось. Нужна сеть.'}</p>`; return; } return remind(); }
  if (!$('rem')) return; if (!r.telegram) { $('rem').innerHTML = '<p class="soft">Привяжите Telegram в профиле KuApp, и здесь можно будет выбрать время.</p>'; return; }
  $('rem').innerHTML = `${toggle('t-rem', !!r.at, 'Раз в день', 'Если уже позанимались, не придёт')}${r.at ? `<label class="field">Время<input type="time" id="rem-at" value="${esc(r.at)}"></label><p class="soft">Время бишкекское. В тихие часы, выбранные в настройках Telegram, сообщение подождёт утра.</p>` : ''}`;
  $('t-rem').onclick = () => remind(r.at ? '' : '19:30'); if (r.at) $('rem-at').onchange = e => { if (e.target.value) remind(e.target.value).then(() => note('Время сохранено')); };
  if (at) note('Напоминание включено'); if (at === '') note('Напоминание выключено');
}
function howSheet() {
  openSheet(`<h2>Как здесь учиться</h2><p><b>Понемногу, но часто.</b> Пять минут каждый день дают больше, чем час в воскресенье.</p><p><b>Слова возвращаются.</b> Через день, три, неделю, две — как раз когда начинают забываться. Ошиблись — вернутся завтра. Поэтому повторение идёт первым.</p>
    <p><b>Ошибки — часть урока.</b> За них ничего не снимается: задание вернётся чуть позже.</p><p><b>Говорите вслух.</b> Приложение не оценивает произношение, но повторять за голосом полезно. А для свободной речи нужны живые собеседники.</p>
    <p><b>Сколько это займёт.</b> ${COURSE.long} Короткий режим хорош, чтобы начать и не бросить; когда втянетесь, добавьте времени.</p><button class="btn2" data-close>Понятно</button>`);
}
async function reportsSheet(done) {
  let l; try { l = await KuCloud.rpc('lang_reports', { p_done: Number.isInteger(done) ? done : null }); } catch (e) { note(e.message || 'Не загрузилось'); return; }
  openSheet(`<h2>Замечания к заданиям</h2>${l.length ? l.map(r => `<div class="card rep"><b>${esc(r.item)}</b><p>${esc(r.note || 'Без пояснения')}</p><button class="btn2" data-rep="${r.id}">Разобрано</button></div>`).join('') : '<p class="soft">Пока никто ни на что не пожаловался.</p>'}`, b => b.querySelectorAll('[data-rep]').forEach(x => x.onclick = () => reportsSheet(+x.dataset.rep)));
}

/* ── «Назад» ── */
window.kuBack = () => {
  if (KuArcade.back?.() || closeSheet() || hideTip()) return true;
  if (!$('own').hidden) { try { if ($('own').querySelector('iframe').contentWindow.kuBack?.()) return true; } catch {} return closeOwn(); }
  if (!$('play').hidden) { Play.leave(); return true; }
  if (Start.back()) return true;
  if (S.on && tab !== 'today') { go('today'); return true; }
  return false;
};
