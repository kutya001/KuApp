'use strict';
/* ku-game.js — каркас небольшой игры на холсте: меню, уровни, пауза, итог, правила, настройки, звук, сохранение, «Назад», игра по сети.
 * Игра описывает только своё: правила, шаг, рисование, нажатия. Подключать после ku-arcade.js, config.js, cloud.js, kunet.js; стили — ku-game.css.
 *
 * const K = KuGame({
 *   id, title, sub, color: '#xxxxxx',              — id папки; он же префикс ключей (`<id>_data`, `<id>_save`) и имя комнаты по сети
 *   rules: '<p>…</p>', keys: 'строка про клавиатуру',
 *   hero(g, w, h, t, Z),                            — фон меню на весь экран и рисунок игры в свободном месте Z = { x, y, w, h } (бывает низким: 60 px и меньше)
 *   heroText: '#fff',                               — цвет заголовка на этом фоне
 *   segs: [{ key, label, items: [[значение, подпись]], def }],     — выбор в меню, значение — K.opt[key]
 *   modes: [{ v, title, sub (строка или функция), half: true, noCont }],   — кнопки меню; первая — главная. Нажатие зовёт start(v, {})
 *   levels: { total, title(n), group(n) → заголовок группы или '' },       — экран уровней: старт start('level', { n }), открытое — K.data.lvl
 *   start(mode, o),                                 — начать партию. o: { n } — уровень, { seed } — гонка, { load } — сохранённая партия, { seat } — по сети
 *   step(dt), draw(g, t), layout(A),                — шаг 1/120 с (не идёт на паузе); кадр; A = { x, y, w, h, W, H, m: 'p'|'l'|'d' } — место под поле, между шапкой и кнопками
 *   down(x, y, id), move(x, y, id), up(x, y, id), swipe(dx, dy), key(code, e) → true, если клавиша использована,
 *   tools: [{ id, icon, title, on(), bare, hold(v) }], — кнопки под полем (на телефоне лёжа — справа); bare — один значок без подписи; hold — кнопку держат (true) и отпустили (false), тогда on — только для клавиатуры
 *   save() → объект или null,                       — что сохранить, чтобы «Продолжить» вернуло партию; приходит в start(mode, { load })
 *   duel: { secs, goal, sub, retry },               — гонка по сети: у обоих одно зерно, зовётся start('duel', { seed }); goal — счёт, на котором гонка кончается сразу; retry — после проигрыша попытка начинается заново, засчитывается лучшая
 *   net: { … }                                      — игра по сети по очереди, см. ниже
 * });
 * В игре: K.score(n) — счёт (в гонке он же уходит сопернику), K.pill(left, small), K.finish({ … }), K.levelDone({ … }), K.tone, K.noise, K.buzz, K.tip, K.rnd(seed), K.pal, K.neon, K.dark, K.calm.
 * По очереди: net: { game() → идентификатор комнаты, label(), initial(round) → состояние, turn(round) → кто первый, apply(state, room) }.
 *   K.net — { seat, sess } или null; K.netMove(state, next, info, finished); итог — K.finish({ net: победитель 0 | 1 | −1, … }).
 *   Идентификатор без цифр на конце: сервер отрезает «_вариант» и цифры, чтобы узнать приложение. */
(function () {
  const ICON = {
    pause: '<path d="M9 5v14M15 5v14"/>', undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', again: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    hint: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2h5c.1-.8.5-1.5 1.1-2A6 6 0 0 0 12 3z"/>', turn: '<path d="M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5"/>',
    list: '<path d="M4 5h6v6H4zM14 5h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>', down: '<path d="M12 4v15M5 12l7 7 7-7"/>', flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>'
  };
  const $ = id => document.getElementById(id), svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n] || n}</svg>`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const fmt = s => { s = Math.max(0, Math.ceil(s)); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
  /** Чем писать по цвету: чёрным или белым. */
  const inkOn = c => { const n = parseInt(c.slice(1), 16), l = [n >> 16, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * l[0] + .7152 * l[1] + .0722 * l[2] > .3 ? '#10131f' : '#fff'; };
  const OV = ['ov-pause', 'ov-over', 'ov-rules', 'ov-set'];

  window.KuGame = o => {
    const DATA = o.id + '_data', SAVE = o.id + '_save', d0 = obj(read(DATA)), set0 = obj(d0.set), best0 = obj(d0.best);
    const data = { ...d0, set: { snd: set0.snd !== false, vib: set0.vib !== false, calm: set0.calm === true }, best: {}, opt: { ...obj(d0.opt) }, lvl: Math.max(0, Math.min(1e4, d0.lvl | 0)), star: obj(d0.star) };
    for (const k in best0) if (Number.isFinite(best0[k])) data.best[k] = best0[k];
    for (const s of o.segs || []) if (!s.items.some(i => i[0] === data.opt[s.key])) data.opt[s.key] = s.def;
    const K = { o, data, opt: data.opt, on: false, ended: false, mode: '', args: {}, time: 0, pts: 0, net: null, race: null, scr: 'menu', pal: {}, A: null, paused: () => document.hidden || !!K.wait || OV.some(isOpen) || !!document.querySelector('.ku-dialog.open') };
    const put = K.put = () => write(DATA, data), isOpen = id => $(id).classList.contains('open');
    const media = matchMedia('(prefers-reduced-motion: reduce)'); Object.defineProperty(K, 'calm', { get: () => data.set.calm || media.matches });

    /* ── Разметка ── */
    const L = o.levels, N = o.net || o.duel, modes = o.modes || [], big = modes.filter(m => !m.half), half = modes.filter(m => m.half);
    const btn = (m, i) => `<button class="ku-btn big${i ? '' : ' primary'}" id="btn-${m.v}" data-mode="${m.v}"><span>${esc(m.title)}</span><small></small></button>`;
    const sw = (k, t) => `<label class="ku-switch-row"><span>${t}</span><input type="checkbox" id="s-${k}"><span class="ku-switch"></span></label>`;
    document.title = o.title;
    document.body.insertAdjacentHTML('afterbegin', `<main id="kg">
