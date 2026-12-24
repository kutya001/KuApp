'use strict';
/* ═══ Ввод ═══ */
function press(k) {
  if (screen !== 'game' || !G || G.over || busy || paused || ovStack.length || dialogOpen()) return;
  if (k === 'ENTER') submit();
  else if (k === 'BACK') erase();
  else if (k && k.length === 1 && WE.ALPHABET.indexOf(k) >= 0) typeChar(k);
}
function typeChar(ch) {
  if (G.cur.length >= G.L) return;
  G.cur += ch;
  if (!G.started) { G.started = true; resumeClock(); }
  renderRow();
  const t = tileAt(G.guesses.length, G.cur.length - 1);
  if (animOn()) { t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop'); }
  sfx.key(); persistSoon();
}
function erase() {
  if (!G.cur.length) return;
  G.cur = G.cur.slice(0, -1);
  renderRow(); sfx.del(); persistSoon();
}
function reject(msg) {
  const row = $('#row-' + G.guesses.length);
  if (row && animOn()) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }
  toast(msg, 'bad', 1700);                 // сверху: снизу тост закрывал бы нижний ряд клавиатуры
  say(msg); sfx.bad(); vib([25, 40, 25]);
}
function submit() {
  const L = G.L, w = G.cur;
  if (w.length < L) return reject('Мало букв');
  if (!WORDS.get(L).allowed.has(w)) return reject('Нет в словаре');
  if (G.guesses.indexOf(w) >= 0) return reject('Это слово уже было');
  if (G.hard) {
    const v = WE.hardViolation(w, G.guesses.map((g, i) => ({ g, r: G.results[i] })));
    if (v) return reject('Сложный режим: ' + v);
  }
  const res = WE.score(w, G.target), r = G.guesses.length;
  G.guesses.push(w); G.results.push(res); G.cur = '';
  const win = w === G.target, done = win || G.guesses.length >= TRIES;
  let info = null;
  if (done) info = recordResult(win, false);          // итог записан сразу — перезагрузка во время анимации его не отменит
  else persist();
  busy = true;
  if (!done) updateHeader();                           // итог в шапке — только после переворота плиток
  const g = G;
  revealRow(r, w, res, () => {
    if (G !== g) return;
    WE.mergeKeys(G.keys, w, res); paintKeys();
    renderRow(r);
    say('Попытка ' + (r + 1) + ' из ' + TRIES + ': ' + w + '. ' + [...w].map((ch, i) => ch + ' — ' + STATUS_SAY[res[i]]).join(', ') + '.');
    if (done) finishAnim(win, info);
    else { busy = false; renderRow(); }
  });
}
// переворот плиток строки по очереди; цвет меняется на середине переворота
function revealRow(r, word, res, done) {
  const anim = animOn(), STEP = 230, FLIP = 360;
  for (let c = 0; c < word.length; c++) {
    const t = tileAt(r, c);
    t.textContent = word[c];
    if (!anim) { t.className = 'tile ' + res[c]; continue; }
    later(() => {
      t.className = 'tile filled flip';
      later(() => { t.className = 'tile flip ' + res[c]; sfx.flip(res[c]); }, FLIP / 2);
    }, c * STEP);
  }
  if (!anim) res.forEach((s, i) => tone(s === 'hit' ? 880 : s === 'near' ? 660 : 300, 0.06, 'triangle', 0.03, i * 0.05));
  later(done, anim ? (word.length - 1) * STEP + FLIP + 60 : 120);
}
