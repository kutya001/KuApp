'use strict';
/* Экраны: возраст, кто занимается, главная, дорожка курса, шаг, игры, альбом. «Назад» — window.kuBack. */
let page = 'home', cur = null;                                              // cur: { c — курс, i — шаг, q, ctl, id, miss, hints, done, party }
const YES = ['Здорово!', 'Получилось!', 'Отлично!', 'Верно! Молодец!', 'Ура, правильно!', 'Вот это да!'], YES3 = ['Верно.', 'Точно.', 'Решено.', 'Чисто сделано.'], teen = () => S.age === 3, yes = () => teen() ? YES3 : YES, pick1 = l => l[Math.floor(Math.random() * l.length)];
const btn = (ic, t) => Art.icon(ic) + `<span>${t}</span>`, course = id => COURSES.find(c => c.id === id), starRow = n => `<span class="st3" aria-label="Звёзд: ${n}">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
function show(p) { Voice.stop(); if (p !== 'step' && cur) { cur.id++; cur = null; } page = p; document.querySelectorAll('.s').forEach(e => e.classList.toggle('on', e.id === 's-' + p)); if (p !== 'step') { ({ home, course: () => {}, age: () => {}, who, games, album, parents: Parents.draw })[p](); $('s-' + p).scrollTop = 0; } }
const sayBtn = '<button class="ku-btn icon say" aria-label="Повторить вслух">' + Art.icon('say') + '</button>', wire = el => el.querySelectorAll('.say').forEach(b => { b.onclick = () => Voice.say(b.previousElementSibling.textContent, true); });

/** Вид зависит от возраста: у старших без зверька и детских картинок-наград на карточках. */
const dress = () => { $('school').dataset.stage = S.age; };
/** Сколько лет: первый экран. to — что открыть потом, add — новый ребёнок (место n), иначе меняем возраст этого. */
function askAge({ add = 0 } = {}) {
  const el = $('s-age'), known = !add && COURSES.some(c => c.steps.some(s => Store.stars(c, s))), hi = add ? 'Познакомимся! Сколько тебе лет?' : known ? 'Теперь у каждого возраста свои задания. Сколько тебе лет?' : 'Привет! Я Кнопик. Сколько тебе лет?'; show('age');
  el.innerHTML = `<button class="ku-btn ku-theme-top" data-ku-theme></button><div class="hi">${Art.hero('joy')}<div><h1>Школа логики</h1><div class="bubble"><p>${hi}</p>${sayBtn}</div></div></div><div class="ages">${STAGES.map((t, i) => `<button class="agec" data-age="${i}"${known && S.age === i ? ' aria-current="true"' : ''}>${[Art.pic('circle.y'), Art.pic('apple*3'), Art.pic('rocket'), Pieces.svg(5)][i]}<b>${t}</b></button>`).join('')}</div><label class="fld agen">Имя, если хочется<input id="age-name" maxlength="24" autocomplete="off" value="${add ? '' : esc(S.name)}"></label>`;
  wire(el); themeBtn(el); el.querySelectorAll('[data-age]').forEach(b => { b.onclick = () => { const name = $('age-name').value.trim().slice(0, 24), a = +b.dataset.age; if (add) Store.pick(add); S.age = a; S.name = name; S.asked = true; S.rate = a ? 1 : 0; Store.save(); mute(); Tone('good'); show('home'); }; }); Voice.say(hi);
}
/** Кто занимается: до четырёх детей, у каждого свои успехи. */
function who() {
  const el = $('s-who'), l = Store.kids(); el.innerHTML = `<header class="bar"><h2>Кто занимается?</h2></header><div class="ages">${l.map(k => `<button class="agec" data-kid="${k.n}"${k.now ? ' aria-current="true"' : ''}>${Art.hero(k.now ? 'joy' : 'ok')}<b>${esc(k.name || 'Ребёнок ' + k.n)}</b><small>${STAGES[k.age]}</small></button>`).join('')}${Store.room() ? `<button class="agec" id="kid-new">${Art.icon('plus')}<b>Ещё ребёнок</b></button>` : ''}</div>`;
  el.querySelectorAll('[data-kid]').forEach(b => { b.onclick = () => { Store.pick(+b.dataset.kid); mute(); if (S.asked) show('home'); else askAge(); }; }); if ($('kid-new')) $('kid-new').onclick = () => askAge({ add: Store.room() }); Voice.say('Кто занимается?');
}

function home() {
  dress(); const c = course(S.last), n = COURSES.reduce((a, x) => a + Store.sum(x), 0), el = $('s-home'), hi = teen() ? (S.name ? `Привет, ${S.name}! ` : '') + 'Выбирай раздел: все шаги открыты.' : S.name ? `Привет, ${S.name}! Выбирай, чему будем учиться.` : 'Привет! Я Кнопик. Выбирай, чему будем учиться.';
  const card = x => { const d = Store.done(x), all = Store.track(x).length; return `<button class="course" data-c="${x.id}" style="--hue:${x.hue}">${teen() ? `<span class="cpic">${x.id === 'chess' ? Pieces.svg(4) : x.id === 'checkers' ? Art.pic('circle.r') : Art.pic(x.gift[0])}</span>` : Art.hero('ok', x.id)}<b>${x.name}</b><span class="pb"><i style="width:${d / all * 100}%"></i></span><small>${Store.ready(x) ? 'Грамота получена' : d ? `${d} из ${all}` : plural(all, 'шаг', 'шага', 'шагов')}</small></button>`; }, mine = COURSES.filter(Store.mine), rest = COURSES.filter(x => !Store.mine(x));
  el.innerHTML = `<button class="ku-btn ku-theme-top" data-ku-theme></button><div class="hi">${Art.hero(n ? 'joy' : 'ok')}<div><h1>Школа логики</h1><div class="bubble"><p>${esc(hi)}</p>${sayBtn}</div></div></div>
    <button class="kchip" id="btn-who"><b>${esc(S.name || 'Ребёнок ' + Store.who)}</b><span>${STAGES[S.age]}</span></button>
    ${Object.entries(KINDS).map(([k, t]) => { const l = mine.filter(x => x.kind === k); return l.length ? `<section class="kind"><h2>${t}</h2><div class="cards">${l.map(card).join('')}</div></section>` : ''; }).join('')}
    ${rest.length ? `<details class="kind rest"><summary>Ещё: для другого возраста</summary><div class="cards">${rest.map(card).join('')}</div></details>` : ''}
    <nav class="row"><button class="ku-btn primary" id="btn-play">${btn('go', teen() ? 'Партии' : 'Играть с Кнопиком')}</button><button class="ku-btn" id="btn-album">${btn('book', `Наклейки: ${Object.keys(S.gifts).length}`)}</button><button class="ku-btn" id="btn-parents">${btn('lock', 'Для взрослых')}</button></nav>`;
  wire(el); themeBtn(el); $('btn-who').onclick = () => show('who'); el.querySelectorAll('[data-c]').forEach(b => { b.onclick = () => openCourse(course(b.dataset.c)); if (c && b.dataset.c === c.id) b.classList.add('now'); }); $('btn-play').onclick = () => show('games'); $('btn-album').onclick = () => show('album'); $('btn-parents').onclick = () => Parents.gate(() => show('parents'));
}
/** Кнопка «Тема» рисуется каждый раз заново, а общий набор оживляет их только при загрузке. */
function themeBtn(el) { const b = el.querySelector('[data-ku-theme]'); b.type = 'button'; b.classList.add('ku-theme-btn'); if (!b.firstChild) { b.innerHTML = Art.icon('gear') + '<span>Тема</span>'; b.onclick = () => KuArcade.theme(); } }

const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c}`;
let whole = '';                                                              // курс, где показаны все шаги, а не только своего возраста
function openCourse(c) {
  S.last = c.id; Store.save(); const el = $('s-course'), nx = Store.next(c), ok = Store.ready(c), hi = ok ? 'Курс пройден! Можно повторить любой шаг.' : Store.done(c) ? 'Идём дальше! Нажми на шаг, который светится.' : 'Начнём с первого шага!'; show('course');
  el.style.setProperty('--hue', c.hue); el.innerHTML = `<header class="bar"><h2>${c.name}</h2></header><div class="hi sm">${Art.hero(ok ? 'joy' : 'ok', c.id)}<div class="bubble"><p>${hi}</p>${sayBtn}</div></div>
    <div class="path">${c.steps.map((s, i) => { if (whole !== c.id && !Store.fits(c, s)) return ''; const num = Store.fits(c, s) ? Store.track(c).indexOf(s) + 1 : '+', n = Store.stars(c, s), o = Store.open(c, i); return `<button class="stepb${n ? ' done' : ''}${i === nx ? ' now' : ''}${s.more ? ' more' : ''}" data-i="${i}" ${o ? '' : 'disabled'} aria-label="Шаг ${num === '+' ? 'другого возраста' : num}${s.more ? ', потруднее' : ''}${o ? '' : ', пока закрыт'}">${o ? `<b>${num}</b>` : Art.icon('lock')}${n ? starRow(n) : s.more ? '<small>трудный</small>' : s.t === 'play' ? '<small>партия</small>' : ''}</button>`; }).join('')}</div>${ok ? '<div class="row"><button class="ku-btn primary" id="btn-cert">Моя грамота</button></div>' : ''}${Store.track(c).length < c.steps.length ? `<div class="row"><button class="ku-btn" id="btn-whole">${whole === c.id ? 'Только мои шаги' : `Показать все шаги: ${c.steps.length}`}</button></div>` : ''}`; if ($('btn-whole')) $('btn-whole').onclick = () => { whole = whole === c.id ? '' : c.id; openCourse(c); };
  wire(el); el.querySelectorAll('[data-i]').forEach(b => { b.onclick = () => openStep(c, +b.dataset.i); }); if (ok) $('btn-cert').onclick = () => cert(c); el.querySelector('.now')?.scrollIntoView({ block: 'center' }); Voice.say(c.name + '. ' + hi);
}

