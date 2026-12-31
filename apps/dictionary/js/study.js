'use strict';
/* ===== КАК УЧИМ: повторение, подбор урока под время, задания =====
 * Без экрана и без хранилища: работает в браузере и в Node (tests/studio.test.mjs).
 * Состояние S: goal, min — цель и минуты; done — пройденные темы {id: день}; w — слова {слово: [сила, день повторения, ошибки]};
 * g — темы на повторении {id: [сила, день]}; days — секунды занятий по дням; pace — темп человека; set — настройки.
 * Наборы: x — слова, которых нет в уроках (в памяти — как w, на диске — строкой, см. save.js); pk — какие наборы начаты {набор: день};
 * tp — темы грамматики {набор:название: [лучший %, день]}; gm — очки, цели и достижения (game.js). */
const Study = ((C, HG, LS, G) => {
  const GAP = [0, 1, 3, 7, 16, 35, 80, 160];              // через сколько дней вернуть слово после силы 0…7
  const TIMES = [3, 4, 5, 10, 15, 20, 30], KNOWN = 3;
  const SEC = { intro: 14, card: 5, choose: 6, hear: 7, pairs: 17, build: 13, listen: 14, type: 15, gap: 9, say: 7, sound: 7, ear: 8, spell: 13, dialog: 52, read: 85, write: 80 };
  const dayOf = (t = Date.now()) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / 864e5);
  const fresh = () => ({ v: 1, on: false, goal: 'talk', min: 5, start: 0, done: {}, w: {}, g: {}, days: {}, lvl: {}, pace: 1, wr: {}, x: {}, pk: {}, tp: {}, gm: G.fresh(), set: { sound: true, say: true, slow: false, keys: false, pron: true, voice: '' } });
  /** Сохранение с устройства: чего нет или что испорчено — по умолчанию. */
  function load(raw) {
    const f = fresh(); let s; try { s = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { s = null; }
    if (!s || typeof s !== 'object' || Array.isArray(s)) return f;
    const obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, num = x => Number.isFinite(x);
    const o = { ...s, ...f, on: !!s.on, start: num(s.start) ? s.start : 0 };
    if (['talk', 'travel', 'work', 'it', 'study'].includes(s.goal)) o.goal = s.goal; if (TIMES.includes(s.min)) o.min = s.min;
    if (num(s.pace)) o.pace = Math.min(2, Math.max(.6, s.pace));
    for (const [k, v] of Object.entries(obj(s.done))) if (num(v)) o.done[k] = v;
    for (const [k, v] of Object.entries(obj(s.w))) if (Array.isArray(v) && num(v[0]) && num(v[1])) o.w[k] = [Math.min(7, Math.max(0, v[0])), v[1], v[2] | 0];
    for (const [k, v] of Object.entries(obj(s.g))) if (Array.isArray(v) && num(v[0]) && num(v[1])) o.g[k] = [Math.min(7, Math.max(0, v[0])), v[1]];
    for (const [k, v] of Object.entries(obj(s.days))) if (num(v) && v > 0) o.days[k] = v;
    for (const [k, v] of Object.entries(obj(s.lvl))) if (num(v)) o.lvl[k] = v;
    for (const [k, v] of Object.entries(obj(s.wr))) if (typeof v === 'string') o.wr[k] = v;
    o.x = LS.unpack(s.x); for (const k of Object.keys(o.x)) if (o.w[k]) delete o.x[k]; o.gm = G.load(s.gm);
    for (const [k, v] of Object.entries(obj(s.pk))) if (num(v)) o.pk[k] = v; for (const [k, v] of Object.entries(obj(s.tp))) if (Array.isArray(v) && num(v[0]) && num(v[1])) o.tp[k] = [v[0], v[1]];
    o.set = { ...f.set }; for (const k of ['sound', 'say', 'slow', 'keys', 'pron']) if (typeof obj(s.set)[k] === 'boolean') o.set[k] = s.set[k]; if (typeof obj(s.set).voice === 'string') o.set.voice = s.set.voice;
    if (obj(s.today).day) o.today = { day: s.today.day, min: TIMES.includes(s.today.min) ? s.today.min : o.min };
    return o;
  }
  const dump = S => JSON.stringify({ ...S, x: LS.pack(S.x) });

  /* ── Курс в удобном виде ── */
  function book(units) {
    const nodes = units.flatMap(u => u.nodes), byId = new Map(nodes.map(n => [n.id, n])), unit = new Map(units.map(u => [u.id, u])), words = new Map(), gloss = new Map();
    for (const n of nodes) {
      (n.words || []).forEach(w => { const k = w.en.toLowerCase(); if (!words.has(k)) words.set(k, { ...w, key: k, node: n.id }); });
      for (const [en, ru] of n.gloss || []) if (!gloss.has(en.toLowerCase())) gloss.set(en.toLowerCase(), ru);
    }
    // подсказка по касанию: форма слова → перевод; учимые слова главнее служебных
    const hint = new Map(); for (const src of [new Map([...words].map(([k, w]) => [k, w.ru])), gloss]) for (const [k, ru] of src) if (!k.includes(' ')) C.forms(k).forEach((f, i) => { if (!hint.has(f) || !i) hint.set(f, src === gloss && !i && words.has(f) ? hint.get(f) : ru); });
    const lexicon = new Set(hint.keys()); nodes.forEach(n => (n.ex || []).forEach(e => C.tokens(e[0]).forEach(t => lexicon.add(t))));
    if (C.lang === 'ko') {      // имена и части составных выражений: 안녕히 → «안녕히 가세요 — до свидания»
      C.NAMES_KO.forEach((n, i) => hint.has(n) || hint.set(n, 'Минсу|Чиын|Юна|Чунхо|Анна|Алекс|Мария|Корея|Сеул|Пусан|Россия|Бишкек|Кыргызстан|кафе|вежливо, после имени'.split('|')[i]));
    }
    for (const [k, ru] of [...[...words].map(([k, w]) => [k, w.ru]), ...gloss]) if (k.includes(' ')) C.tokens(k).forEach(t => hint.has(t) || hint.set(t, `${C.show(k)} — ${ru}`));      // слово живёт только внутри выражения
    return { units, nodes, extra: new Map(), at: new Map(nodes.map((n, i) => [n.id, i])), byId, unit, words, gloss, hint, lexicon, multi: [...words.values()].filter(w => w.key.includes(' ')) };
  }
  /** Слово по ключу: из уроков или из загруженных наборов. */
  const wordOf = (B, k) => B.words.get(k) || B.extra.get(k);
  /** Запись о слове; у слова одна память, где бы его ни встретили — в уроке или в наборе. */
  const mem = (S, k) => S.w[k] || S.x[k];
  /** Познакомить со словом. Слово из набора, встреченное в уроке, переходит к урокам вместе со своей силой. */
  function meet(S, B, k, day) { if (B.words.has(k)) { if (!S.w[k]) S.w[k] = S.x[k] || [0, day + 1, 0]; delete S.x[k]; } else if (!mem(S, k)) S.x[k] = [0, day + 1, 0]; return mem(S, k); }
  const level = id => /^[abk]\d/.test(id) ? id.slice(0, 2) : '';
  const next = (S, B) => B.nodes.filter(n => !(n.id in S.done));

  /* ── Повторение ── */
  /** Ответ на слово: верно с первого раза — следующий срок дальше, ошибка — вернётся завтра. Срок двигается раз в день. */
  function grade(S, key, ok, day) {
    const box = !S.w[key] && S.x[key] ? S.x : S.w, w = box[key] || [0, day, 0];
    if (ok) { if (w[1] <= day || w[0] === 0) { w[0] = Math.min(7, w[0] + 1); w[1] = day + GAP[w[0]]; } }
    else { w[0] = Math.max(0, w[0] - 2); w[1] = day + 1; w[2]++; }
    box[key] = w; return w;
  }
  function gradeNode(S, id, ok, day) {
    const g = S.g[id] || [0, day]; if (ok) { if (g[1] <= day) { g[0] = Math.min(7, g[0] + 1); g[1] = day + GAP[g[0]]; } } else { g[0] = Math.max(1, g[0] - 1); g[1] = day + 1; } S.g[id] = g;
  }
  const dueWords = (S, B, day) => [...Object.keys(S.w).filter(k => S.w[k][1] <= day && wordOf(B, k)), ...Object.keys(S.x).filter(k => S.x[k][1] <= day && B.extra.has(k))].sort((a, b) => mem(S, a)[0] - mem(S, b)[0] || mem(S, a)[1] - mem(S, b)[1]);
  const dueNodes = (S, B, day) => Object.keys(S.g).filter(k => B.byId.get(k)?.kind === 'step' && S.g[k][1] <= day).sort((a, b) => S.g[a][1] - S.g[b][1]);
  const learned = S => [S.w, S.x].reduce((n, b) => n + Object.values(b).filter(w => w[0] >= KNOWN).length, 0);

  /* ── Случай: свой, чтобы проверки повторялись ── */
  const mix = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (a, r) => a[Math.floor(r() * a.length)];
  const senses = ru => ru.toLowerCase().replace(/\([^)]*\)/g, '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
  const alike = (a, b) => { const x = senses(a.ru); return senses(b.ru).some(s => x.includes(s)); };

  /* ── Задания ── */
  /** Неверные варианты: сначала слова той же темы и соседних, без одинаковых переводов. */
  function wrong(B, w, seen, r, n = 3) {
    if (w.sibs) { const out = [], ok = x => x.key !== w.key && !!x.long === !!w.long && !alike(x, w) && !out.some(o => alike(o, x)), i = w.sibs.findIndex(x => x.key === w.key), near = w.sibs.slice(Math.max(0, i - 30), i + 31); for (const x of [...mix(near.filter(x => x.pos && x.pos === w.pos), r), ...mix(near, r), ...mix(w.sibs.length > 200 ? w.sibs.slice(0, 200) : w.sibs, r)]) { if (out.length >= n) break; if (ok(x)) out.push(x); } return out; }
    const at = B.at.get(w.node), out = [], ok = x => x.key !== w.key && !x.letter === !w.letter && !alike(x, w) && !out.some(o => alike(o, x) || o.key === x.key);
    const some = seen.length > 80 ? mix(seen, r).slice(0, 80) : seen, list = some.map(k => B.words.get(k)).filter(Boolean).map(x => [Math.min(Math.abs(B.at.get(x.node) - at), 12) + r() * 6, x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    for (const x of list) { if (out.length >= n) break; if (ok(x)) out.push(x); }
    if (out.length < 2) for (const x of B.words.values()) { if (out.length >= 2) break; if (ok(x)) out.push(x); }
    return out;
  }
  const choose = (B, w, seen, r, dir) => ({ t: dir === 'hear' ? 'hear' : 'choose', dir, word: w.key, a: dir === 'ru' ? w.en : w.ru, o: mix([w, ...wrong(B, w, seen, r)].map(x => dir === 'ru' ? x.en : x.ru), r) });
  const typeWord = (w, r) => ({ t: 'type', word: w.key, ru: w.ru, en: w.en, alt: [], ...(C.lang === 'ko' ? { tiles: spellTiles(w.en, r) } : {}) });
  /** Слово по кусочкам: короткое — из букв, длинное — из слогов; две-три плитки лишние. */
  function spellTiles(text, r, abc) {
    const s = [...text.replace(/[^가-힣]/g, '')], small = abc || s.length < 2 ? HG.letters(s.join('')) : null, own = small && small.length <= 8 ? small : s, add = new Set();
    for (const v of mix(HG.near(s.join('')), r)) { for (const x of own === s ? [...v] : HG.letters(v)) if (!own.includes(x)) add.add(x); if (add.size >= 2) break; }
    return mix([...own, ...[...add].slice(0, 2)], r);
  }
  /** Чтение: увидеть и прочитать, услышать и узнать, собрать из букв. known — какие буквы уже знакомы. */
  function readTask(B, S, n, i, r, how) {
    const x = n.reads[i], known = new Set(Object.keys(S.w).concat(n.words.map(w => w.en)).filter(HG.isLetter)); if (how === 'spell' && HG.letters(x.en).length <= 8 && !/\s/.test(x.en)) return { t: 'spell', node: n.id, i, tiles: spellTiles(x.en, r, true) };
    const like = HG.near(x.en, known), o = mix(like.length > 1 ? like : HG.near(x.en), r).slice(0, 2); return { t: how === 'ear' && S.set.sound ? 'ear' : 'sound', node: n.id, i, o: mix([x.en, ...o], r) };
  }
  const PROPER = /^(I|I'm|I'd|I'll|I've)$/;
  /** Фраза → плитки. Первое слово пишем с маленькой буквы, если это не имя: большая буква выдала бы начало. */
  function tiles(B, p, seenNodes, r, extra) {
    const ws = C.pieces(p.en), low = (w, i) => !i && !PROPER.test(w) && B.lexicon.has(w.toLowerCase()) ? w[0].toLowerCase() + w.slice(1) : w, own = ws.map(low), have = new Set(own.map(x => x.toLowerCase())), add = [];
    const pool = mix((seenNodes.length > 14 ? mix(seenNodes, r).slice(0, 14) : seenNodes).flatMap(n => n.phrases || []).flatMap(q => C.pieces(q.en).map(low)).filter(x => /^[a-z']+$|^[가-힣]+$/.test(x)), r);
    for (const x of pool) { if (add.length >= extra) break; if (have.has(x.toLowerCase())) continue; if (p.alt.some(a => C.tokens(a).includes(x.toLowerCase()))) continue; have.add(x.toLowerCase()); add.push(x); }
    return mix([...own, ...add], r);
  }
  const build = (B, n, i, seenNodes, r, how = 'build') => ({ t: how, node: n.id, i, tiles: tiles(B, n.phrases[i], seenNodes, r, C.pieces(n.phrases[i].en).length > 7 ? 1 : 2) });
  const gap = (n, i, r) => ({ t: 'gap', node: n.id, i, o: mix([n.gaps[i].a, ...n.gaps[i].o], r) });
  const size = p => C.pieces(p.en).length;
  /** Ввод фразы. Для корейского рядом лежат плитки: клавиатура есть не у всех. */
  const typePhrase = (B, n, i, seenNodes, r) => C.lang === 'ko' ? { ...build(B, n, i, seenNodes, r), t: 'type' } : { t: 'type', node: n.id, i };
  const DRILL = ['sound', 'spell', 'ear', 'sound', 'ear', 'spell'];

  /** Задания новой темы. light — короткий урок: главное сейчас, остальное придёт повторением. */
  function stepOf(B, S, n, r, light) {
    const seenNodes = B.nodes.filter(x => x.id in S.done || x === n), seen = [...new Set([...Object.keys(S.w), ...n.words.map(w => w.en.toLowerCase())])], out = [{ t: 'intro', node: n.id }];
    const ph = mix(n.phrases.map((p, i) => i), r), gp = mix(n.gaps.map((g, i) => i), r), ws = n.words.map(w => B.words.get(w.en.toLowerCase())), fresh = ws.filter(w => !mem(S, w.key)), rd = mix(n.reads.map((x, i) => i), r); let d = 0; const drill = () => { if (rd.length) out.push(readTask(B, S, n, rd.pop(), r, DRILL[d++ % 6])); };
    for (let i = 0; i < fresh.length; i += 3) {
      const part = fresh.slice(i, i + 3); part.forEach(w => out.push({ t: 'card', word: w.key }));
      part.forEach((w, j) => { if (!light || j % 2 === 0 || part.length < 3) out.push(choose(B, w, seen, r, S.set.sound && (i + j) % 3 === 1 ? 'hear' : 'en')); });
      if (rd.length) { drill(); drill(); } else if (gp.length > 2) out.push(gap(n, gp.pop(), r)); else if (ph.length > 3) out.push(build(B, n, ph.pop(), seenNodes, r));
    }
    const set = fresh.filter((w, i, a) => !a.slice(0, i).some(x => alike(x, w))); if (set.length >= 3) out.push({ t: 'pairs', words: mix(set, r).slice(0, 5).map(w => w.key) });
    for (let i = 0; i < (light ? 4 : 7); i++) drill();
    const plan = light ? ['build', 'gap', 'say', 'build'] : ['build', 'gap', 'listen', 'say', 'build', 'gap', 'type', 'listen', 'build'];
    for (const k of plan) {
      if (k === 'gap') { if (gp.length) out.push(gap(n, gp.pop(), r)); continue; } if (!ph.length) continue;
      if (k === 'say') { if (S.set.say) out.push({ t: 'say', node: n.id, i: ph.pop() }); continue; }
      if (k === 'type') { const s = ph.filter(i => size(n.phrases[i]) <= 6).pop(); if (s === undefined) continue; ph.splice(ph.indexOf(s), 1); out.push(typePhrase(B, n, s, seenNodes, r)); continue; }
      out.push(build(B, n, ph.pop(), seenNodes, r, k === 'listen' && !S.set.sound ? 'build' : k));
    }
    return tag(out, n);
  }
  const tag = (list, n) => { list.forEach(e => { e.of = n.id; }); return list; };
  const nodeOf = (B, S, n, r, light) => n.kind === 'step' ? stepOf(B, S, n, r, light) : tag([{ t: n.kind, node: n.id, ...(n.kind === 'dialog' ? { o: n.lines.map(l => l.who === 'B' ? mix([l.en, ...l.o], r) : 0) } : n.kind === 'read' ? { o: n.qs.map(q => mix([q.a, ...q.o], r)) } : {}) }], n);
  /** Повторение слова: чем крепче помним, тем труднее вопрос. */
  function reviewWord(B, S, key, seen, r) {
    const w = wordOf(B, key), s = mem(S, key)[0];
    return s <= 1 ? choose(B, w, seen, r, 'en') : s === 2 ? choose(B, w, seen, r, S.set.sound ? 'hear' : 'ru') : s === 3 ? choose(B, w, seen, r, 'ru') : w.letter || w.long ? choose(B, w, seen, r, 'ru') : typeWord(w, r);
  }
  function reviewNode(B, S, id, r) {
    const n = B.byId.get(id), seenNodes = B.nodes.filter(x => x.id in S.done), g = S.g[id][0]; if (n.reads.length && (!n.phrases.length || g % 3 === 0)) return readTask(B, S, n, Math.floor(r() * n.reads.length), r, DRILL[g % 6]);
    return g % 2 ? gap(n, Math.floor(r() * n.gaps.length), r) : build(B, n, Math.floor(r() * n.phrases.length), seenNodes, r, S.set.sound && r() < .4 ? 'listen' : 'build');
  }
  const cost = (S, list) => list.reduce((s, e) => s + (SEC[e.t] || 10) * S.pace, 0);

  /** Сколько новых тем за раз: больше не запоминается. */
  const stepsFor = min => min <= 5 ? 1 : min <= 10 ? 2 : min <= 15 ? 3 : min <= 20 ? 4 : 6;
  /** Урок на столько-то минут: повторение → новое → закрепление. from — начать с выбранной темы. */
  function lesson(S, B, min, day, r, from) {
    const budget = min * 60, light = min <= 5, seen = Object.keys(S.w).filter(k => B.words.has(k)), left = from ? [B.byId.get(from)] : next(S, B);
    const old = [...dueNodes(S, B, day).map(id => reviewNode(B, S, id, r)).map((e, i) => [i * 3 + 2, e]), ...dueWords(S, B, day).map((k, i) => [i, reviewWord(B, S, k, seen, r)])].sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const want = cost(S, old), share = from ? .15 : !left.length ? 1 : want > budget * 3 ? .6 : light ? .3 : .4, warm = []; let t = 0;
    for (const e of old) { const c = cost(S, [e]); if (t + c > budget * share) break; warm.push({ ...e, rev: 1 }); t += c; }
    const fresh = [], got = [], most = Object.keys(S.done).length ? stepsFor(min) : 2; let steps = 0;
    for (const n of left) {
      if (n.kind === 'step' && ++steps > most) break;
      const list = nodeOf(B, S, n, r, light), c = cost(S, list); if (got.length && t + c > budget * 1.12) break;
      if (!got.length && !from && t + c > budget * 1.12) { if (want > budget * 1.3) break; while (warm.length > 2 && t + c > budget * 1.12) t -= cost(S, [warm.pop()]); }      // повторения накопилось на весь урок — новое подождёт; мало — уступит новому
      fresh.push(...list); got.push(n.id); t += c; if (from || t > budget * .92) break;
    }
    // осталось время — ещё повторение, потом фразы пройденных тем: сначала давние
    const rest = [], used = new Set(), more = old.slice(warm.length), past = mix(B.nodes.filter(n => n.kind === 'step' && (n.id in S.done || got.includes(n.id))), r); let k = 0;
    while (t < budget * .9 && (more.length || past.length) && k < 160) {
      const e = more.length ? { ...more.shift(), rev: 1 } : (() => { const n = past[k % past.length]; if (n.reads.length) return readTask(B, S, n, Math.floor(r() * n.reads.length), r, DRILL[k++ % 6]); const i = Math.floor(r() * n.phrases.length), h = ['listen', 'build', 'say', 'type'][k++ % 4]; return h === 'say' && S.set.say ? { t: 'say', node: n.id, i } : h === 'type' && size(n.phrases[i]) <= 6 ? typePhrase(B, n, i, B.nodes.filter(x => x.id in S.done || x === n), r) : build(B, n, i, B.nodes.filter(x => x.id in S.done || x === n), r, h === 'listen' && S.set.sound ? 'listen' : 'build'); })();
      const id = e.node + e.t + e.i; if (!e.rev && used.has(id)) continue; used.add(id); rest.push({ ...e, opt: 1 }); t += cost(S, [e]);
    }
    return { min, day, nodes: got, list: [...warm, ...fresh, ...rest], sec: Math.round(t) };
  }

  /** Только повторение: слова и темы, которым пора. */
  function repeat(S, B, day, r, max = 20) {
    const seen = Object.keys(S.w).filter(k => B.words.has(k)); return [...dueWords(S, B, day).slice(0, max).map(k => reviewWord(B, S, k, seen, r)), ...dueNodes(S, B, day).slice(0, 5).map(id => reviewNode(B, S, id, r))].map(e => ({ ...e, rev: 1 }));
  }

  /* ── Проверки ── */
  /** Вопросы по урокам: пропуски и сборка фраз поровну из каждого урока. */
  function quiz(B, ids, count, r) {
    const T = { w: Object.fromEntries([...B.words.values()].filter(w => w.letter).map(w => [w.key, 1])), set: { sound: false } }, per = mix(ids, r).map(id => mix(B.unit.get(id).nodes.filter(n => n.kind === 'step'), r)), out = [], used = new Set(); let i = 0, miss = 0;
    while (out.length < count && miss < 40) {
      const steps = per[i % per.length], n = steps[Math.floor(i / per.length) % steps.length]; i++;
      const e = n.reads.length && !(n.phrases.length && i % 2) ? readTask(B, T, n, Math.floor(r() * n.reads.length), r, i % 3 ? 'sound' : 'spell') : out.length % 2 ? build(B, n, Math.floor(r() * n.phrases.length), B.nodes.slice(0, B.nodes.indexOf(n) + 1), r) : gap(n, Math.floor(r() * n.gaps.length), r), id = e.t + e.node + e.i;
      if (used.has(id)) { miss++; continue; } used.add(id); out.push({ ...e, quiz: 1 });
    }
    return out;
  }
  /** Входной тест: делим курс пополам, по три вопроса на урок. ask() — следующий вопрос или null, put(верно?) — ответ, at — с какого урока начать. */
  function placement(B, core, r) {
    let lo = 0, hi = core.length, mid = 0, list = [], good = 0, n = 0;
    const P = { asked: 0, total: 3 * Math.ceil(Math.log2(core.length + 1)), get at() { return lo; },
      ask() { if (!list.length) { if (n) { if (good >= 2) lo = mid + 1; else hi = mid; } if (lo >= hi) return null; mid = (lo + hi) >> 1; good = 0; n = 3; list = quiz(B, [core[mid].id], 3, r); } return list[0]; },
      put(ok) { list.shift(); P.asked++; if (ok) good++; } };
    return P;
  }
  /** Пропустить уроки: темы отмечены, слова вернутся на лёгкую проверку в ближайшие три недели. */
  function skip(S, B, ids, day) {
    let i = 0; for (const id of ids) for (const n of B.unit.get(id).nodes) { if (!(n.id in S.done)) S.done[n.id] = day; (n.words || []).forEach(w => { const k = w.en.toLowerCase(); if (!meet(S, B, k, day)[0]) S.w[k] = [KNOWN, day + 1 + (i++ % 21), 0]; }); }
  }
  /** Тема пройдена: в повторение она вернётся завтра. */
  function finish(S, B, id, day) { S.done[id] = S.done[id] ?? day; if (B.byId.get(id)?.kind === 'step' && !S.g[id]) S.g[id] = [1, day + 1]; }

  /** Честный прогноз: сколько дней занятий до конца уровня при таком времени в день. */
  function forecast(S, B, lvl, min) {
    const left = next(S, B).filter(n => level(n.unit) === lvl || !level(n.unit) && level(B.unit.get(n.unit).after) === lvl), r = () => .5;
    const sec = left.reduce((s, n) => s + cost(S, n.kind === 'step' ? [...Array(3).fill({ t: 'choose' }), ...n.words.map(() => ({ t: 'card' })), { t: 'intro' }, { t: 'pairs' }, ...['build', 'build', 'gap', 'gap', 'say'].map(t => ({ t }))] : [{ t: n.kind }]), 0);
    return left.length ? Math.max(1, Math.ceil(sec / (min * 60 * .6)), Math.ceil(left.filter(n => n.kind === 'step').length / stepsFor(min))) : 0;
  }
  /** Темп: насколько человек быстрее или медленнее расчёта. Меняем плавно. */
  const pace = (S, est, sec) => { if (est > 30 && sec > 10) S.pace = Math.min(2, Math.max(.6, S.pace * .7 + S.pace * Math.min(3, sec / est) * .3)); };
  const same = (B, said, p) => C.same(said, p.en, p.alt || [], B.lexicon);
  /** Напечатанное слово: годится и другое слово с тем же переводом. */
  const sameWord = (B, said, key) => { const w = wordOf(B, key), alt = [...B.words.values(), ...(w.sibs || [])].filter(x => x.key !== key && alike(x, w)).map(x => x.en); return C.same(said, w.en, alt, B.lexicon); };
  return { dump, wordOf, mem, meet, choose, typeWord, spellTiles, tiles, senses, readTask, gap, GAP, TIMES, KNOWN, SEC, dayOf, fresh, load, book, level, next, grade, gradeNode, dueWords, dueNodes, learned, lesson, quiz, placement, skip, finish, forecast, pace, cost, repeat, same, sameWord, alike, mix, pick, wrong, near: HG.near };
})(...(typeof module !== 'undefined' ? [require('./course.js'), require('./hangul.js'), require('./save.js'), require('./game.js')] : [Course, Hangul, LangSave, Game]));
if (typeof module !== 'undefined') module.exports = Study;
