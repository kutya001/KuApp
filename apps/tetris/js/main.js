'use strict';
/* ==================== КНОПКИ ==================== */
$('#btnPlayMarathon').addEventListener('click',()=>{sfx.click();startClassic(settings.marathon==='endless'?'classic':'marathon');});
$('#btnPlaySprint').addEventListener('click',()=>{sfx.click();startClassic('sprint');});
$('#btnPlayUltra').addEventListener('click',()=>{sfx.click();startClassic('ultra');});
$('#btnPlayDig').addEventListener('click',()=>{sfx.click();startClassic('dig');});
$('#btnPlayZen').addEventListener('click',()=>{sfx.click();startClassic('zen');});
$('#btnPlayBlast').addEventListener('click',()=>{sfx.click();startBlast();});
$$('#segMarathon button').forEach(b=>b.addEventListener('click',()=>{
  settings.marathon=b.dataset.v==='endless'?'endless':'150';saveSettings();refreshMenuStats();sfx.click();
}));
(function(){
  const btns=$$('#stLevel button');
  const step=d=>{settings.startLevel=clamp(settings.startLevel+d,1,15);saveSettings();refreshMenuStats();sfx.click();};
  btns[0].addEventListener('click',()=>step(-1));
  btns[1].addEventListener('click',()=>step(1));
})();
/* кнопок «←» в шапке больше нет: слева поверх игры висит «←» платформы. «В меню» — в паузе и в окне конца игры */
$('#btnClassicPause').addEventListener('click',()=>{sfx.click();togglePause();});
$('#btnBlastPause').addEventListener('click',()=>{sfx.click();openPause();});
$('#btnResume').addEventListener('click',()=>{sfx.click();resumeGame();});
$('#btnPauseRestart').addEventListener('click',()=>{sfx.click();restartGame();});
$('#btnPauseFinish').addEventListener('click',()=>{sfx.click();$('#pauseOverlay').hidden=true;G.paused=false;endZen(true);});
$('#btnPauseRules').addEventListener('click',()=>{sfx.click();openModal('#rulesModal');});
$('#btnPauseSettings').addEventListener('click',()=>{sfx.click();openSettings();});
$('#btnPauseMenu').addEventListener('click',()=>{sfx.click();quitToMenu();});
$('#btnBlastRestart').addEventListener('click',()=>{sfx.click();startBlast();});
$('#btnAgain').addEventListener('click',()=>{
  sfx.click();hideOver();
  if(lastMode==='blast')startBlast();else startClassic(lastMode);
});
$('#btnOverMenu').addEventListener('click',()=>{sfx.click();quitToMenu();});

function openModal(id){$(id).classList.add('open');modalOpen=true;if(E)E.releaseAll();padReleaseAll();hideTopToast();}
function closeAllModals(){$$('.modal-backdrop').forEach(m=>m.classList.remove('open'));modalOpen=false;}
$$('.modal-backdrop').forEach(mb=>mb.addEventListener('click',e=>{if(e.target===mb)closeAllModals();}));
$$('.modal-close').forEach(b=>b.addEventListener('click',()=>{sfx.click();closeAllModals();}));

