'use strict';
/* ===== УРОК НА ЭКРАНЕ =====
 * P — идущий урок: list заданий, i — текущее, mode: lesson | repeat | quiz | place. Задание — обычный объект из Study, поэтому урок
 * сохраняется после каждого ответа и продолжается с того же места. */
const Play = (() => {
  let P = null, E = null, at = 0, answered = false, mute = false, noSay = false, onNext = null, askTest = null;
  const body = $('pl-body'), foot = $('pl-foot'), day = today, quizMode = () => P.mode === 'quiz' || P.mode === 'place';
  const ko = () => COURSE.code === 'ko', node = e => B.byId.get(e.node), word = e => Study.wordOf(B, e.word), phrase = e => e.x || node(e).phrases[e.i], langOf = w => w?.lang || COURSE.code;
  /** Событие для целей и достижений; очки занятия копятся в P.xp. */
  const won = ev => { if (P.mode !== 'place') P.xp += Game.hit(S, day(), ev); };
  /** Показали слово: если оно новое, завести о нём запись. */
  const met = w => { if (w.own || Study.mem(S, w.key)) return; Study.meet(S, B, w.key, day()); won({ fresh: 1 }); };
  const EAR = ['hear', 'listen', 'ear'], HAND = ['type', 'build', 'listen', 'spell', 'forms'];
  const GOOD = ['Верно', 'Отлично', 'Так и есть', 'Точно', 'Хорошо'];
  const audio = (t, cls = '', lang = '') => mute || !S.set.sound ? '' : `<span class="hear ${cls}"><button data-play="${esc(t)}" data-lg="${esc(lang)}" aria-label="Послушать">🔊</button><button data-play="${esc(t)}" data-lg="${esc(lang)}" data-slow="1" aria-label="Послушать медленно">🐢</button></span>`;
  const en = t => `<span class="en" lang="${COURSE.code}" data-en="${esc(Course.show(t))}">${words(t)}</span>`;

  /** Чтение русскими буквами — только в первых десяти уроках, потом оно мешает. */
  const pron = (t, id) => { if (!ko() || !S.set.pron || Hangul.isLetter(t)) return ''; const own = !id && B.extra.get(t.toLowerCase()); if (!id) { const p = own ? Packs.pron(own) : Hangul.pron(t); return p ? `<small class="pron">${esc(p)}</small>` : ''; } const i = core().findIndex(u => u.id === B.byId.get(id)?.unit); return i >= 0 && i < 10 ? `<small class="pron">${esc(B.words.get(t)?.pron || Hangul.pron(t))}</small>` : ''; };

  /* ── Ход урока ── */
  function open(p) {
    P = { mode: 'lesson', xp: 0, i: 0, ok: 0, bad: 0, used: 0, est: 0, seenN: 0, nodes: [], news: [], miss: {}, topics: {}, day: day(), ...p }; mute = Voice.missing(); noSay = false; KuVoice.warm(); $('app').inert = true; $('play').hidden = false; at = Date.now(); step();
  }
  const keep = () => { if (P.mode === 'lesson' || P.mode === 'repeat') store.set(LS_NOW, JSON.stringify(P)); };
  /** Время за заданием: не больше полутора минут, чтобы отложенный телефон не считался занятием. Чтение и письмо дольше. */
  function spend() { const sec = Math.min((Date.now() - at) / 1000, ['read', 'write', 'dialog'].includes(E?.t) ? 300 : 90); at = Date.now(); P.used += sec; const none = !S.days[day()]; if (P.i || P.used > 5) { S.days[day()] = Math.round(((S.days[day()] || 0) + sec) * 10) / 10; if (none) won({}); } }
  document.addEventListener('visibilitychange', () => { if (!P) return; if (document.hidden) { spend(); save(); keep(); } else at = Date.now(); });
  function step() {
    if (P.mode === 'place') { E = askTest.ask(); if (!E) return placed(); }
    else {
      if (P.min && P.used > P.min * 66 && P.list[P.i]?.opt) P.list = P.list.slice(0, P.i);               // время вышло: необязательное не навязываем
      while (P.list[P.i]?.t === 'say' && noSay) { P.i++; passed(P.list[P.i - 1]); }
      E = P.list[P.i]; if (!E) return end();
    }
    E = adapt(E); answered = false; onNext = null; hideTip(); Voice.stop(); bar(); foot.className = ''; foot.innerHTML = ''; body.innerHTML = ''; body.scrollTop = 0; body.className = 'k-' + E.t; DRAW[E.t](E); ahead(E); ahead(P.list?.[P.i + 1]); at = Date.now();
  }
  /** Что прозвучит в задании — готовим, пока человек думает. */
  function ahead(e) { if (mute || !e) return; try { const w = e.word && word(e); if (w) Voice.soon(w.en, w.lang); else if (e.t === 'gap') { const g = e.g || node(e).gaps[e.i]; Voice.soon(g.t.replace('___', g.a)); } else if (['sound', 'ear', 'spell'].includes(e.t)) Voice.soon(node(e).reads[e.i].en); else if (['build', 'listen', 'type', 'say'].includes(e.t)) Voice.soon(phrase(e).en); } catch {} }
  function bar() { const v = P.mode === 'place' ? askTest.asked / askTest.total : P.i / P.list.length, p = Math.round(Math.min(1, v) * 100); $('pl-bar').firstElementChild.style.width = p + '%'; $('pl-bar').setAttribute('aria-valuenow', p); }
  /** Без звука задания на слух становятся обычными. */
  const TWINS = 'ㅇㅐㅔㅒㅖㅚㅙㅞ';      // на слух не узнать: кружок молчит, остальные звучат попарно одинаково
  function adapt(e) { if (e.t === 'hear' && TWINS.includes(e.word)) return { ...e, t: 'choose', dir: 'en' }; if (ko() && e.t === 'type' && !S.set.keys && e.tiles) return { ...e, t: e.word ? 'spell' : 'build' }; if (e.t === 'ear') return mute || !S.set.sound ? { ...e, t: 'sound' } : e; if (!mute && S.set.sound) return e; return e.t === 'listen' ? { ...e, t: 'build' } : e.t === 'hear' ? { ...e, t: 'choose', dir: 'en' } : e; }
  const btn = (text, id = 'pl-next', dis) => { foot.innerHTML = `<button class="big" id="${id}"${dis ? ' disabled' : ''}>${text}</button>`; return $(id); };
  const itemId = e => e.word && B.extra.has(e.word) || e.topic ? ('pk:' + (e.topic ? e.topic.split(':')[0] + ':' + (ko() ? 'gap' : e.topic.split(':')[1]) : B.extra.get(e.word).pack + ':' + B.extra.get(e.word).line)).toLowerCase().replace(/[^a-z0-9 .:'-]/g, '').slice(0, 80) : ko() ? 'ko:' + (w => w ? w.node + ':w' + B.byId.get(w.node).words.findIndex(x => x.en === w.en) : e.node + ':' + e.t + (e.i ?? ''))(B.words.get(e.word || e.words?.[0])).toLowerCase() : (e.word ? 'w:' + e.word : e.words ? 'w:' + e.words[0] : e.node + ':' + e.t + (e.i ?? '')).toLowerCase().replace(/[^a-z0-9 .:'-]/g, '').slice(0, 80);

  /** Ответ дан: записать, показать разбор. o: right — верный ответ, why — почему, note — примечание. */
  function answer(ok, o = {}) {
    if (answered) return; answered = true; spend(); const d = day();
    if (P.mode === 'place') askTest.put(ok);
    else if (P.mode === 'quiz') { if (!ok) P.miss[E.node] = 1; if (ok) won({ right: 1 }); }
    else {
      const w = E.word && word(E); if (w?.own) { if (!E.again) Own.grade(w, ok); } else if (w && !E.again) { met(w); Study.grade(S, E.word, ok, d); } if (E.topic && !E.again) P.topics[E.topic] = [(P.topics[E.topic]?.[0] || 0) + (ok ? 1 : 0), (P.topics[E.topic]?.[1] || 0) + 1];
      if (ok) won({ right: E.again ? 0 : 1, hear: EAR.includes(E.t) ? 1 : 0, typed: HAND.includes(E.t) ? 1 : 0, rep: E.rev && E.word && !E.again ? 1 : 0 }); if (E.node && E.rev && S.g[E.node] && !E.again) Study.gradeNode(S, E.node, ok, d);
      if (!ok && (E.again || 0) < 2) P.list.splice(Math.min(P.i + 4, P.list.length), 0, { ...E, again: (E.again || 0) + 1, opt: 0, ...(E.o && Array.isArray(E.o) ? { o: Study.mix(E.o, Math.random) } : {}), ...(E.tiles ? { tiles: Study.mix(E.tiles, Math.random) } : {}) });
    }
    if (!E.again || quizMode()) ok ? P.ok++ : P.bad++;
    const q = E; P.i++; if (P.mode === 'lesson') passed(q); save(); keep();
    foot.className = ok ? 'good' : 'miss';
    foot.innerHTML = `<div class="fb"><b>${ok ? o.note || GOOD[P.ok % GOOD.length] : quizMode() ? 'Правильный ответ' : 'Не совсем. Правильно так'}</b>${!ok || o.show ? `<p class="r">${en(o.right || '')}</p>` : ''}${o.ru ? `<p>${esc(o.ru)}</p>` : ''}${o.why ? `<p class="why">${esc(o.why)}</p>` : ''}</div><button class="big" id="pl-next">Дальше</button>`;
    next(); if (o.say !== '') Voice.say(o.say || o.right || '', false, o.lang);
  }
  function next() { onNext = () => { onNext = null; step(); }; $('pl-next').onclick = () => onNext?.(); $('pl-next').focus({ preventScroll: true }); }
  /** Задание без проверки (правило, карточка, фраза вслух). */
  function pass() { spend(); const q = E; P.i++; if (P.mode === 'lesson') passed(q); save(); keep(); step(); }
  /** Тема пройдена, когда в уроке больше нет её обязательных заданий. */
  function passed(e) { if (e?.of && !P.list.slice(P.i).some(x => x.of === e.of && !x.opt)) { const isNew = !(e.of in S.done); Study.finish(S, B, e.of, day()); if (isNew) P.news.push(e.of); } }

  /* ── Задания ── */
  const FORM = { en: ['Вторая форма: что было вчера', 'Третья форма: после have'], ko: ['Настоящее время на 요', 'Прошедшее время'] };
  const trio = w => `<div class="trio"><div><small>${ko() ? 'словарь' : 'первая'}</small><b lang="${COURSE.code}">${esc(w.en)}</b></div>${w.forms.map((f, i) => `<div><small>${ko() ? ['сейчас', 'раньше'][i] : ['вторая', 'третья'][i]}</small><b lang="${COURSE.code}">${esc(f)}</b></div>`).join('')}</div>`;
  const example = w => w.ex ? `<div class="bub">${en(w.ex)}${audio(w.ex)}<small>${esc(w.exru)}</small></div>` : '';
  const DRAW = {
    intro(e) {
      const n = node(e); body.innerHTML = `<h2>${esc(n.title)}</h2><div class="ex">${n.ex.map(x => `<div class="bub">${en(x[0])}${audio(x[0])}${pron(x[0], n.id)}<small>${esc(x[1])}</small></div>`).join('')}</div><p class="rule">${esc(n.rule)}</p>${n.trap ? `<p class="trap"><b>Осторожно.</b> ${esc(n.trap)}</p>` : ''}`;
      btn('Понятно').onclick = pass; Voice.say(n.ex[0][0]);
    },
    card(e) {
      const w = word(e); met(w);
      body.innerHTML = `<p class="ask">${w.letter ? 'Новая буква' : 'Новое слово'}</p><div class="wcard${w.letter ? ' abc' : ''}">${w.icon ? `<i>${esc(w.icon)}</i>` : ''}<b lang="${COURSE.code}">${esc(w.en)}</b>${audio(w.en)}${pron(w.en, w.node)}<span>${esc(w.ru)}</span></div>${w.forms ? trio(w) : ''}${example(w)}`; btn('Запомню').onclick = pass; Voice.say(w.en);
    },
    choose(e) {
      const w = word(e), ru = e.dir === 'ru'; body.innerHTML = `<p class="ask">${w.letter ? ru ? 'Какая это буква?' : 'Какой это звук?' : ru ? `Как это ${COURSE.by}?` : 'Что это значит?'}</p><div class="q">${ru ? `<b>${esc(w.ru)}</b>` : `<b lang="${langOf(w)}">${esc(w.en)}</b>${audio(w.en, '', w.lang)}`}</div>${opts(e.o, ru)}`;
      const a = ru ? w.en : w.ru; bindOpts(e.o, a, x => answer(x === a, { right: w.en, ru: w.ru, say: w.en, lang: w.lang })); if (!ru) Voice.say(w.en, false, w.lang);
    },
    hear(e) {
      const w = word(e); body.innerHTML = `<p class="ask">Что вы услышали?</p><div class="ear">${audio(w.en, 'xl', w.lang)}</div>${opts(e.o)}<button class="link" id="no-ear">Сейчас не могу слушать</button>`;
      bindOpts(e.o, w.ru, x => answer(x === w.ru, { right: w.en, ru: w.ru, say: w.en, show: true, lang: w.lang })); noEar(); Voice.say(w.en, false, w.lang);
    },
    gap(e) {
      const g = e.g || node(e).gaps[e.i], [l, r] = g.t.split('___'); body.innerHTML = `<p class="ask">Что подходит?</p><div class="bub lead"><span class="en" lang="${COURSE.code}" data-en="${esc(Course.show(g.t))}">${words(l)}<u></u>${words(r)}</span></div>${opts(e.o, true)}`;
      const full = g.t.replace('___', g.a); bindOpts(e.o, g.a, x => { body.querySelector('u').textContent = g.a; answer(x === g.a, { right: full, why: g.why, say: full }); });
    },
    /* Хангыль: прочитать, узнать на слух, собрать из букв или слогов */
    sound(e) {
      const x = node(e).reads[e.i]; body.innerHTML = `<p class="ask">Как это читается?</p><div class="q"><b class="hg" lang="ko">${esc(x.en)}</b></div>${opts(e.o, false, Hangul.pron)}`;
      bindOpts(e.o, x.en, v => answer(v === x.en, { right: x.en, ru: `${Hangul.pron(x.en)} — ${x.ru}`, say: x.en, show: true }));
    },
    ear(e) {
      const x = node(e).reads[e.i]; body.innerHTML = `<p class="ask">Что вы услышали?</p><div class="ear">${audio(x.en, 'xl')}</div>${opts(e.o, true)}<button class="link" id="no-ear">Сейчас не могу слушать</button>`;
      bindOpts(e.o, x.en, v => answer(v === x.en, { right: x.en, ru: `${Hangul.pron(x.en)} — ${x.ru}`, say: x.en, show: true })); noEar(); Voice.say(x.en);
    },
    spell(e) {
      const x = e.word ? word(e) : node(e).reads[e.i], abc = e.tiles.some(Hangul.isLetter), put = [], made = () => { const l = put.map(i => e.tiles[i]); return abc ? Hangul.compose(l) : l.join(''); }, want = x.en.replace(/[^가-힣]/g, '');
      body.innerHTML = `<p class="ask">Соберите слово ${abc ? 'из букв' : 'из слогов'}</p><p class="ru">${e.word ? esc(x.ru) : `${esc(Hangul.pron(x.en))}<small>${esc(x.ru)}</small>`}</p><div class="made" id="line" lang="ko" aria-live="polite"></div><div class="bank" id="bank">${e.tiles.map((t, i) => `<button data-t="${i}" lang="ko">${esc(t)}</button>`).join('')}</div><button class="link" id="undo">Стереть последнюю</button>`;
      const b = btn('Проверить', 'pl-check', true), draw = () => { $('line').textContent = made(); $('bank').querySelectorAll('[data-t]').forEach(t => { const on = put.includes(+t.dataset.t); t.classList.toggle('gone', on); t.disabled = answered || on; }); b.disabled = !put.length; $('undo').disabled = answered || !put.length; };
      $('bank').onclick = ev => { const t = ev.target.closest('[data-t]'); if (!t || t.disabled || answered) return; put.push(+t.dataset.t); draw(); }; $('undo').onclick = () => { put.pop(); draw(); }; draw();
      b.onclick = () => { const said = made(), ok = said === want || !!e.word && Study.sameWord(B, said, e.word) === 'ok'; $('line').classList.add(ok ? 'good' : 'miss'); answer(ok, { right: x.en, ru: e.word ? '' : `${Hangul.pron(x.en)} — ${x.ru}`, show: ok && said !== want, say: x.en }); draw(); };
    },
    build(e) { line(e, `<p class="ask">Скажите это ${COURSE.by}</p><p class="ru">${esc(phrase(e).ru)}</p>`); },
    listen(e) { line(e, `<p class="ask">Соберите то, что слышите</p><div class="ear">${audio(phrase(e).en, 'xl')}</div>`, '<button class="link" id="no-ear">Сейчас не могу слушать</button>'); noEar(); Voice.say(phrase(e).en); },
    pairs(e) {
      const ws = e.words.map(k => Study.wordOf(B, k)), left = Study.mix(ws, Math.random), right = Study.mix(ws, Math.random), miss = new Set(); let a = null, n = 0;
      body.innerHTML = `<p class="ask">Найдите пары</p><div class="pairs"><div>${left.map(w => `<button data-l="${esc(w.key)}" lang="${COURSE.code}">${esc(w.en)}</button>`).join('')}</div><div>${right.map(w => `<button data-r="${esc(w.key)}">${esc(w.ru)}</button>`).join('')}</div></div>`;
      body.querySelector('.pairs').onclick = ev => {
        const b = ev.target.closest('button'); if (!b || b.disabled) return; if (b.dataset.l) Voice.say(b.textContent);
        if (!a || !!a.dataset.l === !!b.dataset.l) { a?.classList.remove('on'); a = a === b ? null : b; a?.classList.add('on'); return; }
        const k1 = a.dataset.l || a.dataset.r, k2 = b.dataset.l || b.dataset.r; a.classList.remove('on');
        if (k1 === k2) { for (const x of [a, b]) { x.disabled = true; x.classList.add('good'); } if (++n === ws.length) { answered = true; spend(); ws.forEach(w => { if (w.own) return Own.grade(w, !miss.has(w.key)); met(w); if (miss.has(w.key) || !Study.mem(S, w.key)?.[0]) Study.grade(S, w.key, !miss.has(w.key), day()); }); P.ok++; won({ right: 1 }); const q = E; P.i++; if (P.mode === 'lesson') passed(q); save(); keep(); foot.className = 'good'; btn('Дальше'); next(); } }
        else { miss.add(b.dataset.l || a.dataset.l); for (const x of [a, b]) { x.classList.add('miss'); setTimeout(() => x.classList.remove('miss'), 450); } } a = null;
      };
    },
    type(e) {
      const w = e.word && word(e), p = e.word ? { en: w.en, ru: w.ru, alt: [] } : phrase(e); body.innerHTML = `<p class="ask">Напишите ${COURSE.by}</p><p class="ru">${esc(p.ru)}</p><input id="inp" lang="${COURSE.code}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Ответ ${COURSE.by}" enterkeyhint="done"><button class="link" id="idk">Не помню</button>`;
      const b = btn('Проверить', 'pl-check', true), inp = $('inp'), go = () => { if (answered || !inp.value.trim()) return; const r = w?.own ? Own.same(inp.value, w.en) : w ? Study.sameWord(B, inp.value, w.key) : Study.same(B, inp.value, p); inp.disabled = true; answer(r !== 'no', { right: p.en, show: r === 'typo' || r === 'ok' && w && !w.own && Course.tokens(inp.value).join() !== Course.tokens(p.en).join(), note: r === 'typo' ? 'Верно, только с опиской' : '', say: p.en, lang: w?.lang }); };
      inp.oninput = () => { b.disabled = !inp.value.trim(); }; inp.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); go(); } }; b.onclick = go; $('idk').onclick = () => { inp.disabled = true; answer(false, { right: p.en, say: p.en }); }; inp.focus({ preventScroll: true });
    },
    /* Наборы: карточка с переворотом, одна форма, все формы сразу */
    flip(e) {
      const w = word(e); let open = false; const draw = () => {
        body.innerHTML = `<p class="ask">${open ? 'Помните это слово?' : 'Вспомните перевод и переверните'}</p><button class="wcard flip${open ? ' on' : ''}" id="card"><b lang="${langOf(w)}">${esc(w.en)}</b>${open ? `<span>${esc(w.ru)}</span>` : '<span class="turn">Нажмите, чтобы перевернуть</span>'}</button><div class="ear">${audio(w.en, '', w.lang)}</div>${open ? (w.forms ? trio(w) : '') + example(w) : ''}`;
        $('card').onclick = () => { open = !open; draw(); };
        if (!open) { btn('Перевернуть').onclick = () => { open = true; draw(); }; return; }
        foot.innerHTML = '<div class="two"><button class="btn2" id="fl-no">Ещё учу</button><button class="big" id="fl-yes">Знаю</button></div>'; $('fl-no').onclick = () => done(false); $('fl-yes').onclick = () => done(true); $('fl-yes').focus({ preventScroll: true });
      }, done = ok => {
        if (answered) return; answered = true; spend(); const d = day(), was = Study.mem(S, w.key); if (w.own) Own.grade(w, ok, true); else { met(w); Study.grade(S, w.key, ok, d); if (ok && !was) { const m = Study.mem(S, w.key); m[0] = Study.KNOWN; m[1] = d + 2 + P.i % 20; } }      // незнакомое, а человек знает: сразу в память, проверим в ближайшие недели
        if (ok) { P.ok++; won({ right: 1 }); } else { P.bad++; if (!e.again) P.list.splice(Math.min(P.i + 6, P.list.length), 0, { ...e, again: 1 }); } P.i++; save(); step();
      }; draw(); Voice.say(w.en, false, w.lang);
    },
    form(e) {
      const w = word(e), a = w.forms[e.k]; body.innerHTML = `<p class="ask">${FORM[COURSE.code][e.k]}</p><div class="q col"><b lang="${COURSE.code}">${esc(w.en)}</b><small>${esc(w.ru)}</small></div>${opts(e.o, true)}`;
      bindOpts(e.o, a, x => answer(x === a, { right: [w.en, ...w.forms].join(' — '), ru: w.ru, show: true, say: [w.en, ...w.forms].join(', ') }));
    },
    forms(e) {
      const w = word(e); if (ko() && !S.set.keys) { const k = P.i % 2; E = { ...e, t: 'form', k, o: Packs.form(w, Math.random, k).o }; body.className = 'k-form'; return DRAW.form(E); }
      body.innerHTML = `<p class="ask">Напишите две другие формы</p><div class="q col"><b lang="${COURSE.code}">${esc(w.en)}</b><small>${esc(w.ru)}</small></div>${[0, 1].map(i => `<label class="fld"><span>${FORM[COURSE.code][i]}</span><input class="inp" id="f${i}" lang="${COURSE.code}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="${i ? 'done' : 'next'}"></label>`).join('')}<button class="link" id="idk">Не помню</button>`;
      const b = btn('Проверить', 'pl-check', true), f = [$('f0'), $('f1')], one = (v, x) => { v = v.trim().toLowerCase().replace(/\s+/g, ' '); return v === x.toLowerCase().replace(/\s*([/,])\s*/g, '$1') || v === x.toLowerCase() || Packs.variants(x).some(y => y.toLowerCase() === v); }, end = ok => { f.forEach((x, i) => { x.disabled = true; x.classList.add(one(x.value, w.forms[i]) ? 'good' : 'miss'); }); answer(ok, { right: [w.en, ...w.forms].join(' — '), ru: w.ru, say: [w.en, ...w.forms].join(', ') }); };
      const go = () => { if (!answered && f.every(x => x.value.trim())) end(f.every((x, i) => one(x.value, w.forms[i]))); }; f.forEach((x, i) => { x.oninput = () => { b.disabled = !f.every(y => y.value.trim()); }; x.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); if (!i) f[1].focus(); else go(); } }; });
      b.onclick = go; $('idk').onclick = () => end(false); f[0].focus({ preventScroll: true });
    },
    say(e) {
      const p = phrase(e); body.innerHTML = `<p class="ask">Повторите вслух</p><div class="bub lead">${en(p.en)}${audio(p.en)}${pron(p.en, e.node)}<small>${esc(p.ru)}</small></div><button class="link" id="no-say">Сейчас не могу говорить</button>`;
      btn('Сказал вслух').onclick = pass; $('no-say').onclick = () => { noSay = true; pass(); }; Voice.say(p.en);
    },
    dialog(e) {
      const n = node(e); let i = 0, bad = 0; body.innerHTML = `<h2>${esc(n.title)}</h2><p class="soft">${esc(n.scene)}</p><div class="talk" id="talk"></div><div id="d-opt"></div>`;
      const put = l => { $('talk').insertAdjacentHTML('beforeend', `<div class="bub ${l.who === 'B' ? 'me' : ''}">${en(l.en)}${audio(l.en)}<small>${esc(l.ru)}</small></div>`); const x = $('talk').lastElementChild; requestAnimationFrame(() => x.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })); };
      const run = async () => {
        const l = n.lines[i], my = E; foot.innerHTML = ''; if (!l) { P.ok++; won({ right: 1 }); spend(); answered = true; P.i++; if (P.mode === 'lesson') passed(my); save(); keep(); foot.className = 'good'; foot.innerHTML = `<div class="fb"><b>${bad ? 'Разговор пройден' : 'Разговор без единой ошибки'}</b></div><button class="big" id="pl-next">Дальше</button>`; next(); return; }
        if (l.who === 'A') { put(l); Voice.say(l.en); btn('Ответить', 'pl-d').onclick = () => { i++; run(); }; if (n.lines[i + 1]?.who !== 'B') $('pl-d').textContent = 'Дальше'; return; }
        const o = e.o[i]; $('d-opt').innerHTML = `<p class="ask">Что ответите? <span class="ru2">${esc(l.ru)}</span></p>${opts(o, true)}`; $('d-opt').scrollIntoView({ block: 'nearest' });
        $('d-opt').querySelectorAll('[data-o]').forEach(b => b.onclick = () => { if (o[+b.dataset.o] !== l.en) { bad++; b.classList.add('miss'); b.disabled = true; return; } $('d-opt').innerHTML = ''; put(l); Voice.say(l.en); i++; btn('Дальше', 'pl-d').onclick = run; });
      }; run();
    },
    read(e) {
      const n = node(e); let i = -1, bad = 0; body.innerHTML = `<h2>${esc(n.title)}</h2><p class="soft">Незнакомое слово можно нажать.</p>${n.paras.map(p => `<div class="para">${en(p[0])}${audio(p[0])}<small hidden>${esc(p[1])}</small></div>`).join('')}<button class="link" id="r-ru">Показать перевод</button><div id="r-q"></div>`;
      $('r-ru').onclick = () => { const l = body.querySelectorAll('.para small'), h = l[0].hidden; l.forEach(x => { x.hidden = !h; }); $('r-ru').textContent = h ? 'Скрыть перевод' : 'Показать перевод'; };
      const ask = () => {
        i++; const q = n.qs[i]; if (!q) { P.ok++; won({ right: 1 }); spend(); answered = true; const my = E; P.i++; if (P.mode === 'lesson') passed(my); save(); keep(); foot.className = 'good'; foot.innerHTML = `<div class="fb"><b>${bad ? 'Текст разобран' : 'Всё поняли верно'}</b></div><button class="big" id="pl-next">Дальше</button>`; next(); return; }
        foot.innerHTML = ''; const o = e.o[i]; $('r-q').innerHTML = `<p class="ask">${esc(q.q)}</p>${opts(o, !/[а-яё]/i.test(q.a))}`; $('r-q').scrollIntoView({ block: 'end' });
        $('r-q').querySelectorAll('[data-o]').forEach(b => b.onclick = () => { if (o[+b.dataset.o] !== q.a) { bad++; b.classList.add('miss'); b.disabled = true; return; } b.classList.add('good'); $('r-q').querySelectorAll('button').forEach(x => { x.disabled = true; }); if (q.why) $('r-q').insertAdjacentHTML('beforeend', `<p class="why">${esc(q.why)}</p>`); btn('Дальше', 'pl-d').onclick = ask; $('pl-d').focus({ preventScroll: true }); });
      }; btn('К вопросам', 'pl-d').onclick = ask;
    },
    write(e) {
      const n = node(e); body.innerHTML = `<h2>${esc(n.title)}</h2><p class="rule">${esc(n.task)}</p><textarea id="txt" lang="${COURSE.code}" rows="6" maxlength="800" autocomplete="off" spellcheck="false" aria-label="Ваш текст"${ko() ? ' placeholder="Нет корейской клавиатуры? Напишите на бумаге или скажите вслух"' : ''}>${esc(S.wr[n.id] || '')}</textarea><div id="w-s"></div>`;
      const hold = () => { const v = $('txt').value.trim(); if (v) S.wr[n.id] = v; }; btn('Сравнить с образцом', 'pl-d').onclick = () => { hold(); save(); $('w-s').innerHTML = `<p class="ask">Как можно написать</p><div class="bub">${en(n.sample)}${audio(n.sample)}</div><p class="soft">Ваш текст может быть другим. ${COURSE.write}</p>`; $('w-s').scrollIntoView({ block: 'end' }); btn('Готово').onclick = () => { hold(); P.ok++; won({ right: 1 }); pass(); }; };
    }
  };
  const opts = (o, eng, name = Course.show) => `<div class="opts">${o.map((x, i) => `<button data-o="${i}"${eng ? ` lang="${COURSE.code}"` : ''}><kbd>${i + 1}</kbd>${esc(name(x))}</button>`).join('')}</div>`;
  function bindOpts(o, right, cb) { const all = body.querySelectorAll('.opts [data-o]'); all.forEach(b => b.onclick = () => { if (answered) return; all.forEach(x => { x.disabled = true; if (o[+x.dataset.o] === right) x.classList.add('good'); }); if (o[+b.dataset.o] !== right) b.classList.add('miss'); cb(o[+b.dataset.o]); }); }
  const noEar = () => { $('no-ear').onclick = () => { mute = true; const e = adapt(E); Voice.stop(); E = e; body.className = 'k-' + e.t; DRAW[e.t](e); note('До конца урока — без заданий на слух'); }; };
  /** Сборка фразы из слов. Слово ставится касанием, снимается касанием. */
  function line(e, head, tail = '') {
    const p = phrase(e), put = []; body.innerHTML = `${head}<div class="line" id="line" aria-label="Ваш ответ"></div><div class="bank" id="bank">${e.tiles.map((t, i) => `<button data-t="${i}" lang="${COURSE.code}">${esc(t)}</button>`).join('')}</div>${tail}`;
    const b = btn('Проверить', 'pl-check', true), draw = () => { $('line').innerHTML = put.map(i => `<button data-u="${i}" lang="${COURSE.code}">${esc(e.tiles[i])}</button>`).join(''); $('bank').querySelectorAll('[data-t]').forEach(x => { x.classList.toggle('gone', put.includes(+x.dataset.t)); x.disabled = answered || put.includes(+x.dataset.t); }); b.disabled = !put.length; };
    $('bank').onclick = ev => { const x = ev.target.closest('[data-t]'); if (!x || x.disabled || answered) return; put.push(+x.dataset.t); draw(); if (e.t === 'build') Voice.say(e.tiles[+x.dataset.t]); }; $('line').onclick = ev => { const x = ev.target.closest('[data-u]'); if (!x || answered) return; put.splice(put.indexOf(+x.dataset.u), 1); draw(); };
    b.onclick = () => { const said = put.map(i => e.tiles[i]).join(' '), ok = Study.same(B, said, e.t === 'listen' ? { en: p.en } : p) === 'ok'; $('line').classList.add(ok ? 'good' : 'miss'); answer(ok, { right: p.en, ru: e.t === 'listen' ? p.ru : '', show: ok && Course.tokens(said).join() !== Course.tokens(p.en).join(), say: p.en }); draw(); };
  }

  /* ── Конец ── */
  function shut() { Voice.stop(); P = E = null; onNext = null; $('play').hidden = true; $('app').inert = false; body.innerHTML = foot.innerHTML = ''; plan = null; }
  function close(t = 'today') { shut(); go(t); }
  function studied() { if (KuCloud.user) KuCloud.rpc('lang_studied').catch(() => {}); }
  function result(html, buttons) { E = null; onNext = null; $('pl-bar').firstElementChild.style.width = '100%'; body.className = 'k-end'; body.innerHTML = html; body.scrollTop = 0; foot.className = ''; foot.innerHTML = buttons.map(([t], i) => `<button class="${i ? 'btn2' : 'big'}" id="r-${i}">${t}</button>`).join(''); buttons.forEach(([, f], i) => { $('r-' + i).onclick = f; }); $('r-0').focus({ preventScroll: true }); }
  function end() {
    if (P.mode !== 'drill') store.del(LS_NOW); if (P.mode === 'quiz') return P.over(P); if (P.mode === 'drill') return drilled();
    if (P.est) Study.pace(S, P.est, P.used); studied(); const news = P.news.map(id => B.byId.get(id)), ws = news.flatMap(n => n.words || []), units = [...new Set(news.map(n => n.unit))].map(id => B.unit.get(id)).filter(unitDone), m = Math.max(1, Math.round(P.used / 60)); won({ topic: news.length, unit: units.length, repeat: P.mode === 'repeat' ? 1 : 0, clean: !P.bad && P.ok >= 6 ? 1 : 0 }); const prize = Wins.settle(P.xp); save(); P.done = true;
    if (units.length || prize.big) { KuArcade.confetti?.(); }
    result(`<div class="fin"><i>${units.length ? '🏅' : '✓'}</i><h1>${units.length ? 'Урок пройден целиком' : 'На сегодня готово'}</h1>${units.map(u => `<p class="can"><i>✓</i>${esc(u.can)}</p>`).join('')}<div class="nums"><div><b>${m}</b><small>${many(m, 'минута', 'минуты', 'минут').replace(/^\d+ /, '')}</small></div><div><b>${ws.length}</b><small>новых слов</small></div><div><b>${P.ok + P.bad ? Math.round(100 * P.ok / (P.ok + P.bad)) : 100}%</b><small>с первого раза</small></div></div>${prize.html}${ws.length ? `<p class="wl">${ws.slice(0, 12).map(w => `<b lang="${COURSE.code}">${esc(w.en)}</b> ${esc(w.ru)}`).join('<br>')}</p>` : ''}<p class="soft">${ws.length ? 'Завтра эти слова вернутся ненадолго, чтобы закрепиться.' : 'Повторённое вернётся тогда, когда начнёт забываться.'}</p></div>`,
      [['Готово', () => close()], ['Ещё 3 минуты', () => { const L = Study.lesson(S, B, 3, day(), Math.random); shut(); lesson(L); }]]);
  }
  /** Конец занятия по набору: сколько узнали, очки, что дальше. */
  function drilled() {
    for (const [k, [ok, all]] of Object.entries(P.topics)) { const pc = Math.round(100 * ok / all), was = S.tp[k]?.[0] || 0; if (all >= 4) S.tp[k] = [Math.max(was, pc), day()]; }
    studied(); won({ clean: !P.bad && P.ok >= 6 ? 1 : 0 }); P.own?.(P); const prize = Wins.settle(P.xp), pc = P.ok + P.bad ? Math.round(100 * P.ok / (P.ok + P.bad)) : 100, again = P.again, back = P.back || (() => go('sets')), miss = [...new Set(P.list.filter(e => e.again && e.word).map(e => e.word))].map(k => Study.wordOf(B, k)).filter(Boolean); save(); P.done = true; if (prize.big) KuArcade.confetti?.();
    result(`<div class="fin"><i>${pc >= 80 ? '🌟' : '✓'}</i><h1>${esc(P.title || 'Готово')}</h1><div class="nums"><div><b>${P.ok}</b><small>верно</small></div><div><b>${pc}%</b><small>с первого раза</small></div><div><b>${Math.max(1, Math.round(P.used / 60))}</b><small>мин</small></div></div>${prize.html}${miss.length ? `<p class="soft">Стоит повторить:</p><p class="wl">${miss.slice(0, 10).map(w => `<b lang="${langOf(w)}">${esc(w.en)}</b> ${esc(w.ru)}`).join('<br>')}</p>` : ''}</div>`,
      [...(again ? [['Продолжить', () => { shut(); again(); }]] : []), ['Готово', () => { shut(); back(); }]]);
  }
  function placed() {
    const c = core(), n = askTest.at, u = c[Math.min(n, c.length - 1)], full = n >= c.length;
    result(`<div class="fin"><i>🎯</i><h1>${n ? full ? `${COURSE.levels[levels().at(-1)].tag}: вы уже это знаете` : 'Начнём с урока «' + esc(u.title) + '»' : 'Начнём с самого начала'}</h1><p>${n ? `Пропустим ${many(n, 'урок', 'урока', 'уроков')}: они вам знакомы. Слова из них ненадолго появятся в повторении — на всякий случай.` : 'Первые уроки короткие и простые, вы быстро пойдёте дальше.'}</p></div>`,
      [[n ? 'Согласен' : 'Начать', () => { const to = full ? B.units.length : B.units.indexOf(u); Study.skip(S, B, B.units.slice(0, to).map(x => x.id), day()); began(); }], ...(n ? [['Всё равно с нуля', () => began()]] : [])]);
  }
  function began() { S.on = true; if (!S.start) S.start = day(); save(); close(); }

  /* ── Запуск ── */
  const lesson = L => open({ mode: 'lesson', list: L.list, nodes: L.nodes, min: L.min, est: L.sec }), repeat = () => open({ mode: 'repeat', list: Study.repeat(S, B, day(), Math.random) });
  function check(l) {
    const us = unitsOf(l).filter(u => Study.level(u.id));
    open({ mode: 'quiz', list: Study.quiz(B, us.map(u => u.id), 20, Math.random), over(p) { const pc = Math.round(100 * p.ok / p.list.length), ok = pc >= 80; if (ok && !(S.lvl[l] >= 80)) won({ level: 1 }); S.lvl[l] = Math.max(S.lvl[l] || 0, pc); const weak = [...new Set(Object.keys(p.miss).map(id => B.byId.get(id).unit))].map(id => B.unit.get(id)); for (const id of Object.keys(p.miss)) if (id in S.done) S.g[id] = [1, day()]; studied(); const prize = Wins.settle(P.xp); save(); if (ok) KuArcade.confetti?.();
      result(`<div class="fin"><i>${ok ? '🏅' : '🧭'}</i><h1>${ok ? `${COURSE.levels[l].tag}: подтверждено` : 'Пока рановато'}</h1><p>Верно ${p.ok} из ${p.list.length}. ${ok ? 'Можно идти дальше.' : 'Нужно 16. Ничего страшного: проверку можно пройти ещё раз.'}</p>${prize.html}${weak.length ? `<p class="soft">Что повторить:</p><p class="wl">${weak.map(u => esc(u.icon + ' ' + u.title)).join('<br>')}</p>` : ''}</div>`, [['Готово', () => close('path')]]); } });
  }
  function skip(u) {
    open({ mode: 'quiz', list: Study.quiz(B, [u.id], 6, Math.random), over(p) { const ok = p.ok >= Math.min(5, p.list.length); if (ok) { Study.skip(S, B, [u.id], day()); save(); }
      result(`<div class="fin"><i>${ok ? '✓' : '✦'}</i><h1>${ok ? 'Да, вы это знаете' : 'Лучше пройти этот урок'}</h1><p>Верно ${p.ok} из ${p.list.length}. ${ok ? 'Урок отмечен, идём дальше.' : 'Знакомое пролетит быстро, а пробелы закроются.'}</p></div>`, [['Готово', () => close('path')]]); } });
  }
  /** Тест на уровень спрашивает по всем урокам: сначала докачиваем их. */
  async function place() { if (B.rest.length) { note('Загружаю уроки всех уровней…'); const c = COURSE; await loadRest(); if (c !== COURSE || !$('play').hidden) return; } askTest = Study.placement(B, core(), Math.random); open({ mode: 'place', list: [] }); }
  /** Выйти: урок сохранён после последнего ответа и продолжится с того же места. */
  function leave() { if (!P) return; const p = P, was = p.mode === 'lesson' && !p.done && p.i > 0; if (E && !answered) spend(); if (was && p.used > 60) studied(); save(); shut(); if (!S.on) { Start.show(3); return; } if (p.mode === 'drill') { (p.back || (() => go('sets')))(); return; } go('today'); if (was) note('Урок сохранён: продолжите, когда захотите'); }
  function menu() {
    openSheet(`<h2>Урок</h2>${E ? '<button class="row" id="m-bad"><i>🚩</i><span><b>Здесь ошибка</b><small>Перевод, правило или ответ неверны</small></span></button>' : ''}<button class="row" id="m-ear"><i>🔇</i><span><b>${mute ? 'Вернуть задания на слух' : 'Сейчас не могу слушать'}</b><small>До конца этого урока</small></span></button><button class="row" id="m-end"><i>⏸️</i><span><b>Прерваться</b><small>Продолжите с этого же места</small></span></button>`, b => {
      if (b.querySelector('#m-bad')) b.querySelector('#m-bad').onclick = report; b.querySelector('#m-ear').onclick = () => { mute = !mute; closeSheet(); note(mute ? 'Без заданий на слух' : 'Задания на слух вернулись'); if (mute && E && !answered && ['hear', 'listen'].includes(E.t)) { E = adapt(E); body.className = 'k-' + E.t; DRAW[E.t](E); } }; b.querySelector('#m-end').onclick = () => { closeSheet(); leave(); };
    });
  }
  function report() {
    const id = itemId(E); if (!KuCloud.user) { openSheet('<h2>Здесь ошибка</h2><p>Чтобы отправить замечание, войдите в аккаунт KuApp.</p><button class="btn2" data-close>Понятно</button>'); return; }
    openSheet('<h2>Что здесь не так?</h2><textarea id="rp" rows="4" maxlength="500" placeholder="Можно не писать, а просто отправить"></textarea><button class="big" id="rp-ok">Отправить</button>', b => { b.querySelector('#rp-ok').onclick = async () => { const t = b.querySelector('#rp').value.trim(); try { await KuCloud.rpc('lang_report', { p_item: id, p_note: t }); closeSheet(); note('Спасибо, замечание отправлено'); } catch (e) { note(e.message || 'Не отправилось: нужна сеть'); } }; });
  }
  $('pl-menu').onclick = menu;
  $('play').addEventListener('click', e => { const b = e.target.closest('[data-play]'); if (b) { const t = b.dataset.play; Voice.say(t, !!b.dataset.slow, b.dataset.lg); } });
  document.addEventListener('keydown', e => {
    if ($('play').hidden || !$('sheet').hidden || e.target.matches('textarea, input:not(:disabled)') || !$('arena').hidden) return;
    if (e.key === 'Enter' && !e.target.closest('button')) { const b = foot.querySelector('.big:not(:disabled)'); if (b) { e.preventDefault(); b.click(); } }
    if (/^[1-4]$/.test(e.key)) [...body.querySelectorAll('.opts')].pop()?.querySelector(`[data-o="${e.key - 1}"]:not(:disabled)`)?.click();
    if (e.key === ' ' && !e.target.closest('button')) { const b = body.querySelector('[data-play]'); if (b) { e.preventDefault(); b.click(); } }
  });
  /** Занятие по набору. o: title — итог, again — что по кнопке «Продолжить», back — куда вернуться, own — после «Моих слов». */
  const drill = (list, o = {}) => list.length ? open({ mode: 'drill', list, ...o }) : note('Здесь пока нечего спросить');
  return { drill, lesson, repeat, check, skip, place, resume: p => open({ ...p }), leave, close, get P() { return P; }, get E() { return E; } };
})();
