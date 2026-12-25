'use strict';
/* Архив для «Скачать дневник»: ZIP без сжатия, названия файлов в UTF-8. files: [[путь, текст]] → Blob. */
const zipOf = files => {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xEDB88320 : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (const x of b) c = c >>> 8 ^ table[(c ^ x) & 255]; return ~c >>> 0; }, enc = new TextEncoder(), now = new Date();
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
  /** Поля шапки: [значение, байт]. */
  const pack = f => { const b = new Uint8Array(f.reduce((s, x) => s + x[1], 0)), v = new DataView(b.buffer); let o = 0; for (const [x, n] of f) { if (n === 4) v.setUint32(o, x, true); else v.setUint16(o, x, true); o += n; } return b; };
  const out = [], dir = []; let at = 0;
  for (const [path, text] of files) {
    const name = enc.encode(path), body = enc.encode(text), same = [[20, 2], [0x800, 2], [0, 2], [time, 2], [date, 2], [crc(body), 4], [body.length, 4], [body.length, 4], [name.length, 2], [0, 2]];
    dir.push(pack([[0x02014b50, 4], [20, 2], ...same, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), name);
    const head = pack([[0x04034b50, 4], ...same]); out.push(head, name, body); at += head.length + name.length + body.length;
  }
  const size = dir.reduce((s, b) => s + b.length, 0);
  return new Blob([...out, ...dir, pack([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2]])], { type: 'application/zip' });
};
