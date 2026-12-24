'use strict';
/* ═══ Экранная клавиатура ═══ */
const LAYOUT = ['ЙЦУКЕНГШЩЗХЪ', 'ФЫВАПРОЛДЖЭ', '+ЯЧСМИТЬБЮ-'];          // + — ВВОД, - — стереть
// физические клавиши → ЙЦУКЕН (если на компьютере включена латинская раскладка)
const CODE_MAP = {
  KeyQ: 'Й', KeyW: 'Ц', KeyE: 'У', KeyR: 'К', KeyT: 'Е', KeyY: 'Н', KeyU: 'Г', KeyI: 'Ш', KeyO: 'Щ', KeyP: 'З',
  BracketLeft: 'Х', BracketRight: 'Ъ', KeyA: 'Ф', KeyS: 'Ы', KeyD: 'В', KeyF: 'А', KeyG: 'П', KeyH: 'Р', KeyJ: 'О',
  KeyK: 'Л', KeyL: 'Д', Semicolon: 'Ж', Quote: 'Э', KeyZ: 'Я', KeyX: 'Ч', KeyC: 'С', KeyV: 'М', KeyB: 'И', KeyN: 'Т',
  KeyM: 'Ь', Comma: 'Б', Period: 'Ю', Backquote: 'Е'
};
function buildKbd() {
  const k = $('#kbd');
  k.textContent = '';
  LAYOUT.forEach(row => {
    const div = document.createElement('div');
    div.className = 'krow';
    for (const ch of row) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ku-key';
      if (ch === '+') { b.classList.add('wide'); b.textContent = 'ВВОД'; b.dataset.k = 'ENTER'; b.setAttribute('aria-label', 'Проверить слово'); }
      else if (ch === '-') {
        b.classList.add('wide'); b.dataset.k = 'BACK'; b.setAttribute('aria-label', 'Стереть букву');
        b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z"/><line x1="17" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="17" y2="15"/></svg>';
      } else { b.textContent = ch; b.dataset.k = ch; b.setAttribute('aria-label', ch); }
      div.appendChild(b);
    }
    k.appendChild(div);
  });
}
const KEY_SAY = { hit: 'на месте', near: 'есть в слове', miss: 'нет в слове' };
function paintKeys() {
  $$('#kbd .ku-key').forEach(b => {
    const k = b.dataset.k;
    if (k.length !== 1) return;
    const s = G ? G.keys[k] : null;
    b.classList.remove('hit', 'near', 'miss');
    if (s) b.classList.add(s);
    b.setAttribute('aria-label', s ? k + ', ' + KEY_SAY[s] : k);
  });
}
function flashKey(k) {
  const b = document.querySelector('#kbd .ku-key[data-k="' + k + '"]');
  if (!b) return;
  b.classList.add('pressed');
  setTimeout(() => b.classList.remove('pressed'), 110);
}
// экранные клавиши не забирают фокус — иначе Enter с клавиатуры «нажимал» бы последнюю кнопку
$('#kbd').addEventListener('mousedown', e => { e.preventDefault(); try { window.focus(); } catch (_) {} });
$('#kbd').addEventListener('click', e => {
  const b = e.target.closest('.ku-key');
  if (b) press(b.dataset.k);
});
// буква с физической клавиатуры: русская раскладка — по символу, иначе — по месту клавиши (ЙЦУКЕН)
function keyLetter(e) {
  const key = e.key || '';
  if (key.length === 1) {
    const ch = WE.norm(key);
    if (WE.ALPHABET.indexOf(ch) >= 0) return ch;
  }
  return (key.length === 1 || key === 'Unidentified' || key === 'Process') ? (CODE_MAP[e.code] || '') : '';
}
// Tab не уходит из открытого окна
function trapTab(e) {
  const top = ovStack.length ? $('#' + ovStack[ovStack.length - 1].id) : null;
  if (!top) return;
  const f = [...top.querySelectorAll('button, input, textarea')].filter(x => !x.disabled && x.offsetParent !== null);
  if (!f.length) return;
  e.preventDefault();
  const i = f.indexOf(document.activeElement);
  f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
}
document.addEventListener('keydown', e => {
  if (dialogOpen()) return;                              // диалог набора обрабатывает клавиши сам
  if (e.key === 'Tab') { trapTab(e); return; }
  if (ovStack.length) {
    if (e.key === 'Escape') {
      e.preventDefault();
      const top = ovStack[ovStack.length - 1].id;
      if (top === 'ov-pause') resume(); else closeOv(top);
    }
    return;                                              // Enter/пробел — кнопка окна в фокусе
  }
  if (screen !== 'game' || !G) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (G.over) {
    if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); if (!e.repeat && !busy) showOver(null); }
    return;
  }
  if (e.key === 'Escape') { e.preventDefault(); pause(); return; }
  if (e.key === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); if (!e.repeat) { flashKey('ENTER'); press('ENTER'); } return; }
  if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); flashKey('BACK'); press('BACK'); return; }
  const ch = keyLetter(e);
  if (ch) { e.preventDefault(); flashKey(ch); press(ch); }
});
