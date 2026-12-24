'use strict';
/* ===== CONSTANTS ===== */
const LS_CFG='wl_config', LS_CACHE='wl_cache', LS_PROG='wl_progress';
const LANG_CODES={ru:'ru-RU',en:'en-US',ko:'ko-KR',fr:'fr-FR',de:'de-DE',es:'es-ES',it:'it-IT',ja:'ja-JP',zh:'zh-CN',ar:'ar-SA',tr:'tr-TR',pt:'pt-BR',hi:'hi-IN',pl:'pl-PL',uk:'uk-UA',kk:'kk-KZ',ky:'ky-KG'};

/* ===== STATE ===== */
let cfg={langFrom:'ru',langTo:'en'};
let data={languages:[],categories:[],words:[],ratings:[]};
let ui={view:'home',langFrom:'ru',langTo:'en',category:null,settingsTab:'general'};
let progress={};
let currentUser=null;
let navStack=['home'];

/* Cards state */
let fc={words:[],index:0,flipped:false,reverse:false,known:0,learning:0};
/* Quiz state */
let qz={words:[],index:0,score:0,answered:false,total:10};
/* Import preview state */
let _pendingImport=null;

/* ===== INIT ===== */
const Platform = window.parent?.PlatformAPI || null;

const isAdmin = () => KuCloud.isAdmin();

function init(){
  loadConfig();
  loadProgress();
  loadCache();
  const profile = KuCloud.user;
  currentUser = { login: profile ? profile.name || profile.playerId : 'Гость' };
  afterLogin();
  initLangSelectors();
  document.getElementById('sel-from').addEventListener('change',onLangChange);
  document.getElementById('sel-to').addEventListener('change',onLangChange);

  // Touch gestures for flashcard
  let tx0=0,ty0=0;
  const wrap=document.getElementById('fc-wrap');
  wrap.addEventListener('touchstart',e=>{tx0=e.touches[0].clientX;ty0=e.touches[0].clientY},{passive:true});
  wrap.addEventListener('touchend',e=>{
    const dx=e.changedTouches[0].clientX-tx0;
    const dy=e.changedTouches[0].clientY-ty0;
    if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(dy)*1.5){
      if(dx>0) cardAnswer(true); else cardAnswer(false);
    }
  },{passive:true});
}

/* ===== CONFIG ===== */
function loadConfig(){
  try{const s=localStorage.getItem(LS_CFG);if(s){const p=JSON.parse(s);if(p.langFrom)cfg.langFrom=p.langFrom;if(p.langTo)cfg.langTo=p.langTo;}}catch(e){}
  if(cfg.langFrom) ui.langFrom=cfg.langFrom;
  if(cfg.langTo) ui.langTo=cfg.langTo;
}
function saveCfg(){
  cfg.langFrom=ui.langFrom; cfg.langTo=ui.langTo;
  lsSave(LS_CFG,cfg);
}
function loadProgress(){try{const s=localStorage.getItem(LS_PROG);if(s)progress=JSON.parse(s)}catch(e){}}
function lsSave(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function saveProgress(){lsSave(LS_PROG,progress)}
function loadCache(){
  try{const s=localStorage.getItem(LS_CACHE);if(s) data=JSON.parse(s)}catch(e){}
}
function saveCache(){lsSave(LS_CACHE,data)}

function afterLogin(){
  document.getElementById('hdr-user').textContent=currentUser.login;
  document.getElementById('hdr-user').style.display='inline';
  showView('home');
  syncData();
}