$('#btnRules').addEventListener('click',()=>{sfx.click();openModal('#rulesModal');});
$('#btnHistory').addEventListener('click',()=>{sfx.click();renderHistory();openModal('#historyModal');});
$('#btnAch').addEventListener('click',()=>{sfx.click();renderAch();openModal('#achModal');});
$('#btnStats').addEventListener('click',()=>{sfx.click();renderStatsModal();openModal('#statsModal');});
function openSettings(){
  renderThemes();refreshSettingsUI();updateStorageInfo();openModal('#settingsModal');
}
$('#btnSettings').addEventListener('click',()=>{sfx.click();openSettings();});
$('#optSound').addEventListener('change',e=>{settings.sound=e.target.checked;saveSettings();applyVolumes();if(settings.sound)sfx.click();});
$('#optMusic').addEventListener('change',e=>{
  settings.music=e.target.checked;saveSettings();applyVolumes();
  /* под окном настроек игра на паузе — музыка включится при продолжении */
  if(settings.music&&currentScreen==='classic'&&E&&!G.paused&&!modalOpen&&E.state!=='over'&&E.state!=='won')music.start(E.level,E.mode==='zen');
  if(!settings.music)music.stop();
});
$('#optMusicVol').addEventListener('input',e=>{
  settings.musicVol=clamp((+e.target.value)/100,0,1);
  $('#musicVolVal').textContent=Math.round(settings.musicVol*100)+'%';
  saveSettings();applyVolumes();
});
$('#optSfxVol').addEventListener('input',e=>{
  settings.sfxVol=clamp((+e.target.value)/100,0,1);
  $('#sfxVolVal').textContent=Math.round(settings.sfxVol*100)+'%';
  saveSettings();applyVolumes();
});
$('#optVibro').addEventListener('change',e=>{settings.vibration=e.target.checked;saveSettings();if(settings.vibration)vib(30);});
$('#optGhost').addEventListener('change',e=>{settings.ghost=e.target.checked;saveSettings();});
$('#opt180').addEventListener('change',e=>{settings.rot180=e.target.checked;saveSettings();applyHandling();updatePadVisibility();});
$('#optPad').addEventListener('change',e=>{settings.pad=e.target.checked;saveSettings();updatePadVisibility();});
$('#btnHandlingReset').addEventListener('click',()=>{
  Object.assign(settings,DEF_HANDLING);saveSettings();applyHandling();refreshSettingsUI();sfx.click();toast('Управление — по умолчанию (Guideline)');
});
$('#optScale').addEventListener('input',e=>{
  settings.scale=clamp((+e.target.value)/100,0.6,1.4);
  $('#scaleVal').textContent=Math.round(settings.scale*100)+'%';
  saveSettings();applyBoardGeometry();
});
/* Подтверждение внутри игры. Раньше здесь был confirm(): в iframe платформы без allow-modals он сразу
   возвращал false и кнопки ниже ничего не делали. Своё окно к тому же в стиле игры. */
let confirmCb=null;
function askConfirm(title,text,okLabel,cb){
  $('#confirmTitle').textContent=title;$('#confirmText').textContent=text;$('#btnConfirmOk').textContent=okLabel;
  confirmCb=cb;$('#confirmOverlay').hidden=false;
}
function closeConfirm(){$('#confirmOverlay').hidden=true;confirmCb=null;}
$('#btnConfirmOk').addEventListener('click',()=>{const cb=confirmCb;closeConfirm();sfx.click();if(cb)cb();});
$('#btnConfirmCancel').addEventListener('click',()=>{sfx.click();closeConfirm();});
$('#confirmOverlay').addEventListener('click',e=>{if(e.target===e.currentTarget)closeConfirm();});

