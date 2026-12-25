'use strict';
/* ═════ Миры в облаке (таблица kucraft_worlds) ═════
 * Основное хранилище — IndexedDB: игра работает без сети. После входа миры сверяются при открытии меню
 * и при выходе: побеждает более поздняя копия (meta.played). Удалённый мир остаётся в облаке пустой отметкой. */
const TOMB_KEY = 'kucraft_deleted', CLOUD_MAX = 8000000;
let syncing = null;
/** Показать на платформе, где сейчас лежит мир: device — на устройстве, ok — и в облаке. */
const tellPlatform = s => { try { window.parent.PlatformAPI?.system.progress?.('kucraft', s); } catch (e) {} };
const readTombs = () => { try { return JSON.parse(localStorage.getItem(TOMB_KEY)) || {}; } catch (e) { return {}; } };
const writeTombs = t => { try { localStorage.setItem(TOMB_KEY, JSON.stringify(t)); } catch (e) {} };
function markDeleted(id) { if (!KuCloud.user) return; const t = readTombs(); t[id] = Date.now(); writeTombs(t); }

async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
const toB64 = bytes => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => rej(r.error);
  r.readAsDataURL(new Blob([bytes]));
});
/** Блоки мира → строка: «g:» — сжато gzip, «r:» — как есть (старый браузер). */
async function packWorld(d) {
  let b = new Uint8Array(4 + d.blocks.length + d.meta.length);
  b.set(u32(d.blocks.length)); b.set(d.blocks, 4); b.set(d.meta, 4 + d.blocks.length);
  const gz = typeof CompressionStream === 'function';
  if (gz) b = await pipe(b, new CompressionStream('gzip'));
  return (gz ? 'g:' : 'r:') + await toB64(b);
}
async function unpackWorld(id, meta, text) {
  let b = Uint8Array.from(atob(text.slice(2)), c => c.charCodeAt(0));
  if (text[0] === 'g') b = await pipe(b, new DecompressionStream('gzip'));
  const n = new DataView(b.buffer).getUint32(0, true), hh = meta.H || 128;
  const d = { id, v: 1, W: meta.size, H: hh, blocks: b.slice(4, 4 + n), meta: b.slice(4 + n) };
  const probe = new Uint8Array(meta.size * meta.size * hh);
  rleDec(d.blocks, probe); rleDec(d.meta, probe);              // повреждённая копия не заменит местную
  return d;
}

/** Сверить миры; возвращает true, если список на устройстве изменился. */
function syncWorlds() {
  if (!KuCloud.user || !storeOK) return Promise.resolve(false);
  return (syncing = syncing || runSync().finally(() => { syncing = null; }));
}
async function runSync() {
  const put = row => KuCloud.query(db => db.from('kucraft_worlds').upsert(row, { onConflict: 'player_id,world_id' }));
  const hint = t => { if (!KuCloud.user || mode === 'menu') $('menuHint').textContent = t; };
  let changed = false, skipped = 0;
  try {
    hint('Сверяем миры с облаком…');
    const rows = await KuCloud.query(db => db.from('kucraft_worlds').select('world_id,saved_at,deleted'));
    const cloud = new Map(rows.map(r => [r.world_id, r])), local = new Map((await dbList()).map(m => [m.id, m])), tombs = readTombs();
    for (const id in tombs) {
      const c = cloud.get(id);
      if (c && !c.deleted && c.saved_at <= tombs[id]) await put({ world_id: id, meta: {}, data: null, saved_at: tombs[id], deleted: true });
      if (c) { c.deleted = c.deleted || c.saved_at <= tombs[id]; c.saved_at = Math.max(c.saved_at, tombs[id]); }
      delete tombs[id]; writeTombs(tombs);
    }
    for (const [id, c] of cloud) {
      const m = local.get(id);
      if ((cur && cur.id === id) || (m && (m.played || 0) >= c.saved_at)) continue;
      if (c.deleted) { if (m) { await dbDel(id); local.delete(id); changed = true; } continue; }
      const [full] = await KuCloud.query(db => db.from('kucraft_worlds').select('meta,data').eq('world_id', id));
      if (!full || !full.data || !validMeta(full.meta)) { skipped++; continue; }
      try { await dbPut(full.meta, await unpackWorld(id, full.meta, full.data)); local.delete(id); changed = true; } catch (e) { skipped++; }
    }
    for (const [id, m] of local) {
      const c = cloud.get(id);
      if (c && (m.played || 0) <= c.saved_at) continue;
      const d = await dbData(id);
      if (!d) continue;
      const data = await packWorld(d);
      if (data.length > CLOUD_MAX) { skipped++; continue; }
      await put({ world_id: id, meta: m, data, saved_at: m.played || 0, deleted: false });
    }
    hint(skipped ? 'Миры сохранены в облаке, кроме ' + skipped + ': слишком большие или повреждены. Для них есть экспорт в файл.' : 'Миры сохраняются на устройстве и в облаке.');
    tellPlatform(skipped ? 'error' : 'ok');
  } catch (e) { tellPlatform(e.code === 'OFFLINE' ? 'offline' : 'error'); hint('Миры сохранены на устройстве. Облако: ' + e.message); }
  return changed;
}
