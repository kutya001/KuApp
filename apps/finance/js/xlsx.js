'use strict';
/* Чтение .xlsx и .csv на устройстве, без библиотек и сети: ZIP → DecompressionStream, листы → строки значений.
 * Книга: { d1904, sheets: [{ name, rows: [{ r: номер строки, c: [значения] }] }] }; пустые строки пропущены.
 * Значение: число, строка, true/false, null; ячейки с форматом даты — «ГГГГ-ММ-ДД» или «ГГГГ-ММ-ДД чч:мм:сс»; у формулы — сохранённый итог. */
const FinXlsx = (() => {
  const fail = m => { throw new Error(m); };
  const LIMIT = 300 * 1024 * 1024;                                     // распакованный размер: защита от «бомб»

  /* ── ZIP ── */
  async function inflate(bytes) {
    let ds; try { ds = new DecompressionStream('deflate-raw'); } catch { fail('Этот браузер не умеет распаковывать .xlsx. Обновите его или сохраните листы как .csv'); }
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer());
  }
  function zipIndex(buf) {
    const v = new DataView(buf), n = buf.byteLength;
    if (n > 8 && v.getUint32(0) === 0xD0CF11E0) fail('Это старый формат .xls или файл с паролем. Сохраните таблицу как .xlsx без пароля');
    let e = n - 22; while (e >= 0 && e > n - 22 - 65536 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0 || v.getUint32(e, true) !== 0x06054b50) fail('Файл повреждён или это не .xlsx');
    const files = new Map(); let p = v.getUint32(e + 16, true), total = 0;
    for (let i = v.getUint16(e + 10, true); i > 0; i--) {
      if (p + 46 > n || v.getUint32(p, true) !== 0x02014b50) fail('Файл повреждён: оглавление не читается');
      const nl = v.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl));
      const f = { flag: v.getUint16(p + 8, true), method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), full: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) };
      if ((total += f.full) > LIMIT) fail('Таблица слишком большая');
      files.set(name.replace(/^\//, '').toLowerCase(), f);
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    const text = async path => {
      const f = files.get(path.replace(/^\//, '').toLowerCase()); if (!f) return null;
      if (f.flag & 1) fail('Файл защищён паролем');
      const at = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
      if (at + f.size > n) fail('Файл скачан не полностью');
      const raw = new Uint8Array(buf, at, f.size), out = f.method === 0 ? raw : f.method === 8 ? await inflate(raw).catch(e => fail(/браузер/.test(e.message) ? e.message : 'Файл повреждён: не распаковывается')) : fail('Незнакомое сжатие в файле');
      return new TextDecoder().decode(out).replace(/<(\/?)(?:x|main|ss):/g, '<$1');           // часть программ пишет теги с приставкой
    };
    return { text, has: p => files.has(p.toLowerCase()) };
  }

  /* ── XML: разбор по тегам, без DOM (работает и в node, и в фоне) ── */
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const unesc = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1))) : ENT[e] ?? m)
    .replace(/_x([0-9A-F]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  const attr = (s, name) => { const m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')').exec(s); return m ? unesc(m[1] ?? m[2]) : null; };
  const texts = s => { let r = ''; for (const m of s.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) r += unesc(m[1]); return r; };
  const colOf = ref => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0) & 95; if (c < 65 || c > 90) break; n = n * 26 + c - 64; } return n - 1; };

  /** Номера стилей ячеек с датой: 1 — дата, 2 — дата и время. */
  function dateStyles(xml) {
    const own = new Map(), out = [];
    if (!xml) return out;
    for (const m of xml.matchAll(/<numFmt\b([^>]*)>/g)) own.set(+attr(m[1], 'numFmtId'), attr(m[1], 'formatCode') || '');
    const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml); if (!xfs) return out;
    for (const m of xfs[1].matchAll(/<xf\b([^>]*)>/g)) {
      const id = +attr(m[1], 'numFmtId');
      const f = own.has(id) ? own.get(id).replace(/"[^"]*"|\\.|\[(?!h|m|s)[^\]]*\]|_./gi, '').toLowerCase() : id >= 14 && id <= 17 || id >= 27 && id <= 31 || id === 36 || id >= 50 && id <= 58 ? 'dmy' : id === 22 ? 'dmyh' : '';
      out.push(/[dy]/.test(f) ? /h/.test(f) ? 2 : 1 : 0);
    }
    return out;
  }
  function serial(n, kind, d1904) {
    const t = new Date(Date.UTC(1899, 11, 30) + Math.round((n + (d1904 ? 1462 : 0)) * 86400) * 1000);
    if (!(n > 0 && n < 200000) || isNaN(t)) return n;
    const s = t.toISOString(); return kind === 2 ? s.slice(0, 10) + ' ' + s.slice(11, 19) : s.slice(0, 10);
  }
  function sheetRows(xml, shared, styles, d1904) {
    const rows = []; let auto = 0;
    const body = /<sheetData\b[^>]*>([\s\S]*)<\/sheetData>/.exec(xml); if (!body) return rows;
    for (const rm of body[1].matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const num = +attr(rm[1], 'r') || auto + 1; auto = num;
      if (!rm[2]) continue;
      const c = []; let col = -1, any = false;
      for (const m of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attr(m[1], 'r'); col = ref ? colOf(ref) : col + 1;
        if (!m[2]) continue;
        const type = attr(m[1], 't') || 'n', vm = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(m[2]);
        let v = null;
        if (type === 'inlineStr') v = texts(m[2]);
        else if (vm) {
          const raw = unesc(vm[1]);
          if (type === 's') v = shared[+raw] ?? null;
          else if (type === 'str') v = raw;
          else if (type === 'b') v = raw.trim() === '1' || raw.trim().toLowerCase() === 'true';
          else if (type === 'e') v = null;
          else if (type === 'd') v = raw.replace('T', ' ').slice(0, 19);
          else if (raw.trim() !== '') { v = Number(raw); const st = styles[+attr(m[1], 's') || 0]; if (Number.isNaN(v)) v = raw; else if (st) v = serial(v, st, d1904); }
        }
        if (v !== null && v !== '' && col >= 0 && col < 200) { while (c.length < col) c.push(null); c[col] = v; any = true; }
      }
      if (any) rows.push({ r: num, c });
    }
    return rows;
  }
  async function readXlsx(buf) {
    const zip = zipIndex(buf), wb = await zip.text('xl/workbook.xml');
    if (!wb) fail(zip.has('content.xml') ? 'Это таблица .ods. Скачайте её как Microsoft Excel (.xlsx)' : 'В файле нет таблицы Excel');
    const rels = new Map([...(await zip.text('xl/_rels/workbook.xml.rels') || '').matchAll(/<Relationship\b([^>]*)>/g)].map(m => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
    const pr = /<workbookPr\b([^>]*)>/.exec(wb), d1904 = !!pr && /^(1|true)$/.test(attr(pr[1], 'date1904') || '');
    const shared = []; for (const m of (await zip.text('xl/sharedStrings.xml') || '').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) shared.push(m[1] ? texts(m[1]) : '');
    const styles = dateStyles(await zip.text('xl/styles.xml')), sheets = [];
    for (const m of wb.matchAll(/<sheet\b([^>]*)>/g)) {
      const target = rels.get(attr(m[1], 'r:id') || attr(m[1], 'id')) || `worksheets/sheet${sheets.length + 1}.xml`;
      const xml = await zip.text(target.startsWith('/') ? target : 'xl/' + target.replace(/^\.\//, ''));
      sheets.push({ name: attr(m[1], 'name') || 'Лист', rows: xml ? sheetRows(xml, shared, styles, d1904) : [] });
    }
    if (!sheets.length) fail('В файле нет листов');
    return { d1904, sheets };
  }

  /* ── CSV ── */
  function parseCsv(text) {
    text = text.replace(/^\ufeff/, '');
    const head = text.slice(0, 4000).replace(/"[^"]*"/g, '').split(/\r?\n/)[0], sep = [';', ',', '\t'].map(s => [head.split(s).length, s]).sort((a, b) => b[0] - a[0])[0][1];
    const rows = []; let c = [], cur = '', q = false, was = false, r = 1;
    const cell = () => { c.push(cur === '' && !was ? null : cur); cur = ''; was = false; };
    const row = () => { cell(); if (c.some(x => x !== null && x !== '')) rows.push({ r, c }); c = []; r++; };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch !== '"') cur += ch; else if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else if (ch === '"' && cur === '') { q = true; was = true; }
      else if (ch === sep) cell();
      else if (ch === '\n') row();
      else if (ch !== '\r') cur += ch;
    }
    if (cur || c.length) row();
    return rows;
  }
  function decode(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1251').decode(buf); }
  }
  /** Файлы [{ name, buf }] → книга. Несколько .csv складываются в одну книгу: по листу на файл. */
  async function readBook(files) {
    const book = { d1904: false, sheets: [] };
    for (const { name, buf } of files) {
      const v = new Uint8Array(buf);
      if (!v.length) fail(`Файл «${name}» пустой`);
      if (v[0] === 0x50 && v[1] === 0x4b || v[0] === 0xd0 && v[1] === 0xcf || /\.xls[xm]?$/i.test(name)) { const b = await readXlsx(buf); book.d1904 = book.d1904 || b.d1904; book.sheets.push(...b.sheets); }
      else if (v.subarray(0, 4000).includes(0)) fail(`Файл «${name}» — не таблица`);
      else book.sheets.push({ name: name.replace(/\.\w+$/, ''), csv: true, rows: parseCsv(decode(buf)) });
    }
    return book;
  }
  return { readXlsx, parseCsv, readBook, dateStyles };
})();
