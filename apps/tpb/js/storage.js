'use strict';
// ═══ ДОКУМЕНТЫ ═══════════════════════════════════════════
// Программы и индексы лежат в таблице content_docs Supabase. Чего там ещё нет — читается из файлов сайта
// (workouts/*.json, apps/index.json); первая же правка создаёт запись в базе, и дальше действует она.
// ver — номер версии: сохранение поверх чужой правки сервер отклонит. Пишет только администратор.
const CloudDocs = {
  canWrite: () => KuCloud.isAdmin(),
  async read(path) {
    if (KuCloud.configured) {
      const [doc] = await KuCloud.query(db => db.from('content_docs').select('content,version').eq('path', path));
      if (doc) return { data: doc.content, ver: doc.version };
    }
    const r = await fetch('../../' + path, { cache: 'no-cache' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Не удалось прочитать ${path}: ${r.status}`);
    return { data: await r.json(), ver: null };
  },
  async write(path, data, ver) {
    const next = await KuCloud.rpc('save_doc', { p_path: path, p_content: data, p_base: Number.isInteger(ver) ? ver : null });
    try { window.parent.PlatformAPI?.system.progress?.('tpb', 'saved'); } catch {}
    return next;
  },
  async remove(path, ver) {
    if (Number.isInteger(ver)) await KuCloud.rpc('delete_doc', { p_path: path, p_base: ver });
  },
  /** Имена файлов программ: из индекса и из базы (вдруг в индекс не попали). */
  async workoutFiles() {
    if (!KuCloud.configured) return [];
    const rows = await KuCloud.query(db => db.from('content_docs').select('path,version').like('path', 'workouts/%'));
    return rows.map(r => ({ name: r.path.slice(9), ver: r.version })).filter(f => f.name !== 'index.json' && f.name !== 'categories.json');
  }
};
const NEED_ADMIN = 'Сохранять может администратор: войдите в KuApp под его логином';
