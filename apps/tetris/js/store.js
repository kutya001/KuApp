'use strict';
/* ==================== УТИЛИТЫ ==================== */
const $=s=>document.querySelector(s), $$=s=>document.querySelectorAll(s);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function hexToRgb(h){h=h.replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');const n=parseInt(h,16);return{r:n>>16&255,g:n>>8&255,b:n&255};}
function shade(hex,p){const{r,g,b}=hexToRgb(hex);const t=p<0?0:255,q=Math.abs(p),f=v=>Math.round((t-v)*q+v);return`rgb(${f(r)},${f(g)},${f(b)})`;}
function alphaC(hex,a){const{r,g,b}=hexToRgb(hex);return`rgba(${r},${g},${b},${a})`;}
function roundRect(ctx,x,y,w,h,r){r=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
function fmt(n){return n.toLocaleString('ru-RU');}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
function fmtTime(ms){ms=Math.max(0,ms|0);const m=Math.floor(ms/60000),s=Math.floor(ms%60000/1000);return m+':'+String(s).padStart(2,'0');}
function fmtTimeMs(ms){ms=Math.max(0,ms|0);const m=Math.floor(ms/60000),s=Math.floor(ms%60000/1000),d=Math.floor(ms%1000/100);return m+':'+String(s).padStart(2,'0')+'.'+d;}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,d)=>{v=+v;return Number.isFinite(v)?v:(d||0);};
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};   // из хранилища/импорта может прийти что угодно
function plural(n,one,few,many){n=Math.abs(n)%100;const n1=n%10;return n>10&&n<20?many:n1>1&&n1<5?few:n1===1?one:many;}
/* компактная раскладка (телефон / низкое окно) — то же условие, что в CSS */
const COMPACT_MQ=window.matchMedia('(max-width:820px), (max-height:700px)');
/* телефон в альбоме — экранные кнопки по краям экрана (то же условие, что в CSS) */
const SIDE_PAD_MQ=window.matchMedia('(orientation:landscape) and (max-height:500px)');
let compact=COMPACT_MQ.matches;
function isCompact(){return compact=COMPACT_MQ.matches;}
function setupCanvas(cv,w,h,scale){
  scale=scale||1;
  const dpr=window.devicePixelRatio||1;
  cv.width=Math.max(1,Math.round(w*scale*dpr));
  cv.height=Math.max(1,Math.round(h*scale*dpr));
  cv.style.width=(w*scale)+'px';cv.style.height=(h*scale)+'px';
  cv._w=w;cv._h=h;
  const ctx=cv.getContext('2d');
  ctx.setTransform(scale*dpr,0,0,scale*dpr,0,0);
  return ctx;
}
function toast(msg,cls,dur){
  const t=$('#toast');t.textContent=msg;
  /* во время партии — в строке шапки: внизу тост закрывал стопку и экранные кнопки. Пока открыты пауза,
     итоги или окно — как обычно, внизу (иначе закрывал бы заголовок окна) */
  const top=(currentScreen==='classic'||currentScreen==='blast')&&!overlayOpen();
  t.className=(cls?('show '+cls):'show')+(top?' top':'')+(top&&currentScreen==='blast'?' two':'');
  clearTimeout(t._tm);t._tm=setTimeout(()=>t.classList.remove('show'),dur||2200);
}
function hideTopToast(){const t=$('#toast');if(t.classList.contains('top'))t.classList.remove('show');}
function overlayOpen(){return modalOpen||!$('#pauseOverlay').hidden||!$('#overOverlay').hidden||!$('#confirmOverlay').hidden;}
function vib(p){if(settings.vibration&&navigator.vibrate){try{navigator.vibrate(p);}catch(e){}}}

/* ==================== ХРАНИЛИЩЕ ==================== */
const store={
  get(k,d){try{const v=localStorage.getItem(k);return v!==null?JSON.parse(v):d;}catch(e){return d;}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}},
  del(k){try{localStorage.removeItem(k);}catch(e){}}
};
/* все ключи Тетриса. «Полный сброс» удаляет только их — данные платформы (mcg_*, kuapp_*) и других игр не трогает.
   Новые режимы и настройки живут в тех же ключах (новые поля), прежние данные игроков читаются как есть. */
