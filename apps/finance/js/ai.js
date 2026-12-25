'use strict';
/* «Разнести»: владелец говорит, пишет, снимает чек или кладёт выписку — Claude разбирает, приложение показывает список и записывает отмеченное.
 * Ключ Claude Platform лежит только на этом устройстве, отдельно от записей: в облако, резервную копию, журнал и сообщения он не попадает. */

/** Ключ, модель и расходы — у каждого аккаунта на устройстве свои. Имя без «finance_»: такие ключи платформа отправляет в облако. */
const AiKey = (() => {
  const KEY = 'kuapp_device_ai';
  const who = () => { try { return 'id:' + (window.parent !== window && window.parent.PlatformAPI?.user.getProfile().playerId || ''); } catch { return 'id:'; } };
  const all = () => { try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.who && typeof o.who === 'object') return o; } catch {} return { v: 1, who: {} }; };
  const me = () => { const m = all().who[who()]; return m && typeof m === 'object' ? m : {}; };
  function put(patch) { const o = all(), m = { ...me(), ...patch }; for (const k in m) if (m[k] === undefined) delete m[k]; o.who[who()] = m; try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch { return false; } }
  const month = () => FinCore.today().slice(0, 7);
  return { who, put, get key() { const k = me().key; return typeof k === 'string' ? k : ''; }, get model() { return FinAi.modelOf(me().model).id; },
    get spent() { const s = me().spent; return s && s.m === month() && s.usd > 0 ? s.usd : 0; }, spend(usd) { if (usd > 0) put({ spent: { m: month(), usd: this.spent + usd } }); } };
})();