<section class="kg-s on" id="kg-menu"><canvas id="hero" aria-hidden="true"></canvas><div class="m-in"><div class="m-head" style="--h-text:${o.heroText || '#fff'}"><h1>${esc(o.title)}</h1><p>${esc(o.sub)}</p></div><div class="m-card">
  <button class="ku-btn primary big" id="btn-continue" hidden><span>Продолжить</span><small></small></button>
  ${(o.segs || []).map(s => `<div>${s.label ? `<div class="kg-lbl">${esc(s.label)}</div>` : ''}<div class="ku-seg kg-seg" data-seg="${s.key}" role="radiogroup" aria-label="${esc(s.label || s.key)}">${s.items.map(i => `<button role="radio" data-v="${i[0]}">${esc(i[1])}</button>`).join('')}</div></div>`).join('')}
  ${big.map(btn).join('')}${half.length ? `<div class="m-duo">${half.map((m, i) => btn(m, i + big.length)).join('')}</div>` : ''}
  ${N ? `<button class="ku-btn big" id="btn-net"><span>По сети</span><small>${esc(N.sub || 'за победу — рейтинговый опыт')}</small></button>` : ''}
  <div class="m-row"><button class="ku-btn" id="btn-rules" data-open="ov-rules">Правила</button><button class="ku-btn" id="btn-settings" data-open="ov-set">Настройки</button><button class="ku-btn" data-ku-theme></button></div></div></div></section>
${L ? '<section class="kg-s" id="kg-levels"><header class="lv-top"><b>Уровни</b><span id="lv-n"></span></header><div class="lv-list" id="lv-list"></div></section>' : ''}
<section class="kg-s" id="kg-game"><canvas id="cv" tabindex="0" role="application" aria-label="${esc(o.title)}"></canvas>
  <header class="g-top"><div class="g-pill" id="p-main" role="status"><small id="p-s"></small><b id="p-b"></b></div><span class="g-sp"></span><div class="g-pill g-foe off" id="p-foe"><small id="f-s"></small><b id="f-b"></b></div><div class="g-pill off" id="p-time" role="timer"><small>время</small><b id="t-b"></b></div>
  <button class="ku-btn icon" id="btn-pause" aria-label="Пауза">${svg('pause')}</button></header>
  <div class="g-tools">${(o.tools || []).map(t => `<button class="ku-btn" id="tool-${t.id}" title="${esc(t.title)}"${t.bare ? ` aria-label="${esc(t.title)}"` : ''}>${svg(t.icon)}${t.bare ? '' : `<span>${esc(t.title)}</span>`}</button>`).join('')}</div><div id="tip" role="status"></div><div id="cnt" aria-live="assertive"></div></section></main><div class="sr" aria-live="polite" id="live"></div>
<div class="ku-overlay" id="ov-pause"><div class="ku-card" role="dialog" aria-modal="true" aria-labelledby="pause-h"><h2 id="pause-h">Пауза</h2><p id="pause-p"></p>
  <button class="ku-btn primary" id="btn-go" data-close>Продолжить</button><button class="ku-btn" id="btn-restart">Начать заново</button>${L ? '<button class="ku-btn" id="btn-to-levels">Уровни</button>' : ''}<button class="ku-btn" data-ku-theme></button><button class="ku-btn" data-open="ov-set">Настройки</button><button class="ku-btn" data-open="ov-rules">Правила</button><button class="ku-btn ghost" id="btn-quit">В меню</button></div></div>
<div class="ku-overlay" id="ov-over"><div class="ku-card" role="dialog" aria-modal="true" aria-labelledby="o-t"><h2 id="o-t"></h2><div class="o-big" id="o-big"></div><p id="o-s"></p><p class="ku-new-best" id="o-best" hidden>Новый рекорд!</p><div class="o-st" id="o-st"></div>
  <button class="ku-btn primary" id="btn-again">Ещё раз</button><button class="ku-btn" id="btn-view" data-close>Посмотреть поле</button>${L ? '<button class="ku-btn" id="btn-over-levels">Уровни</button>' : ''}<button class="ku-btn ghost" id="btn-over-menu">В меню</button></div></div>