const T_KEYS=['t_settings','t_best','t_best_classic','t_best_blast','t_history','t_ach','t_stats'];
const FRAME_MS=1000/60;
const SDF_STEPS=[5,10,20,40,0];   // мягкий сброс: ×5…×40 и «мгновенно» (0)
const DEF_HANDLING={das:10,arr:2,sdf:20};   // Guideline: DAS 10 кадров (167 мс), ARR 2 кадра (33 мс), мягкий сброс ×20
const DEF_SETTINGS=Object.assign({theme:'neon',look:'brick',sound:true,music:true,musicVol:0.55,sfxVol:0.7,vibration:true,ghost:true,fieldW:10,fieldH:20,blastSize:8,scale:1,
  startLevel:1,marathon:'150',rot180:false,pad:false},DEF_HANDLING);
/* числа из хранилища/импорта приводим к числам: NaN ломал размеры канваса и громкость, строки попадали в innerHTML.
   Для настроек — строго: null, '', true/false — не число (иначе null превращался в 0 и, например, в «мгновенный» сброс) */
const numOr=(v,d)=>typeof v==='number'?(Number.isFinite(v)?v:d):typeof v==='string'&&v.trim()!==''&&Number.isFinite(+v)?+v:d;
function sanitizeSettings(s){
  s.scale=clamp(numOr(s.scale,1),0.6,1.4);
  s.musicVol=clamp(numOr(s.musicVol,DEF_SETTINGS.musicVol),0,1);
  s.sfxVol=clamp(numOr(s.sfxVol,DEF_SETTINGS.sfxVol),0,1);
  ['sound','music','vibration','ghost','rot180','pad'].forEach(k=>{if(typeof s[k]!=='boolean')s[k]=DEF_SETTINGS[k];});
  s.startLevel=clamp(Math.round(numOr(s.startLevel,1)),1,15);
  s.marathon=s.marathon==='endless'?'endless':'150';
  s.das=clamp(Math.round(numOr(s.das,DEF_HANDLING.das)),3,20);
  s.arr=clamp(Math.round(numOr(s.arr,DEF_HANDLING.arr)),0,6);
  const sd=numOr(s.sdf,NaN);
  s.sdf=SDF_STEPS.includes(sd)?sd:DEF_HANDLING.sdf;
  return s;
}
function sanitizeNums(o,def){for(const k in def)o[k]=Math.max(0,num(o[k],def[k]));return o;}
const DEF_BEST={classic:0,blast:0,ultra:0,sprint:0,marathon:0,dig:0,zen:0};   // sprint, dig — время в мс (меньше — лучше)
const storedSettings=obj(store.get('t_settings',{}));
let settings=sanitizeSettings(Object.assign({},DEF_SETTINGS,storedSettings));
let best=Object.assign({},DEF_BEST,obj(store.get('t_best',{})));
if(!num(best.classic))best.classic=num(store.get('t_best_classic',0));
if(!num(best.blast))best.blast=num(store.get('t_best_blast',0));
sanitizeNums(best,DEF_BEST);
/* игрок прежней версии с рекордом «Классики» (= «Марафон без конца») сразу видит его на главной кнопке */
if(!('marathon' in storedSettings)&&best.classic>0)settings.marathon='endless';
function saveBest(){store.set('t_best',best);}
let history=store.get('t_history',[]); if(!Array.isArray(history))history=[];
history=history.filter(h=>h&&typeof h==='object');
let unlocked=obj(store.get('t_ach',{}));
const DEF_STATS={games:0,score:0,lines:0,tetrises:0,tspins:0,pcs:0,maxCombo:0,bestSprint:0,ultraBest:0,playTime:0,blastLines:0,
  marathonWins:0,digWins:0,bestDig:0,zenLines:0};
let stats=sanitizeNums(Object.assign({},DEF_STATS,obj(store.get('t_stats',{}))),DEF_STATS);
function saveStats(){store.set('t_stats',stats);}
function saveSettings(){store.set('t_settings',settings);}
