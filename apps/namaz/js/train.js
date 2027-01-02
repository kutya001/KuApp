'use strict';
/* ===== ТРЕНАЖЁР =====
 * Подготовка (SCREEN.prep) → камера и модель → мерка в полный рост → занятие. Позу решает NamazPose, порядок — NamazFlow, здесь только экран.
 * Человек стоит далеко от телефона, поэтому всё важное — крупно и со звуком. Кадры и записанные точки идут одной дорогой: Train.feed(). */
const WHY_CAM = {
  DENIED: ['Камера запрещена', 'Разрешите камеру для этого сайта: значок слева от адреса или настройки приложения на телефоне → «Разрешения» → «Камера». Потом нажмите «Повторить».'],
  NOCAM: ['Камера не найдена', 'На этом устройстве её нет или она отключена. Можно заниматься без камеры — листать кнопками.'],
  BUSY: ['Камера занята', 'Похоже, её использует другое приложение. Закройте его и нажмите «Повторить».'],
  HTTP: ['Камера здесь недоступна', 'Браузер даёт камеру только по защищённому адресу — он начинается с https://.'],
  LOST: ['Камера отключилась', 'Её могло забрать другое приложение. Нажмите «Повторить».'],
  NET: ['Не скачалось', 'Для распознавания движений один раз нужен интернет. Проверьте связь и нажмите «Повторить»: скачанное не пропадёт.'],
  BAD: ['Файл повреждён', 'Распознавание скачалось с ошибкой. Нажмите «Повторить» — файл загрузится заново.'],
  ROOM: ['Не получилось сохранить', 'Браузер не дал места на устройстве. Освободите память или выйдите из частного режима.'],
  OLD: ['Браузер не подходит', 'Он слишком старый для распознавания движений. Обновите Chrome или занимайтесь без камеры.'],
  MODEL: ['Распознавание не запустилось', 'Закройте лишние приложения и нажмите «Повторить». Без камеры тренажёр работает.']
};
const SIZE = b => `${Math.max(1, Math.round(b / 1e6))} МБ`;

