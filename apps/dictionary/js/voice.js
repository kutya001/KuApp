'use strict';
/* ===== ГОЛОС =====
 * Фразы читает хороший голос KuApp (shared/js/ku-voice.js), если его скачали, иначе — синтез речи телефона или компьютера. Голоса нужного языка может не быть: тогда задания на слух заменяются обычными. */
const Voice = (() => {
  const sy = window.speechSynthesis; let list = [], now = 0;
  const read = () => { try { list = sy.getVoices().filter(v => v.lang.toLowerCase().split(/[-_]/)[0] === COURSE.code); } catch { list = []; } };
  if (sy) { read(); try { sy.addEventListener('voiceschanged', read); } catch {} }
  /** Лучший голос: выбранный человеком, иначе естественный, иначе британский или американский. */
  const best = () => list.find(v => v.voiceURI === S.set.voice) || list.find(v => /natural|neural|premium|enhanced/i.test(v.name)) || list.find(v => v.lang.replace('_', '-') === COURSE.tts) || list.find(v => /en[-_]US/i.test(v.lang)) || list[0];
  /** Точно нет голоса: синтез отсутствует либо голоса есть, но нужного языка среди них нет. */
  const missing = () => { if (KuVoice.good(COURSE.code)) return false; if (!sy) return true; try { return sy.getVoices().length > 0 && !list.length; } catch { return true; } };
  /** В косвенной речи «"…" → She said …» вслух читаем только то, что после стрелки. */
  const clean = text => Hangul.voice(Course.show(String(text).split('→').pop().trim())).replace(/___/g, '…'), how = (slow, lang) => ({ lang: lang || COURSE.code, speed: slow ? .7 : S.set.slow ? .85 : 1 });
  function say(text, slow, lang) {
    if (!S.set.sound) return Promise.resolve(); const my = ++now; try { sy?.cancel(); } catch {}
    if (KuVoice.good(lang || COURSE.code)) return KuVoice.say(clean(text), how(slow, lang)).catch(e => { if (my === now && e.name !== 'NotAllowedError' && e.message !== 'DROPPED') return device(text, slow, lang, my); });      // не вышло — прочитает устройство
    return device(text, slow, lang, my);
  }
  /** Приготовить заранее: следующее задание зазвучит сразу. */
  const soon = (text, lang) => { if (S.set.sound && text && KuVoice.good(lang || COURSE.code)) KuVoice.soon(clean(text), how(false, lang)); };
  function device(text, slow, lang, my) {
    if (!sy) return Promise.resolve();
    return new Promise(done => {
      const u = new SpeechSynthesisUtterance(clean(text)), other = lang && lang !== COURSE.code, v = other ? sy.getVoices().find(x => x.lang.toLowerCase().startsWith(lang)) : best(); u.lang = v ? v.lang.replace('_', '-') : other ? lang : COURSE.tts; if (v) u.voice = v; u.rate = slow ? .55 : S.set.slow ? .75 : .92;
      const t = setTimeout(done, 1500 + text.length * 130); u.onend = u.onerror = () => { clearTimeout(t); if (my === now) done(); }; try { sy.speak(u); } catch { done(); }
    });
  }
  const stop = () => { now++; KuVoice.stop(); try { sy?.cancel(); } catch {} };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  return { say, soon, stop, missing, reload: read, list: () => list };
})();