const Ai = (() => {
  const DRAFT = 'fin_ai_list', PICS = 6, MAX_PICS = 60, MB = 1048576;
  /* text и files — что ещё не отправлено; rows — разобранный список; src — источники списка: { name, kind, st, miss, skip, say, usd };
   * fails — что не разобралось и можно повторить; job — идёт разбор; last — последняя запись, её можно отменить */
  const blank = () => ({ who: AiKey.who(), text: '', wallet: '', files: [], rows: [], src: {}, fails: [], usd: 0, job: null, last: null, show: '', view: '' });
  let A = blank(), sheet = null, mic = null, seq = 0, saveT = 0; const pause = [2500, 8000];

  /* ── Черновик: переживает закрытие окна и приложения, пока открыта вкладка. Картинки и файлы в него не кладём ── */
  function keep() {
    clearTimeout(saveT); const { who, text, wallet, rows, src, usd, last } = A;
    try { if (text || rows.length || last) sessionStorage.setItem(DRAFT, JSON.stringify({ v: 1, who, text, wallet, rows, src, usd, last })); else sessionStorage.removeItem(DRAFT); } catch {}
  }
  const keepSoon = () => { clearTimeout(saveT); saveT = setTimeout(keep, 400); };
  /** Черновик чужого аккаунта не показываем. */
  function mine() {
    if (A.who !== AiKey.who()) { A.job?.ctl.abort(); A = blank(); }
    if (A.loaded) return; A.loaded = true;
    try { const o = JSON.parse(sessionStorage.getItem(DRAFT)); if (o?.v === 1 && o.who === A.who && Array.isArray(o.rows)) { Object.assign(A, { text: String(o.text || ''), wallet: o.wallet || '', rows: o.rows.map((r, n) => ({ ...r, id: 'd' + n })), src: o.src || {}, usd: o.usd || 0, last: o.last || null }); seq = Math.max(0, ...Object.keys(A.src).map(Number)); } } catch {}
  }
  addEventListener('pagehide', () => { if (A.loaded) keep(); });

  /* ── Окно ── */
  const guess = () => A.job ? 'run' : A.rows.length || A.fails.length ? 'list' : 'ask';
  function open(view) {
    if (Store.empty) return go('home');
    mine(); A.view = view || guess();
    if (sheet) return draw();
    sheet = openSheet({ title: 'Разнести', cls: 'ai', focus: 'header button', body: '', foot: ' ', onClose: () => { sheet = null; hush(); keep(); if (!A.quiet) { if (A.job) toast('Разбор продолжается', 'Открыть', () => open()); else if (A.rows.length) toast('Список не записан, но сохранён', 'Открыть', () => open('list')); } A.quiet = false; drawFab(); } });
    const el = sheet.el;
    sheet.draw = draw; sheet.back = back;
    el.addEventListener('click', e => { const b = e.target.closest('[data-ai]'); if (b && !b.disabled && b.tagName !== 'INPUT') On[b.dataset.ai]?.(b.dataset, b); });
    el.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('drop'); });
    el.addEventListener('drop', e => { el.classList.remove('drop'); if (e.dataTransfer.files.length) { e.preventDefault(); take(e.dataTransfer.files); } });
    draw();
  }
  /** «Назад» внутри окна: от источника к готовому списку. Идёт разбор — окно просто закрывается, работа продолжается. */
  function back() { if (A.view === 'ask' && A.rows.length && !A.job) { A.view = 'list'; draw(); return true; } return false; }
  document.addEventListener('paste', e => { if (!sheet || sheets.at(-1) !== sheet || A.job) return; const f = [...e.clipboardData?.files || []]; if (f.length) { e.preventDefault(); take(f); } });
  function draw() {
    if (!sheet) return; if (A.job) A.view = 'run'; else if (A.view === 'run') A.view = guess();
    const box = sheet.$('.sheet-body'), y = box.scrollTop, same = box.dataset.v === A.view; box.dataset.v = A.view;
    sheet.$('h2').textContent = { ask: 'Разнести', run: 'Claude разбирает', list: 'Проверьте и запишите' }[A.view];
    ({ ask: drawAsk, run: drawRun, list: drawList })[A.view](box, sheet.$('footer')); box.scrollTop = same ? y : 0;
  }

  /* ── Что разобрать ── */
  const KIND = { image: 'image', pdf: 'file', table: 'list', text: 'file' };
  function drawAsk(box, foot) {
    const key = AiKey.key, m = FinAi.modelOf(AiKey.model), spent = AiKey.spent;
    box.innerHTML = `${key ? '' : `<section class="card ai-need">${ic('key')}<div><b>Нужен ключ Claude</b><small>Без него разбор не работает. Ключ останется только на этом устройстве.</small></div><button type="button" class="btn main" data-act="aiSetup">Вставить ключ</button></section>`}
      ${A.rows.length ? `<button type="button" class="card row nav-row" data-ai="toList">${ic('list')}<span><b>Незаписанный список: ${A.rows.length}</b><small>Новое добавится к нему</small></span>${ic('next')}</button>` : A.last ? `<div class="card row"><span><b>Записано: ${A.last.n}</b><small>${esc(A.last.at)}</small></span><button type="button" class="btn" data-ai="undo">${ic('undo')}Отменить</button></div>` : ''}
      <label class="lbl" for="ai-text">Что записать</label>
      <textarea id="ai-text" rows="4" placeholder="Вчера такси 250, обед 380 с карты. Пришла зарплата 45 000 за ноябрь">${esc(A.text)}</textarea>
      <p class="hint" id="ai-mic-say" role="status"></p>
      <div class="ai-src"><button type="button" class="btn" data-ai="mic" id="ai-mic" aria-pressed="false">${ic('mic')}<span>Диктовать</span></button><button type="button" class="btn ai-cam" data-ai="cam">${ic('camera')}<span>Снять</span></button><button type="button" class="btn" data-ai="pics">${ic('image')}<span>Картинки</span></button><button type="button" class="btn" data-ai="file">${ic('file')}<span>Выписка</span></button></div>
      ${A.files.length ? `<div class="ai-files">${A.files.map(f => `<div class="ai-file">${f.thumb ? `<img src="${esc(f.thumb)}" alt="">` : ic(KIND[f.kind])}<span><b>${esc(f.name)}</b><small>${esc(f.about)}</small></span><button type="button" class="icon-btn" data-ai="drop" data-id="${f.id}" aria-label="Убрать: ${esc(f.name)}">${ic('close')}</button></div>`).join('')}</div>` : `<p class="hint">Выписка — файл PDF, Excel (.xlsx) или CSV.${Desk.on ? ' Файлы можно перетащить сюда, а снимок экрана — вставить через Ctrl+V.' : ''}</p>`}
      <label class="fld"><span class="lbl">Из какого кошелька</span><select id="ai-w"><option value="">Определить по источнику</option>${visible('wallets', A.wallet).map(w => `<option value="${esc(w.id)}" ${w.id === A.wallet ? 'selected' : ''}>${esc(w.n)}</option>`).join('')}</select></label>
      <p class="hint ai-info">${esc(m.n)}${spent ? `, в этом месяце ${esc(FinAi.usd(spent))}` : ''}. <button type="button" class="link" data-act="aiSetup">Настройки Claude</button></p>`;
    foot.innerHTML = `<button type="button" class="btn main" data-ai="go" id="ai-go">${ic('spark')}Разобрать</button>`;
    const t = sheet.$('#ai-text'), can = () => { sheet.$('#ai-go').disabled = !A.text.trim() && !A.files.length; };
    t.oninput = () => { A.text = t.value; if (mic) mic.base = t.value; can(); keepSoon(); }; sheet.$('#ai-w').onchange = e => { A.wallet = e.target.value; keepSoon(); }; can();
    if (mic) micMark();
  }
  const say = t => { const e = sheet?.$('#ai-mic-say'); if (e) e.textContent = t; };
  const pickFile = (accept, o = {}) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = !o.one; if (o.one) i.setAttribute('capture', 'environment'); i.hidden = true; i.className = 'ai-input'; document.querySelectorAll('.ai-input').forEach(x => x.remove()); document.body.appendChild(i); i.onchange = () => { const f = [...i.files]; i.remove(); if (f.length) take(f); }; i.click(); };

  /* ── Голос: речь в текст переводит браузер, Claude получает только текст ── */
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition, KEYS_TIP = 'Нажмите на микрофон на клавиатуре телефона — текст появится в этом поле.';
  function micMark() { const b = sheet?.$('#ai-mic'); if (b) { b.setAttribute('aria-pressed', !!mic); b.lastElementChild.textContent = mic ? 'Остановить' : 'Диктовать'; } }
  function hush(tip) { const m = mic; mic = null; if (m) try { m.rec.onend = null; m.rec.stop(); } catch {} micMark(); say(tip || ''); }
  function listen() {
    if (mic) return hush('Проверьте текст и нажмите «Разобрать».');
    const focus = tip => { say(tip); sheet?.$('#ai-text')?.focus(); };
    if (!Speech) return focus('Этот браузер не распознаёт речь. ' + KEYS_TIP);
    const m = mic = { base: A.text, rec: null, quiet: 0 };
    const start = () => {
      const rec = m.rec = new Speech(); rec.lang = 'ru-RU'; rec.interimResults = true; rec.continuous = false; let got = '';
      rec.onresult = e => { if (mic !== m) return; got = [...e.results].map(r => r[0].transcript).join(' ').trim(); m.quiet = 0; const t = sheet?.$('#ai-text'); A.text = [m.base.trimEnd(), got].filter(Boolean).join(m.base.trim() ? ', ' : ''); if (t) { t.value = A.text; t.scrollTop = t.scrollHeight; sheet.$('#ai-go').disabled = !A.text.trim() && !A.files.length; } keepSoon(); };
      rec.onerror = e => { if (mic !== m || ['no-speech', 'aborted'].includes(e.error)) return; mic = null; micMark(); focus((['not-allowed', 'service-not-allowed'].includes(e.error) ? 'Нет доступа к микрофону. Разрешите его в настройках браузера или п' : e.error === 'network' ? 'Распознавание речи работает только с интернетом. П' : 'Не получилось распознать речь. П') + 'ишите текстом. ' + KEYS_TIP); };
      rec.onend = () => { if (mic !== m) return; m.base = A.text; if (!got && ++m.quiet > 2) return hush('Тишина — запись остановлена.'); try { start(); } catch { hush(); } };      // пауза в речи завершает фразу — слушаем следующую
      rec.start();
    };
    try { start(); micMark(); say('Говорите. Когда закончите, нажмите «Остановить».'); } catch { hush(); focus('Не получилось включить микрофон. ' + KEYS_TIP); }
  }

  /* ── Файлы ── */
  const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(new Error('Файл не читается')); r.readAsDataURL(blob); });
  async function decodeImage(file) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {}
    const url = URL.createObjectURL(file); try { const i = new Image(); i.src = url; await i.decode(); return i; } catch { return null; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
  /** Картинка → JPEG до 2000 точек по длинной стороне. Длинный снимок списка режем на куски с нахлёстом: целиком он стал бы нечитаемым. */
  async function shrink(file) {
    const img = await decodeImage(file);
    if (!img) throw new Error(/hei[cf]/i.test(file.type + file.name) ? 'Этот браузер не открывает снимки HEIC. Сделайте скриншот фотографии или сохраните её как JPEG' : 'Картинка не открывается: файл повреждён или незнакомого вида');
    const W = img.width, H = img.height, step = Math.round(W * 1.9), tall = H > W * 2.6, over = Math.round(W * .15), out = [];
    for (let y = 0; ; y += step - over) {
      const h = tall ? Math.min(step, H - y) : H, k = Math.min(1, 2000 / Math.max(W, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(h * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, y, W, h, 0, 0, c.width, c.height);
      out.push(c.toDataURL('image/jpeg', .88)); if (!tall || y + h >= H) break;
    }
    img.close?.(); return out;
  }
  async function readFile(f) {
    const name = f.name || 'Снимок', id = 'f' + ++seq, ext = (/\.(\w+)$/.exec(name)?.[1] || '').toLowerCase(), size = f.size > MB ? (f.size / MB).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(f.size / 1024)) + ' КБ';
    if (!f.size) throw new Error('Файл пустой');
    if (/^image\//.test(f.type) || /^(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(ext)) {
      if (f.size > 40 * MB) throw new Error('Картинка слишком большая');
      const pics = await shrink(f); if (A.files.reduce((n, x) => n + (x.pics?.length || 0), 0) + pics.length > MAX_PICS) throw new Error(`Слишком много картинок за один раз: можно до ${MAX_PICS}`);
      return { id, kind: 'image', name, pics, thumb: pics[0], about: pics.length > 1 ? `Длинный снимок, частей: ${pics.length}` : size };
    }
    if (f.type === 'application/pdf' || ext === 'pdf') {
      if (f.size > 25 * MB) throw new Error('PDF больше 25 МБ. Разделите его на части');
      const v = new Uint8Array(await f.arrayBuffer()); if (!String.fromCharCode(...v.subarray(0, 1024)).includes('%PDF')) throw new Error('Это не PDF или файл повреждён');
      return { id, kind: 'pdf', name, data: await b64(f), about: 'PDF, ' + size };
    }
    if (f.size > 15 * MB) throw new Error('Файл больше 15 МБ. Разделите его на части');
    if (['xlsx', 'xlsm', 'xls', 'csv', 'tsv'].includes(ext) || /csv|spreadsheet/.test(f.type)) {
      const book = await FinXlsx.readBook([{ name, buf: FinAi.utf8(await f.arrayBuffer()) }]), sheets = book.sheets.filter(s => s.rows.length); if (!sheets.length) throw new Error('В таблице нет строк');
      const n = sheets.reduce((s, x) => s + x.rows.length, 0); return { id, kind: 'table', name, sheets, n, about: `Таблица, ${n} ${plural(n, 'строка', 'строки', 'строк')}` };
    }
    if (ext === 'txt' || f.type === 'text/plain') { const b = FinAi.utf8(await f.arrayBuffer()); let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('windows-1251').decode(b); } if (!t.trim()) throw new Error('Файл пустой'); return { id, kind: 'text', name, text: t, about: 'Текст, ' + size }; }
    throw new Error('Такой файл прочитать нельзя. Подойдут картинки, PDF, .xlsx, .csv и .txt');
  }
  async function take(list) {
    if (A.job) return; const bad = [], to = A; busy(true); await new Promise(r => setTimeout(r, 30));
    try { for (const f of list) try { to.files.push(await readFile(f)); } catch (e) { bad.push(`«${f.name || 'Снимок'}»: ${e.message}`); } } finally { busy(false); }
    if (sheet) { A.view = 'ask'; draw(); } if (bad.length) KuArcade.alert(bad.join('. ') + '.', { title: list.length > bad.length ? 'Часть файлов не добавлена' : 'Файл не добавлен' });
  }

  /* ── Разбор ── */
  /** Источники → задания по порядку: { s, part, content, sent — номера строк таблицы, name }. */
  function tasks() {
    const out = [], src = {}, text = t => ({ type: 'text', text: FinAi.wrap(t) }), pic = p => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.slice(p.indexOf(',') + 1) } });
    const add = (name, kind, parts) => { const s = ++seq; src[s] = { name, kind }; parts.forEach((p, n) => out.push({ s, part: n, name: parts.length > 1 ? `${name}, часть ${n + 1} из ${parts.length}` : name, chars: 0, pics: 0, rows: 5, ...p })); };
    if (A.text.trim()) add('Текст', 'text', FinAi.splitText(A.text).map(t => ({ content: [text(t)], chars: t.length })));
    const pics = A.files.filter(f => f.kind === 'image'), all = pics.flatMap(f => f.pics), cut = []; for (let i = 0; i < all.length; i += PICS) cut.push(all.slice(i, i + PICS));
    if (all.length) add(pics.length > 1 ? `Картинки (${pics.length})` : pics[0].name, 'image', cut.map(p => ({ content: p.map(pic), pics: p.length, rows: p.length * 8 })));
    for (const f of A.files) {
      if (f.kind === 'pdf') add(f.name, 'pdf', [{ content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data } }], chars: 20000, rows: 40 }]);
      if (f.kind === 'text') add(f.name, 'text', FinAi.splitText(f.text).map(t => ({ content: [text(t)], chars: t.length, rows: 40 })));
      if (f.kind === 'table') for (const sh of f.sheets) add(f.sheets.length > 1 ? `${f.name}, лист «${sh.name}»` : f.name, 'table', FinAi.tableParts(sh).map(p => ({ content: [text(p.text)], sent: p.rows, chars: p.text.length, rows: p.rows.length })));
    }
    return { list: out, src };
  }
  const oops = (e, o) => Object.assign(new Error(e.title), e, o);
  /** Один запрос. Ключ уходит только в заголовке и только на api.anthropic.com. */
  async function once(body, key, ctl, onText) {
    let late = 0, idle = false; const link = new AbortController(), stop = () => link.abort(), tickle = () => { clearTimeout(late); late = setTimeout(() => { idle = true; stop(); }, 150000); };
    ctl.signal.addEventListener('abort', stop); tickle();
    try {
      if (ctl.signal.aborted) throw 0;
      const res = await fetch(FinAi.URL_API, { method: 'POST', headers: FinAi.headers(key, body), body: JSON.stringify(body), signal: link.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (!res.ok) { let e = {}; try { e = (await res.json()).error || {}; } catch {} throw oops(FinAi.explain(res.status, e), { wait: Math.min(30, +res.headers.get('retry-after') || 0) * 1000 }); }
      const st = FinAi.stream(onText), rd = res.body.getReader(), dec = new TextDecoder();
      for (;;) { const { done, value } = await rd.read(); tickle(); if (done) break; st.feed(dec.decode(value, { stream: true })); }
      const r = st.done(); r.usd = FinAi.cost(r.usage, r.model || body.model);
      if (r.error) throw oops(FinAi.explain(-1, r.error), { usd: r.usd }); if (!r.end) throw oops(FinAi.explain(0), { usd: r.usd });
      return r;
    } catch (e) {
      if (ctl.signal.aborted) throw oops({ title: 'Остановлено', stop: true }); if (e?.title) throw e;
      throw oops(idle ? { title: 'Claude долго не отвечает', text: 'Соединение прервано. Повторите ещё раз.', retry: true } : FinAi.explain(0));
    } finally { clearTimeout(late); ctl.signal.removeEventListener('abort', stop); }
  }
  const spend = (job, usd) => { if (usd > 0) { AiKey.spend(usd); job.usd += usd; } };
  /** Запрос с повтором временных сбоев; возвращает проверенный ответ. */
  async function ask(body, job) {
    for (let n = 0; ; n++) {
      try {
        const r = await once(body, job.key, job.ctl, t => { const c = t.split('"source_text"').length - 1; if (c !== job.now) { job.now = c; drawJob(); } }); spend(job, r.usd);
        const reply = r.stop === 'end_turn' && FinAi.parseReply(r); if (reply) return reply;
        throw oops(FinAi.STOPS[r.stop] || FinAi.STOPS.schema_enforcement_failed);
      } catch (e) {
        if (!e.title) throw e; spend(job, e.usd); job.now = 0; if (!e.retry || n >= pause.length) throw e;
        job.note = e.title + '. Пробуем ещё раз…'; drawJob(); await new Promise(r => { const t = setTimeout(r, Math.max(e.wait || 0, pause[n])); job.ctl.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); }); job.note = '';
      }
    }
  }
  async function runTask(t, job, to) {
    const got = [], src = to.src[t.s]; let reply;
    for (let n = 0; n < 40; n++) {
      reply = await ask(FinAi.request(job.model, job.dir.text, t.content, got.filter(r => r.t !== 'k')), job);
      const rows = FinAi.rowsOf(reply, { D: Store.data, ids: job.dir.ids, s: t.s, part: t.part, wallet: job.wallet || defWalletId(), sure: !!job.wallet });
      got.push(...rows); to.rows.push(...rows); job.fresh.push(...rows); job.found += rows.length; job.now = 0;
      src.st = FinAi.mergeStatement(src.st, reply.statement); src.skip = [...src.skip || [], ...reply.skipped.map(x => FinAi.scrub([x.text, x.reason].filter(Boolean).join(' — ')))].slice(0, 200);
      if (reply.comment) src.say = [...src.say || [], FinAi.scrub(reply.comment)].slice(0, 10);
      if (t.sent) (t.seen ||= []).push(...reply.operations, ...reply.skipped);
      if (reply.complete !== false) { if (t.sent) src.miss = [...src.miss || [], ...FinAi.missed(t.sent, { operations: t.seen, skipped: [] })]; keep(); return; }
      if (!reply.operations.length) break; keep();
    }
    src.cut = true;                                                    // Claude сам сказал, что разобрал не всё
  }
  const defWalletId = () => (Store.data.ref.wallets.find(w => w.def && !w.off) || Store.data.ref.wallets.find(w => !w.off))?.id || '';
  async function run(list) {
    const to = A, key = AiKey.key, model = AiKey.model; if (!key) return Acts.aiSetup();
    if (!navigator.onLine) return KuArcade.alert('Для разбора нужен интернет. Текст и файлы останутся здесь.', { title: 'Нет сети' });
    hush(); const sum = k => list.reduce((s, t) => s + t[k], 0);
    if (list.length > 6 && !await KuArcade.confirm(`Частей: ${list.length}, строк примерно ${sum('rows')}. Разбор займёт несколько минут и обойдётся примерно в ${FinAi.guess(model, sum('chars'), sum('pics'), sum('rows'), list.length).toFixed(2).replace('.', ',')} $.`, { title: 'Большая выписка', ok: 'Разобрать' })) return;
    if (A !== to || to.job) return;
    const job = to.job = { ctl: new AbortController(), key, model, wallet: to.wallet, dir: FinAi.book(Store.data, { wallet: to.wallet }), n: 0, all: list.length, found: 0, now: 0, note: '', usd: 0, name: '', fresh: [] };
    to.fails = []; draw(); let left = [], why = null;
    for (const [n, t] of list.entries()) {
      job.n = n; job.name = t.name; job.now = 0; drawJob();
      try { await runTask(t, job, to); } catch (e) {
        if (!e.title) e = oops({ title: 'Не получилось', text: 'Приложение не смогло обработать ответ.' });
        // повтор начнёт эту часть заново, поэтому полученную половину не оставляем
        const half = new Set(job.fresh.filter(r => r.s === t.s && r.part === t.part).map(r => r.id)); to.rows = to.rows.filter(r => !half.has(r.id)); job.fresh = job.fresh.filter(r => !half.has(r.id)); t.seen = undefined;
        why = e; const one = e.title === FinAi.STOPS.refusal.title || e.title === FinAi.STOPS.max_tokens.title; left = one ? [...left, t] : [...left, ...list.slice(n)]; if (!one) break;       // отказ касается одной части, ключ и связь — всех
      }
    }
    FinAi.tick(to.rows, Store.data, kinds(to), undefined, job.fresh); to.usd += job.usd; to.job = null;
    if (left.length) to.fails = [{ title: why.title, text: why.text || '', more: why.more || '', key: why.key, stop: why.stop, list: left }];
    else if (list.fresh) { to.text = ''; to.files = []; }
    if (A !== to) return; keep();
    const empty = !job.fresh.length && !left.length; to.view = to.rows.length || left.length ? 'list' : 'ask';
    if (sheet) { draw(); if (empty) KuArcade.alert(Object.values(to.src).at(-1)?.say?.at(-1) || 'В этом источнике не нашлось ни операций, ни пробега.', { title: 'Записывать нечего' }); }
    else toast(left.length ? 'Разбор прервался: ' + why.title.toLowerCase() : empty ? 'Операций не нашлось' : `Разобрано строк: ${job.fresh.length}`, 'Открыть', () => open());
  }
  const kinds = a => Object.fromEntries(Object.entries(a.src).map(([s, x]) => [s, x.kind]));
  function drawRun(box, foot) {
    box.innerHTML = '<div class="ai-run" role="status"><span class="ai-spin" aria-hidden="true"></span><b id="ai-step"></b><p id="ai-found"></p><i class="bar net" id="ai-bar" aria-hidden="true"><i></i></i><p class="hint" id="ai-note"></p></div>';
    foot.innerHTML = '<button type="button" class="btn" data-ai="stop">Остановить</button><button type="button" class="btn" data-ai="hide">Свернуть</button>'; drawJob();
  }
  function drawJob() {
    const j = A.job; if (!j || !sheet?.$('#ai-step')) return; const n = j.found + j.now;
    sheet.$('#ai-step').textContent = j.name; sheet.$('#ai-found').textContent = n ? `Найдено строк: ${n}` : 'Читает источник…'; sheet.$('#ai-bar').hidden = j.all < 2; sheet.$('#ai-bar i').style.width = (j.n / j.all * 100).toFixed(1) + '%';
    sheet.$('#ai-note').textContent = j.note || 'Окно можно свернуть, но из «Моего учёта» не выходите: разбор остановится.';
  }

  /* ── Список ── */
  const TYPES = { ...FinCore.TYPES, k: 'Пробег' }, pick = (l, id, fresh) => id ? nameOf(l, id) : fresh || '';
  const what = r => r.t === 'k' ? 'Пробег' : r.t === 'm' ? 'Перевод' : r.t === 'e' ? pick('items', r.i, r.ni) || pick('kinds', r.k, r.nk) || 'Без статьи' : pick('srcs', r.i, r.ni) || FinCore.TYPES[r.t];
  const where = r => r.t === 'k' ? Store.data.auto.cars.find(c => c.id === r.c)?.n || '' : r.t === 'm' ? `${pick('wallets', r.w, r.nw) || '?'} → ${pick('wallets', r.w2, r.nw2) || '?'}` : 'ei'.includes(r.t) ? pick('wallets', r.w, r.nw) || 'Кошелёк не выбран' : '';
  const news = r => [r.nw, r.nw2, r.nk, r.ni, r.np].filter(Boolean);
  const total = r => r.t === 'k' ? `<span class="sum">${r.km ? kmText(r.km) : '—'}</span>` : r.a ? amount(r) : '<span class="sum bad">нет суммы</span>';
  function drawList(box, foot) {
    const D = Store.data, dup = FinAi.dups(A.rows, D, kinds(A)), info = new Map(A.rows.map(r => [r.id, FinAi.check(r, D)]));
    for (const r of A.rows) if (info.get(r.id).bad.length) r.on = false;
    const look = A.rows.filter(r => info.get(r.id).bad.length || info.get(r.id).warn.length), same = A.rows.filter(r => dup.has(r.id)); if (A.show === 'look' && !look.length || A.show === 'dup' && !same.length) A.show = '';
    const list = A.show === 'look' ? look : A.show === 'dup' ? same : A.rows, ss = [...new Set(A.rows.map(r => r.s))], many = ss.length > 1, used = new Set(ss.map(String));
    const line = r => { const { bad, warn } = info.get(r.id), d = dup.get(r.id), fresh = news(r), twin = d?.row && A.rows.find(x => x.id === d.row), label = `${what(r)}, ${r.d ? dateRu(r.d) : 'без даты'}`;
      return `<div class="ai-row ${r.on ? '' : 'off'}" data-id="${r.id}"><label class="ai-tick"><input type="checkbox" data-id="${r.id}" ${r.on ? 'checked' : ''} ${bad.length ? 'disabled' : ''} aria-label="Записать: ${esc(label)}"></label>
        <button type="button" class="ai-main" data-ai="edit" data-id="${r.id}" aria-label="Изменить: ${esc(label)}"><span class="ai-d">${r.d ? dateRu(r.d) : 'Без даты'}</span><span class="ai-t"><b>${esc(what(r))}</b><small>${esc([r.t !== 'm' && r.t !== 'k' && r.t !== 'e' && TYPES[r.t], r.t === 'e' && (r.i || r.ni) && pick('kinds', r.k, r.nk), pick('parties', r.p, r.np)].filter(Boolean).join(', '))}</small></span><span class="ai-w">${esc(where(r))}</span><span class="ai-n">${esc(r.n || r.src)}</span>${total(r)}${ic('edit')}</button>
        ${bad.length || warn.length || d || fresh.length ? `<p class="ai-say">${d ? `<span class="tag ai-dup">Похоже, уже ${twin ? 'есть в этом списке' : 'записано'}</span> ` : ''}${bad.map(t => `<span class="tag ai-bad">${esc(t)}</span> `).join('')}${warn.length ? `<span class="tag ai-warn">Проверьте</span> ${esc(warn.join('. '))} ` : ''}${fresh.length ? `<span class="tag d">Новое в справочнике</span> ${esc(fresh.join(', '))}` : ''}</p>` : ''}</div>`; };
    const extra = s => { const x = A.src[s]; if (!x) return ''; const cmp = FinAi.compare(x.st, A.rows.filter(r => String(r.s) === String(s) && !dup.get(r.id)?.row)), miss = x.miss || [], notes = (t, l) => l?.length ? `<details><summary>${t}: ${l.length}</summary><ul>${l.slice(0, 60).map(v => `<li>${esc(v)}</li>`).join('')}</ul></details>` : '';
      return `${cmp.map(c => `<p class="ai-cmp ${c.ok ? 'good' : 'bad'}">${ic(c.ok ? 'check' : 'bell')}<span>${esc(c.text)}</span></p>`).join('')}${x.cut ? `<p class="ai-cmp bad">${ic('bell')}<span>Разобрано не всё: в документе остались операции</span></p>` : ''}${miss.length ? `<p class="ai-cmp bad">${ic('bell')}<span>Claude ничего не сказал про строки таблицы: ${miss.slice(0, 30).join(', ')}${miss.length > 30 ? ` и ещё ${miss.length - 30}` : ''}. Проверьте их сами</span></p>` : ''}${(x.say || []).map(t => `<p class="hint">${esc(t)}</p>`).join('')}${notes('Не операции, пропущено', x.skip)}`; };
    const about = Object.keys(A.src).filter(s => used.has(s) || A.src[s].miss?.length || A.src[s].cut).map(s => { const h = extra(s); return h || many ? `<section class="card ai-about">${many ? `<b>${esc(A.src[s].name)}</b>` : ''}${h}</section>` : ''; }).join('');
    box.innerHTML = `${A.fails.map(f => `<section class="card warn"><h3>${esc(f.title)}</h3>${f.text ? `<p>${esc(f.text)}</p>` : ''}${f.more ? `<p class="hint">Ответ сервера: ${esc(f.more)}</p>` : ''}<p class="hint">Не разобрано: ${esc(f.list.slice(0, 3).map(t => t.name).join('; '))}${f.list.length > 3 ? ` и ещё ${f.list.length - 3}` : ''}</p><div class="btns"><button type="button" class="btn main" data-ai="again">${ic('repeat')}Повторить</button>${f.key ? '<button type="button" class="btn" data-act="aiSetup">Настройки Claude</button>' : ''}<button type="button" class="btn" data-ai="forget">Не разбирать</button></div></section>`).join('')}
      ${A.rows.length ? `<div class="ai-head"><p id="ai-sum" role="status"></p>${A.usd ? `<p class="hint">Разбор: ${esc(FinAi.usd(A.usd))}, за месяц ${esc(FinAi.usd(AiKey.spent))}</p>` : ''}</div>${about}
      <div class="ai-tools">${look.length || same.length ? seg('aiShow', [['', `Все ${A.rows.length}`], ...(look.length ? [['look', `Проверьте ${look.length}`]] : []), ...(same.length ? [['dup', `Повторы ${same.length}`]] : [])], A.show, 'Какие строки показать') : ''}
        <select id="ai-all-w" aria-label="Кошелёк у всех строк, кроме переводов"><option value="">Кошелёк у всех: как в списке</option>${visible('wallets').map(w => `<option value="${esc(w.id)}">У всех: ${esc(w.n)}</option>`).join('')}</select></div>
      <div class="ai-list isle">${list.map(line).join('')}</div>
      <div class="btns"><button type="button" class="link" data-ai="all">Отметить все</button><button type="button" class="link" data-ai="none">Снять все</button><button type="button" class="link bad" data-ai="clear">Удалить список</button></div>` : ''}`;
    foot.innerHTML = `<button type="button" class="btn" data-ai="more">${ic('plus')}Ещё</button>${A.rows.length ? '<button type="button" class="btn main" data-ai="save" id="ai-ok"></button>' : ''}`; sums();
    box.onchange = e => { const el = e.target; if (el.id === 'ai-all-w') { if (!el.value) return; for (const r of A.rows) if ('ei'.includes(r.t)) { r.w = el.value; r.nw = ''; if (r.ask) r.ask = r.ask.replace(/\.? ?Кошелёк не назван, поставлен основной/, ''); } keep(); return draw(); }
      const r = el.type === 'checkbox' && A.rows.find(r => r.id === el.dataset.id); if (r) { r.on = el.checked; el.closest('.ai-row').classList.toggle('off', !r.on); sums(); keepSoon(); } };
  }
  function sums() {
    const s = FinAi.totals(A.rows), b = sheet?.$('#ai-ok'); if (!b) return;
    sheet.$('#ai-sum').innerHTML = `<span>Отмечено <b>${s.n} из ${s.all}</b></span>${s.inc ? `<span>Доходы <b class="good">+${fmtShort(s.inc)}</b></span>` : ''}${s.exp ? `<span>Расходы <b>−${fmtShort(s.exp)}</b></span>` : ''}${s.mov ? `<span>Переводы <b>${fmtShort(s.mov)}</b></span>` : ''}`;
    b.textContent = `Записать всё (${s.n})`; b.disabled = !s.n;
  }

  /* ── Правка строки ── */
  function edit(id) {
    const r = A.rows.find(x => x.id === id); if (!r) return; const v = { ...r, sum: r.a ? fmtShort(r.a).replace(/\u00a0/g, '') : '' };
    const s = openSheet({ title: 'Правка строки', cls: 'small ai-edit', focus: 'header button', body: '<form class="form"></form>', foot: '<button type="button" class="btn" id="ae-off">Не записывать</button><button type="button" class="btn main" id="ae-ok">Готово</button>' });
    const f = s.$('form'), q = i => s.$(i)?.value ?? '';
    /** Выбор из справочника с возможностью вписать новое название. */
    const ref = (name, key, opts, none) => { const nk = 'n' + key; return `<label>${name}<select id="ae-${key}" data-new="ae-n${key}"><option value="">${none}</option><option value="+" ${v[nk] ? 'selected' : ''}>Новое название…</option>${opts}</select><input id="ae-n${key}" maxlength="80" autocomplete="off" placeholder="Новое название" aria-label="${name}: новое название" value="${esc(v[nk])}" ${v[nk] ? '' : 'hidden'}></label>`; };
    const opt = (l, sel) => visible(l, sel).map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(x.n)}</option>`).join('');
    const items = () => { const all = visible('items', v.i), ks = visible('kinds', v.k), g = (n, l) => l.length ? `<optgroup label="${esc(n)}">${l.map(x => `<option value="${esc(x.id)}" ${x.id === v.i ? 'selected' : ''}>${esc(x.n)}</option>`).join('')}</optgroup>` : ''; return ks.map(k => g(k.n, all.filter(x => x.k === k.id))).join('') + g('Без вида', all.filter(x => !ks.some(k => k.id === x.k))); };
    const read = () => { v.d = q('#ae-d'); v.n = q('#ae-n').trim(); if (v.t === 'k') { v.km = +q('#ae-km').replace(/\s/g, ''); v.c = q('#ae-c'); return; } v.sum = q('#ae-a'); for (const k of ['w', 'w2', 'k', 'i', 'p']) if (s.$('#ae-' + k)) { const x = q('#ae-' + k); v[k] = x === '+' ? '' : x; v['n' + k] = x === '+' ? q('#ae-n' + k).trim() : ''; } if (s.$('#ae-m')) v.m = q('#ae-m'); };
    const form = () => {
      const day = `<label>Дата<input type="date" id="ae-d" value="${v.d}"></label>`, months = []; for (let i = 1; i > -24; i--) months.push(FinCore.addMonths(FinCore.today().slice(0, 7), i)); if (v.m && !months.includes(v.m)) months.push(v.m);
      f.innerHTML = `${v.src ? `<p class="hint">В источнике: ${esc(v.src)}</p>` : ''}${v.t === 'k' ? `<div class="pair"><label>Пробег, км<input id="ae-km" inputmode="numeric" autocomplete="off" value="${v.km || ''}"></label>${day}</div><label>Машина<select id="ae-c"><option value="">Не выбрана</option>${carOpts(v.c)}</select></label>`
        : `<label>Вид<select id="ae-t">${Object.entries(FinCore.TYPES).map(([k, n]) => `<option value="${k}" ${k === v.t ? 'selected' : ''}>${k === 'i' ? 'Доход (выплата)' : n}</option>`).join('')}</select></label>
        <div class="pair"><label>Сумма, ${esc(cur())}<input id="ae-a" inputmode="decimal" autocomplete="off" value="${esc(v.sum)}"></label>${day}</div>
        ${v.t === 'm' ? ref('Откуда', 'w', opt('wallets', v.w), 'Не выбран') + ref('Куда', 'w2', opt('wallets', v.w2), 'Не выбран') : 'ei'.includes(v.t) ? ref('Кошелёк', 'w', opt('wallets', v.w), 'Не выбран') : ''}
        ${v.t === 'm' ? '' : v.t === 'e' ? ref('Статья', 'i', items(), 'Без статьи') + (v.i ? '' : ref('Вид расхода', 'k', opt('kinds', v.k), 'Без вида')) : ref('Статья', 'i', opt('srcs', v.i), 'Без статьи')}
        ${v.t === 'm' ? '' : ref('Контрагент', 'p', opt('parties', v.p), 'Не указан')}
        ${'iah'.includes(v.t) ? `<label>За какой месяц<select id="ae-m">${months.map(m => `<option value="${m}" ${m === v.m ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></label>` : ''}`}
        <label>Примечание<input id="ae-n" maxlength="500" autocomplete="off" value="${esc(v.n)}"></label><button hidden></button>`;
    };
    form();
    f.onchange = e => { const el = e.target;
      if (el.id === 'ae-t') { read(); const was = v.t; v.t = el.value; if ((was === 'e') !== (v.t === 'e') || v.t === 'm') v.i = v.ni = v.k = v.nk = ''; if ('iah'.includes(v.t)) v.m = v.m || (v.d || FinCore.today()).slice(0, 7); form(); s.$('#ae-t').focus(); }
      else if (el.id === 'ae-i') { read(); if (v.i && v.t === 'e') { v.k = refs().items.get(v.i)?.k || ''; v.nk = ''; } form(); s.$(v.ni || el.value !== '+' ? '#ae-i' : '#ae-ni')?.focus(); if (el.value === '+') { s.$('#ae-i').value = '+'; s.$('#ae-ni').hidden = false; s.$('#ae-ni').focus(); } }
      else if (el.dataset.new) { const i = s.$('#' + el.dataset.new); i.hidden = el.value !== '+'; if (!i.hidden) i.focus(); } };
    const ok = () => {
      read(); const y = { ...v, ask: '', cur: '', raw: '' }; delete y.sum;
      if (y.t !== 'k') { y.a = FinAi.money(v.sum); if (y.t !== 'm') y.w2 = y.nw2 = ''; if ('ah'.includes(y.t)) y.w = y.nw = ''; if (y.t === 'm') y.p = y.np = ''; if (y.t === 'e' || y.t === 'm') y.m = ''; if (y.i && y.t === 'e') { y.k = refs().items.get(y.i)?.k || ''; y.nk = ''; } }
      const bad = FinAi.check(y, Store.data).bad[0]; if (bad) return toast(bad);
      Object.assign(r, y, { on: true }); keep(); s.close(); draw();
    };
    s.$('#ae-ok').onclick = ok; f.onsubmit = e => { e.preventDefault(); ok(); }; s.$('#ae-off').onclick = () => { r.on = false; keep(); s.close(); draw(); };
  }

  /* ── Запись и отмена ── */
  function undo(last) { if (!last || !Store.change(D => FinAi.revert(D, last.done))) return; if (A.last === last || A.last?.at === last.at && A.last?.n === last.n) A.last = null; if (last.rows) { A.rows = [...last.rows, ...A.rows.filter(r => !last.rows.some(x => x.id === r.id))]; Object.assign(A.src, last.src); A.usd = Math.max(A.usd, last.usd || 0); } keep(); refresh(); toast(last.rows ? 'Отменено. Список цел' : 'Отменено', last.rows && 'Открыть', () => open('list')); }
  function save() {
    const rows = A.rows.filter(r => r.on), before = { rows: A.rows.map(r => ({ ...r })), src: A.src, usd: A.usd }; let done; if (!rows.length) return;
    if (!Store.change(D => { done = FinAi.apply(D, rows); })) return;
    const dup = FinAi.dups(A.rows, Store.data, kinds(A)), left = A.rows.filter(r => !r.on && !dup.has(r.id)), last = { n: rows.length, at: FinCore.stampRu(FinCore.nowStamp()), done };
    A.rows = left; A.last = last; if (!left.length) { A.src = {}; A.usd = 0; } A.show = ''; A.quiet = true; keep(); sheet?.close(); refresh();
    toast(`Записано: ${rows.length}${left.length ? `. Без галочки осталось: ${left.length}` : ''}`, 'Отменить', () => undo({ ...last, ...before }));
  }

  const On = {
    mic: listen, cam: () => pickFile('image/*', { one: true }), pics: () => pickFile('image/*'), file: () => pickFile('.pdf,.xlsx,.xlsm,.csv,.tsv,.txt,application/pdf,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    drop: d => { A.files = A.files.filter(f => f.id !== d.id); draw(); },
    go: () => { const t = tasks(); if (!t.list.length) return; Object.assign(A.src, t.src); t.list.fresh = true; run(t.list); }, again: () => { const l = A.fails.flatMap(f => f.list); l.fresh = true; run(l); }, forget: () => { A.fails = []; A.view = guess(); draw(); },
    stop: () => A.job?.ctl.abort(), hide: () => sheet.close(), toList: () => { A.view = 'list'; draw(); }, more: () => { hush(); A.view = 'ask'; draw(); },
    edit: d => edit(d.id), save, undo: async () => { const l = A.last; if (l && await KuArcade.confirm(`Из учёта уберутся записи, добавленные разом: ${l.n}.`, { title: 'Отменить запись?', ok: 'Убрать', danger: true })) { undo(l); draw(); } },
    all: () => { for (const r of A.rows) r.on = !FinAi.check(r, Store.data).bad.length; keep(); draw(); }, none: () => { for (const r of A.rows) r.on = false; keep(); draw(); },
    clear: async () => { if (await KuArcade.confirm('Разобранные строки пропадут, в учёт ничего не запишется.', { title: 'Удалить список?', ok: 'Удалить', danger: true })) { Object.assign(A, { rows: [], src: {}, fails: [], usd: 0, view: 'ask' }); keep(); draw(); } }
  };
  Acts.aiOpen = () => open(); Acts.aiShow = d => { A.show = d.v; draw(); };

  /* ── Настройки Claude ── */
  Acts.aiSetup = () => {
    const ctl = new AbortController();
    const s = openSheet({ title: 'Claude', cls: 'small ai-setup', focus: 'header button', body: '<div id="as"></div>', foot: '<button type="button" class="btn main" id="as-ok"></button>', onClose: () => { ctl.abort(); if (page === 'data') refresh(); } });
    const form = () => {
      const key = AiKey.key, spent = AiKey.spent;
      s.$('#as').innerHTML = `${key ? `<div class="row"><span><b>Ключ сохранён</b><small id="as-mask">${esc(FinAi.mask(key))}</small></span><button type="button" class="btn danger" id="as-del">${ic('trash')}Удалить ключ</button></div>` : ''}
        <form class="form" autocomplete="off"><label>${key ? 'Заменить ключ' : 'Ключ Claude Platform'}<input id="as-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="400" placeholder="sk-ant-…"></label><button hidden></button></form><p class="hint" id="as-say" role="status"></p>
        <h4>Модель</h4><div role="radiogroup" aria-label="Модель">${FinAi.MODELS.map(m => `<label class="check"><input type="radio" name="as-m" value="${m.id}" ${m.id === AiKey.model ? 'checked' : ''}><span><b>${m.n}</b><small>${m.about}</small></span></label>`).join('')}</div>
        <p class="hint">Потрачено в этом месяце на этом устройстве: ${spent ? esc(FinAi.usd(spent)) : '0 $'}. Это прикидка, точные суммы — в Claude Console.</p>
        <details ${key ? '' : 'open'}><summary>Где взять ключ</summary><ol class="ai-steps"><li>Откройте в браузере platform.claude.com (Claude Console) и войдите. <button type="button" class="link" id="as-copy">Скопировать адрес</button></li><li>В разделе Billing пополните счёт. Это отдельно от подписки Claude: подписка разбор не оплачивает.</li><li>Создайте отдельное рабочее пространство (Workspace) с месячным лимитом расходов и ключ в нём. Если ключ попадёт в чужие руки, больше лимита не потратят.</li></ol></details>
        <details ${key ? '' : 'open'}><summary>Что куда уходит</summary><ul><li>Ключ хранится только на этом устройстве, в вашем аккаунте. В облако и резервную копию он не попадает. На чужом или общем устройстве его лучше не вводить.</li><li>Тексты, фото и выписки отправляются на серверы Anthropic. Вместе с ними — названия кошельков, статей, контрагентов и машин и примеры ваших прошлых примечаний, без сумм.</li><li>При диктовке речь распознаёт браузер: обычно на серверах его разработчика.</li></ul></details>`;
      s.$('#as-ok').textContent = 'Проверить и сохранить'; const inp = s.$('#as-key'), can = () => { s.$('#as-ok').disabled = !inp.value.trim() && !AiKey.key; s.$('#as-ok').textContent = inp.value.trim() || !AiKey.key ? 'Проверить и сохранить' : 'Проверить ключ'; }; inp.oninput = can; can();
      s.$('form').onsubmit = e => { e.preventDefault(); test(); };
      s.$('#as').onchange = e => { if (e.target.name === 'as-m') { AiKey.put({ model: e.target.value }); draw(); } };
      s.$('#as-copy').onclick = () => navigator.clipboard?.writeText('https://platform.claude.com').then(() => toast('Адрес скопирован'), () => toast('Наберите platform.claude.com в браузере'));
      if (key) s.$('#as-del').onclick = async () => { if (await KuArcade.confirm('Ключ удалится с этого устройства. В Claude Console он останется: если он больше не нужен, отключите его там.', { title: 'Удалить ключ?', ok: 'Удалить', danger: true })) { AiKey.put({ key: undefined }); form(); draw(); if (page === 'data') refresh(); toast('Ключ удалён'); } };
    };
    const tell = (t, bad) => { const e = s.$('#as-say'); if (e) { e.textContent = t; e.className = 'hint ' + (bad ? 'bad' : ''); } };
    async function test() {
      const typed = s.$('#as-key').value.trim(), c = typed ? FinAi.checkKey(typed) : { ok: AiKey.key }; if (!c.ok) return tell(c.err, true);
      const who = AiKey.who(), b = s.$('#as-ok'); b.disabled = true; tell('Проверяем ключ…'); let bad = null;
      try { const r = await once(FinAi.probe(AiKey.model), c.ok, ctl); AiKey.spend(r.usd); } catch (e) { bad = e; }
      if (!sheets.includes(s) || who !== AiKey.who()) return; b.disabled = false;
      if (bad?.title === FinAi.explain(401).title) return tell(`${bad.title}. ${bad.text}`, true);
      if (typed && !AiKey.put({ key: c.ok })) return tell('Браузер не дал сохранить ключ', true);
      form(); if (page === 'data') refresh(); else draw();
      if (bad) return tell(`${typed ? 'Ключ сохранён, но проверка не прошла. ' : ''}${bad.title}. ${bad.text || ''} ${bad.more ? 'Ответ сервера: ' + bad.more : ''}`, true);
      if (typed && sheet) { s.close(); toast('Ключ работает и сохранён'); } else tell('Ключ работает');
    }
    s.$('#as-ok').onclick = test; form();
  };
  /** Раздел «Claude» на экране «Данные». */
  const card = () => { const key = AiKey.key, spent = AiKey.spent; return `<section class="card"><h3>Claude</h3><p>${key ? `Ключ ${esc(FinAi.mask(key))}, модель ${esc(FinAi.modelOf(AiKey.model).n)}${spent ? `, в этом месяце ${esc(FinAi.usd(spent))}` : ''}.` : 'Разбирает надиктованное, чеки, скриншоты и выписки и сам раскладывает по учёту. Нужен ваш ключ Claude Platform.'}</p><div class="btns"><button type="button" class="btn ${key ? '' : 'main'}" data-act="aiSetup">${ic('key')}${key ? 'Настройки' : 'Вставить ключ'}</button>${key && !Store.empty ? `<button type="button" class="btn" data-act="aiOpen">${ic('spark')}Разнести</button>` : ''}</div></section>`; };
  return { open, card, pause, get count() { mine(); return A.job ? 0 : A.rows.length; } };
})();
