'use strict';
/* ===== УСПЕХИ НА ЭКРАНЕ: уровень, цели, испытание, достижения, рекорды. Правила — в game.js ===== */
const Wins = (() => {
  const has = (p, min = 0) => Object.entries(S.x).filter(([k, v]) => k.startsWith(p) && v[0] > min).length;
  /** Чего не видно из сохранения: уроки, разговоры, разделы наборов. */
  function more() { if (!B) return {}; const kind = k => Object.keys(S.done).filter(id => B.byId.get(id)?.kind === k).length; S.gm.n.parts = Math.max(S.gm.n.parts || 0, Sets.parts()); return { units: B.units.filter(unitDone).length, talks: kind('dialog'), reads: kind('read'), job: has('job-'), irregular: has('irregular:'), phrases: has('idioms:') + has('phrasal:') }; }
  /** Кто занимался до появления очков, получает их за пройденное. */
  function seed() { if (S.on && !Object.keys(S.gm.xp).length && Object.keys(S.done).length) S.gm.xp[0] = Object.keys(S.done).length * Game.XP.topic + Object.values(S.w).filter(w => w[0]).length; }
  const lvl = () => Game.level(Game.total(S));
  function badge() { const l = lvl(), st = Game.streak(S, today()), x = S.gm.xp[today()] || 0; return `<button class="me" id="b-me" aria-label="Мои успехи: уровень ${l.n}, ${l.name}"><i style="--p:${l.part}"><span>${l.n}</span></i><span><b>${l.name}</b><small>${l.to ? `До следующего уровня ${many(l.left, 'очко', 'очка', 'очков')}` : 'Высший уровень'}</small></span><em class="${st.today ? 'on' : ''}">🔥 ${st.n}</em><em>＋${x}</em></button>`; }
  const goalRow = g => `<li class="${g.done ? 'ok' : ''}"><i>${g.done ? '✓' : g.icon}</i><span>${esc(g.text)}<span class="bar"><i style="width:${Math.round(100 * g.have / g.need)}%"></i></span></span><small>${g.have}/${g.need}</small></li>`;
  function goals() { const l = Game.goals(S, today(), minutes()), w = Game.week(S, today()); return `<section class="card goalsday"><h2>Цели дня</h2><ul>${l.map(goalRow).join('')}</ul><h2>Испытание недели</h2><ul>${goalRow(w)}</ul><p class="soft">${w.done ? 'Пройдено! Новое — в понедельник.' : `Награда ${w.xp} очков, осталось ${many(w.left, 'день', 'дня', 'дней')}.`}</p></section>`; }

  /** Итог занятия: сколько очков, новый уровень, закрытые цели и достижения. → { html, big } */
  function settle(xp) {
    const day = today(), r = Game.settle(S, day, minutes(), more()), now = lvl(), all = xp + r.xp, was = Game.level(Game.total(S) - all), up = now.n > was.n;
    const rows = [...r.goals.map(g => ['🎯', 'Цель дня', g.text]), ...(r.all ? [['🏁', 'Все цели дня', 'Можно с чистой совестью отдыхать']] : []), ...(r.week ? [['🏆', 'Испытание недели', r.week.text]] : []), ...r.ach.map(a => [a.icon, a.name, a.text])], top = rows.slice(0, 5);
    return { big: up || r.ach.length > 0 || !!r.week, html: `<div class="prize"><p class="plus">＋${many(all, 'очко', 'очка', 'очков')}</p><p>${up ? `Новый уровень: <b>${now.name}</b>` : `${now.name}, уровень ${now.n}`}</p><span class="bar"><i style="width:${Math.round(100 * now.part)}%"></i></span>${top.length ? `<ul class="got">${top.map(x => `<li><i>${x[0]}</i><span><b>${esc(x[1])}</b><small>${esc(x[2])}</small></span></li>`).join('')}</ul>` : ''}${rows.length > 5 ? `<p class="soft">И ещё ${rows.length - 5}: смотрите в «Успехах»</p>` : ''}</div>` };
  }
  function view() {
    const l = lvl(), st = Game.streak(S, today()), xp = Game.total(S), a = Game.list(S, Game.stats(S, today(), more())), got = a.filter(x => x.day), left = a.filter(x => !x.day).sort((p, q) => q.have / q.need - p.have / p.need), best = Object.entries(S.gm.best), last = Array.from({ length: 14 }, (_, i) => today() - 13 + i), top = Math.max(1, ...last.map(d => S.gm.xp[d] || 0));
    page(`<h1>Успехи</h1><section class="card sum"><div class="lv"><i style="--p:${l.part}"><span>${l.n}</span></i><span><b>${l.name}</b><small>${many(xp, 'очко', 'очка', 'очков')}${l.to ? `, до «${l.next}» — ${l.left}` : ''}</small></span></div>${Plan.bar(Math.round(100 * l.part))}</section>
      <div class="nums"><div><b>${st.n}</b><small>дней подряд</small></div><div><b>${st.best}</b><small>лучшая серия</small></div><div><b>${st.ice}</b><small>заморозок</small></div></div>
      <section class="card"><h2>Очки за две недели</h2><div class="spark" role="img" aria-label="Очки по дням за две недели">${last.map(d => `<i class="${d === today() ? 'now' : ''}" style="height:${Math.max(4, Math.round(100 * (S.gm.xp[d] || 0) / top))}%"></i>`).join('')}</div><p class="soft">Сегодня ${S.gm.xp[today()] || 0}, лучший из этих дней ${top === 1 && !last.some(d => S.gm.xp[d]) ? 0 : top}.</p></section>
      ${goals()}
      ${best.length ? `<h2>Рекорды быстрых игр</h2><div class="card recs">${best.map(([k, v]) => { const [g, id] = k.split(':'); return `<p><span>${Arena.name(g)}<small>${esc(id === 'known' ? 'Знакомые слова' : id === 'own' ? 'Мои слова' : Sets.list.find(c => c.id === id)?.title || id)}</small></span><b>${Arena.score(g, v[0])}</b></p>`; }).join('')}</div>` : ''}
      <h2>Достижения: ${got.length} из ${a.length}</h2><div class="achs">${[...got, ...left].map(x => `<div class="${x.day ? 'ok' : ''}"><i>${x.icon}</i><b>${esc(x.name)}</b><small>${esc(x.text)}</small>${x.day ? '' : `<span class="bar"><i style="width:${Math.round(100 * x.have / x.need)}%"></i></span><em>${x.have} из ${x.need}</em>`}</div>`).join('')}</div>
      <h2>Уровни</h2><ol class="ranks">${Game.LEVELS.map(([from, name], i) => `<li class="${i + 1 < l.n ? 'ok' : i + 1 === l.n ? 'now' : ''}"><i>${i + 1}</i><b>${name}</b><small>${from}</small></li>`).join('')}</ol>`, () => go('today'), 'Сегодня');
  }
  return { more, seed, badge, goals, settle, view };
})();
