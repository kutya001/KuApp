'use strict';
/* ===== КУРС: полный план — уровни → части → уроки → темы → пункты, карта пути и поиск ===== */
const Plan = (() => {
  let mode = 'list', find = ''; const open = new Set();                    // что раскрыто руками, помним до закрытия приложения
  const ICON = { step: '✦', dialog: '💬', read: '📖', write: '✍️' };
  const pct = us => { const all = us.reduce((n, u) => n + u.nodes.length, 0); return all ? Math.floor(100 * us.reduce((n, u) => n + doneIn(u), 0) / all) : 0; };
  /** Части уровня: файл уроков — одна часть; вставки по цели стоят там же, где урок, после которого они идут. */
  function mods(l) { const m = new Map(); for (const u of unitsOf(l)) { const f = B.mod.get(u.id) || B.mod.get(u.after) || l; if (!m.has(f)) m.set(f, []); m.get(f).push(u); } return [...m].map(([id, units], i) => ({ id, n: i + 1, units, name: COURSE.mods[id] || (units.length > 1 ? `${units[0].title} … ${units.at(-1).title}` : units[0].title) })); }
  const bar = p => `<span class="bar" role="img" aria-label="Пройдено ${p} %"><i style="width:${p}%"></i></span>`;
  const letters = ws => ws.length && ws.every(w => w.letter), wordsN = ws => letters(ws) ? many(ws.length, 'буква', 'буквы', 'букв') : many(ws.length, 'слово', 'слова', 'слов');
  /** Из чего состоит тема и что в ней уже сделано: [сделано?, текст]. */
  function points(n) {
    const did = n.id in S.done, out = [];
    if (n.kind === 'step') {
      out.push([did, 'Правило и примеры']); const ws = n.words.map(w => w.en.toLowerCase()), met = ws.filter(k => Study.mem(S, k)?.[0] > 0).length, kept = ws.filter(k => Study.mem(S, k)?.[0] >= 3).length;
      if (ws.length) out.push([met === ws.length, `${wordsN(n.words)}: знакомо ${met}, в памяти ${kept}`]); if (n.reads.length) out.push([did, `Чтение: ${many(n.reads.length, 'слово', 'слова', 'слов')}`]);
      if (n.phrases.length) out.push([did, many(n.phrases.length, 'фраза', 'фразы', 'фраз') + ' собрать и сказать']); if (n.gaps.length) out.push([did, many(n.gaps.length, 'упражнение', 'упражнения', 'упражнений') + ' на правило']); if (S.g[n.id]) out.push([S.g[n.id][0] >= 3, S.g[n.id][0] >= 3 ? 'Закреплено повторением' : `Повторений: ${Math.max(0, S.g[n.id][0] - 1)} из 2`]);
    } else if (n.kind === 'dialog') out.push([did, `${many(n.lines.length, 'реплика', 'реплики', 'реплик')}: ${n.scene}`]); else if (n.kind === 'read') out.push([did, many(n.paras.length, 'абзац', 'абзаца', 'абзацев')], [did, many(n.qs.length, 'вопрос', 'вопроса', 'вопросов') + ' по тексту']); else out.push([did, n.task]);
    return out;
  }
  const unitRow = (u, cur) => { const n = doneIn(u), all = u.nodes.length; return `<li><button data-unit="${u.id}" class="${n === all ? 'full' : u === cur ? 'cur' : ''}"><i style="--p:${n / all}"><span>${esc(u.icon)}</span></i><span><b>${esc(u.title)}</b><small>${esc(u.can)}</small></span><em>${u.after ? GOALS[S.goal][1] : n === all ? '✓' : `${n}/${all}`}</em></button></li>`; };

  function view() {
    if (B.rest.length) loadRest(); const ls = levels(), all = B.units, p = pct(all), nx = Study.next(S, B)[0], u = current(), soon = Object.keys(COURSE.levels).filter(l => !ls.includes(l));
    $('view').innerHTML = `<div class="page"><h1>Курс</h1>
      <section class="card sum"><div><b>${p} %</b><span>${many(all.filter(unitDone).length, 'урок', 'урока', 'уроков')} из ${all.length}, ${many(Object.keys(S.done).filter(k => B.byId.has(k)).length, 'тема', 'темы', 'тем')} из ${B.nodes.length}</span></div>${bar(p)}<p class="soft">${goalLine()}</p>
        ${nx ? `<button class="big" id="b-next">Дальше: ${esc(nx.title)}</button>` : ''}</section>
      ${seg([['list', 'План'], ['map', 'Карта']], mode, 'pm')}
      ${mode === 'list' ? `<input id="p-q" type="search" value="${esc(find)}" placeholder="Найти тему, правило или слово" aria-label="Поиск по курсу"><div id="p-body"></div>` : '<div id="p-body"></div>'}
      ${soon.length ? `<p class="soft">${B.rest.length ? 'Загружаются' : 'Готовятся'}: ${soon.map(l => COURSE.levels[l].tag).join(', ')}.</p>` : ''}</div>`;
    $('view').querySelectorAll('[data-pm]').forEach(b => b.onclick = () => { mode = b.dataset.pm; view(); });
    if (nx) $('b-next').onclick = () => start(nx.id); if ($('p-q')) $('p-q').oninput = e => { find = e.target.value; body(u); };
    body(u);
  }
  const start = id => Play.lesson(Study.lesson(S, B, 5, today(), Math.random, id));
  function body(cur) {
    const box = $('p-body'), q = find.trim().toLowerCase(); if (mode === 'map') { box.innerHTML = levels().map(l => map(l, cur)).join(''); } else if (q) { box.innerHTML = search(q); }
    else box.innerHTML = levels().map(l => {
      const lv = COURSE.levels[l], us = unitsOf(l), p = pct(us), on = open.has(l) || !open.has('-' + l) && cur && lvlOf(cur) === l;
      return `<details class="lvl" data-key="${l}"${on ? ' open' : ''}><summary><span><b>${lv.tag}. ${lv.name}</b><small>${many(us.length, 'урок', 'урока', 'уроков')}, ${many(us.flatMap(u => u.nodes.flatMap(n => n.words || [])).length, 'слово', 'слова', 'слов')}</small></span><em>${p} %</em></summary>${bar(p)}
        ${mods(l).map(m => { const mp = pct(m.units), mo = open.has(m.id) || !open.has('-' + m.id) && (!cur || m.units.includes(cur)); return `<details class="mod" data-key="${m.id}"${mo ? ' open' : ''}><summary><span><b>${m.n}. ${esc(m.name)}</b><small>${many(m.units.length, 'урок', 'урока', 'уроков')}, ${many(m.units.reduce((n, u) => n + u.nodes.length, 0), 'тема', 'темы', 'тем')}</small></span><em>${mp} %</em></summary><ol class="path">${m.units.map(u => unitRow(u, cur)).join('')}</ol></details>`; }).join('')}
        ${exam(l)}</details>`; }).join('');
    box.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => { const k = d.dataset.key; open.delete(k); open.delete('-' + k); open.add(d.open ? k : '-' + k); }));
    box.querySelectorAll('[data-unit]').forEach(b => b.onclick = () => unit(B.unit.get(b.dataset.unit), b.dataset.at)); box.querySelectorAll('[data-check]').forEach(b => b.onclick = () => Play.check(b.dataset.check));
    if (mode === 'map') box.querySelector('.cur')?.scrollIntoView({ block: 'center' });
  }
  const exam = l => `<button class="row exam" data-check="${l}"><i>🏅</i><span><b>Проверка: ${COURSE.levels[l].tag}</b><small>${S.lvl[l] ? `Лучший результат ${S.lvl[l]} %` : '20 вопросов по всему уровню'}</small></span></button>`;
  /** Карта: уроки — остановки на извилистой дороге, пройденная часть закрашена. */
  function map(l, cur) {
    const us = unitsOf(l), H = 104, x = i => 50 + 27 * Math.sin(i * 1.15), done = us.findIndex(u => !unitDone(u)), upto = done < 0 ? us.length - 1 : done, y = i => H * i + 40;
    const way = n => us.slice(0, n + 1).map((u, i) => i ? `C${x(i - 1).toFixed(1)} ${y(i - 1) + H / 2} ${x(i).toFixed(1)} ${y(i) - H / 2} ${x(i).toFixed(1)} ${y(i)}` : `M${x(0)} ${y(0)}`).join('');
    return `<section class="isle"><h2>${COURSE.levels[l].tag}. ${COURSE.levels[l].name}</h2><div class="road" style="height:${us.length * H}px"><svg viewBox="0 0 100 ${us.length * H}" preserveAspectRatio="none" aria-hidden="true"><path d="${way(us.length - 1)}"/><path class="did" d="${way(upto)}"/></svg>${us.map((u, i) => { const n = doneIn(u), full = n === u.nodes.length; return `<button data-unit="${u.id}" class="stop ${full ? 'full' : u === cur ? 'cur' : ''}" style="left:${x(i).toFixed(1)}%;top:${y(i)}px" aria-label="${esc(u.title)}: ${n} из ${u.nodes.length}"><i style="--p:${n / u.nodes.length}"><span>${full ? '✓' : esc(u.icon)}</span></i><b>${esc(u.title)}</b></button>`; }).join('')}</div>${exam(l)}</section>`;
  }
  /** Поиск: названия, «могу…», правила и слова. */
  function search(q) {
    const out = []; for (const u of B.units) { const head = (u.title + ' ' + u.can).toLowerCase().includes(q); let n = 0; for (const t of u.nodes) { const w = (t.words || []).find(w => w.en.toLowerCase().includes(q) || w.ru.toLowerCase().includes(q)), why = t.title.toLowerCase().includes(q) ? u.title : (t.rule || '').toLowerCase().includes(q) ? t.rule : w ? `${w.en} — ${w.ru}` : ''; if (why && n < 4) { n++; out.push([t.id in S.done ? '✓' : ICON[t.kind], (KIND[t.kind] || '') + t.title, `${COURSE.levels[lvlOf(u)].tag}, ${u.title}${why === u.title ? '' : ': ' + why}`, u.id, t.id]); } } if (head && !n) out.push([u.icon, u.title, u.can, u.id, '']); }
    return out.length ? `<p class="soft">Найдено: ${out.length}</p><div class="steps">${out.slice(0, 60).map(o => `<button class="row" data-unit="${o[3]}" data-at="${o[4]}"><i>${esc(o[0])}</i><span><b>${esc(o[1])}</b><small>${esc(o[2])}</small></span></button>`).join('')}</div>` : '<p class="soft">В курсе такого нет. Поищите в «Наборах».</p>';
  }
  /** Урок целиком: темы, их пункты, что пройдено и что дальше. */
  function unit(u, at) {
    const full = unitDone(u), nx = u.nodes.find(n => !(n.id in S.done)), n = doneIn(u);
    openSheet(`<h2>${esc(u.icon)} ${esc(u.title)}</h2><p class="soft">${esc(u.can)}</p><p class="soft">Пройдено ${n} из ${u.nodes.length}</p>${bar(Math.floor(100 * n / u.nodes.length))}
      ${nx ? `<button class="big" data-node="${nx.id}">${n ? 'Дальше' : 'Начать'}: ${esc(nx.title)}</button>` : ''}
      <div class="steps">${u.nodes.map(t => `<details class="topic"${t.id === at || t === nx && !at ? ' open' : ''}><summary><i class="${t.id in S.done ? 'ok' : ''}">${t.id in S.done ? '✓' : ICON[t.kind]}</i><span><b>${esc((KIND[t.kind] || '') + t.title)}</b><small>${t.id in S.done ? 'Пройдено' : t === nx ? 'Следующая тема' : 'Впереди'}</small></span></summary>
        <ul class="pts">${points(t).map(p => `<li class="${p[0] ? 'ok' : ''}"><i>${p[0] ? '✓' : '○'}</i>${esc(p[1])}</li>`).join('')}</ul>${t.rule ? `<p class="rule">${esc(t.rule)}</p>` : ''}${t.words?.length ? `<p class="wl">${t.words.map(w => `<b lang="${COURSE.code}">${esc(w.en)}</b> ${esc(w.ru)}`).join('<br>')}</p>` : ''}
        <button class="btn2" data-node="${t.id}">${t.id in S.done ? 'Повторить тему' : 'Пройти тему'}</button></details>`).join('')}</div>
      ${full ? '' : '<button class="btn2" id="b-know">Я это знаю: проверить за 6 вопросов</button>'}`, box => {
      box.querySelectorAll('[data-node]').forEach(b => b.onclick = () => { closeSheet(); start(b.dataset.node); }); const k = box.querySelector('#b-know'); if (k) k.onclick = () => { closeSheet(); Play.skip(u); }; if (at) box.querySelector('details[open]')?.scrollIntoView({ block: 'center' });
    });
  }
  /** «Назад»: сначала очистить поиск. */
  function back() { if (tab !== 'path' || !find) return false; find = ''; view(); return true; }
  return { view, unit, points, pct, mods, bar, back };
})();
