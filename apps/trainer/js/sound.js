'use strict';
// ═══════════════════════════════════════════════════════════════════
//  АУДИО
// ═══════════════════════════════════════════════════════════════════
let audioCtx;
function initAudio() { const AC = window.AudioContext || window.webkitAudioContext; if (!audioCtx) audioCtx = new AC(); if (audioCtx.state === 'suspended') audioCtx.resume(); }
function resumeAudioOnVisible() { if (!document.hidden && audioCtx?.state === 'suspended') audioCtx.resume(); if (!document.hidden && state.isRunning) requestWakeLock(); }

function playTone(type) {
    if (!soundCfg.toneEnabled || !audioCtx || audioCtx.state === 'closed') return;
    if (audioCtx.state === 'suspended') { audioCtx.resume(); return; }
    const now = audioCtx.currentTime;
    const mk = (freq, vol, dur, wave='sine') => { const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.type=wave; o.frequency.setValueAtTime(freq,now); g.gain.setValueAtTime(vol,now); g.gain.exponentialRampToValueAtTime(0.001,now+dur); o.connect(g); g.connect(audioCtx.destination); o.start(now); o.stop(now+dur); };
    if (type==='work') mk(880, soundCfg.volWork, 0.6);
    else if (type==='rest') mk(440, soundCfg.volRest, 0.5, 'triangle');
    else if (type==='prep') {
        const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.type='square'; o.frequency.setValueAtTime(660,now); g.gain.setValueAtTime(soundCfg.volPrep*0.5,now); g.gain.exponentialRampToValueAtTime(0.001,now+0.15); o.connect(g); g.connect(audioCtx.destination); o.start(now); o.stop(now+0.15);
        const o2=audioCtx.createOscillator(),g2=audioCtx.createGain(); o2.type='square'; o2.frequency.setValueAtTime(660,now+0.2); g2.gain.setValueAtTime(soundCfg.volPrep*0.5,now+0.2); g2.gain.exponentialRampToValueAtTime(0.001,now+0.35); o2.connect(g2); g2.connect(audioCtx.destination); o2.start(now+0.2); o2.stop(now+0.35);
    } else if (type==='tick') mk(1000, soundCfg.volTick*0.4, 0.1);
    else if (type==='finish') [440,554,659,880].forEach((f,i) => { const t=now+i*0.2,o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.frequency.setValueAtTime(f,t); g.gain.setValueAtTime(soundCfg.volWork,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.5); o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t+0.5); });
}

function vibrate(type) {
    if (!soundCfg.hapticEnabled || !navigator.vibrate) return;
    if (type==='work') navigator.vibrate([60]);
    else if (type==='rest') navigator.vibrate([30]);
    else if (type==='finish') navigator.vibrate([40,60,40,60,80]);
}

function ensureVoices() {
    return new Promise(resolve => {
        if (window.speechSynthesis.getVoices().length) { resolve(); return; }
        window.speechSynthesis.onvoiceschanged = () => { window.speechSynthesis.onvoiceschanged = null; resolve(); };
        setTimeout(resolve, 1500);
    });
}

function speak(text) {
    if (!soundCfg.ttsEnabled || !window.speechSynthesis || !text) return;
    if (!_voicesPromise) _voicesPromise = ensureVoices();
    _voicesPromise.then(() => {
        window.speechSynthesis.cancel();
        try { window.speechSynthesis.resume(); } catch {}
        const u = new SpeechSynthesisUtterance(text);
        u.lang='ru-RU'; u.rate=soundCfg.rateTTS; u.volume=soundCfg.volTTS;
        u.onerror = e => console.warn('TTS:', e.error);
        window.speechSynthesis.speak(u);
    });
}

async function requestWakeLock() { try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch {} }
function releaseWakeLock() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }
