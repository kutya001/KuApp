'use strict';
/* Голос для чтения вслух скачивает сама платформа: сразу после регистрации, а у остальных — после первого входа на устройстве. Один раз и на все приложения.
 * По Wi-Fi и на компьютере — сам, в фоне; по мобильной сети и на iPhone (он не говорит, какая сеть) — сначала вопрос, один раз. Гостю ничего не качаем.
 * Остановили или удалили — больше не начинаем: кнопка остаётся в настройках. Сама загрузка с докачкой — KuVoice.download(). */
ICONS.sound ||= '<path d="M4 10v4h4l5 4V6l-5 4zM16.500 9q2 3 0 6M19 6.500q4 5.500 0 11"/>';
window.VoiceLoad = (() => {
  const ASKED = 'kuapp_device_voice_asked'; let timer = 0, tries = 0, kind = '';
  const bar = document.createElement('div'); bar.id = 'voice-bar'; bar.hidden = true; bar.setAttribute('role', 'status'); document.body.append(bar);
  /** go — качаем сами, ask — сначала спросить, wait — сети нет. */
  function net() {
    const c = navigator.connection; if (!navigator.onLine || c?.type === 'none') return 'wait';
    if (c?.saveData) return 'ask'; if (c?.type) return c.type === 'wifi' || c.type === 'ethernet' ? 'go' : 'ask';
    return matchMedia('(pointer:coarse)').matches ? 'ask' : 'go';
  }
  const robot = navigator.webdriver && !window.KU_VOICE_AUTO;                     // роботам и проверкам 131 МБ ни к чему
  const wanted = () => !!KuCloud.user && !robot && KuVoice.able && !KuVoice.set.has && !KuVoice.set.off && KuVoice.set.use !== 'device';
  async function check() {
    clearTimeout(timer); await KuVoice.checked; if (!wanted() || KuVoice.load) return paint(); const n = net();
    if (n === 'go') return start(); if (n === 'ask' && !store.get(ASKED) && !KuKids.on) { kind = 'ask'; paint(); }
  }
  async function start() {
    kind = ''; store.set(ASKED, '1'); const ok = await KuVoice.download(); paint();
    if (ok) { toast('Голос готов: он читает во всех приложениях', 'ok'); navigator.serviceWorker?.controller?.postMessage({ type: 'PRECACHE', files: ['./shared/js/ku-voice-worker.js', './shared/vendor/ort-1.31.1.webgpu.min.js'] }); return; }
    if (KuVoice.fail === 'NET' && ++tries < 30) timer = setTimeout(() => { if (net() === 'go' || tries < 4) check(); }, Math.min(300, 15 * tries) * 1000);      // связь вернётся — докачаем
    if (KuVoice.fail === 'ROOM') { KuVoice.quiet(); toast('Для голоса не хватило места. Освободите около 200 МБ и начните в настройках', 'err'); }
  }
  function paint() {
    const L = KuVoice.load; if (L) kind = ''; const k = L ? 'load' : kind; bar.hidden = !k; if (!k) { bar.dataset.k = ''; document.documentElement.style.removeProperty('--voice-bar'); return; }
    const p = L?.all ? L.done / L.all * 100 : 0, text = `Голос: ${Math.round((L?.done || 0) / 1e6)} из ${Math.round((L?.all || 131e6) / 1e6)} МБ`;
    if (bar.dataset.k !== k) { bar.dataset.k = k; bar.innerHTML = k === 'load' ? '<span></span><i><b></b></i><button class="btn sm ghost" data-v="stop">Остановить</button>' : '<span>Скачать голос для чтения вслух? 131 МБ, лучше через Wi-Fi</span><div><button class="btn sm primary" data-v="go">Скачать</button><button class="btn sm ghost" data-v="later">Позже</button></div>'; }
    document.documentElement.style.setProperty('--voice-bar', bar.offsetHeight + 10 + 'px');
    if (k === 'load') { const s = bar.firstChild; if (s.textContent !== text) s.textContent = text; bar.querySelector('b').style.width = p + '%'; bar.querySelector('button').hidden = KuKids.on; }
  }
  bar.onclick = e => {
    const v = e.target.closest('[data-v]')?.dataset.v; if (v === 'go') start();
    if (v === 'stop') { KuVoice.quiet(); KuVoice.load?.stop(); toast('Остановлено. Продолжить можно в настройках, раздел «Голос»'); }
    if (v === 'later') { store.set(ASKED, '1'); kind = ''; paint(); toast('Голос можно скачать в настройках'); }
  };
  addEventListener('ku-voice', paint); addEventListener('online', () => { tries = 0; check(); }); navigator.connection?.addEventListener?.('change', () => { if (net() === 'go') check(); });
  KuCloud.onUser(() => setTimeout(check)); check();
  return { check, net };
})();
