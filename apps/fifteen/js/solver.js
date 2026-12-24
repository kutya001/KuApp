'use strict';
/* ═══ Решатель: фоновый поток из той же функции движка; не запустился — в основном потоке ═══ */
const Solver = {
  w: null, off: false, busy: null, seq: 0,
  worker() {
    if (this.off) return null;
    if (this.w) return this.w;
    try {
      const src = 'const F15=(' + FifteenEngine.toString() + ')();' +
        'onmessage=function(e){var d=e.data,r;try{r=F15.solve(d.cells,d.n,d.opts);postMessage({id:d.id,path:r.path,optimal:r.optimal,method:r.method})}' +
        'catch(err){postMessage({id:d.id,err:String(err&&err.message||err)})}};';
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      w.onmessage = e => this.done(e.data);
      w.onerror = ev => { if (ev && ev.preventDefault) ev.preventDefault(); this.fail(); };
      this.w = w;
      return w;
    } catch (e) { this.off = true; return null; }
  },
  // Решение позиции → Promise<{ path, optimal, method } | null> (null — отменено или ошибка)
  run(cells, n, kind) {
    this.cancel();
    return new Promise(resolve => {
      const id = ++this.seq, opts = (BUDGET[kind] || {})[n] || {}, lopts = BUDGET.local[n] || {};
      const local = () => setTimeout(() => {
        if (!this.busy || this.busy.id !== id) return;
        this.busy = null;
        let r = null;
        try { r = F15.solve(cells, n, lopts); } catch (e) { r = null; }
        resolve(r);
      }, 30);
      this.busy = { id, resolve, local, timer: 0 };
      const w = n > 3 ? this.worker() : null;          // 3×3 решается мгновенно — без потока
      if (!w) { local(); return; }
      w.postMessage({ id, cells, n, opts });
      // страховка: поток не ответил вовремя — считаем в основном потоке
      this.busy.timer = setTimeout(() => { if (this.busy && this.busy.id === id) { this.kill(); local(); } }, (opts.optMs || 0) + (opts.fastMs || 0) * 3 + 5000);
    });
  },
  done(d) {
    const b = this.busy;
    if (!b || !d || b.id !== d.id) return;
    clearTimeout(b.timer); this.busy = null;
    b.resolve(d.err || !Array.isArray(d.path) ? null : { path: d.path, optimal: !!d.optimal, method: d.method });
  },
  fail() { this.off = true; this.kill(); const b = this.busy; if (b) { clearTimeout(b.timer); b.local(); } },
  kill() { if (this.w) { try { this.w.terminate(); } catch (e) {} this.w = null; } },
  // идёт расчёт — прервать (поток останавливается, следующий запрос создаст новый)
  cancel() { const b = this.busy; if (!b) return; clearTimeout(b.timer); this.busy = null; this.kill(); b.resolve(null); }
};

// План к текущей позиции: из кэша или от решателя. null — позиция изменилась или расчёт прерван
async function ensurePlan(kind) {
  if (F15.planNext(plan, G.cells) >= 0) return plan;
  const key = F15.keyOf(G.cells), tok = G.token;
  setBusy(true, kind === 'solve' ? '🤔 Ищу решение…' : '🤔 Ищу лучший ход…');
  const res = await Solver.run(G.cells.slice(), G.n, kind);
  if (G.token !== tok) return null;
  setBusy(false);
  if (!res || !G.active || G.won || F15.keyOf(G.cells) !== key) return null;
  plan = F15.makePlan(G.cells, res);
  return F15.planNext(plan, G.cells) >= 0 ? plan : null;
}
let busy = false;
function setBusy(on, text) {
  busy = on;
  $('#t-hint').classList.toggle('busy', on);
  $('#t-hint .ico').textContent = on ? '⏳' : '💡';
  if (on) setHintText(text || '🤔 Ищу лучший ход…', 'tip'); else if (!hintKey) updateHint();
}

