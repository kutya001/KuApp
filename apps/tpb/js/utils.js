'use strict';
// Разметка записана вызовами React.createElement (сокращённо $h) — компилятор JSX в браузере не нужен.
const $h = React.createElement;
const {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback
} = React;

// ═══ UTILS ═══════════════════════════════════════════════
const lsGet = k => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
let lsWarned = false;
const lsSet = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    if (!lsWarned) {
      lsWarned = true;
      KuArcade.toast('Память браузера недоступна или заполнена: изменения не сохраняются', 'bad', 5000);
    }
  }
};
const uid = () => Math.random().toString(36).slice(2, 10);
const fmtTime = s => {
  if (!s) return '0с';
  const m = Math.floor(s / 60),
    r = s % 60;
  return m ? `${m}м${r ? ` ${r}с` : ''}` : `${r}с`;
};
const hlJson = json => {
  if (!json) return '';
  return json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, m => {
    let c = 'jn';
    if (/^"/.test(m)) c = /:$/.test(m) ? 'jk' : 'js';else if (/true|false/.test(m)) c = 'jb';else if (/null/.test(m)) c = 'jnl';
    return `<span class="${c}">${m}</span>`;
  });
};
const newProg = () => ({
  id: uid(),
  title: 'Новая программа',
  filename: `program_${uid()}.json`,
  description: '',
  exercises: []
});
const newEx = () => ({
  id: uid(),
  name: 'Новый блок',
  details: {
    goal: '',
    start: '',
    move: ''
  },
  steps: [{
    id: uid(),
    type: 'prep',
    phase: 'Подготовка',
    time: 15,
    voiceTxt: 'Приготовьтесь'
  }, {
    id: uid(),
    type: 'work',
    phase: 'Подход 1',
    time: 60,
    voiceTxt: 'Начали'
  }]
});
