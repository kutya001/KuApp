'use strict';
const RING_C = 2 * Math.PI * 85;
const LABELS = { work: 'УДЕРЖАНИЕ', rest: 'ОТДЫХ', prep: 'ОЖИДАНИЕ', finish: 'ФИНИШ' };
const IS_DESKTOP = () => window.innerWidth >= 768;

let state = { stepIdx: 0, timeLeft: 0, isRunning: false, sessionId: 0, programIdx: 0 };
let workoutsData = [], workoutsIndex = [], categoriesData = [], exDetails = {}, protocol = [], rawProtocol = [], totalTime = 0;
let rafId = null, stepStartTs = 0, wakeLock = null, _voicesPromise = null;

const soundCfg = { ttsEnabled:true, toneEnabled:true, hapticEnabled:true, volTTS:0.85, rateTTS:1.1, volWork:0.8, volRest:0.8, volPrep:0.6, volTick:0.4, intensity:100 };
const saveSoundCfg = () => { try { localStorage.setItem('mcgill_sound', JSON.stringify(soundCfg)); } catch {} };
const loadSoundCfg = () => { try { const s = JSON.parse(localStorage.getItem('mcgill_sound')||'null'); if(s) Object.assign(soundCfg,s); } catch {} };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const $ = id => document.getElementById(id);
const uiTime=$('time-display'), uiLabel=$('time-label'), uiTotalTime=$('total-time-display'), uiCounter=$('step-counter'), uiSet=$('set-counter');
const uiPhTitle=$('ph-title'), uiExTH=$('ex-title-header'), wSelect=$('workout-select');
const infoCard=$('info-card'), timeline=$('timeline'), progressFill=$('progress-fill'), ringFg=$('ring-fg');
const btnMain=$('btn-main'), btnNext=$('btn-next'), btnPrev=$('btn-prev'), btnReset=$('btn-reset');

const syncOffline = () => document.body.classList.toggle('offline', !navigator.onLine);
window.addEventListener('online', syncOffline); window.addEventListener('offline', syncOffline); syncOffline();