/* ── Подготовка ── */
const PLACE = '<ul class="text"><li>Поставьте телефон вертикально на уровне пояса, в двух-трёх метрах от себя.</li><li>В кадре должно быть всё тело: стоя — с головой и стопами, в саджде — целиком.</li><li>Сбоку позы видны точнее, особенно саджда. Спереди лучше виден поворот головы на саляме.</li><li>Свет — в лицо или сбоку, а не из-за спины.</li></ul>';
SCREEN.prep = {
  title: a => Plan.of(a).title,
  html(a) {
    const p = Plan.of(a), s = Store.set, d = Store.dev; a.k ??= -1;
    if (!p.ready) return soon;
    const raksN = Math.max(...p.parts.map(x => x.raks || 0)), choice = p.parts.some(x => x.steps.some(y => (y.texts || []).some(t => t?.sura === 'choice')));
    return `${s.told ? '' : '<p class="note">Это тренажёр для заучивания: он помогает запомнить порядок и тексты.</p>'}
      ${p.parts.length > 1 ? `<h2>Что пройти</h2><div class="chips">${[{ name: 'Всё подряд' }, ...p.parts].map((x, i) => `<button type="button" class="chip" data-a="preppart" data-v="${i - 1}" aria-pressed="${a.k === i - 1}">${esc(x.name)}</button>`).join('')}</div>` : ''}
      <div class="stackb"><button type="button" class="btn big primary" data-a="start" data-v="cam">${IC.cam}<span>Начать с камерой<small id="need"></small></span></button><button type="button" class="btn big" data-a="start" data-v="hand">${IC.next}<span>Без камеры<small>листать кнопками</small></span></button></div>
      <p class="muted">Видео не сохраняется и никуда не отправляется: позу определяет сам телефон.</p>
      <details class="box"><summary>Как поставить телефон</summary>${PLACE}</details>
      <h2>Тексты</h2>${showRow('les')}${pace()}${flip('auto', s.auto, 'Листать тексты самому', 'когда в одной позе их несколько')}
      ${choice && BOOK.suras.length ? `<h2>Суры по ракаатам</h2><div class="picks">${Array.from({ length: Math.min(4, raksN) }, (_, i) => `<label><span>${i + 1}-й ракаат</span><select data-sura="${i}">${BOOK.suras.filter(x => x.n !== 1).map(x => `<option value="${x.n}"${Texts.pick(i + 1)?.n === x.n ? ' selected' : ''}>${x.n}. ${esc(x.title)}</option>`).join('')}</select></label>`).join('')}</div>` : ''}
      <h2>Камера</h2><p class="lab">Откуда она смотрит</p>${seg('view', [['auto', 'Сама поймёт'], ['front', 'Спереди'], ['side', 'Сбоку']], d.view, 'Вид камеры')}
      <p class="lab">Какая камера</p>${seg('cam', [['user', 'Передняя'], ['environment', 'Задняя']], d.cam, 'Камера')}
      <p class="lab">Распознавание</p>${seg('model', [['lite', 'Быстрое'], ['full', 'Точнее']], d.model, 'Модель')}
      ${flip('trial', s.trial, 'Пробные поклон, саджда и сидя', 'перед началом: подстроит распознавание под вас')}${flip('eye', d.eye, 'Маленькое окно камеры')}${flip('sound', s.sound, 'Тихий сигнал при смене шага')}
      ${flip('debug', d.debug, 'Режим отладки', 'углы, поза, скорость, запись точек')}${d.debug ? `<button type="button" class="btn wide" data-a="load">Проиграть запись точек</button>${flip('cpu', d.chip === 'CPU', 'Считать на процессоре', 'если на видеочипе сбои')}` : ''}`;
  },
  ready() { const m = Store.dev.model, el = $('need'); if (el) PoseFiles.left(m).then(n => { if (el.isConnected) el.textContent = n > 0 ? `один раз скачается ${SIZE(n)}` : n < 0 ? 'нужен интернет' : 'работает без сети'; }); }
};
const pace = () => `<p class="lab">Темп</p>${seg('pace', PACES.map(v => [v, String(v).replace('.', ',') + '×']), Store.set.pace, 'Темп')}`;
const redo = () => { if (!$('sheet').hidden) Train.sheet(); else if (Nav.top.s === 'prep') Nav.again(); };
const turnOn = (o, k, save) => () => { o[k] = !o[k]; save(); redo(); Train.tune(); };
const choose = (o, k, save, num) => e => { o[k] = num ? +e.dataset.v : e.dataset.v; save(); redo(); Train.tune(); };
Object.assign(ACT, {
  preppart(e) { Nav.top.a.k = +e.dataset.v; Nav.again(); },
  start(e) { Sound.wake(); Train.start(Nav.top.a, e.dataset.v === 'cam' ? 'cam' : 'hand'); },
  auto: turnOn(Store.set, 'auto', Store.save), trial: turnOn(Store.set, 'trial', Store.save), sound: turnOn(Store.set, 'sound', Store.save), pace: choose(Store.set, 'pace', Store.save, 1),
  eye: turnOn(Store.dev, 'eye', Store.keep), debug: turnOn(Store.dev, 'debug', Store.keep), view: choose(Store.dev, 'view', Store.keep), cam: choose(Store.dev, 'cam', Store.keep), model: choose(Store.dev, 'model', Store.keep),
  cpu() { Store.dev.chip = Store.dev.chip ? '' : 'CPU'; Store.keep(); Detector.close(); redo(); }, load() { $('file').value = ''; $('file').click(); }
});
document.addEventListener('change', e => {
  const i = e.target.dataset?.sura; if (i !== undefined) { const l = [0, 1, 2, 3].map(k => Store.set.suras[k] || Texts.pick(k + 1)?.n || 0); l[i] = +e.target.value; Store.set.suras = l; Store.save(); }
  if (e.target.id === 'file' && e.target.files[0]) e.target.files[0].text().then(t => Train.start(Nav.top.a, 'play', t)).catch(() => KuArcade.toast('Файл не читается', 'bad'));
});