function speak(t, mood, quiet) { $('st-text').textContent = t; $('st-hero').innerHTML = Art.hero(mood || 'ok', cur.c?.id || ''); if (!quiet) Voice.say(t); }
/** Общий вход для шага курса и для партии из «Играть». */
function enter(o, saved) {
  const id = (cur?.id || 0) + 1; show('step'); cur = { ...o, id, turn: 0, miss: 0, hints: 0, done: false, party: o.q.t === 'play' }; const me = cur, live = () => cur === me && me.id === id, st = $('stage'), say = o.q.t === 'say'; st.innerHTML = ''; st.className = 'k-' + o.q.t; $('s-step').style.setProperty('--hue', o.c ? o.c.hue : course(GAMES.find(g => g.id === o.q.g).course).hue);
  $('st-name').textContent = o.c ? o.c.name : GAMES.find(g => g.id === o.q.g).name; $('st-n').textContent = o.c ? Store.fits(o.c, o.q) ? `${Store.track(o.c).indexOf(o.q) + 1} из ${Store.track(o.c).length}` : '' : LEVELS[o.q.lvl]; $('btn-pause').hidden = !me.party; $('btn-hint').hidden = say; $('btn-again').innerHTML = btn('again', me.party ? 'Вернуть ход' : 'Сначала'); $('btn-next').hidden = true;
  const T = {
    done: () => me.done, hints: () => me.hints, after: (ms, f) => { const k = me.turn; setTimeout(() => { if (live() && k === me.turn) f(); }, ms); }, tip: t => { if (live()) speak(t); }, quiet: t => { if (live()) speak(t, '', true); },
    miss(t, light) { if (!live() || me.done) return; if (!light) me.miss++; Tone('soft'); speak(t, 'think'); if (!light) { Store.step(o.c, o.q).e++; Store.save(); if (me.miss % 2 === 0 && (me.ctl.auto || ['ttt', 'hunt', 'chess', 'men'].includes(o.q.t))) T.after(900, () => { if (!me.done) me.ctl.hint?.(); }); } },
    ok(silent) { if (me.done) return; me.done = true; me.gifts = Store.pass(o.c, o.q, silent || !me.miss && !me.hints ? 3 : 2); $('btn-next').hidden = false; $('btn-hint').hidden = $('btn-again').hidden = true; if (silent) return; Tone('win'); speak(pick1(yes()), 'joy'); KuArcade.confetti({ count: 40, y: .5 }); },
    end(w) { if (me.done) return; me.done = true; finish(me, w); }
  };
  speak(o.q.p); Voice.soon([o.q.h, o.c?.steps[o.i + 1]?.p]); me.ctl = me.party ? Party.start(st, { g: o.q.g, lvl: o.q.lvl, c: o.c?.id, s: o.q.id }, T, saved) : Steps[o.q.t](o.q, T, st) || {}; $('btn-again').hidden = say || !me.party && !me.ctl.again;
}
function openStep(c, i) { S.last = c.id; Store.save(); enter({ c, i, q: c.steps[i], was: Store.ready(c) }); }
function startParty(g, lvl, saved) { enter({ c: null, i: 0, q: { t: 'play', g, lvl, p: 'Твой ход первый. Удачи!' } }, saved); }
/** Продолжить сохранённую партию: из курса или из «Играть». */
function resume() { const p = Store.party(); if (!Party.valid(p)) return Store.keep(null); const c = course(p.c), i = c ? c.steps.findIndex(s => s.id === p.s && s.g === p.g && s.lvl === p.lvl) : -1; if (i >= 0) enter({ c, i, q: c.steps[i], was: Store.ready(c) }, p.m); else startParty(p.g, p.lvl, p.m); }

