'use strict';
/* ═══ Генерация: в фоновом потоке (Web Worker из той же функции движка) или кусками в основном ═══ */
const Gen = {
  workers: {}, jobs: new Map(), seq: 0, noWorker: false, ep: { fg: 0, bg: 0 },
  worker(kind) {
    if (this.noWorker) return null;
    if (this.workers[kind]) return this.workers[kind];
    try {
      const src = 'const E=(' + SudokuEngine.toString() + ')();' +
        'onmessage=function(e){var d=e.data;try{postMessage({id:d.id,p:E.generateSync(d.vid,d.diff,d.seed)})}catch(err){postMessage({id:d.id,err:String(err&&err.message||err)})}};';
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      w.onmessage = e => { const j = this.jobs.get(e.data.id); if (!j) return; this.jobs.delete(e.data.id); if (e.data.err) j.reject(new Error(e.data.err)); else j.resolve(e.data.p); };
      w.onerror = ev => {                                    // поток не запустился (запрет политики и т. п.) — считаем в основном
        if (ev && ev.preventDefault) ev.preventDefault();
        this.noWorker = true;
        for (const [id, j] of this.jobs) if (j.kind === kind) { this.jobs.delete(id); this.local(j.vid, j.diff, j.seed, kind).then(j.resolve, j.reject); }
        try { w.terminate(); } catch (e) {}
        delete this.workers[kind];
      };
      this.workers[kind] = w;
      return w;
    } catch (e) { this.noWorker = true; return null; }
  },
  local(vid, diff, seed, kind) {
    const k = kind || 'fg', ep = this.ep[k];
    return new Promise((resolve, reject) => {
      const it = E.generate(vid, diff, seed);
      const step = () => {
        if (this.ep[k] !== ep) { reject(new Error('cancelled')); return; }      // отменено
        try {
          const until = performance.now() + 14;
          for (;;) {
            const r = it.next();
            if (r.done) { resolve(r.value); return; }
            if (performance.now() > until) break;
          }
          setTimeout(step, 0);
        } catch (e) { reject(e); }
      };
      setTimeout(step, 0);
    });
  },
  // kind: 'fg' — нужна сейчас, 'bg' — про запас (свой поток, не задерживает нужную сейчас)
  make(vid, diff, seed, kind) {
    const w = this.worker(kind || 'fg');
    if (!w) return this.local(vid, diff, seed, kind);
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      this.jobs.set(id, { resolve, reject, kind: kind || 'fg', vid, diff, seed });
      w.postMessage({ id, vid, diff, seed });
    });
  },
  // отменить незавершённые задания: поток останавливается (следующий запрос создаст новый), ожидающие получают отказ
  cancel(kind) {
    this.ep[kind]++;
    let had = false;
    for (const [id, j] of this.jobs) if (j.kind === kind) { had = true; this.jobs.delete(id); j.reject(new Error('cancelled')); }
    const w = this.workers[kind];
    if (w && had) { try { w.terminate(); } catch (e) {} delete this.workers[kind]; }
  }
};
const randSeed = () => (Math.floor(Math.random() * 4294967296) ^ Date.now()) >>> 0;

// запас готовых головоломок для «новой игры» (по одной на версию и сложность) и кэш уровней/судоку дня
const pool = asObj(store.get(KEYS.pool, {}));
const cache = asObj(store.get(KEYS.cache, {}));
function cacheGet(key) { const p = cache[key]; return p && p.gv === E.GEN_VERSION ? p : null; }
function cachePut(key, p) {
  cache[key] = p;
  const keys = Object.keys(cache);
  if (keys.length > 70) for (const k of keys.slice(0, keys.length - 70)) delete cache[k];
  store.set(KEYS.cache, cache);
}
let poolBusy = false;
function refillPool(vid, diff) {
  const key = vid + '-' + diff;
  if (poolBusy || (pool[key] && pool[key].gv === E.GEN_VERSION)) return;
  poolBusy = true;
  Gen.make(vid, diff, randSeed(), 'bg').then(p => { pool[key] = p; store.set(KEYS.pool, pool); })
    .catch(() => {}).then(() => { poolBusy = false; });
}
function takePool(vid, diff) {
  const key = vid + '-' + diff, p = pool[key];
  if (!p || p.gv !== E.GEN_VERSION) return null;
  delete pool[key]; store.set(KEYS.pool, pool);
  try { E.load(p); return p; } catch (e) { return null; }
}