/* ── Занятие ── */
const CAL = { stand: ['Встаньте в полный рост', 3], bow: ['Поклон', 2], sujud: ['Саджда', 2], sit: ['Сядьте', 2] };
const Train = (() => {
  let on = false, way = '', phase = '', plan = null, steps = [], flow = null, cls = null, rec = null, play = null, timer = 0, run = 0, load = null, cal = null, last = null, seenAt = 0, key = '', hiddenOff = false, place = null, lows = 0, low = false;
  const L = () => $('les'), q = s => L().querySelector(s);
  const now = () => performance.now();

  /** Длинный текст делится на страницы, которые видно издалека; арабский и транскрипция одной строки не расходятся. */
  function pages(t, rak) {
    const x = Texts.open(t, rak); if (!x) return [];
    const z = Math.max(48, Math.min(innerWidth, innerHeight) * .09), low = innerHeight < 561 && innerWidth > innerHeight, row = Math.max(8, (innerWidth - (low ? 250 : 28)) / (z * .56)), room = Math.min(320, Math.max(60, row * (innerHeight * .52 / (z * 1.28)))), show = Store.set.les, len = u => Texts.seen(u, show).reduce((a, k) => a + u[k].length, 0), out = []; let cur = [], n = 0;
    const units = x.units.flatMap(u => { const k = Texts.seen(u, show); return k.length > 1 || len(u) <= room ? [u] : split(u[k[0]], room).map(s => ({ [k[0]]: s })); });
    for (const u of units) { const l = Math.ceil(len(u) / row) * row; if (cur.length && n + l > room) { out.push(cur); cur = []; n = 0; } cur.push(u); n += l; }
    if (cur.length) out.push(cur);
    return out.map((units, i) => ({ title: x.title + times(x.count), remark: x.note, page: out.length > 1 ? `${i + 1} из ${out.length}` : '', units, text: units.map(u => u[Texts.seen(u, show)[0]] || '').join(' ') })).map(p => x.count > 1 ? { ...p, sec: x.count * (1 + p.text.length * .1) } : p);      // повторяют несколько раз — держим дольше
  }
  /** По концам предложений и запятым, а если их нет — по словам. Сам текст не меняется. */
  function split(s, room) {
    const out = []; let cur = '';
    for (const w of s.split(/(?<=\s)/)) { if (cur && (cur + w).length > room || cur.length > room * .6 && /[.!?;،۝]\s*$/.test(cur)) { out.push(cur.trim()); cur = ''; } cur += w; }
    if (cur.trim()) { if (out.length && cur.trim().length < room * .15) out[out.length - 1] += ' ' + cur.trim(); else out.push(cur.trim()); }
    return out;
  }
  const build = () => place.parts.flatMap((p, k) => p.steps.map(s => { const texts = (s.texts || []).flatMap(t => pages(t, s.rak)); return { rak: s.rak, pose: s.pose, title: s.title || POSE[s.pose] || p.name, note: s.note || '', part: p.name, partN: k, raks: p.raks, texts: texts.length ? texts : [{ title: '', units: [], text: '' }] }; }));

  function start(a, how, file, speed = 1) {
    const p = Plan.of(a); if (!p.ready) return;
    stop(true); on = true; way = how; run++; Store.set.told = true; Store.save();
    place = { title: p.title, parts: a.k >= 0 ? [p.parts[a.k]] : p.parts }; steps = build(); key = ''; last = null; hiddenOff = false; lows = 0; low = false;
    L().hidden = false; $('view').inert = true; Awake.on(); frame();
    if (how === 'cam') return prepare();
    if (how === 'play') { try { const r = NamazRecord.create(), data = r.import(file); pose(data.calib); begin(); play = r.play(data, (f, x) => feed(f, x.aspect), speed); } catch (e) { console.warn(e); fail(['Запись не читается', 'Нужен файл, который сохранил режим отладки этого приложения.'], true); } return; }
    begin();
  }
  const pose = calib => { cls = NamazPose.create({ calib: calib || Store.dev.calib, view: Store.dev.view }); };

  /** Камера (пока свежо касание) → модель → мерка. */
  async function prepare() {
    const my = ++run; phase = 'load'; cal = null; load?.abort(); load = new AbortController();
    message('Готовлю камеру…', 'Разрешите доступ к камере, если браузер спросит.');
    try {
      await Camera.start(Store.dev.cam); if (my !== run) return;
      message('Загружаю распознавание…', 'Это нужно один раз: потом работает без сети.', { bar: 0 });
      await Detector.open(Store.dev.model, (n, all) => { if (my === run) bar(n / all, `${(n / 1e6).toFixed(1).replace('.', ',')} из ${SIZE(all)}`); }, load.signal); if (my !== run) return;
      pose(); measure('stand');
    } catch (e) { if (my !== run || e.code === 'STOP') return; console.warn(e.code, e.cause?.message || e.message); Camera.stop(); fail(WHY_CAM[e.code] || WHY_CAM.MODEL); }
  }
  function fail([title, text], noHand) { phase = 'fail'; flow?.pause(true); Sound.bad(); message(title, text, { btn: `${way === 'cam' ? '<button type="button" class="lb main" data-a="retry">Повторить</button>' : ''}${noHand ? '' : '<button type="button" class="lb" data-a="hand">Без камеры</button>'}<button type="button" class="lb" data-a="exit">Выйти</button>` }); }

  /* Мерка: стоя — всегда (телефон каждый раз стоит иначе), остальное по желанию */
  function measure(kind) { phase = 'cal'; cal = { kind, from: 0, ready: now() + (kind === 'stand' ? 0 : 3500), frames: [], tries: cal?.kind === kind ? cal.tries : 0, shown: -1 }; message(CAL[kind][0], kind === 'stand' ? 'Отойдите так, чтобы вас было видно целиком.' : 'Примите позу и побудьте в ней до сигнала.', { eye: 1, btn: '<button type="button" class="lb" data-a="skip">Пропустить</button>' }); }
  function measuring(f, r) {
    const t = now(), c = cal, [, sec] = CAL[c.kind], ok = f.pts.length && (c.kind !== 'stand' || r.body?.ok), hint = q('.m-hint');
    if (t < c.ready) return;
    if (!ok) { if (c.from) { c.from = 0; c.frames = []; c.shown = -1; } const s = f.pts.length ? r.body?.hint || 'Отойдите так, чтобы вас было видно целиком.' : 'Вас не видно. Встаньте перед камерой.'; if (hint.textContent !== s) hint.textContent = s; number(''); return; }
    c.from ||= t; c.frames.push(f); const left = Math.ceil(sec - (t - c.from) / 1000);
    if (left > 0) { if (left !== c.shown) { c.shown = left; number(left); hint.textContent = c.kind === 'stand' ? 'Стойте спокойно' : 'Так и держите'; Sound.tick(); } return; }
    const res = cls.calibrate(c.kind, c.frames);
    if (res.ok) { Store.dev.calib = res.calib; Store.keep(); Sound.good(); if (res.warn) { c.ready = Infinity; number(''); q('.l-msg h2').textContent = 'Обратите внимание'; hint.textContent = res.warn; const my = run; setTimeout(() => { if (my === run && cal === c) after(c.kind); }, 4500); } else after(c.kind); return; }
    Sound.bad(); c.tries++; if (c.kind !== 'stand' && c.tries > 1) return after(c.kind);      // не вышло дважды — хватит мерки стоя
    Object.assign(c, { from: 0, frames: [], shown: -1, ready: t + 2500 }); hint.textContent = res.why || 'Не получилось, попробуйте ещё раз.'; number('');
  }
  function after(kind) { const l = Object.keys(CAL), n = Store.set.trial && l[l.indexOf(kind) + 1]; if (n) measure(n); else enter(); }
  /** Занятие уже шло (мерку сняли заново, камера отключалась) — продолжаем с того же места. */
  function enter() { if (!flow) { begin(); return; } phase = 'run'; cal = null; key = ''; seenAt = now(); cls?.reset(); flow.pause(false); paint(true); }

  function begin() {
    phase = 'run'; cal = null; cls?.reset(); seenAt = now(); flow = NamazFlow.create(steps, { now, pace: Store.set.pace, auto: Store.set.auto }); flow.on(() => paint()); frame(); paint(true); clearInterval(timer); timer = setInterval(tick, 200);
  }
  function tick() {
    if (phase !== 'run' || document.hidden) return;
    flow.tick(now()); status();
  }

  /** Один кадр: точки → поза → сценарий. */
  function feed(f, aspect) {
    if (!on || !cls) return; rec?.push(f, { aspect });
    const r = last = cls.push(f, { aspect, salam: phase === 'run' && flow.state().salam });
    if (f.pts.length && r.pose !== 'none') seenAt = now();
    if (phase === 'cal') measuring(f, r); else if (phase === 'run') flow.see(r.pose);
    Eye.draw(f.pts, aspect); if (Store.dev.debug) debug(r);
  }
  Camera.onframe = (v, t) => { if (!on || !Detector.ready) return; const d = Detector.detect(v, t); if (d) feed({ t, pts: d.pts, world: d.world }, Camera.aspect); };
  Camera.onlost = () => { if (on && way === 'cam') { Camera.stop(); fail(WHY_CAM.LOST); } };
  Detector.onfail = () => { if (on && way === 'cam') { Camera.stop(); fail(WHY_CAM.MODEL); } };

  /* ── Отрисовка ── */
  const lb = (a, i, n, c = '') => `<button type="button" class="lb ${c}" data-a="${a}">${i}<span>${n}</span></button>`;
  function frame() {
    L().className = Store.dev.eye && way !== 'hand' ? 'eye' : ''; L().innerHTML = `<header class="l-top"><button type="button" class="ib own" data-a="exit" aria-label="Закончить">${IC.close}</button><div class="l-who"><b class="l-pose"></b><span class="l-rak"></span></div><button type="button" class="ib" data-a="opts" aria-label="Настройки">${IC.set}</button><div class="l-bar" role="progressbar" aria-label="Пройдено" aria-valuemin="0" aria-valuemax="100"><i></i></div></header>
      <div class="l-main"><p class="l-h"></p><div class="l-text" aria-live="polite"></div></div>
      <aside class="l-side"><p class="l-state" role="status"></p><canvas class="l-eye" width="160" height="120" aria-hidden="true"></canvas></aside>
      <footer class="l-ctl">${lb('prev', IC.back, 'Назад')}${lb('pause', IC.pause, 'Пауза')}${lb('next', IC.next, 'Вперёд', 'main')}${lb('rakaat', IC.again, 'Ракаат сначала')}</footer>
      <div class="l-msg" hidden></div><pre class="l-debug"${Store.dev.debug ? '' : ' hidden'}></pre>${Store.dev.debug && way !== 'hand' ? `<button type="button" class="lb l-rec" data-a="rec">${rec ? 'Сохранить запись' : 'Записать точки'}</button>` : ''}`;
  }
  function message(title, text, o = {}) { const m = q('.l-msg'); m.hidden = false; m.className = 'l-msg' + (o.eye ? ' big' : ''); m.innerHTML = `<div class="m-num" aria-live="assertive"></div><h2>${esc(title)}</h2><p class="m-hint" role="status">${esc(text)}</p>${o.bar !== undefined ? '<div class="l-bar"><i></i></div><small class="m-bar"></small>' : ''}${o.eye ? '<canvas class="l-eye" width="320" height="240" aria-hidden="true"></canvas>' : ''}<div class="m-btn">${o.btn || (o.eye ? '' : '<button type="button" class="lb" data-a="exit">Отмена</button>')}</div>`; }
  function bar(p, t) { const i = q('.l-msg .l-bar i'); if (i) { i.style.width = Math.round(p * 100) + '%'; q('.m-bar').textContent = p >= 1 ? 'Запускаю…' : t; } }
  const number = n => { const e = q('.m-num'); if (e && e.textContent !== String(n)) e.textContent = n; };

  function paint(first) {
    if (phase !== 'run') return; const s = flow.state(), i = Math.min(s.i, steps.length - 1), st = steps[i], t = st.texts[Math.min(s.j, st.texts.length - 1)], k = [i, s.j, s.done].join();
    q('.l-msg').hidden = true;
    if (s.done) { finish(); return; }
    const pb = q('[data-a=pause]'), pt = s.paused ? 'Дальше идём' : 'Пауза'; if (pb.dataset.p !== String(!!s.paused)) { pb.dataset.p = !!s.paused; pb.innerHTML = `${s.paused ? IC.play : IC.pause}<span>${s.paused ? 'Продолжить' : 'Пауза'}</span>`; pb.setAttribute('aria-label', pt); }
    if (k !== key) {
      const step = key !== '' && key.split(',')[0] !== String(i); if (!first && step) Sound.step(); key = k;
      q('.l-pose').textContent = POSE[st.pose] || st.title; q('.l-rak').textContent = [st.rak && st.raks ? `Ракаат ${st.rak} из ${st.raks}` : '', place.parts.length > 1 || !st.rak ? st.part : ''].filter(Boolean).join(' · ');
      const n = st.texts.length, h = [t.title || (POSE[st.pose] && st.title !== POSE[st.pose] ? st.title : ''), n > 1 ? `${s.j + 1}\u00a0из\u00a0${n}` : ''].filter(Boolean).join(' · '); q('.l-h').textContent = h;
      q('.l-text').innerHTML = t.units.length ? t.units.map(u => Texts.html(u, Store.set.les)).join('') : `<p class="t-tr">${esc(st.note || st.title)}</p>`; fit();
      const p = Math.round((s.progress ?? i / steps.length) * 100), b = q('.l-top .l-bar'); b.setAttribute('aria-valuenow', p); b.firstChild.style.width = p + '%';
    }
    status();
  }
  function status() {
    const s = flow.state(), e = q('.l-state'); if (!e || s.done) return;
    const nx = steps[s.i + 1], more = s.j < s.texts - 1, want = (POSE[s.want] || (nx ? nx.title : 'конец')).toLowerCase(), cam = way !== 'hand', lost = cam && s.pose && !s.paused && now() - seenAt > 2500;
    const down = lost && last?.view !== 'side' && (s.want === 'sujud' || s.pose === 'sujud'); if (down && !low) lows++; low = down;      // спереди в саджде модель часто теряет человека
    const t = s.paused ? 'Пауза' : down ? `В саджде вас не видно. Нажмите «Вперёд»${lows > 1 ? ' или поставьте телефон сбоку' : ''}` : s.salam && last?.weak && way !== 'hand' ? 'Голову сбоку видно плохо: для саляма надёжнее вид спереди' : lost ? last?.body?.hint || 'Вас не видно целиком — жду' : s.wait === 'own' ? `Примите позу: ${POSE[s.pose].toLowerCase()}` : s.wait === 'timer' || more ? `Дальше: ${more ? 'ещё текст' : want}` : s.wait === 'pose' ? `${cam ? 'Жду' : 'Дальше'}: ${want}` : 'Нажмите «Вперёд»';
    if (e.textContent !== t) e.textContent = t; e.classList.toggle('warn', lost); e.classList.toggle('wait', !lost && !s.paused && (s.wait === 'button' || cam && s.wait !== 'timer'));
  }
  /** Самый крупный размер, при котором текст виден целиком. */
  function fit() {
    const b = q('.l-text'); if (!b || !b.firstChild) return; b.style.overflowY = 'hidden'; b.classList.remove('tight');
    const good = z => { b.style.fontSize = z + 'px'; return b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1; }, top = Math.min(150, Math.max(44, innerWidth * .2, innerHeight * .16));
    const best = () => { let lo = 20, hi = top, ok = 0; for (let n = 0; n < 9; n++) { const z = (lo + hi) / 2; if (good(z)) lo = ok = z; else hi = z; } return Math.floor(ok); };
    soft(b, false); let z = best();
    if (z < 48) { soft(b, true); const y = best(); if (y > z * 1.15) z = y; else soft(b, false); }      // длинное слово не даёт тексту вырасти — разрешаем перенос по слогам
    if (!z) { z = 22; b.classList.add('tight'); b.style.overflowY = 'auto'; } b.style.fontSize = z + 'px'; b.scrollTop = 0;
  }
  /** Мягкие переносы в длинных словах транскрипции и перевода: видны только там, где слово переносится. Сам текст прежний. */
  const soft = (b, on) => b.querySelectorAll('p:not(.t-ar)').forEach(e => [...e.childNodes].filter(n => n.nodeType === 3).forEach(p => { const t = p.textContent.replaceAll('\u00ad', ''), s = on ? t.replace(/[\p{L}ʼ’'-]{11,}/gu, w => w.replace(/([аеёиоуыэюя])(?=[бвгджзйклмнпрстфхцчшщ][аеёиоуыэюя])/gi, '$1\u00ad')) : t; if (s !== p.textContent) p.textContent = s; }));
  function finish() { phase = 'done'; clearInterval(timer); Camera.stop(); Awake.off(); Sound.good(); message('Намаз пройден', place.parts.map(p => p.name).join(' + ') + (lows > 1 ? '. В саджде вас было плохо видно: в следующий раз поставьте телефон сбоку.' : ''), { btn: '<button type="button" class="lb main" data-a="over">Ещё раз</button><button type="button" class="lb" data-a="exit">Закончить</button>' }); }

  function debug(r) {
    const a = r.angles || {}, n = v => Number.isFinite(v) ? Math.round(v) : '—', e = q('.l-debug'); if (!e) return;
    e.textContent = `${r.pose}${r.raw !== r.pose ? ` (кадр: ${r.raw})` : ''}  ${Math.round((r.conf || 0) * 100)}%\nвид: ${r.view}${way === 'cam' ? `  ${Detector.chip}  ${Camera.fps.toFixed(1)} к/с  ${Math.round(Camera.ms)} мс` : ''}\nкорпус ${n(a.trunk)}°  бедро ${n(a.hip)}°  колено ${n(a.knee)}°  голова ${n(a.yaw)}°${r.body?.ok ? '' : `\nне видно: ${(r.body?.miss || []).join(', ')}`}${rec ? '\n● запись точек' : ''}`;
  }
  function record() {
    if (!rec) { rec = NamazRecord.create(); rec.start({ aspect: Camera.aspect, calib: Store.dev.calib }); q('.l-rec').textContent = 'Сохранить запись'; return; }
    rec.stop(); const u = URL.createObjectURL(new Blob([rec.export()], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = 'namaz-tochki.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); rec = null; q('.l-rec').textContent = 'Записать точки';
  }

  function sheet() {
    const s = Store.set, d = Store.dev;
    const mark = flow?.state().text?.remark;      // примечание к тексту на экране: на чёрном экране остаётся только его номер
    Sheet.open(`${showRow('les')}${pace()}${flip('auto', s.auto, 'Листать тексты самому')}${flip('sound', s.sound, 'Сигнал при смене шага')}${way === 'hand' ? '' : `${flip('eye', d.eye, 'Маленькое окно камеры')}<p class="lab">Откуда смотрит камера</p>${seg('view', [['auto', 'Сама поймёт'], ['front', 'Спереди'], ['side', 'Сбоку']], d.view, 'Вид камеры')}`}${way === 'cam' ? '<button type="button" class="btn wide" data-a="recal">Снять мерку заново</button>' : ''}${mark ? `<p class="lab">Примечание к тексту</p><p class="muted">${esc(mark)}</p>` : ''}`, 'Настройки занятия');
  }
  /** Настройку сменили на ходу. */
  function tune() {
    if (!on) return; L().classList.toggle('eye', Store.dev.eye && way !== 'hand');
    if (phase === 'run') { flow.set({ pace: Store.set.pace, auto: Store.set.auto }); cls?.setView(Store.dev.view); fit(); status(); }
  }
  /** Сменили язык текста: страницы делятся иначе, поэтому шаг начинается с первой. */
  function texts() {
    if (!on || phase !== 'run') return; const s = flow.state(), i = s.i, paused = s.paused; steps = build(); flow = NamazFlow.create(steps, { now, pace: Store.set.pace, auto: Store.set.auto }); while (flow.state().i < i && !flow.state().done) flow.next(); flow.pause(paused); flow.on(() => paint()); key = String(i); paint(true);
  }
  function stop(silent) { run++; load?.abort(); load = null; clearInterval(timer); play?.stop?.(); play = null; rec = null; Camera.stop(); phase = ''; cls = null; flow = null; if (!silent) { on = false; Awake.off(); Sound.sleep(); L().hidden = true; L().innerHTML = ''; $('view').inert = false; Sheet.close(); if (Nav.top.s === 'prep') Nav.again(); } }
  async function exit() { if (phase === 'run' && flow.state().i > 0) { const was = flow.state().paused; flow.pause(true); if (!await KuArcade.confirm('Место в намазе не сохранится.', { title: 'Закончить занятие?', ok: 'Закончить', cancel: 'Остаться' })) { if (on && phase === 'run') { flow.pause(was); paint(); } return; } } stop(); }

  document.addEventListener('visibilitychange', () => {      // ушли с вкладки — камера выключается
    if (!on) return;
    if (document.hidden) { if (way === 'cam' && Camera.on) { hiddenOff = true; Camera.stop(); } if (phase === 'run' && !flow.state().paused) { flow.pause(true); paint(); } return; }
    if (!hiddenOff) return; hiddenOff = false; if (phase === 'load') { prepare(); return; }
    Camera.start(Store.dev.cam).then(() => { seenAt = now(); if (phase === 'cal') measure(cal.kind); }).catch(e => { if (e.code !== 'STOP') fail(WHY_CAM[e.code] || WHY_CAM.BUSY); });
  });
  window.addEventListener('resize', () => { if (phase === 'run') fit(); });
  Object.assign(ACT, {
    prev() { flow?.prev(); paint(); }, next() { flow?.next(); paint(); }, pause() { if (!flow) return; flow.pause(!flow.state().paused); paint(); }, rakaat() { flow?.rakaat(); paint(); }, opts() { sheet(); }, exit() { exit(); }, rec() { record(); },
    retry() { Sound.wake(); prepare(); }, hand() { way = 'hand'; run++; load?.abort(); Camera.stop(); L().classList.remove('eye'); enter(); }, skip() { if (cal) after(cal.kind); }, recal() { Sheet.close(); flow?.pause(true); measure('stand'); },
    over() { Sound.wake(); Awake.on(); key = ''; flow = null; if (way === 'cam') prepare(); else if (way === 'hand') begin(); else stop(); }
  });
  return { start, stop, exit, feed, sheet, tune, texts, get on() { return on; }, get state() { return { phase, way, kind: cal?.kind, flow: flow?.state(), last, steps }; } };
})();

/** Скелет: точки — как их видит модель, картинка передней камеры — зеркально, чтобы было как в зеркале. */
const Eye = (() => {
  const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [0, 11], [0, 12]];
  function draw(pts, aspect) {
    const big = document.querySelector('.l-msg:not([hidden]) .l-eye'), c = big || Store.dev.eye && document.querySelector('.l-side .l-eye'); if (!c || !c.offsetWidth) return;
    const h = big ? 360 : 180, w = Math.round(h * aspect); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.aspectRatio = aspect; }
    const g = c.getContext('2d'), v = $('cam'); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); if (Store.dev.cam === 'user') g.setTransform(-1, 0, 0, 1, w, 0);
    if (Camera.on && v.readyState >= 2) { g.globalAlpha = .55; g.drawImage(v, 0, 0, w, h); g.globalAlpha = 1; }
    if (!pts.length) return; g.strokeStyle = '#4dffa6'; g.lineWidth = h / 45; g.lineCap = 'round'; g.beginPath();
    for (const [a, b] of BONES) { const p = pts[a], r = pts[b]; if (p.v < .4 || r.v < .4) continue; g.moveTo(p.x * w, p.y * h); g.lineTo(r.x * w, r.y * h); } g.stroke();
    if (pts[0].v > .4) { g.beginPath(); g.arc(pts[0].x * w, pts[0].y * h, h / 28, 0, 7); g.stroke(); }
  }
  return { draw };
})();
