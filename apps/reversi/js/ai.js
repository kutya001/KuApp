'use strict';
/* ═══ Фоновый поток ИИ ═══
 * Один запрос за раз; новый запрос или отмена останавливают поток (следующий запрос создаст новый).
 * Если поток не запускается — считаем в основном потоке с меньшим пределом времени. */
const AI = {
  w: null, seq: 0, cur: null, broken: false,
  worker() {
    if (this.broken) return null;
    if (this.w) return this.w;
    try {
      const src = 'const E=(' + ReversiEngine.toString() + ')();' +
        'onmessage=function(e){var d=e.data,r;try{r={id:d.id,res:E.think(d.req)}}catch(err){r={id:d.id,err:String(err&&err.message||err)}}postMessage(r)};';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const w = new Worker(url);
      w.onmessage = e => {
        const c = this.cur;
        if (!c || c.id !== e.data.id) return;
        this.cur = null;
        if (e.data.err) c.reject(new Error(e.data.err)); else c.resolve(e.data.res);
      };
      w.onerror = ev => {
        if (ev && ev.preventDefault) ev.preventDefault();
        this.broken = true;
        try { w.terminate(); } catch (e) {}
        this.w = null;
        const c = this.cur;
        if (c) this.local(c.req).then(r => { if (this.cur === c) { this.cur = null; c.resolve(r); } }, err => { if (this.cur === c) { this.cur = null; c.reject(err); } });
      };
      this.w = w;
      return w;
    } catch (e) { this.broken = true; return null; }
  },
  ask(req) {
    this.cancel();
    return new Promise((resolve, reject) => {
      const c = { id: ++this.seq, req, resolve, reject };
      this.cur = c;
      const w = this.worker();
      if (w) { w.postMessage({ id: c.id, req }); return; }
      this.local(req).then(r => { if (this.cur === c) { this.cur = null; resolve(r); } }, err => { if (this.cur === c) { this.cur = null; reject(err); } });
    });
  },
  local(req) {
    return new Promise((resolve, reject) => setTimeout(() => {
      try { resolve(E.think(Object.assign({}, req, { time: Math.min(req.time || 250, 250) }))); } catch (e) { reject(e); }
    }, 40));
  },
  busy() { return !!this.cur; },
  cancel() {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    if (this.w) { try { this.w.terminate(); } catch (e) {} this.w = null; }
    c.reject('cancel');
  }
};