$('#btnClearHistory').addEventListener('click',()=>askConfirm('Очистить историю?','Вся история игр будет удалена из кэша.','🗑 Очистить',()=>{
  history=[];store.set('t_history',history);
  renderHistory();refreshMenuStats();updateStorageInfo();toast('История очищена 🗑');
}));
$('#btnResetBest').addEventListener('click',()=>askConfirm('Сбросить рекорды?','Рекорды всех режимов обнулятся.','Сбросить',()=>{
  best=Object.assign({},DEF_BEST);saveBest();
  refreshMenuStats();updateStorageInfo();toast('Рекорды сброшены');
}));
$('#btnWipe').addEventListener('click',()=>askConfirm('Полный сброс?','Удалить ВСЕ данные Тетриса: настройки, рекорды, историю, достижения, статистику. Данные платформы и других игр не затрагиваются.','Удалить всё',()=>{
  T_KEYS.forEach(k=>store.del(k));
  settings=Object.assign({},DEF_SETTINGS);
  best=Object.assign({},DEF_BEST);
  history=[];unlocked={};stats=Object.assign({},DEF_STATS);
  applyTheme('neon');redrawLook();applyFieldSize();applyVolumes();applyHandling();updatePadVisibility();
  renderThemes();refreshSettingsUI();refreshMenuStats();updateStorageInfo();
  toast('Все данные удалены');
}));
$('#btnExport').addEventListener('click',()=>{
  const json=JSON.stringify({settings,best,history,unlocked,stats,exported:new Date().toISOString()},null,2);
  const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='tetris-data.json';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);   /* мгновенный revoke в Firefox/Safari отменял загрузку */
  toast('Данные экспортированы ⬇');
});
$('#btnImport').addEventListener('click',()=>$('#importFile').click());
$('#importFile').addEventListener('change',e=>{
  const f=e.target.files[0];if(!f)return;
  const rd=new FileReader();
  rd.onload=()=>{
    try{
      const d=JSON.parse(rd.result);
      if(!d||typeof d!=='object')throw new Error('bad file');
      if(d.settings&&typeof d.settings==='object')settings=sanitizeSettings(Object.assign({},DEF_SETTINGS,obj(d.settings)));
      if(!THEMES[settings.theme])settings.theme='neon';
      if(d.best&&typeof d.best==='object')best=sanitizeNums(Object.assign({},DEF_BEST,obj(d.best)),DEF_BEST);
      if(Array.isArray(d.history))history=d.history.filter(h=>h&&typeof h==='object').slice(0,100);
      if(d.unlocked&&typeof d.unlocked==='object')unlocked=cleanAch(d.unlocked);
      if(d.stats&&typeof d.stats==='object')stats=sanitizeNums(Object.assign({},DEF_STATS,obj(d.stats)),DEF_STATS);
      saveSettings();saveBest();store.set('t_history',history);store.set('t_ach',unlocked);saveStats();
      applyTheme(settings.theme);redrawLook();applyFieldSize();applyVolumes();applyHandling();updatePadVisibility();
      renderThemes();refreshSettingsUI();refreshMenuStats();updateStorageInfo();
      toast('Данные импортированы ✅');
    }catch(err){toast('Ошибка импорта ❌');}
  };
  rd.readAsText(f);e.target.value='';
});

/* ==================== ИНИЦИАЛИЗАЦИЯ ==================== */
function initAll(){
  buildLoop();
  applyTheme(settings.theme);
  applyFieldSizeSettings();
  sizeBg();bgPieces=Array.from({length:16},()=>newBgPiece());
  dctx=setupCanvas(dragCv,window.innerWidth,window.innerHeight);
  wireStepper('#stW','fieldW',6,12);
  wireStepper('#stH','fieldH',12,24);
  wireStepper('#stB','blastSize',6,10);
  wireValueStepper('#stDas','das',[3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20],msText,applyHandling);
  wireValueStepper('#stArr','arr',[0,1,2,3,4,5,6],v=>v?msText(v):'0 мс',applyHandling);
  wireValueStepper('#stSdf','sdf',SDF_STEPS,sdfText,applyHandling);
  updatePadVisibility();   // + applyBoardGeometry()
  refreshMenuStats();
  showScreen('menu');
  requestAnimationFrame(loop);
}
window.addEventListener('resize',()=>{
  sizeBg();
  dctx=setupCanvas(dragCv,window.innerWidth,window.innerHeight);
  applyBoardGeometry();   /* пересчитывает NEXT/HOLD и перерисовывает их */
});
initAll();

/* ═══ Кнопка «Назад» телефона: один шаг назад; false — мы в главном меню, платформа закроет игру ═══ */
window.kuBack = () => {
  if(!$('#confirmOverlay').hidden)closeConfirm();
  else if(modalOpen)closeAllModals();
  else if(currentScreen==='menu')return false;
  else if(pauseOpen()||!$('#overOverlay').hidden)quitToMenu();
  else{openPause();if(!pauseOpen())quitToMenu();}
  return true;
};
