'use strict';
/* «Поделиться» с KuApp: текст, ссылка или файл из другой программы. Три места, один файл:
 *   sw.js (importScripts)  — принимает форму POST …/app/share или …/a/diary/share (share_target в описании приложения), кладёт присланное в IndexedDB
 *                            «kuapp_share» и отвечает переходом 303 в приложение;
 *   платформа              — открывает «Мой дневник», а если его не открыть, объясняет почему; файл, открытый через KuApp на компьютере (launchQueue);
 *   дневник (js/inbox.js)  — показывает «Входящие» и записывает то, что выбрал владелец.
 * Отправить такую форму может и чужой сайт, поэтому здесь ничего никуда не записывается: только лежит на устройстве и ждёт нажатия. */
globalThis.KuShare = (() => {
  const DB = 'kuapp_share', FILE = 1024 * 1024, FILES = 20, ALL = 60, CHARS = 200000;      // страница дневника — до 200 000 знаков; в UTF-8 это не больше мегабайта для обычного текста
  const wait = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  /** Одно действие с хранилищем: соединение не держим, чтобы другая вкладка могла его удалить. */
  async function base(mode, fn) {
    const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore('items', { keyPath: 'id', autoIncrement: true });
    const d = await wait(q);
    try { const t = d.transaction('items', mode), end = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error); }), r = await fn(t.objectStore('items')); await end; return r; } finally { d.close(); }
  }
  const line = (v, n) => typeof v === 'string' ? v.slice(0, n).trim() : '';
  /** Форма → отдельные записи: каждый файл сам по себе, текст со ссылкой — ещё одна. */
  async function units(get, all) {
    const out = [], title = line(get('title'), 500), text = line(get('text'), CHARS + 1), url = line(get('url'), 4000), at = Date.now();
    const files = all('files').filter(f => f && typeof f !== 'string' && (f.size || f.name));
    for (const f of files.slice(0, FILES)) out.push({ kind: 'file', name: line(f.name, 200) || 'Без имени', size: f.size, at, pid: '', ...(f.size > FILE ? { bad: 'big' } : { data: await f.arrayBuffer() }) });
    const same = files.length && !url && (!text || files.some(f => f.name === text));      // имя файла в поле текста — не отдельная запись
    if ((title && !files.length || text || url) && !same) out.push({ kind: 'text', title, text, url, at, pid: '' });
    return out;
  }
  /** Сложить. Ответ: 'new' — лежит, 'empty' — брать нечего, 'full' — места нет. */
  const put = list => !list.length ? Promise.resolve('empty') : base('readwrite', async s => { if (await wait(s.count()) + list.length > ALL) return 'full'; for (const x of list) s.add(x); return 'new'; });
  async function receive(request) {
    let code = 'error';
    try {
      const form = await request.formData(), list = await units(k => form.get(k), k => form.getAll(k));
      let from = ''; try { const r = new URL(request.referrer); if (/^https?:$/.test(r.protocol) && r.origin !== self.location.origin) from = r.host; } catch {}      // форму прислал чужой сайт — владелец увидит какой
      code = await put(from ? list.map(x => ({ ...x, from })) : list);
    } catch {}                                                 // ни текст, ни имя файла в журнал не выводим
    return Response.redirect(new URL('./?share=' + code, request.url).href, 303);
  }
  return {
    FILE, CHARS, units, receive, put, due: false,
    /** Адреса приёма. */
    mine: path => /\/(app|a\/diary)\/share\/?$/.test(path),
    files: list => units(() => '', () => [...list]).then(put),
    list: () => base('readonly', s => wait(s.getAll())), get: id => base('readonly', s => wait(s.get(id))),
    save: x => base('readwrite', async s => { if (await wait(s.getKey(x.id)) === undefined) return false; await wait(s.put(x)); return true; }),      // уже разобранное не возвращаем
    drop: ids => base('readwrite', s => { for (const id of [].concat(ids)) s.delete(id); })
  };
})();

/* ── Платформа ── */
if (typeof launchApp === 'function') globalThis.Share = (() => {
  const SAY = {
    lost: 'Присланное не дошло: KuApp ещё готовился к работе. Поделитесь ещё раз', error: 'Присланное не сохранилось. Поделитесь ещё раз',
    empty: 'Присланное пустое: KuApp принимает текст, ссылки и файлы .md и .txt', full: 'Во «Входящих» дневника нет места. Разберите их и поделитесь ещё раз'
  };
  let up = false;
  /** Открыли по адресу …?share=…: KuShare.due — прежде всего нужен дневник. */
  const want = q => { const v = q.get('share'); if (v === 'new' || v === 'full') KuShare.due = true; if (SAY[v]) setTimeout(() => toast(SAY[v], 'err'), 400); };
  /** Дневник открыть не вышло: сказать почему. Присланное ждёт входа; если дневника у человека нет, хранить его незачем. */
  async function after() {
    up = true; if (!KuShare.due || appOpen()) return;
    if (!KuCloud.user) { if ($('login').open) setLoginMode('login'); toast('Войдите в аккаунт: присланное подождёт и откроется сразу после входа'); return; }
    if (!Access.ready() || canPlay('diary')) return;
    KuShare.due = false; const list = await KuShare.list().catch(() => []); await KuShare.drop(list.filter(x => !x.pid).map(x => x.id)).catch(() => {});
    toast('Присланное сохраняет «Мой дневник», а он вам пока не открыт. Ничего не записано', 'err');
  }
  /* Компьютер: файл .md открыли двойным щелчком через KuApp */
  window.launchQueue?.setConsumer(async p => {
    if (!p.files?.length) return;
    let code = 'error'; try { code = await KuShare.files(await Promise.all(p.files.map(f => f.getFile()))); } catch {}
    if (SAY[code]) toast(SAY[code], 'err'); if (code !== 'new') return;
    KuShare.due = true; if (!up) return;                       // страница ещё собирается: start() откроет дневник сам
    if (session?.appId === 'diary') { try { $('app-iframe').contentWindow.KuInbox.look(); } catch {} } else { launchApp('diary'); after(); }
  });
  return { want, after };
})();
