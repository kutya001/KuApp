'use strict';
/* ═════ Хранилище миров: IndexedDB «kucraft» (мир — мегабайты, в общий localStorage он не влезет) ═════ */
let dbP = null;
function idb() {
  if (!dbP) {
    dbP = new Promise((res, rej) => {
      let r;
      try { r = indexedDB.open('kucraft', 1); } catch (e) { rej(e); return; }
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('worlds')) d.createObjectStore('worlds', { keyPath: 'id' });   // описание мира и игрок
        if (!d.objectStoreNames.contains('data')) d.createObjectStore('data', { keyPath: 'id' });       // блоки (RLE)
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error || new Error('IndexedDB'));
      r.onblocked = () => rej(new Error('IndexedDB занята'));
    });
    dbP.catch(() => { dbP = null; });
  }
  return dbP;
}
function idbReq(stores, mode, fn) {
  return idb().then(d => new Promise((res, rej) => {
    const t = d.transaction(stores, mode);
    let out; const r = fn(t);
    if (r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Отмена записи'));
  }));
}
// Размер по стороне и высота. Объём не больше MAXVOL: блоки и мета — по байту на клетку, 1024×1024×128 ≈ 256 МБ памяти
const SIZES = [128, 256, 384, 512, 768, 1024], HEIGHTS = [128, 256], MAXVOL = 1024 * 1024 * 128, TYPES = ['Холмы', 'Равнина', 'Острова'];
const volOK = (s, h) => s * s * h <= MAXVOL;
const memMB = (s, h) => Math.round(s * s * h * 2 / 1048576);
const sizeStr = w => w.size + '×' + w.size + (w.H && w.H !== 128 ? '×' + w.H : '');
let H = 128;                                                 // высота открытого мира (meta.H; у прежних миров — 128)
const validMeta = m => m && typeof m === 'object' && typeof m.id === 'string' && typeof m.name === 'string' && SIZES.includes(m.size) &&
  (m.H === undefined || (HEIGHTS.includes(m.H) && volOK(m.size, m.H)));
const dbList = () => idbReq('worlds', 'readonly', t => t.objectStore('worlds').getAll())
  .then(a => (a || []).filter(validMeta).sort((p, q) => (q.played || 0) - (p.played || 0)));
const dbData = id => idbReq('data', 'readonly', t => t.objectStore('data').get(id));
const dbPut = (meta, data) => idbReq(data ? ['worlds', 'data'] : ['worlds'], 'readwrite', t => {
  t.objectStore('worlds').put(meta); if (data) t.objectStore('data').put(data);
});
const dbDel = id => idbReq(['worlds', 'data'], 'readwrite', t => { t.objectStore('worlds').delete(id); t.objectStore('data').delete(id); });

/* RLE: пары «длина серии (varint), значение» — мир из слоёв жмётся в десятки раз */
function rleEnc(a) {
  let buf = new Uint8Array(1 << 16), p = 0;
  for (let i = 0, n = a.length; i < n;) {
    const v = a[i]; let j = i + 1;
    while (j < n && a[j] === v) j++;
    let c = j - i;
    if (p + 8 > buf.length) { const nb = new Uint8Array(buf.length * 2); nb.set(buf); buf = nb; }
    while (c > 127) { buf[p++] = (c & 127) | 128; c >>>= 7; }
    buf[p++] = c; buf[p++] = v; i = j;
  }
  return buf.slice(0, p);
}
function rleDec(src, out) {
  let p = 0, o = 0;
  while (p < src.length) {
    let c = 0, s = 0, b;
    do { if (p >= src.length || s > 28) throw new Error('RLE'); b = src[p++]; c += (b & 127) * Math.pow(2, s); s += 7; } while (b & 128);
    if (p >= src.length || o + c > out.length) throw new Error('RLE');
    out.fill(src[p++], o, o + c); o += c;
  }
  if (o !== out.length) throw new Error('RLE');
}
