'use strict';
/* Намаз-тренажёр: ход по сценарию. Без экрана и камеры, поэтому проверяется в Node.
 * Шаг: { rak, pose, title, texts: [{ title, text, note? }], part?, raks? }. pose: null — шаг без позы (хутба, промежуток), дальше только кнопкой.
 * Вперёд — только когда поза текущего шага уже была и сменилась на ожидаемую; всё остальное — ждём.
 * Стоя и сидя несколько шагов подряд — это продолжение той же позы: листаются как тексты. Две саджды подряд — разные: между ними нужно подняться. */
globalThis.NamazFlow = (() => {
  const AGAIN = ['sujud', 'bow'], TURN = /^salam/;
  /** Сколько мс держать текст: по длине того, что произносят (смысл по-русски не считается); pace — скорость: 1 обычная, 2 вдвое быстрее. У текста может быть своё sec. */
  const time = (x, pace = 1) => Math.max(1000, (x?.sec > 0 ? x.sec * 1000 : Math.max(3500, 1500 + String(x?.tr || x?.text || x?.ar || '').length * 100)) / (pace > 0 ? pace : 1));
  /** Сценарий одним списком: NAMAZ (modes) или BOOK (prayers) и id → шаги с названием части и числом ракаатов. */
  function steps(data, id) {
    const m = (data?.modes || data?.prayers || []).find(x => x.id === id); if (!m) return [];
    return m.parts.flatMap((p, n) => { const c = data.parts?.[p]; return (c?.steps || []).map(s => ({ ...s, part: c.name, partN: n, raks: c.raks })); });
  }
  function create(list, o = {}) {
    const S = (Array.isArray(list) ? list : []).map(s => ({ ...s, pose: s.pose || null, texts: s.texts?.length ? s.texts : [{ title: s.title || '', text: '' }] })), now = o.now || (() => Date.now()), subs = new Set();
    let pace = o.pace > 0 ? +o.pace : 1, auto = o.auto !== false, i = 0, j = 0, spent = 0, at = null, seen = null, entered = false, left = false, paused = false, done = !S.length;
    const cur = () => S[i], same = k => !!S[k]?.pose && S[k].pose === S[k - 1].pose && !AGAIN.includes(S[k].pose) && !S[k].again;
    /** Шаг, на который переведёт поза: пропускаем продолжения той же позы. -1 — позой дальше нельзя. */
    function target() { if (done || !cur().pose) return -1; let k = i + 1; while (same(k)) k++; return S[k]?.pose ? k : -1; }
    const live = () => seen === null || !cur().pose || seen === cur().pose;          // seen === null — камеры нет, листаем просто по времени; поза другая или тело пропало — время стоит
    /** Можно ли уйти с последнего текста по времени: продолжение позы, дальше шаг без позы или конец. */
    const slides = () => !!cur().pose && (same(i + 1) || !S[i + 1]?.pose);
    function state() {
      const s = cur(), k = target(), n = s?.texts.length || 0, more = !!s && j < n - 1;
      const wait = done || paused ? '' : s.pose && seen !== null && !entered ? 'own' : auto && live() && (more || slides()) ? 'timer' : k >= 0 ? 'pose' : 'button';
      return {
        i, j, n: S.length, texts: n, step: s || null, text: s?.texts[j] || null, pose: s?.pose ?? null, want: k >= 0 ? S[k].pose : null, rak: s?.rak ?? null, raks: s?.raks ?? null, part: s?.part ?? null, progress: done ? 1 : (i + j / n) / S.length,
        paused, waiting: wait !== '' && wait !== 'timer', wait, entered, done, salam: !done && (TURN.test(s.pose || '') || k >= 0 && TURN.test(S[k].pose)), left: s && !done ? Math.max(0, time(s.texts[j], pace) - spent) : 0, pace, auto
      };
    }
    const tell = why => { const s = state(); for (const f of [...subs]) f(s, why); return s; };
    function go(a, b) { const step = a !== i; i = a; j = b; spent = 0; if (step) { left = false; entered = !!cur().pose && seen === cur().pose; } return tell(step ? 'step' : 'text'); }
    const end = () => { done = true; return tell('done'); };
    /** Поза с камеры, можно звать на каждом кадре. Часы идут только в tick: у кадров записи своё время. */
    function see(pose) {
      const p = pose || 'none'; seen = p; if (done || paused || p === 'none' || !cur().pose) return state();
      const own = p === cur().pose, k = target();
      if (!entered) { if (!own) return state(); entered = true; spent = 0; return tell('enter'); }          // сначала нужна поза самого шага: после «назад» не перескакиваем
      if (k >= 0 && p === S[k].pose && (!own || left)) return go(k, 0);
      if (!own) { left = true; if (i === S.length - 1 && TURN.test(cur().pose)) return end(); } return state();
    }
    function tick(t = now()) {
      const d = at === null ? 0 : Math.min(1500, Math.max(0, t - at)); at = t; if (done || paused || !live() || cur().pose && seen !== null && !entered) return state();
      spent += d; if (!auto || spent < time(cur().texts[j], pace)) return state();
      if (j < cur().texts.length - 1) return go(i, j + 1); return slides() ? i < S.length - 1 ? go(i + 1, 0) : end() : state();
    }
    const next = () => done ? state() : j < cur().texts.length - 1 ? go(i, j + 1) : i < S.length - 1 ? go(i + 1, 0) : end();
    function prev() { if (!S.length) return state(); if (done) { done = false; spent = 0; return tell('step'); } return j > 0 ? go(i, j - 1) : i > 0 ? go(i - 1, S[i - 1].texts.length - 1) : state(); }
    /** К первому шагу этого ракаата этой же части. */
    function rakaat() { if (!S.length) return state(); const it = k => S[k].rak === cur().rak && S[k].part === cur().part && S[k].partN === cur().partN; let k = i; while (k > 0 && it(k - 1)) k--; done = false; return go(k, 0); }
    return {
      see, next, prev, rakaat, tick, state, pause(on = !paused) { if (paused !== !!on) { paused = !!on; at = null; tell('pause'); } return state(); },
      set(x = {}) { if (x.pace > 0) pace = +x.pace; if (x.auto !== undefined) auto = !!x.auto; return state(); }, on(f) { subs.add(f); return () => subs.delete(f); }
    };
  }
  return { create, steps, time };
})();
if (typeof module !== 'undefined') module.exports = globalThis.NamazFlow;
