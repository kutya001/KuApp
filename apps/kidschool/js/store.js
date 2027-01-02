'use strict';
/* Сохранение и голос. kidschool_data — всё об обучении, kidschool_party — незаконченная партия. У второго, третьего и четвёртого ребёнка — те же ключи с цифрой
 * (kidschool_data2, kidschool_party2), kidschool_who — кто занимается сейчас. Так прежние сохранения остаются первому ребёнку без переделки. */
const Chess = makeChess(), Kid = makeKid(Chess, Checkers), $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const Store = (() => {
  const MAX = 4, WHO = 'kidschool_who', fresh = () => ({ v: 1, name: '', age: 1, asked: false, voice: true, vname: '', rate: 1, sound: true, all: false, st: {}, gifts: {}, games: {}, last: '' }), obj = v => v && typeof v === 'object' && !Array.isArray(v), num = v => Math.max(0, Math.min(9999, v | 0));
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  let who = Number(get(WHO)); if (![1, 2, 3, 4].includes(who)) who = 1; const key = (n = who) => 'kidschool_data' + (n > 1 ? n : ''), pkey = (n = who) => 'kidschool_party' + (n > 1 ? n : '');
  /** Испорченное и чужое отбрасываем: остаются только известные шаги и понятные числа. */
  function read(d) {
    const o = fresh(); if (!obj(d)) return o; o.name = typeof d.name === 'string' ? d.name.slice(0, 24) : ''; if ([0, 1, 2, 3].includes(d.age)) o.age = d.age; if ([0, 1, 2].includes(d.rate)) o.rate = d.rate; for (const k of ['asked', 'voice', 'sound', 'all']) if (typeof d[k] === 'boolean') o[k] = d[k]; if (typeof d.vname === 'string') o.vname = d.vname.slice(0, 120); if (COURSES.some(c => c.id === d.last)) o.last = d.last;
    if (obj(d.st)) for (const c of COURSES) if (obj(d.st[c.id])) for (const s of c.steps) { const x = d.st[c.id][s.id]; if (obj(x)) (o.st[c.id] ||= {})[s.id] = { s: Math.min(3, num(x.s)), e: num(x.e), h: num(x.h) }; }
    if (obj(d.gifts)) for (const g of Gifts()) if (d.gifts[g]) o.gifts[g] = 1;
    if (obj(d.games)) for (const g of GAMES) if (obj(d.games[g.id])) o.games[g.id] = { n: num(d.games[g.id].n), w: num(d.games[g.id].w) }; return o;
  }
  const Gifts = () => [...COURSES.flatMap(c => c.gift), ...GAMES.map(g => g.gift)], S = read(get(key())), save = () => set(key(), S);
  /** Дети на этом устройстве: [{ n, name, age, now }]. */
  const kids = () => [1, 2, 3, 4].filter(n => n === who || get(key(n))).map(n => { const d = n === who ? S : read(get(key(n))); return { n, name: d.name, age: d.age, now: n === who }; });
  function pick(n) { who = n; set(WHO, n); for (const k of Object.keys(S)) delete S[k]; Object.assign(S, read(get(key()))); }
  /** Место для нового ребёнка или 0. */
  const room = () => [1, 2, 3, 4].find(n => n !== who && !get(key(n))) || 0;
  function drop(n) { set(key(n), null); set(pkey(n), null); if (n === who) { const l = [1, 2, 3, 4].find(x => get(key(x))) || 1; pick(l); } }
  const step = (c, s) => (S.st[c.id] ||= {})[s.id] ||= { s: 0, e: 0, h: 0 }, stars = (c, s) => S.st[c.id]?.[s.id]?.s || 0, mine = c => c.ages.includes(S.age), fits = (c, s) => !mine(c) || !s.a || s.a.includes(S.age), track = c => c.steps.filter(s => fits(c, s)), done = c => track(c).filter(s => stars(c, s)).length, sum = c => track(c).reduce((a, s) => a + stars(c, s), 0), need = c => track(c).filter(s => !s.more), ready = c => need(c).every(s => stars(c, s));
  /** Открыт ли шаг: первый, любой пройденный и следующий за пройденным; трудные шаги можно пропустить. Старшим и вне своей дорожки открыто всё. */
  const open = (c, i) => S.all || S.age > 2 || !fits(c, c.steps[i]) || stars(c, c.steps[i]) > 0 || c.steps.slice(0, i).every(s => s.more || !fits(c, s) || stars(c, s)), next = c => { const go = s => fits(c, s) && !stars(c, s), i = c.steps.findIndex((s, k) => go(s) && open(c, k) && !s.more); return i >= 0 ? i : c.steps.findIndex(go); };
  /** Шаг пройден: звёзды только растут. Возвращает новые наклейки: по одной за каждую треть курса. */
  function pass(c, s, n) { const x = step(c, s), had = new Set(Object.keys(S.gifts)); x.s = Math.max(x.s, n); const all = need(c), k = all.filter(q => stars(c, q)).length; c.gift.forEach((g, i) => { if (k >= Math.ceil(all.length * (i + 1) / 3)) S.gifts[g] = 1; }); save(); return Object.keys(S.gifts).filter(g => !had.has(g)); }
  function reset() { Object.assign(S, fresh(), { name: S.name, age: S.age, asked: S.asked, voice: S.voice, vname: S.vname, rate: S.rate, sound: S.sound }); save(); set(pkey(), null); }
  return { S, MAX, kids, pick, room, drop, get who() { return who; }, mine, fits, track, save, step, stars, done, sum, need, ready, open, next, pass, reset, Gifts, read, party: () => get(pkey()), keep: p => set(pkey(), p) };
})();
const S = Store.S;

/* ── Голос: общий для платформы (KuVoice), пока он не скачан — голос устройства. Выключается одной кнопкой ── */
const Voice = (() => {
  let last = ''; const clean = t => t.replace(/[«»]/g, '').replace(/×/g, ' на ').replace(/ — /g, ', '), how = () => ({ lang: 'ru', speed: [.8, .92, 1.05][S.rate] });
  const stop = () => KuVoice.stop();
  function say(text, force) { last = text; if (!force && !S.voice) return; KuVoice.talk(clean(text), how()).catch(() => {}); }
  /** Приготовить заранее то, что прозвучит дальше. */
  const soon = l => { if (S.voice) for (const t of l) if (t) KuVoice.soon(clean(t), how()); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); }); window.addEventListener('ku-voice', () => window.dispatchEvent(new Event('kid-voices')));
  return { say, soon, stop, get last() { return last; } };
})();

/* ── Тихие звуки ── */
const Tone = (() => {
  let ctx = null; const NOTES = { tap: [[420, 0]], step: [[300, 0]], good: [[523, 0], [659, .09]], win: [[523, 0], [659, .1], [784, .2], [1047, .32]], soft: [[330, 0], [294, .12]] };
  return k => { if (!S.sound) return; try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); for (const [f, t] of NOTES[k]) { const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + t; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.12, at + .015); g.gain.exponentialRampToValueAtTime(.0001, at + .22); o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + .25); } } catch {} };
})();
const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