/* ── Подсказка ── */
async function hint() {
  if (!canAct() || G.demo || busy) return;
  const key = F15.keyOf(G.cells);
  if (hintKey === key) return;                         // подсказка к этой позиции уже на поле
  if (!G.hints && ranked()) {
    const ok = await confirmDlg('С подсказкой партия засчитается в статистику с пометкой 💡, но без рекорда.', 'ПОДСКАЗКА', '💡 Показать');
    if (!ok || !canAct() || G.demo) return;
  }
  const pl = await ensurePlan('hint');
  if (!pl || !canAct() || G.demo) return;
  const p = F15.planNext(pl, G.cells);
  if (p < 0) return;
  G.hints++;
  showHint(p);
  sfx.hint();
  syncHud(); saveSoon();
}
function showHint(p) {
  clearHint();
  const v = G.cells[p], el = Vis.els[v], z = G.cells.indexOf(0), dir = F15.moveDir(G.n, z, p);
  hintKey = F15.keyOf(G.cells);
  if (el) el.classList.add('hinted');
  const a = document.createElement('div'), d = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir], off = geo.cs * 0.12;
  a.id = 'harrow';
  a.innerHTML = `<span>${DIR_ARROW[dir]}</span>`;
  a.style.setProperty('--ax', d[0] * off + 'px'); a.style.setProperty('--ay', d[1] * off + 'px');
  const [x, y] = cellXY(z); setXY(a, x, y);
  tilesEl.appendChild(a);
  const left = F15.planLeft(plan), what = G.mode === 'pic' && !settings.nums ? 'Подсвеченную плитку' : `Плитку ${v}`;
  setHintText(`💡 ${what} — ${DIR_WORD[dir]} · до сборки ${plan.optimal ? '' : '≈'}${fmtN(left)} ${movesWord(left)}${plan.optimal ? ' (кратчайший путь)' : ''}`, 'tip');
}
function clearHint() {
  if (!hintKey) return;
  hintKey = '';
  $$('#tiles .hinted').forEach(el => el.classList.remove('hinted'));
  $$('#harrow').forEach(el => el.remove());
  updateHint();
}

/* ── Показ решения: компьютер собирает головоломку из текущей позиции ── */
let demoAt = 0, demoMs = 200;
async function solveToggle() {
  if (G.demo) { stopDemo(); return; }
  if (!canAct() || busy) return;
  if (!G.shown) {
    const ok = await confirmDlg('Компьютер соберёт головоломку у вас на глазах (остановить можно в любой момент). Партия не будет засчитана: ни рекорда, ни статистики.', 'ПОКАЗАТЬ РЕШЕНИЕ?', '🤖 Показать', true);
    if (!ok || !canAct()) return;
    G.shown = true; clockSync(); syncHud(); saveSoon();
  }
  const pl = await ensurePlan('solve');
  if (!pl || !canAct()) return;
  clearHint();
  G.demo = true;
  demoMs = clamp(22000 / Math.max(1, F15.planLeft(pl)), 70, 300);
  demoAt = 0;
  syncTools();
  setHintText(`🤖 Решение: ${fmtN(F15.planLeft(pl))} ${movesWord(F15.planLeft(pl))}${pl.optimal ? ' (кратчайшее)' : ''} · ваш ход — стоп`, 'tip');
}
function stopDemo(quiet) {
  if (!G.demo) return;
  G.demo = false;
  syncTools();
  if (!quiet) toast('Показ остановлен — можно продолжить самому', '', 1800);
  updateHint();
}
function demoTick(t) {
  if (!G.demo || anyOverlay() || !Vis.idle() || t < demoAt) return;
  const p = F15.planNext(plan, G.cells);
  if (p < 0) { stopDemo(true); return; }
  demoAt = t + demoMs;
  doMoves([p], true);
}

/* ── Образец картинки (удерживать 👁 или V) и номера-подсказки ── */
let peeking = false;
function peek(on) {
  on = !!on && G.active && G.mode === 'pic' && screen === 'game' && !anyOverlay();
  if (on === peeking) return;
  peeking = on;
  boardEl.classList.toggle('peeking', on);
  $('#t-peek').classList.toggle('on', on);
}
function setNums(on) {
  settings.nums = !!on; saveSettings();
  if (on && G.active && G.mode === 'pic' && !G.won) { G.numsUsed = true; saveSoon(); }
  applyView(); syncTools();
  if (hintKey && plan) { const p = F15.planNext(plan, G.cells); if (p >= 0) showHint(p); }
}
