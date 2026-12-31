'use strict';
/* «Для взрослых»: замок с вопросом, что пройдено, что трудно, возраст, голос, настройки. */
const Parents = (() => {
  const AGES = ['5–6 лет', '7–8 лет', '9–11 лет'], RATE = ['Медленно', 'Обычно', 'Быстро'], n5 = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c}`;
  function gate(then) {
    const a = 6 + Math.floor(Math.random() * 4), b = 12 + Math.floor(Math.random() * 7), ok = a * b, l = [ok, ok + 10, ok - a, ok + b + 1].sort(() => Math.random() - .5); $('gate-q').textContent = `Сколько будет ${b} × ${a}?`;
    $('gate-a').innerHTML = l.map(v => `<button class="ku-btn" data-v="${v}">${v}</button>`).join(''); $('gate-a').querySelectorAll('button').forEach(x => { x.onclick = () => { $('gate').classList.remove('open'); if (+x.dataset.v === ok) then(); else KuArcade.toast('Не сошлось. Позови взрослого!'); }; }); $('gate').classList.add('open'); return ok;
  }
  /** Шаги, где было больше всего ошибок и подсказок. */
  const hard = () => COURSES.flatMap(c => c.steps.map((s, i) => ({ c, s, i, x: S.st[c.id]?.[s.id] }))).filter(q => q.x && q.x.e + q.x.h * 2 >= 3 && q.s.t !== 'play').sort((a, b) => b.x.e + b.x.h * 2 - a.x.e - a.x.h * 2).slice(0, 6);
  const seg = (id, l, v) => `<div class="ku-seg" id="${id}" role="group">${l.map((t, i) => `<button data-v="${i}" class="${i === v ? 'active' : ''}" aria-pressed="${i === v}">${t}</button>`).join('')}</div>`, sw = (id, t, on) => `<button class="sw" id="${id}" role="switch" aria-checked="${on}"><span>${t}</span><i></i></button>`;
  function draw() {
    const l = hard(), vs = Voice.list(), el = $('s-parents'), top = el.scrollTop;
    el.innerHTML = `<header class="bar"><h2>Для взрослых</h2></header><div class="cols"><section class="box"><h3>Что пройдено</h3>${COURSES.map(c => { const d = Store.done(c); return `<div class="row2"><span>${c.name}</span><b>${d} из ${c.steps.length}</b><div class="pb" style="--hue:${c.hue}"><i style="width:${d / c.steps.length * 100}%"></i></div>${Store.ready(c) ? `<button class="ku-btn sm" data-cert="${c.id}">Грамота</button>` : ''}</div>`; }).join('')}
      <p class="mut">${GAMES.map(g => { const x = S.games[g.id]; return x?.n ? `${g.name}: ${n5(x.n, 'партия', 'партии', 'партий')}, побед ${x.w}` : ''; }).filter(Boolean).join('. ') || 'Партий с Кнопиком пока не было'}.</p></section>
      <section class="box"><h3>Что было трудно</h3>${l.length ? l.map(q => `<div class="row2 hard"><span>${q.c.name}, шаг ${q.i + 1}<small>${esc(q.s.p)}</small><small>Ошибок: ${q.x.e}, подсказок: ${q.x.h}</small></span><button class="ku-btn sm" data-c="${q.c.id}" data-i="${q.i}">Повторить</button></div>`).join('') : '<p class="mut">Пока всё идёт легко. Здесь появятся шаги, где ребёнок часто ошибался или брал подсказки.</p>'}</section>
      <section class="box"><h3>Ребёнок</h3><label class="fld">Имя для грамоты<input id="kid-name" maxlength="24" autocomplete="off" value="${esc(S.name)}"></label><div class="fld">Возраст${seg('kid-age', AGES, S.age)}</div><p class="mut">От возраста зависят скорость речи и время, чтобы запомнить картинки.</p>${sw('kid-all', 'Открыть все шаги сразу', S.all)}</section>
      <section class="box"><h3>Голос и звук</h3>${sw('kid-voice', 'Читать задания вслух', S.voice)}<div class="fld">Скорость речи${seg('kid-rate', RATE, S.rate)}</div>${vs.length > 1 ? `<label class="fld">Голос<select id="kid-vname">${vs.map(v => `<option${v.name === S.vname ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>` : ''}${vs.length ? '' : '<p class="mut">На этом устройстве не нашлось русского голоса. Его можно добавить в настройках телефона: «Синтез речи».</p>'}<button class="ku-btn" id="kid-try">Послушать</button>${sw('kid-sound', 'Звуки', S.sound)}</section>
      <section class="box"><h3>Вид</h3><div data-ku-art></div><button class="ku-btn" id="kid-reset">Начать обучение заново</button></section></div>`;
    window.dispatchEvent(new Event('ku-art')); const pick = (id, f) => el.querySelectorAll(`#${id} button`).forEach(b => { b.onclick = () => { f(+b.dataset.v); Store.save(); draw(); }; }), flip = (id, k) => { $(id).onclick = () => { S[k] = !S[k]; Store.save(); if (k === 'voice' && !S.voice) Voice.stop(); draw(); }; };
    pick('kid-age', v => { S.age = v; S.rate = v ? 1 : 0; }); pick('kid-rate', v => { S.rate = v; }); flip('kid-all', 'all'); flip('kid-voice', 'voice'); flip('kid-sound', 'sound'); $('kid-name').oninput = e => { S.name = e.target.value.trim().slice(0, 24); Store.save(); };
    if ($('kid-vname')) $('kid-vname').onchange = e => { S.vname = e.target.value; Store.save(); Voice.say('Привет! Я Кнопик.', true); }; $('kid-try').onclick = () => Voice.say('Привет! Я Кнопик. Давай думать вместе!', true);
    $('kid-reset').onclick = async () => { if (await KuArcade.confirm('Звёзды, наклейки и пройденные шаги сотрутся. Имя и настройки останутся.', { title: 'Начать заново?', ok: 'Стереть', cancel: 'Оставить', danger: true })) { Store.reset(); draw(); } };
    el.querySelectorAll('[data-cert]').forEach(b => { b.onclick = () => cert(COURSES.find(c => c.id === b.dataset.cert)); }); el.querySelectorAll('[data-c]').forEach(b => { b.onclick = () => openStep(COURSES.find(c => c.id === b.dataset.c), +b.dataset.i); }); el.scrollTop = top;
  }
  return { gate, draw, hard, AGES };
})();
