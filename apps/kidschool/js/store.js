'use strict';
/* Сохранение и голос. kidschool_data — всё об обучении, kidschool_party — незаконченная партия. */
const Chess = makeChess(), Kid = makeKid(Chess, Checkers), $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const Store = (() => {
  const KEY = 'kidschool_data', PARTY = 'kidschool_party', fresh = () => ({ v: 1, name: '', age: 1, voice: true, vname: '', rate: 1, sound: true, all: false, st: {}, gifts: {}, games: {}, last: '' }), obj = v => v && typeof v === 'object' && !Array.isArray(v), num = v => Math.max(0, Math.min(9999, v | 0));
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  /** Испорченное и чужое отбрасываем: остаются только известные шаги и понятные числа. */
  function read(d) {
    const o = fresh(); if (!obj(d)) return o; o.name = typeof d.name === 'string' ? d.name.slice(0, 24) : ''; for (const k of ['age', 'rate']) if ([0, 1, 2].includes(d[k])) o[k] = d[k]; for (const k of ['voice', 'sound', 'all']) if (typeof d[k] === 'boolean') o[k] = d[k]; if (typeof d.vname === 'string') o.vname = d.vname.slice(0, 120); if (COURSES.some(c => c.id === d.last)) o.last = d.last;
    if (obj(d.st)) for (const c of COURSES) if (obj(d.st[c.id])) for (const s of c.steps) { const x = d.st[c.id][s.id]; if (obj(x)) (o.st[c.id] ||= {})[s.id] = { s: Math.min(3, num(x.s)), e: num(x.e), h: num(x.h) }; }
    if (obj(d.gifts)) for (const g of Gifts()) if (d.gifts[g]) o.gifts[g] = 1;
    if (obj(d.games)) for (const g of GAMES) if (obj(d.games[g.id])) o.games[g.id] = { n: num(d.games[g.id].n), w: num(d.games[g.id].w) }; return o;
  }
  const Gifts = () => [...COURSES.flatMap(c => c.gift), ...GAMES.map(g => g.gift)], S = read(get(KEY)), save = () => set(KEY, S);
  const step = (c, s) => (S.st[c.id] ||= {})[s.id] ||= { s: 0, e: 0, h: 0 }, stars = (c, s) => S.st[c.id]?.[s.id]?.s || 0, done = c => c.steps.filter(s => stars(c, s)).length, sum = c => c.steps.reduce((a, s) => a + stars(c, s), 0), need = c => c.steps.filter(s => !s.more), ready = c => need(c).every(s => stars(c, s));
  /** Открыт ли шаг: первый, любой пройденный и следующий за пройденным; трудные шаги можно пропустить. */
  const open = (c, i) => S.all || stars(c, c.steps[i]) > 0 || c.steps.slice(0, i).every(s => s.more || stars(c, s)), next = c => { const i = c.steps.findIndex((s, k) => !stars(c, s) && open(c, k) && !s.more); return i >= 0 ? i : c.steps.findIndex(s => !stars(c, s)); };
  /** Шаг пройден: звёзды только растут. Возвращает новые наклейки: по одной за каждую треть курса. */
  function pass(c, s, n) { const x = step(c, s), had = new Set(Object.keys(S.gifts)); x.s = Math.max(x.s, n); const all = need(c), k = all.filter(q => stars(c, q)).length; c.gift.forEach((g, i) => { if (k >= Math.ceil(all.length * (i + 1) / 3)) S.gifts[g] = 1; }); save(); return Object.keys(S.gifts).filter(g => !had.has(g)); }
  function reset() { Object.assign(S, fresh(), { name: S.name, age: S.age, voice: S.voice, vname: S.vname, rate: S.rate, sound: S.sound }); save(); set(PARTY, null); }
  return { S, save, step, stars, done, sum, need, ready, open, next, pass, reset, Gifts, read, party: () => get(PARTY), keep: p => set(PARTY, p) };
})();
const S = Store.S;

/* ── Голос устройства: говорит по-русски, если такой голос есть; выключается одной кнопкой ── */
const Voice = (() => {
  const syn = window.speechSynthesis; let last = '';
  const list = () => { try { return (syn?.getVoices() || []).filter(v => /^ru/i.test(v.lang)); } catch { return []; } }, stop = () => { try { syn?.cancel(); } catch {} };
  function say(text, force) {
    last = text; if (!syn || !force && !S.voice) return; stop();
    try { const u = new SpeechSynthesisUtterance(text.replace(/[«»]/g, '').replace(/×/g, ' на ').replace(/ — /g, ', ')); u.lang = 'ru-RU'; u.rate = [.75, .9, 1.05][S.rate]; u.pitch = 1.1; const l = list(), v = l.find(x => x.name === S.vname) || l[0]; if (v) u.voice = v; syn.speak(u); } catch {}
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); }); window.addEventListener('pagehide', stop); try { syn?.addEventListener('voiceschanged', () => window.dispatchEvent(new Event('kid-voices'))); } catch {}
  return { say, stop, list, has: !!syn, get last() { return last; } };
})();

/* ── Тихие звуки ── */
const Tone = (() => {
  let ctx = null; const NOTES = { tap: [[420, 0]], step: [[300, 0]], good: [[523, 0], [659, .09]], win: [[523, 0], [659, .1], [784, .2], [1047, .32]], soft: [[330, 0], [294, .12]] };
  return k => { if (!S.sound) return; try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); for (const [f, t] of NOTES[k]) { const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + t; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.12, at + .015); g.gain.exponentialRampToValueAtTime(.0001, at + .22); o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + .25); } } catch {} };
})();
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
