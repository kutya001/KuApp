'use strict';
/* ===== БЫСТРЫЕ ИГРЫ СО СЛОВАМИ: на скорость, пары на время, до трёх ошибок =====
 * Свой экран #arena. Сроки повторения игра не двигает: здесь важна быстрота, а не память. Рекорды — S.gm.best. */
const Arena = (() => {
  const GAMES = { speed: ['⚡', 'Скорость', 'Минута на ответы'], pairs: ['🧩', 'Пары', 'Собрать как можно быстрее'], chain: ['🛡️', 'Без промаха', 'До трёх ошибок'] }, name = g => GAMES[g]?.[1] || g, score = (g, v) => g === 'pairs' ? (-v).toFixed(1).replace('.', ',') + ' с' : String(v);
  let G = null, raf = 0; const el = $('arena'), mix = l => Study.mix(l, Math.random);
  function buttons(box, set, back) { box.innerHTML = Object.entries(GAMES).map(([g, [i, n]]) => { const b = S.gm.best[g + ':' + set.id]; return `<button data-game="${g}"><i>${i}</i><b>${n}</b><small>${b ? score(g, b[0]) : 'без рекорда'}</small></button>`; }).join(''); box.querySelectorAll('[data-game]').forEach(b => b.onclick = () => start(b.dataset.game, set, back)); }
  /** Время идёт только на открытом экране. */
  const clock = () => { const n = performance.now(); if (!document.hidden) G.t += Math.min(.25, (n - G.at) / 1000); G.at = n; };
  function start(g, set, back) {
    const pool = []; for (const w of mix(set.items)) if (!pool.some(x => x.key === w.key || Study.alike(x, w))) { pool.push(w); if (pool.length >= 60) break; }
    if (pool.length < 5) { note('Нужно хотя бы пять разных слов'); return; } G = { g, set, back, pool, deck: [], n: 0, bad: 0, row: 0, t: 0, extra: 0, at: performance.now(), lock: false }; $('app').inert = true; el.hidden = false;
    el.innerHTML = `<header><div class="ar-top"><b id="ar-n">0</b><span class="bar"><i id="ar-bar" style="width:100%"></i></span><span id="ar-t"></span></div></header><div id="ar-body"></div>`; g === 'pairs' ? round() : ask(); tick();
  }
  function tick() { if (!G || G.end) return; clock(); const left = 60 + G.extra - G.t; if (G.g === 'speed') { $('ar-bar').style.width = Math.max(0, Math.min(100, left / .6)) + '%'; $('ar-t').textContent = Math.max(0, Math.ceil(left)) + ' с'; if (left <= 0) return over(); } else if (G.g === 'pairs') $('ar-t').textContent = (G.t + G.extra).toFixed(1).replace('.', ',') + ' с'; else $('ar-t').textContent = '♥'.repeat(3 - G.bad); raf = requestAnimationFrame(tick); }
  const take = () => { if (!G.deck.length) G.deck = mix(G.pool); return G.deck.pop(); };
  function ask() {
    const w = take(), ru = G.n % 2 === 1, o = mix([w, ...mix(G.pool.filter(x => x !== w)).slice(0, 3)]); G.now = w; G.lock = false; $('ar-n').textContent = G.n;
    $('ar-body').innerHTML = `<div class="q"><b${ru ? '' : ` lang="${w.lang || COURSE.code}"`}>${esc(ru ? w.ru : w.en)}</b></div><div class="opts four">${o.map(x => `<button data-k="${esc(x.key)}"${ru ? ` lang="${x.lang || COURSE.code}"` : ''}>${esc(ru ? x.en : x.ru)}</button>`).join('')}</div>`;
    $('ar-body').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { if (G.lock) return; G.lock = true; const ok = b.dataset.k === w.key, my = G; b.classList.add(ok ? 'good' : 'miss'); if (ok) { G.n++; if (++G.row % 5 === 0 && G.g === 'speed') G.extra += 2; } else { G.bad++; G.row = 0; [...$('ar-body').querySelectorAll('[data-k]')].find(x => x.dataset.k === w.key).classList.add('good'); } $('ar-n').textContent = G.n; setTimeout(() => { if (G !== my || G.end) return; if (G.g === 'chain' && G.bad >= 3) over(); else ask(); }, ok ? 160 : 900); });
  }
  const ROUNDS = 3;
  function round() {
    const ws = Array.from({ length: 5 }, take).filter((w, i, a) => a.indexOf(w) === i); G.left = ws.length; let a = null; $('ar-n').textContent = `${G.n + 1}/${ROUNDS}`; $('ar-bar').style.width = 100 * G.n / ROUNDS + '%';
    $('ar-body').innerHTML = `<div class="pairs"><div>${mix(ws).map(w => `<button data-l="${esc(w.key)}" lang="${w.lang || COURSE.code}">${esc(w.en)}</button>`).join('')}</div><div>${mix(ws).map(w => `<button data-r="${esc(w.key)}">${esc(w.ru)}</button>`).join('')}</div></div>`;
    $('ar-body').firstElementChild.onclick = e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return; if (!a || !!a.dataset.l === !!b.dataset.l) { a?.classList.remove('on'); a = a === b ? null : b; a?.classList.add('on'); return; }
      const ok = (a.dataset.l || a.dataset.r) === (b.dataset.l || b.dataset.r); a.classList.remove('on'); for (const x of [a, b]) { x.classList.add(ok ? 'good' : 'miss'); if (ok) x.disabled = true; else setTimeout(() => x.classList.remove('miss'), 400); } a = null; if (!ok) { G.bad++; G.extra += 2; return; } if (!--G.left) { if (++G.n >= ROUNDS) over(); else round(); }
    };
  }
  function over() {
    G.end = true; cancelAnimationFrame(raf); const { g, set, back } = G, day = today(), right = g === 'pairs' ? ROUNDS * 5 : G.n, val = g === 'pairs' ? -Math.max(.1, Math.round((G.t + G.extra) * 10) / 10) : G.n, sec = Math.min(300, G.t);
    S.days[day] = Math.round(((S.days[day] || 0) + sec) * 10) / 10; const xp = Game.hit(S, day, { game: 1 }) + Game.hit(S, day, { right: Math.min(30, right) }), rec = right > 0 ? Game.record(S, day, g + ':' + set.id, val) : null, prize = Wins.settle(xp); save(); plan = null; if (rec && rec.was !== undefined || prize.big) KuArcade.confetti?.();
    $('ar-body').innerHTML = `<div class="fin"><i>${GAMES[g][0]}</i><h1>${rec && rec.was !== undefined ? 'Новый рекорд' : name(g)}</h1><p class="plus">${score(g, val)}</p><p class="soft">${rec ? rec.was !== undefined ? `Прежний: ${score(g, rec.was)}` : 'Первый результат записан' : `Рекорд: ${S.gm.best[g + ':' + set.id] ? score(g, S.gm.best[g + ':' + set.id][0]) : 'пока нет'}`}${G.bad ? `, ошибок: ${G.bad}` : ''}</p>${prize.html}<button class="big" id="ar-again">Ещё раз</button><button class="btn2" id="ar-end">Готово</button></div>`;
    $('ar-again').onclick = () => start(g, set, back); $('ar-end').onclick = leave; $('ar-again').focus({ preventScroll: true });
  }
  /** Закрыть игру. false — игра не открыта. */
  function leave() { if (el.hidden) return false; cancelAnimationFrame(raf); const b = G?.back; G = null; el.hidden = true; el.innerHTML = ''; $('app').inert = false; b?.(); return true; }
  document.addEventListener('keydown', e => { if (el.hidden || !/^[1-4]$/.test(e.key)) return; el.querySelector(`.opts button:nth-child(${e.key})`)?.click(); });
  return { buttons, start, leave, name, score, get G() { return G; } };
})();
