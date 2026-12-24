'use strict';
/* ═══ ИИ в фоновом потоке (Web Worker из той же функции движка); не запустился — в основном потоке ═══ */
const AI = {
  w: null, off: false, seq: 0, busy: null,
  worker() {
    if (this.off) return null;
    if (this.w) return this.w;
    try {
      const src = 'const TT=(' + TicTacEngine.toString() + ')();' +
        'onmessage=function(e){var d=e.data,r;try{r=TT.think(d.req)}catch(err){r={move:-1,err:String(err&&err.message||err)}}postMessage({id:d.id,r:r})};';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const w = new Worker(url);
      w.onmessage = e => this.done(e.data);
      w.onerror = ev => { if (ev && ev.preventDefault) ev.preventDefault(); this.fail(); };
      this.w = w;
      return w;
    } catch (e) { this.off = true; return null; }
  },
  // → Promise<{move, ms, info} | null> (null — расчёт отменён)
  run(req) {
    this.cancel();
    return new Promise(resolve => {
      const id = ++this.seq;
      const budget = typeof req.budget === 'number' ? req.budget : (TT.BUDGET[req.level] || TT.BUDGET.hard)[req.v] || 0;
      const local = () => setTimeout(() => {
        if (!this.busy || this.busy.id !== id) return;
        this.busy = null;
        let r = null;
        // в основном потоке — урезанный бюджет, чтобы интерфейс не замирал надолго
        try { r = TT.think(Object.assign({}, req, { budget: Math.min(budget, 220) })); } catch (e) { r = null; }
        resolve(r);
      }, 20);
      this.busy = { id, resolve, local, timer: 0 };
      const w = budget > 0 ? this.worker() : null;     // мгновенные ходы (3×3, лёгкий) — без потока
      if (!w) { local(); return; }
      w.postMessage({ id, req });
      // страховка: поток не ответил вовремя — считаем в основном потоке
      this.busy.timer = setTimeout(() => { if (this.busy && this.busy.id === id) { this.kill(); local(); } }, budget + 4000);
    });
  },
  done(d) {
    const b = this.busy;
    if (!b || !d || d.id !== b.id) return;
    clearTimeout(b.timer); this.busy = null;
    b.resolve(d.r && typeof d.r.move === 'number' ? d.r : null);
  },
  fail() { this.off = true; this.kill(); const b = this.busy; if (b) { clearTimeout(b.timer); b.local(); } },
  kill() { if (this.w) { try { this.w.terminate(); } catch (e) {} this.w = null; } },
  // отменить идущий расчёт: поток останавливается сразу, следующий запрос создаст новый
  cancel() { const b = this.busy; if (!b) return; clearTimeout(b.timer); this.busy = null; this.kill(); b.resolve(null); }
};