<div class="ku-overlay" id="ov-rules"><div class="ku-modal" role="dialog" aria-modal="true" aria-labelledby="rules-h"><header><h2 id="rules-h">Правила</h2><button class="ku-btn icon" data-close aria-label="Закрыть">✕</button></header><div class="ku-body rules">${o.rules || ''}${o.duel ? `<p><b>По сети</b> у обоих одно и то же задание. ${o.duel.goal ? `Кто первым наберёт ${o.duel.goal}, тот победил; вышло время — смотрим, у кого больше.` : 'Побеждает тот, у кого больше очков.'} На всё ${fmt(o.duel.secs)}, счёт соперника виден сверху.</p>` : ''}${o.keys ? `<p>${o.keys}</p>` : ''}</div></div></div>
<div class="ku-overlay" id="ov-set"><div class="ku-modal" role="dialog" aria-modal="true" aria-labelledby="set-h"><header><h2 id="set-h">Настройки</h2><button class="ku-btn icon" data-close aria-label="Закрыть">✕</button></header><div class="ku-body"><div data-ku-art></div>${sw('snd', 'Звук')}${sw('vib', 'Вибрация')}${sw('calm', 'Меньше движения')}</div></div></div>`);
    for (const [k, v] of [['--g', o.color], ['--g-on', inkOn(o.color)]]) document.documentElement.style.setProperty(k, v);
    const root = $('kg'), cv = K.cv = $('cv'), hero = $('hero'), g = cv.getContext('2d'), hg = hero.getContext('2d');

    /* ── Цвета, размеры, кадр ── */
    function colors() {
      const c = n => KuArcade.color(n); K.dark = document.documentElement.dataset.theme !== 'light' && document.documentElement.dataset.theme !== 'warm'; K.neon = window.KuTheme ? KuTheme.art() === 'neon' : false;
      K.pal = { bg: c('--bg1'), surface: c('--surface'), surface2: c('--surface-2'), surface3: c('--surface-3'), text: c('--text'), muted: c('--muted'), border: c('--border-hi'), accent: c('--accent'), good: c('--good'), bad: c('--bad'), gold: c('--gold') };
      document.documentElement.style.setProperty('--g-ink', K.dark ? o.color : 'var(--text)');
    }
    function fit(c, W, H) { const r = Math.min(2, devicePixelRatio || 1), w = Math.round(W * r), h = Math.round(H * r); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.width = W + 'px'; c.style.height = H + 'px'; } c.getContext('2d').setTransform(r, 0, 0, r, 0, 0); }
    function relayout() {
      const W = root.clientWidth, H = root.clientHeight; if (!W || !H) return;
      const m = H > W ? 'p' : H < 520 ? 'l' : 'd', tools = (o.tools || []).length, top = m === 'l' ? 56 : 62; root.className = m;
      K.A = { W, H, m, x: 0, y: top, w: W - (m === 'l' && tools ? 92 : 0), h: H - top - (tools && m !== 'l' ? 70 : 0) }; fit(cv, W, H); fit(hero, W, H);
      if (o.layout) o.layout(K.A); if (K.scr === 'menu') zone(); paint();
    }
    /** Место под рисунок в меню: стоя — между заголовком и кнопками, иначе — слева под заголовком. */
    let Z = { x: 0, y: 0, w: 0, h: 0 };
    function zone() { const a = document.querySelector('.m-head').getBoundingClientRect(), c = document.querySelector('.m-card').getBoundingClientRect(), p = K.A.m === 'p', y = a.bottom + 10; Z = { x: p ? 16 : 24, y, w: (p ? K.A.W - 16 : c.left - 24) - (p ? 16 : 24), h: Math.max(0, (p ? c.top - 10 : K.A.H - 16) - y) }; }
    K.relayout = relayout;
    let clock = 0, last = 0, acc = 0; const DT = 1 / 120;
    function paint() { if (K.scr === 'game' && K.mode) { g.save(); o.draw(g, clock); g.restore(); } else if (K.scr === 'menu' && o.hero) { hg.save(); o.hero(hg, K.A.W, K.A.H, K.calm ? 1 : clock, Z); hg.restore(); } }
    function frame(ts) {
      const dt = Math.min(.1, (ts - last) / 1000 || 0); last = ts; clock += dt; if (K.race) raceTick(dt);
      if (K.on && K.scr === 'game' && !K.paused()) { acc += dt; K.time += dt; while (acc >= DT) { acc -= DT; if (K.on && o.step) o.step(DT); } } else acc = 0;
      if (!document.hidden) paint(); requestAnimationFrame(frame);
    }

    /* ── Экраны ── */
    let back = null;
    const open = K.open = id => { if (isOpen(id)) return; if (!OV.some(isOpen)) back = document.activeElement; $(id).classList.add('open'); const b = $(id).querySelector('.ku-btn.primary:not([hidden]), .ku-btn'); if (b) b.focus({ preventScroll: true }); };
    const close = K.close = id => { $(id).classList.remove('open'); if (back && back.isConnected && !OV.some(isOpen)) back.focus({ preventScroll: true }); };
    const say = K.say = t => { $('live').textContent = t; };
    K.toast = (t, kind) => KuArcade.toast(t, ((kind || '') + ' top').trim());
    let tipT = 0; K.tip = (t, ms) => { $('tip').textContent = t || ''; $('tip').classList.toggle('on', !!t); clearTimeout(tipT); if (t) tipT = setTimeout(() => $('tip').classList.remove('on'), ms || 3500); };
    function show(s) { K.scr = s; for (const n of ['menu', 'levels', 'game']) if ($('kg-' + n)) $('kg-' + n).classList.toggle('on', n === s); OV.forEach(id => $(id).classList.remove('open')); K.tip(''); relayout(); if (s === 'game') cv.focus({ preventScroll: true }); }
    const saved = () => { const s = read(SAVE); return s && typeof s === 'object' && s.mode && s.v === 1 ? s : null; };
    function keep() { if (!o.save || !K.on || K.ended || K.net || K.race) return; const s = o.save(); write(SAVE, s ? { v: 1, mode: K.mode, args: { ...K.args, load: undefined }, time: Math.round(K.time), pts: K.pts, s } : null); }
    K.keep = keep;
    function menu() {
      if (K.scr === 'game') keep(); drop(); K.on = false; K.mode = ''; K.wait = 0; $('cnt').className = ''; show('menu'); menuState();
    }
    K.menu = menu;
    function menuState() {
      const s = saved(), c = $('btn-continue'), t = v => typeof v === 'function' ? v(K) : v || ''; c.hidden = !s; if (s) c.lastChild.textContent = L && s.mode === 'level' ? 'уровень ' + s.args.n : (modes.find(m => m.v === s.mode) || { title: '' }).title;
      modes.forEach((m, i) => { const b = $('btn-' + m.v); b.classList.toggle('primary', !i && !s); b.lastChild.textContent = t(m.sub); b.lastChild.hidden = !b.lastChild.textContent; }); if (K.scr === 'menu' && K.A) zone();
      document.querySelectorAll('[data-seg] button').forEach(b => { const a = String(K.opt[b.parentNode.dataset.seg]) === b.dataset.v; b.classList.toggle('active', a); b.setAttribute('aria-checked', a); b.tabIndex = a ? 0 : -1; });
    }
    function levels() {
      if (K.scr === 'game') keep(); drop(); K.on = false; K.mode = ''; let h = '', was = ''; const next = Math.min(L.total, data.lvl + 1);
      for (let n = 1; n <= L.total; n++) { const q = L.group ? L.group(n) : ''; if (q !== was) { was = q; if (q) h += `<h3>${esc(q)}</h3>`; } const st = data.star[n] | 0; h += `<button data-n="${n}" class="${n <= data.lvl ? 'ok' : ''}${n === next ? ' now' : ''}" ${n > data.lvl + 3 ? 'disabled' : ''} aria-label="Уровень ${n}${n <= data.lvl ? ', пройден' : ''}">${n}${st ? `<small>${'★'.repeat(st)}</small>` : ''}</button>`; }
      $('lv-list').innerHTML = h; $('lv-n').textContent = `${Math.min(data.lvl, L.total)} из ${L.total}`; show('levels'); const b = $('lv-list').querySelector('.now'); if (b) { b.scrollIntoView({ block: 'center' }); b.focus({ preventScroll: true }); }
    }
    K.levels = levels;

    /* ── Партия ── */
    function play(mode, a, s) {
      K.mode = mode; K.args = a || {}; K.ended = false; K.time = s ? s.time || 0 : 0; K.pts = 0; K.on = true; K.wait = 0; $('cnt').className = ''; K.pill('', ''); $('p-foe').classList.add('off'); $('p-time').classList.add('off'); $('p-main').classList.remove('me');
      K.mode = ''; show('game'); K.mode = mode; o.start(mode, s ? { ...K.args, load: s.s } : K.args); if (s && s.pts) K.score(s.pts); relayout();
    }
    K.play = (mode, a) => { drop(); write(SAVE, null); play(mode, a); };
    K.resume = () => { const s = saved(); if (!s) return menuState(); try { drop(); play(s.mode, s.args || {}, s); } catch (e) { console.error(e); K.on = false; write(SAVE, null); menu(); K.toast('Сохранённая партия не открылась'); } };
    K.pill = (b, s) => { $('p-b').textContent = b; $('p-s').textContent = s || ''; $('p-s').hidden = !s; $('p-main').classList.toggle('off', b === '' && !s); };
    /** Счёт партии. Показывает его в шапке; в гонке отправляет сопернику. */
    K.score = (n, label) => { K.pts = n; K.pill(String(n), label === undefined ? K.race ? 'вы' : 'счёт' : label); if (K.race) raceSend(); };
    K.best = k => data.best[k];
    /** Конец партии: { win: true|false|null (на счёт), title, sub, score, big, mode — вид игры для рекорда, lower, stats: [[подпись, значение]], again, view, quiet — не сообщать (вдвоём), net } */
    K.finish = r => {
      if (K.ended) return; if (K.race) return raceDone(); K.ended = true; K.on = false; write(SAVE, null); let rec = false; const key = r.mode || K.mode;
      if (r.score != null && !r.quiet && r.net === undefined) { const b = data.best[key]; rec = r.score > 0 && (b === undefined || (r.lower ? r.score < b : r.score > b)); if (rec) { data.best[key] = r.score; rec = b !== undefined; } }
      put(); const net = r.net !== undefined && K.net;
      if (net) net.sess.result(r.net); else if (!r.quiet) KuArcade.finish(r.win === true ? 'win' : r.win === false ? 'loss' : r.draw ? 'draw' : 'done', r.score == null ? { mode: key } : { score: r.score, lower: !!r.lower, mode: r.label || key });
      const win = net ? r.net === net.seat : r.win === true; $('o-t').className = win ? 'win' : ''; $('o-t').textContent = r.title || (net ? r.net === -1 ? 'Ничья' : win ? 'Победа!' : 'Поражение' : win ? 'Победа!' : r.win === false ? 'Не вышло' : 'Конец игры');
      $('o-big').textContent = r.big !== undefined ? r.big : r.score == null ? '' : r.score; $('o-s').textContent = r.sub || ''; $('o-s').hidden = !r.sub; $('o-best').hidden = !rec;
      const st = (r.stats || []).slice(); if (r.score != null && !r.quiet && !net && data.best[key] !== undefined && !rec) st.push(['рекорд', r.lower ? fmt(data.best[key]) : data.best[key]]);
      $('o-st').innerHTML = st.map(([a, b]) => `<div><b>${esc(b)}</b>${esc(a)}</div>`).join(''); again(r.again || 'Ещё раз'); K.next = r.next || null; $('btn-view').hidden = !r.view; say($('o-t').textContent + ' ' + $('o-big').textContent);
      K.tone(win ? 'win' : 'end'); const m = K.mode, a = K.args; setTimeout(() => { if (K.ended && K.mode === m && K.args === a) open('ov-over'); }, r.delay == null ? 450 : r.delay);
    };
    /** Уровень пройден: открывает следующий. stars 1…3, stats, sub. В гонке — просто +1 к счёту (следующее задание даёт игра). */
    K.levelDone = r => {
      const n = K.args.n, st = Math.max(1, Math.min(3, r && r.stars || 3)), more = n < L.total; data.lvl = Math.max(data.lvl, n); data.star[n] = Math.max(data.star[n] | 0, st);
      K.finish({ win: true, title: 'Уровень пройден!', big: '★'.repeat(st) + '☆'.repeat(3 - st), again: more ? 'Дальше' : 'Ещё раз', next: more ? () => K.play('level', { n: n + 1 }) : null, mode: 'level', ...r });
    };
    const again = (t, off) => { $('btn-again').textContent = t; $('btn-again').disabled = !!off; };
    $('btn-again').onclick = () => { if (K.race) return raceAgain(); if (K.net) return netAgain(); if (K.next) return K.next(); const a = { ...K.args }; K.play(K.mode, a); };
    function pause() { if (K.scr !== 'game' || K.wait) return; if (K.ended) return open('ov-over'); const net = K.net || K.race; keep(); $('pause-p').textContent = net ? 'Игра по сети не останавливается' : o.save ? 'Партия сохраняется сама' : ''; $('btn-restart').hidden = !!net; if (L) $('btn-to-levels').hidden = K.mode !== 'level'; open('ov-pause'); }
    K.pause = pause;

    /* ── Гонка по сети: у обоих одно зерно, сервер сводит счёт (функция room_race) ── */
    const seed = () => Math.random() * 2 ** 31 | 0, raceState = () => ({ kind: 'race', seed: seed(), secs: o.duel.secs, goal: o.duel.goal || 0, r: [{ s: 0 }, { s: 0 }] });
    const foe = s => String(s.opponentName() || 'Соперник').slice(0, 32);
    const lobby = K.lobby = () => { KuNet.openLobby(o.net ? { game: o.net.game(), title: o.title.toUpperCase(), meta: o.net.label && o.net.label() ? { label: o.net.label() } : null, initialState: () => o.net.initial(0), onStart: netStart } : { game: o.id, title: o.title.toUpperCase(), initialState: raceState, onStart: raceStart }); };
    function drop() { const n = K.race || K.net; K.race = K.net = null; if (n) { n.sess.onUpdate = n.sess.onClosed = n.sess.onError = null; clearTimeout(n.t); n.sess.leave(); } }
    const wrong = sess => { sess.leave(); K.toast('Это комната другой игры', 'bad'); };
    function raceStart(sess) {
      if (!sess.room || sess.room.game !== o.id || !sess.room.state || sess.room.state.kind !== 'race') return wrong(sess);
      drop(); const n = K.race = { sess, seat: sess.seat, round: 0, off: 0, sent: -1, at: 0, done: false, over: false, busy: false }; sess.onUpdate = raceApply; sess.onClosed = raceApply; raceApply(sess.room); if (K.race === n) sess.startPolling();
    }
    function raceRound(room) {
      const n = K.race; Object.assign(n, { round: room.round, best: 0, sent: -1, at: 0, done: false, over: false, dl: 0 }); play('duel', { seed: room.state.seed }); K.wait = 'ready'; $('p-main').classList.add('me'); $('p-foe').classList.remove('off'); $('p-time').classList.remove('off'); $('t-b').textContent = fmt(room.state.secs); K.score(0); raceSend(true);
    }
    /** Отправить свой счёт: не чаще раза в секунду, конец — сразу. */
    function raceSend(now) {
      const n = K.race; if (!n || n.over || n.busy) return; const t = Date.now(), score = n.best = Math.max(n.best, 0, Math.round(K.pts)), key = score + ':' + n.done; if (key === n.sent) return;
      if (!now && !n.done && t - n.at < 1000) { clearTimeout(n.t); n.t = setTimeout(raceSend, 1000 - (t - n.at)); return; }
      n.busy = true; n.at = t; n.sess._change(KuCloud.rpc('room_race', { p_id: n.sess.room.id, p_token: n.sess.token, p_round: n.round, p_score: score, p_done: n.done }).then(room => { if (K.race === n) { n.sent = key; n.off = room.now - Date.now(); n.sess._apply(room); } return room; }))
        .then(room => { n.busy = false; if (K.race === n) { raceApply(room); raceSend(); } }, () => { n.busy = false; if (K.race === n) { clearTimeout(n.t); n.t = setTimeout(raceSend, 2000); } });
    }
    function raceDone() { const n = K.race; if (n.done) return; if (o.duel.retry) { raceSend(); K.score(0); K.toast('Ещё попытка: лучший счёт ' + n.best); o.start('duel', { ...K.args, again: true }); return; } n.done = true; K.on = false; if (!n.over) { K.toast('Ждём соперника'); raceSend(true); } }
    function raceApply(room) {
      const n = K.race; if (!n || !room || !room.state) return; const s = room.state, me = n.seat, f = s.r[1 - me];
      if (room.status === 'closed') { if (n.over) { again('Другой соперник'); $('o-s').hidden = false; $('o-s').textContent = foe(n.sess) + ' больше не играет'; } else { const name = foe(n.sess); menu(); KuArcade.alert(`${name} выходит из игры. Партия не засчитана.`, { title: 'Соперник вышел', ok: 'Понятно' }); } return; }
      if (room.round !== n.round) return raceRound(room);
      $('f-s').textContent = foe(n.sess) + (f.d ? ', закончил' : ''); $('f-b').textContent = f.s; n.dl = s.dl || 0;
      if (s.win !== undefined && !n.over) {
        n.over = n.done = true; K.on = false; K.wait = 0; K.ended = true; $('cnt').className = ''; n.sess.result(s.win); const w = s.win === me; $('o-t').className = w ? 'win' : ''; $('o-t').textContent = s.win < 0 ? 'Ничья' : w ? 'Победа!' : 'Поражение';
        $('o-big').textContent = `${s.r[me].s} : ${f.s}`; $('o-s').hidden = true; $('o-best').hidden = true; $('o-st').innerHTML = `<div><b>${esc(KuNet.myName())}</b>вы</div><div><b>${esc(foe(n.sess))}</b>соперник</div>`; again('Ещё раз'); $('btn-view').hidden = true; K.tone(w ? 'win' : 'end'); OV.forEach(close); open('ov-over');
      }
    }
    function raceTick() {
      const n = K.race, t = n.dl && n.dl - Date.now() - n.off; if (!n.dl || n.over) return; const left = t / 1000, c = $('cnt'), run = n.sess.room.state.secs, pre = left - run;
      if (K.wait) { if (pre > 0) { const k = String(Math.ceil(pre)); if (c.textContent !== k || !c.className) { c.textContent = k; c.className = 'on'; K.tone('tick'); } } else { K.wait = 0; c.className = ''; K.tone('go'); if (!n.done) K.on = true; } }
      $('t-b').textContent = fmt(Math.min(run, left)); $('p-time').classList.toggle('low', left < 10);
      if (left <= 0 && !n.done) { K.on = false; n.done = true; raceSend(true); } else if (left < -2.5 && Date.now() - n.at > 3000) { n.sent = -1; raceSend(true); }
    }
    function raceAgain() { const n = K.race; if (n.sess.room.status === 'closed') { menu(); return lobby(); } again('Начинаем…', true); n.sess.reset(raceState(), 0, n.round).then(room => { if (K.race === n) raceApply(room); }, () => { again('Другой соперник'); menu(); lobby(); }); }

    /* ── Игра по очереди ── */
    function netStart(sess) {
      if (!sess.room || !(o.net.fits ? o.net.fits(sess.room.game) : sess.room.game === o.net.game())) return wrong(sess); drop(); const n = K.net = { sess, seat: sess.seat, round: -1 };
      sess.onUpdate = netApply; sess.onClosed = netApply; netApply(sess.room); if (K.net === n) sess.startPolling();
    }
    function netApply(room) {
      const n = K.net; if (!n || !room) return;
      if (room.status === 'closed' && room.round === n.round && room.state && !K.ended) { o.net.apply(room.state, room); if (K.net !== n) return; }      // соперник сделал последний ход и сразу вышел: итог не должен пропасть
      if (room.status === 'closed') { if (K.ended) { again('Другой соперник'); $('o-s').hidden = false; $('o-s').textContent = foe(n.sess) + ' больше не играет'; } else { const name = foe(n.sess); menu(); KuArcade.alert(`${name} выходит из игры. Партия не засчитана.`, { title: 'Соперник вышел', ok: 'Понятно' }); } return; }
      if (room.round !== n.round) { n.round = room.round; play('net', { seat: n.seat, state: room.state, round: room.round, name: foe(n.sess) }); }
      o.net.apply(room.state, room);
    }
    K.netMove = (state, next, info, finished) => { const n = K.net; return n.sess.move(state, next, info, finished).then(room => { if (K.net === n && o.net.sent) o.net.sent(room); return room; }, e => { if (K.net === n) { K.toast(e.message || 'Нет связи', 'bad'); n.sess.refresh(); } throw e; }); };
    K.foeName = () => K.net ? foe(K.net.sess) : '';
    function netAgain() { const n = K.net; if (n.sess.room.status === 'closed') { menu(); return lobby(); } again('Начинаем…', true); n.sess.reset(o.net.initial(n.round), o.net.turn ? o.net.turn(n.round) : 0, n.round).then(room => { if (K.net === n) netApply(room); }, () => { menu(); lobby(); }); }

    /* ── Звук ── */
    let ac = null;
    const SND = { tap: [[520, .05, 'sine', .12]], ok: [[660, .08, 'triangle', .16], [880, .12, 'triangle', .16, 0, .07]], good: [[523, .08, 'triangle', .16], [659, .08, 'triangle', .16, 0, .06], [784, .16, 'triangle', .18, 0, .12]], bad: [[200, .18, 'sawtooth', .08, 120]], end: [[330, .16, 'triangle', .16, 250], [220, .3, 'triangle', .16, 160, .14]], win: [[523, .12, 'triangle', .18], [659, .12, 'triangle', .18, 0, .1], [784, .12, 'triangle', .18, 0, .2], [1047, .34, 'triangle', .2, 0, .3]], tick: [[440, .08, 'sine', .14]], go: [[880, .25, 'sine', .16]] };
    const audio = () => { if (!data.set.snd) return null; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; } catch (e) { return null; } };
    /** K.tone('ok') — готовый звук; K.tone(частота, сек, форма, громкость, до какой частоты, задержка) — свой. */
    K.tone = (f, d, type, v, to, wait) => {
      if (typeof f === 'string') { for (const a of SND[f] || []) K.tone(...a); return; } const a = audio(); if (!a) return;
      try { const t = a.currentTime + (wait || 0), q = a.createOscillator(), e = a.createGain(); q.type = type || 'sine'; q.frequency.setValueAtTime(f, t); if (to) q.frequency.exponentialRampToValueAtTime(to, t + d); e.gain.setValueAtTime(v || .15, t); e.gain.exponentialRampToValueAtTime(.001, t + d); q.connect(e).connect(a.destination); q.start(t); q.stop(t + d + .02); } catch (e) {}
    };
    /** Шум: удар, шорох, всплеск. freq — срез фильтра. */
    K.noise = (d, freq, v) => { const a = audio(); if (!a) return; try { const n = Math.round(a.sampleRate * d), b = a.createBuffer(1, n, a.sampleRate), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2; const s = a.createBufferSource(), f = a.createBiquadFilter(), e = a.createGain(); s.buffer = b; f.frequency.value = freq || 800; e.gain.value = v || .2; s.connect(f).connect(e).connect(a.destination); s.start(); } catch (e) {} };
    K.buzz = v => { if (data.set.vib && navigator.vibrate) try { navigator.vibrate(v || 10); } catch (e) {} };

    /* ── Помощники ── */
    /** Случайность из зерна: одинаковое зерно — одинаковая игра. r() — 0…1, r.int(n) — 0…n−1, r.pick(список), r.mix(список). */
    K.rnd = s => { let a = s >>> 0; const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; r.int = n => r() * n | 0; r.pick = l => l[r.int(l.length)]; r.mix = l => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = r.int(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; }; return r; };
    K.seed = seed; K.fmt = fmt;
    K.round = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };
    /** Цвет светлее (k > 0) или темнее (k < 0): K.mix('#rrggbb', .2). */
    K.mix = (c, k) => { const n = parseInt(c.slice(1), 16), t = k > 0 ? 255 : 0, q = Math.abs(k); return '#' + [n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(v + (t - v) * q).toString(16).padStart(2, '0')).join(''); };
    K.text = (c, s, x, y, size, color, align, weight) => { c.font = `${weight || 600} ${size}px Rubik,system-ui,sans-serif`; c.fillStyle = color; c.textAlign = align || 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y); };

    /* ── Нажатия ── */
    const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, live = () => K.scr === 'game' && K.on && !K.paused(), ptr = new Map(), pressed = new Set();
    cv.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); cv.focus({ preventScroll: true }); if (!live()) return; const p = pt(e); ptr.set(e.pointerId, { x: p[0], y: p[1], t: e.timeStamp }); try { cv.setPointerCapture(e.pointerId); } catch (q) {} if (o.down) o.down(...p, e.pointerId); });
    cv.addEventListener('pointermove', e => { const s = ptr.get(e.pointerId), p = pt(e); if (!s) { if (o.hover && live()) o.hover(...p); return; } if (!live()) return; if (o.move) o.move(...p, e.pointerId); if (o.swipe && !s.used) { const dx = p[0] - s.x, dy = p[1] - s.y; if (Math.hypot(dx, dy) > 22) { s.used = true; Math.abs(dx) > Math.abs(dy) ? o.swipe(Math.sign(dx), 0) : o.swipe(0, Math.sign(dy)); } } });
    const end = e => { if (!ptr.delete(e.pointerId)) return; if (o.up) o.up(...pt(e), e.pointerId, e.type === 'pointercancel'); }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    addEventListener('keydown', e => {
      if (document.querySelector('.kn-ov, .ku-dialog.open') || e.ctrlKey || e.metaKey || e.altKey) return; const top = OV.filter(isOpen).pop(), b = e.target.closest && e.target.closest('button, input'), arrow = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (top) { if (e.key === 'Escape' && top !== 'ov-over') { e.preventDefault(); close(top); } return; }
      if (K.scr === 'menu' && arrow && b && b.closest('[data-seg]')) { const l = [...b.parentNode.children], q = l[l.indexOf(b) + arrow]; if (q) { e.preventDefault(); q.click(); q.focus(); } return; }
      if (K.scr === 'levels' && arrow && b) { const l = [...document.querySelectorAll('#lv-list button:not(:disabled)')], c = getComputedStyle($('lv-list')).gridTemplateColumns.split(' ').length, q = l[l.indexOf(b) + (e.key === 'ArrowDown' ? c : e.key === 'ArrowUp' ? -c : arrow)]; if (q) { e.preventDefault(); q.focus(); } return; }
      if (K.scr !== 'game') return; if (e.key === 'Escape' || e.code === 'KeyP') { e.preventDefault(); return pause(); }
      if (!live() || b && (e.key === 'Enter' || e.key === ' ')) return; pressed.add(e.code); if (o.key && o.key(e.code, e)) e.preventDefault();
    });
    /* Отпускание приходит всегда — и на паузе, и в меню, и когда окно потеряло фокус: иначе стрелка «залипает». */
    const release = c => { if (pressed.delete(c) && o.keyup) o.keyup(c); }; addEventListener('keyup', e => release(e.code)); addEventListener('blur', () => [...pressed].forEach(release));
    document.addEventListener('click', e => {
      const t = e.target, q = s => t.closest(s), op = q('[data-open]'), cl = q('[data-close]'), m = q('[data-mode]'), n = q('[data-n]'), sg = q('[data-seg] button');
      if (op) open(op.dataset.open); else if (cl) close(cl.closest('.ku-overlay').id); else if (t.classList.contains('ku-overlay') && OV.includes(t.id) && t.id !== 'ov-over') close(t.id);
      else if (sg) { const s = (o.segs || []).find(x => x.key === sg.parentNode.dataset.seg); K.opt[s.key] = s.items.find(i => String(i[0]) === sg.dataset.v)[0]; put(); menuState(); }
      else if (m) { audio(); if (m.dataset.mode === 'levels') levels(); else K.play(m.dataset.mode, {}); } else if (n && L) { audio(); K.play('level', { n: +n.dataset.n }); }
    });
    $('btn-continue').onclick = () => { audio(); K.resume(); }; if (N) $('btn-net').onclick = () => { audio(); lobby(); };
    $('btn-pause').onclick = pause; $('btn-restart').onclick = () => K.play(K.mode, { ...K.args }); $('btn-over-menu').onclick = menu; if (L) $('btn-to-levels').onclick = $('btn-over-levels').onclick = levels;
    const quit = async () => { if ((K.net || K.race) && !K.ended && !await KuArcade.confirm('Соперник останется один, партия не засчитается.', { title: 'Выйти из игры?', ok: 'Выйти', cancel: 'Играть дальше', danger: true })) return; L && K.mode === 'level' ? levels() : menu(); }; $('btn-quit').onclick = quit;
    for (const t of o.tools || []) {
      const b = $('tool-' + t.id); b.onclick = e => { if (live() && !(t.hold && e.detail)) t.on(); cv.focus({ preventScroll: true }); }; if (!t.hold) continue;
      b.style.touchAction = 'none'; b.onpointerdown = e => { if (e.button || !live()) return; try { b.setPointerCapture(e.pointerId); } catch (q) {} t.hold(true); }; b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => t.hold(false); b.oncontextmenu = e => e.preventDefault();
    }
    for (const k of ['snd', 'vib', 'calm']) { $('s-' + k).checked = data.set[k]; $('s-' + k).onchange = e => { data.set[k] = e.target.checked; put(); }; }
    /** «Назад» платформы: один шаг. */
    window.kuBack = () => {
      const lb = [...document.querySelectorAll('.kn-ov .kn-btn.dim')].pop(), top = OV.filter(isOpen).pop(); if (lb) { lb.click(); return true; }
      if (top === 'ov-rules' || top === 'ov-set') close(top); else if (K.scr === 'menu') return false; else if (K.scr === 'levels') menu(); else if (top === 'ov-pause') quit(); else if (!K.ended && !K.wait) pause(); else if (K.wait) quit(); else L && K.mode === 'level' ? levels() : menu();
      return true;
    };
    document.addEventListener('visibilitychange', () => { if (document.hidden) { keep(); if (K.on && !K.net && !K.race && o.step) pause(); } });
    addEventListener('pagehide', () => { keep(); const n = K.net || K.race; if (n) n.sess.leaveBeacon(); });
    addEventListener('resize', relayout); for (const ev of ['ku-theme', 'ku-art']) addEventListener(ev, () => { colors(); relayout(); });
    /** Всё описано — показать меню. Зовётся один раз, последней строкой игры. */
    K.ready = () => { colors(); show('menu'); menuState(); requestAnimationFrame(frame); if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayout); if (N) KuNet.entry({ open: lobby, start: o.net ? netStart : raceStart }); };
    colors(); return K;
  };
})();
