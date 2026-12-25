'use strict';
/* ═════ Сохранение, экспорт и импорт ═════ */
let cur = null, saving = null, lastSave = 0, storeOK = true, saveErrShown = false;
const MAGIC = new TextEncoder().encode('KUCRAFT1');
function newId() { return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function fillMeta() {
  cur.played = Date.now();
  cur.player = { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch, fly: P.fly };
  cur.hot = hot.slice(); cur.slot = slot;
  const r2 = v => Math.round(v * 100) / 100;
  cur.mobs = mobs.map(m => [m.k, r2(m.x), r2(m.y), r2(m.z), r2(m.yaw)]);   // животные — в описании мира, не в блоках
}
function saveWorld() {
  if (!cur || !storeOK) return Promise.resolve();
  if (saving) return saving.then(() => (dirtyWorld ? saveWorld() : undefined));
  const withData = dirtyWorld; dirtyWorld = false;
  fillMeta();
  const data = withData ? { id: cur.id, v: 1, W, H, blocks: rleEnc(blk), meta: rleEnc(met) } : null;
  saving = dbPut(Object.assign({}, cur), data)
    .then(() => { lastSave = performance.now(); tellPlatform('device'); })
    .catch(e => {
      if (withData) dirtyWorld = true;
      lastSave = performance.now();
      if (!saveErrShown) { saveErrShown = true; KuArcade.toast('Не удалось сохранить мир: ' + ((e && e.message) || 'ошибка хранилища'), 'bad top', 3500); }
    })
    .finally(() => { saving = null; });
  return saving;
}
function u32(n) { const a = new Uint8Array(4); new DataView(a.buffer).setUint32(0, n, true); return a; }
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
const fileName = s => (String(s).replace(/[\\/:*?"<>|]+/g, '_').trim() || 'mir').slice(0, 40);
async function exportWorld(meta) {
  try {
    let blocks, metas;
    if (cur && cur.id === meta.id) { fillMeta(); blocks = rleEnc(blk); metas = rleEnc(met); meta = cur; }
    else { const d = await dbData(meta.id); if (!d) throw new Error('нет данных'); blocks = d.blocks; metas = d.meta; }
    const js = new TextEncoder().encode(JSON.stringify({ name: meta.name, type: meta.type, size: meta.size, seed: meta.seed, H: meta.H || 128,
      created: meta.created, player: meta.player, hot: meta.hot, slot: meta.slot, gen: meta.gen, mobs: meta.mobs }));
    download(new Blob([MAGIC, u32(js.length), js, u32(blocks.length), blocks, u32(metas.length), metas], { type: 'application/octet-stream' }),
      fileName(meta.name) + '.kucraft');
    KuArcade.toast('Файл мира сохранён', 'good top', 1800);
  } catch (e) { KuArcade.alert('Не удалось выгрузить мир: ' + ((e && e.message) || e)); }
}
async function importFile(file) {
  try {
    const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer);
    for (let k = 0; k < 8; k++) if (buf[k] !== MAGIC[k]) throw new Error('формат');
    let p = 8;
    const rd = () => { if (p + 4 > buf.length) throw new Error('обрезан'); const n = dv.getUint32(p, true); p += 4; if (p + n > buf.length) throw new Error('обрезан'); const a = buf.slice(p, p + n); p += n; return a; };
    const js = JSON.parse(new TextDecoder().decode(rd())), blocks = rd(), metas = rd();
    const hh = js && js.H === undefined ? 128 : js && js.H;
    if (!js || !SIZES.includes(js.size) || !HEIGHTS.includes(hh) || !volOK(js.size, hh)) throw new Error('размер');
    let tmp = new Uint8Array(js.size * js.size * hh);
    rleDec(blocks, tmp); rleDec(metas, tmp); tmp = null;            // проверка: распаковывается в нужный объём
    const meta = { id: newId(), v: 1, name: String(js.name || 'Мир').slice(0, 40), type: clamp(js.type | 0, 0, 2), size: js.size,
      seed: js.seed | 0, H: hh, created: Number(js.created) || Date.now(), played: Date.now(), player: js.player, hot: js.hot, slot: js.slot,
      gen: js.gen && typeof js.gen === 'object' ? js.gen : undefined, mobs: Array.isArray(js.mobs) ? js.mobs.slice(0, MAXMOB) : undefined };
    await dbPut(meta, { id: meta.id, v: 1, W: js.size, H: hh, blocks, meta: metas });
    KuArcade.toast('Мир «' + meta.name + '» добавлен', 'good', 2200);
    refreshWorlds();
  } catch (e) { KuArcade.alert('Файл не похож на мир КуКрафта или повреждён.', { title: 'ИМПОРТ' }); }
}