/* ── Конец партии, наклейка, грамота ── */
function finish(me, w) {
  const g = GAMES.find(x => x.id === me.q.g), x = S.games[g.id] ||= { n: 0, w: 0 }; x.n++; if (w === 'win') x.w++; me.gifts = me.c ? Store.pass(me.c, me.q, w === 'win' ? 3 : 2) : []; if (w === 'win' && !S.gifts[g.gift]) { S.gifts[g.gift] = 1; me.gifts.push(g.gift); } Store.save(); KuArcade.finish(w, { mode: `${g.name}: ${LEVELS[me.q.lvl].toLowerCase()}` });
  const [h, p] = { win: ['Победа!', 'Вот это игра! Я многому у тебя научился.'], loss: ['Хорошая партия!', 'В этот раз повезло мне. Попробуем ещё?'], draw: ['Ничья!', 'Мы оба сыграли отлично.'] }[w]; if (w === 'win') { Tone('win'); KuArcade.confetti({ count: 80 }); }
  over(h, p, w === 'loss' ? 'ok' : 'joy', me.gifts, me, true); me.gifts = [];
}
function over(h, p, mood, gifts, me, party) {
  $('ov-hero').innerHTML = Art.hero(mood, me.c?.id || ''); $('ov-h').textContent = h; $('ov-p').textContent = p; $('ov-gift').innerHTML = gifts.map(g => `<span class="gift">${Art.pic(g)}</span>`).join('') + (gifts.length ? `<small>${gifts.length > 1 ? 'Новые наклейки' : 'Новая наклейка'} в альбоме</small>` : ''); $('ov-more').hidden = !party; $('over').classList.add('open'); Voice.say(h + ' ' + p + (gifts.length ? ' У тебя новая наклейка!' : ''));
  $('ov-ok').textContent = me.c ? 'Дальше' : 'Готово'; $('ov-ok').onclick = () => { $('over').classList.remove('open'); if (me.c) forward(me); else show('games'); }; $('ov-more').onclick = () => { $('over').classList.remove('open'); if (me.c) openStep(me.c, me.i); else startParty(me.q.g, me.q.lvl); };
}
function forward(me) {
  if (me.gifts?.length) { const g = me.gifts; me.gifts = []; return over('Наклейка!', 'Она уже в твоём альбоме.', 'joy', g, me, false); }
  if (!me.was && Store.ready(me.c)) { me.was = true; openCourse(me.c); return cert(me.c); } const i = me.c.steps.findIndex((s, k) => k > me.i && (Store.fits(me.c, s) || whole === me.c.id)); if (i >= 0 && Store.open(me.c, i)) openStep(me.c, i); else openCourse(me.c);
}
function image(svg) { return new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="416" ')); }); }
async function cert(c) {
  $('cert').classList.add('open'); Voice.say(`Поздравляю! Ты прошёл весь курс. ${c.name}. Вот твоя грамота!`); KuArcade.confetti({ count: 90 }); const cv = $('cert-cv'), g = cv.getContext('2d'), F = (s, w = 500) => { g.font = `${w} ${s}px Rubik, system-ui, sans-serif`; }, text = (t, y, s, w, col) => { F(s, w); while (g.measureText(t).width > 1000 && s > 20) F(s -= 3, w); g.fillStyle = col; g.fillText(t, 600, y); };
  try { await document.fonts?.load('700 80px Rubik', 'Грамота'); } catch {} const im = await Promise.all([image(Art.hero('joy', c.id)), ...c.gift.map(q => image(Art.pic(q)))]);
  g.fillStyle = '#fffaf0'; g.fillRect(0, 0, 1200, 850); g.strokeStyle = c.hue; g.lineWidth = 16; g.strokeRect(28, 28, 1144, 794); g.lineWidth = 3; g.strokeRect(50, 50, 1100, 750); g.textAlign = 'center'; text('Грамота', 165, 88, 700, '#2c3850'); text('Школа логики награждает', 225, 30, 400, '#5a6478'); text(S.name || 'Юного мыслителя', 315, 66, 700, '#2c3850'); text(`${c.end[0].toUpperCase() + c.end.slice(1)}`, 380, 38, 600, '#2c3850'); text(`Курс «${c.name}» пройден`, 432, 30, 400, '#5a6478');
  if (im[0]) g.drawImage(im[0], 465, 455, 270, 281); im.slice(1).forEach((p, i) => { if (p) g.drawImage(p, [150, 300, 830][i], [560, 480, 520][i], 140, 140); }); const n = Store.sum(c); text(`Звёзд: ${n} из ${Store.track(c).length * 3}`, 778, 28, 500, '#5a6478'); F(24, 400); g.textAlign = 'right'; g.fillText(new Date().toLocaleDateString('ru-RU'), 1120, 778); cv.dataset.c = c.id;
}
function saveCert() { $('cert-cv').toBlob(b => { if (!b) return KuArcade.toast('Не получилось сохранить'); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `gramota-${$('cert-cv').dataset.c}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png'); }

function games() {
  const p = Store.party(), ok = Party.valid(p), el = $('s-games'); el.innerHTML = `<header class="bar"><h2>${teen() ? 'Партии' : 'Играть с Кнопиком'}</h2></header>${ok ? `<div class="row"><button class="ku-btn primary" id="btn-resume">${btn('go', 'Продолжить: ' + GAMES.find(g => g.id === p.g).name)}</button></div>` : ''}<div class="cols">${GAMES.map(g => { const x = S.games[g.id], c = course(g.course); return `<section class="box game" style="--hue:${c.hue}"><div class="gp">${g.icon ? g.icon() : g.id === 'ttt' ? Art.X : g.id === 'men' ? Art.man(1) : Pieces.svg(g.id === 'pawns' ? 1 : 2)}</div><h3>${g.name}</h3><p class="mut">${x?.w ? 'Побед: ' + x.w : teen() ? 'Выбери силу соперника' : 'Выбери, как мне играть'}</p><div class="lv">${LEVELS.map((l, i) => `<button class="ku-btn" data-g="${g.id}" data-l="${i}">${l}</button>`).join('')}</div></section>`; }).join('')}</div>`;
  if (ok) $('btn-resume').onclick = resume; el.querySelectorAll('[data-g]').forEach(b => { b.onclick = () => startParty(b.dataset.g, +b.dataset.l); }); Voice.say('Во что сыграем?');
}
function album() {
  const el = $('s-album'), n = Object.keys(S.gifts).length, one = (g, t) => `<div class="slotg${S.gifts[g] ? ' have' : ''}" role="img" aria-label="${S.gifts[g] ? Art.word(g) : 'пустое место: ' + t}">${Art.pic(g)}</div>`;
  el.innerHTML = `<header class="bar"><h2>Наклейки</h2><span>${n} из ${Store.Gifts().length}</span></header><div class="hi sm">${Art.hero(n ? 'joy' : 'ok')}<div class="bubble"><p>${n ? 'Какая красота! Новые наклейки ждут в курсах и партиях.' : 'Здесь будут твои наклейки. Проходи шаги и побеждай в партиях!'}</p>${sayBtn}</div></div><div class="cols">${COURSES.map(c => `<section class="box alb" style="--hue:${c.hue}"><h3>${c.name}</h3><div>${c.gift.map(g => one(g, c.name)).join('')}</div></section>`).join('')}<section class="box alb" style="--hue:#eab63e"><h3>Победы в партиях</h3><div>${GAMES.map(g => one(g.gift, g.name)).join('')}</div></section></div>`; wire(el);
}

/* ── Кнопки шага, пауза, «Назад» ── */
const mute = () => { $('btn-mute').innerHTML = Art.icon(S.voice ? 'say' : 'mute'); $('btn-mute').setAttribute('aria-label', S.voice ? 'Выключить голос' : 'Включить голос'); };
$('btn-mute').onclick = () => { S.voice = !S.voice; Store.save(); mute(); if (S.voice) Voice.say($('st-text').textContent); else Voice.stop(); }; $('btn-say').innerHTML = Art.icon('say'); $('btn-pause').innerHTML = Art.icon('pause'); $('btn-hint').innerHTML = btn('hint', 'Подсказка'); $('btn-next').innerHTML = `<span>Дальше</span>${Art.icon('next')}`;
$('btn-say').onclick = () => Voice.say($('st-text').textContent, true); $('btn-next').onclick = () => forward(cur);
$('btn-hint').onclick = () => { const me = cur; if (me.done) return; if (me.party) return me.ctl.hint(); me.hints++; Store.step(me.c, me.q).h++; Store.save(); speak(me.q.h, 'think'); me.ctl.hint?.(); }; $('btn-again').onclick = () => { if (cur.party) return cur.ctl.undo(); if (!cur.done) { speak(cur.q.p); cur.turn++; cur.ctl.again?.(); } };
const pause = on => $('pause').classList.toggle('open', on), leave = () => { pause(false); const c = cur?.c; if (c) openCourse(c); else show('home'); };
$('btn-pause').onclick = () => { Voice.stop(); pause(true); }; $('p-go').onclick = () => pause(false); $('p-out').onclick = leave; $('p-new').onclick = () => { pause(false); Store.keep(null); if (cur.c) openStep(cur.c, cur.i); else startParty(cur.q.g, cur.q.lvl); };
$('gate-no').onclick = () => $('gate').classList.remove('open'); $('cert-ok').onclick = () => $('cert').classList.remove('open'); $('cert-save').onclick = saveCert;
window.kuBack = () => {
  if (KuVoice.back()) return true; for (const id of ['gate', 'cert']) if ($(id).classList.contains('open')) { $(id).classList.remove('open'); return true; } if ($('over').classList.contains('open')) { $('over').classList.remove('open'); leave(); return true; } if ($('pause').classList.contains('open')) { leave(); return true; }
  if (page === 'step') { if (cur.party && !cur.done) $('btn-pause').click(); else leave(); return true; } if (page === 'age') { if (!S.asked) return false; show('home'); return true; } if (page !== 'home') { show('home'); return true; } return false;
};
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!document.querySelector('.ku-dialog')) window.kuBack(); } else if (e.key.startsWith('Arrow') && page === 'step') { const l = [...$('stage').querySelectorAll('.grid button')], i = l.indexOf(document.activeElement), w = +getComputedStyle($('stage').querySelector('.grid') || document.body).getPropertyValue('--w') || 1; if (!l.length) return; const j = i < 0 ? 0 : i + ({ ArrowUp: -w, ArrowDown: w, ArrowLeft: -1, ArrowRight: 1 })[e.key]; if (l[j]) { l[j].focus(); e.preventDefault(); } } });
window.addEventListener('kid-voices', () => { if (page === 'parents' && document.activeElement?.id !== 'kid-name') Parents.draw(); });
document.body.insertAdjacentHTML('afterbegin', Pieces.defs); dress(); mute(); Parents.draw(); if (!S.asked) askAge(); else if (Store.kids().length > 1) show('who'); else show('home');
