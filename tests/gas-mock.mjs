/* Имитация сервисов Google Apps Script: запускает настоящий gas/Code.gs в Node. */
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

const CODE = new URL('../gas/Code.gs', import.meta.url);

function colNum(s) { let n = 0; for (const c of s.toUpperCase()) n = n * 26 + c.charCodeAt(0) - 64; return n; }

class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  getRow() { return this.r; }
  getColumn() { return this.c; }
  getNumColumns() { return this.nc; }
  getLastRow() { return this.r + this.nr - 1; }
  getValues() {
    return Array.from({ length: this.nr }, (_, i) => Array.from({ length: this.nc }, (_, j) => this.sh.data[this.r - 1 + i]?.[this.c - 1 + j] ?? ''));
  }
  setNumberFormat() { return this; }
  setValues(v) {
    if (v.length !== this.nr || v.some(x => x.length !== this.nc)) {
      throw new Error(`The number of columns/rows in the data (${v.length}×${v[0]?.length}) does not match the range (${this.nr}×${this.nc})`);
    }
    v.forEach((row, i) => row.forEach((x, j) => {
      const R = this.r - 1 + i;
      while (this.sh.data.length <= R) this.sh.data.push([]);
      const d = this.sh.data[R];
      while (d.length < this.c - 1 + j) d.push('');
      d[this.c - 1 + j] = typeof x === 'string' && x[0] === "'" ? x.slice(1) : x;     // ведущий апостроф Sheets съедает
    }));
    return this;
  }
}

class Sheet {
  constructor(name, id) { this.name = name; this.id = id; this.data = []; this.maxRows = 1000; this.maxCols = 26; }
  getName() { return this.name; }
  getSheetId() { return this.id; }
  getLastRow() { for (let i = this.data.length; i > 0; i--) if (this.data[i - 1].some(x => x !== '' && x != null)) return i; return 0; }
  getLastColumn() { return Math.max(0, ...this.data.map(r => { let n = r.length; while (n && (r[n - 1] === '' || r[n - 1] == null)) n--; return n; })); }
  deleteRow(r) { this.data.splice(r - 1, 1); }
  getRange(a, b, c = 1, d = 1) {
    if (typeof a === 'number') return new Range(this, a, b, c, d);
    const m = /^([A-Za-z]*)(\d*)(?::([A-Za-z]*)(\d*))?$/.exec(String(a));
    if (!m) throw new Error('Range not found: ' + a);
    const rows = Math.max(this.maxRows, this.data.length);
    const c1 = m[1] ? colNum(m[1]) : 1, r1 = m[2] ? +m[2] : 1;
    const range = a.includes(':');
    const c2 = range ? (m[3] ? colNum(m[3]) : this.maxCols) : c1;
    const r2 = range ? (m[4] ? +m[4] : rows) : (m[2] ? r1 : rows);
    return new Range(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
  }
}

/** → { call(action, params, token), sheet(name), props, tick(ms), run(name) } */
export function createBackend({ props = {}, sheets = {} } = {}) {
  let offset = 0;
  const now = () => Date.now() + offset;
  const store = { SPREADSHEET_ID: 'test', ...props };
  const book = [];
  let nextId = 1;
  const ss = {
    getSheetByName: n => book.find(s => s.name.toLowerCase() === String(n).toLowerCase()) || null,
    insertSheet: n => { const s = new Sheet(n, nextId++); book.push(s); return s; },
    getSheets: () => book.slice(),
    deleteSheet: s => book.splice(book.indexOf(s), 1),
  };
  for (const [n, rows] of Object.entries(sheets)) ss.insertSheet(n).data = rows.map(r => r.slice());
  const cache = new Map();
  let locked = false;
  class MockDate extends Date { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } }
  const ctx = vm.createContext({
    Date: MockDate, console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => store[k] ?? null, setProperty: (k, v) => { store[k] = v; } }) },
    SpreadsheetApp: { openById: () => ss },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
    CacheService: { getScriptCache: () => ({
      get: k => { const e = cache.get(k); if (!e || e.until <= now()) return null; return e.v; },
      put: (k, v, sec) => { cache.set(k, { v, until: now() + sec * 1000 }); },
      remove: k => { cache.delete(k); },
    }) },
    LockService: { getScriptLock: () => ({
      waitLock: () => { if (locked) throw new Error('вложенная блокировка: в Apps Script это зависание до тайм-аута'); locked = true; },
      releaseLock: () => { locked = false; },
    }) },
    Utilities: { getUuid: () => crypto.randomUUID() },
    Logger: { log() {} },
  });
  vm.runInContext(fs.readFileSync(CODE, 'utf8'), ctx, { filename: 'gas/Code.gs' });
  return {
    props: store,
    sheet: n => ss.getSheetByName(n)?.data,
    tick: ms => { offset += ms; },
    run: name => ctx[name](),
    post: body => ctx.doPost({ postData: { contents: body } }).text,
    call(action, params = {}, token) { return JSON.parse(this.post(JSON.stringify({ action, params, token }))); },
  };
}
