'use strict';
/* ==================== ВВОД: КЛАВИАТУРА ==================== */
document.addEventListener('keydown',e=>{
  if(!$('#confirmOverlay').hidden){if(e.code==='Escape')closeConfirm();return;}
  if(modalOpen){if(e.code==='Escape')closeAllModals();return;}
  if(currentScreen==='blast'){
    if((e.code==='KeyP'||e.code==='Escape')&&!e.repeat&&!blast.over){pauseOpen()?resumeGame():openPause();}
    return;
  }
  if(currentScreen!=='classic'||!E||E.state==='over'||E.state==='won')return;
  if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Space'].includes(e.code))e.preventDefault();
  /* на паузе — только P/Esc: раньше стрелки, пробел и C двигали/сбрасывали фигуру под оверлеем паузы */
  if(G.paused&&e.code!=='KeyP'&&e.code!=='Escape')return;
  switch(e.code){
    case 'ArrowLeft':E.press('left');break;          // повторы keydown движок игнорирует: автоповтор — свой (DAS/ARR)
    case 'ArrowRight':E.press('right');break;
    case 'ArrowDown':E.press('soft');break;
    case 'ArrowUp':case 'KeyX':if(!e.repeat)E.rotate(1);break;
    case 'KeyZ':case 'ControlLeft':case 'ControlRight':if(!e.repeat){e.preventDefault();E.rotate(-1);}break;
    case 'KeyA':if(!e.repeat&&settings.rot180)E.rotate(2);break;
    case 'Space':if(!e.repeat)E.hardDrop();break;
    case 'KeyC':case 'ShiftLeft':case 'ShiftRight':if(!e.repeat)E.hold();break;
    case 'KeyP':case 'Escape':if(!e.repeat)togglePause();break;
  }
  handleEvents();
});
document.addEventListener('keyup',e=>{
  if(!E)return;
  if(e.code==='ArrowLeft')E.release('left');
  if(e.code==='ArrowRight')E.release('right');
  if(e.code==='ArrowDown')E.release('soft');
});
/* окно потеряло фокус с зажатой стрелкой — keyup не придёт, фигура «залипала» в движении */
window.addEventListener('blur',()=>{if(E)E.releaseAll();padReleaseAll();});

/* ==================== ВВОД: ЖЕСТЫ И СВАЙПЫ ==================== */
let swipe=null;
function initGestureControls(){
  /* пальцем свайпать можно по всей игровой области (поле + боковые панели), мышью — только по полю.
     У панели HOLD свой обработчик (тап — удержание). Второй палец — жест «тап двумя пальцами» (↺ или 180°) */
  const boardWrap=$('#classicLayout');
  boardWrap.addEventListener('pointerdown',e=>{
    if(!canPlay()||E.state!=='fall')return;
    if(e.target.closest('#holdPanel'))return;
    if(swipe&&e.pointerId!==swipe.id){   // второй палец, пока первый на экране
      if(e.pointerType==='touch'&&!swipe.moved&&performance.now()-swipe.t0<300){swipe.multi=true;swipe.id2=e.pointerId;
        try{boardWrap.setPointerCapture(e.pointerId);}catch(err){}}
      return;
    }
    if(e.pointerType==='mouse'&&!e.target.closest('#classicBoardWrap'))return;
    const boardWidth=playCv.clientWidth||(COLS*CELL);
    const colStep=Math.max(16,boardWidth/COLS);
    swipe={id:e.pointerId,x0:e.clientX,y0:e.clientY,px:e.clientX,py:e.clientY,ax:0,ay:0,colStep,moved:false,multi:false,id2:null,t0:performance.now()};
    try{boardWrap.setPointerCapture(e.pointerId);}catch(err){}
  });

  boardWrap.addEventListener('pointermove',e=>{
    if(!swipe||e.pointerId!==swipe.id||!E||E.state!=='fall')return;
    if(Math.abs(e.clientX-swipe.x0)>(swipe.multi?14:8)||Math.abs(e.clientY-swipe.y0)>(swipe.multi?14:8))swipe.moved=true;
    if(swipe.multi)return;   // двумя пальцами фигуру не двигаем — ждём, тап это или нет
    const dx=e.clientX-swipe.px;
    const dy=e.clientY-swipe.py;
    swipe.ax+=dx;
    swipe.ay+=dy;
    while(swipe.ax>swipe.colStep){E.shift(1);swipe.ax-=swipe.colStep;}
    while(swipe.ax<-swipe.colStep){E.shift(-1);swipe.ax+=swipe.colStep;}
    while(swipe.ay>swipe.colStep*0.85){E.softStep();swipe.ay-=swipe.colStep*0.85;}
    swipe.px=e.clientX;
    swipe.py=e.clientY;
    handleEvents();
  });

  const endGesture=(e)=>{
    if(!swipe||(e.pointerId!==swipe.id&&e.pointerId!==swipe.id2))return;
    const s=swipe;swipe=null;
    if(!E||E.state!=='fall'||!canPlay())return;
    const dt=performance.now()-s.t0;
    if(s.multi){   // тап двумя пальцами
      if(dt<400&&!s.moved)E.rotate(settings.rot180?2:-1);
      handleEvents();return;
    }
    const tx=e.clientX-s.x0;
    const ty=e.clientY-s.y0;
    const dist=Math.hypot(tx,ty);
    if(dist<15&&dt<250)E.rotate(1);
    else if(ty<-35&&dt<300&&Math.abs(ty)>Math.abs(tx))E.hold();   /* свайп вверх — удержание */
    else if(ty>60&&dt<220&&Math.abs(ty)>Math.abs(tx))E.hardDrop();
    handleEvents();
  };

  boardWrap.addEventListener('pointerup',endGesture);
  boardWrap.addEventListener('pointercancel',()=>swipe=null);

  $('#holdPanel').addEventListener('pointerdown',()=>{
    if(canPlay()&&E.state==='fall'){E.hold();handleEvents();}
  });
}
initGestureControls();

/* ==================== ВВОД: ЭКРАННЫЕ КНОПКИ ==================== */
function padShown(){return settings.pad&&currentScreen==='classic';}
function padHeight(){return $('#touchPad').offsetHeight||0;}
function padClusterW(){return $('#touchPad .tp-left').offsetWidth||174;}
function updatePadVisibility(){
  const on=settings.pad;
  $('#touchPad').hidden=!on;
  $('#screen-classic').classList.toggle('pad-on',on);
  $('#touchPad .tp-180').hidden=!settings.rot180;
  $('#key180').hidden=!settings.rot180;
  applyBoardGeometry();
}
const PAD_HOLD=['left','right','soft'];   // кнопки с удержанием (автоповтор движка); остальные — по нажатию
function padReleaseAll(){
  $$('#touchPad .tp-btn.pressed').forEach(b=>b.classList.remove('pressed'));
  if(E)PAD_HOLD.forEach(k=>E.release(k));
}
$$('#touchPad .tp-btn').forEach(b=>{
  const act=b.dataset.act;
  b.addEventListener('pointerdown',e=>{
    e.preventDefault();
    if(!canPlay())return;
    try{b.setPointerCapture(e.pointerId);}catch(err){}
    b.classList.add('pressed');
    switch(act){
      case 'left':case 'right':case 'soft':E.press(act);break;
      case 'cw':E.rotate(1);break;
      case 'ccw':E.rotate(-1);break;
      case 'r180':E.rotate(2);break;
      case 'hard':E.hardDrop();break;
      case 'hold':E.hold();break;
    }
    vib(6);handleEvents();
  });
  const up=()=>{b.classList.remove('pressed');if(E&&PAD_HOLD.includes(act))E.release(act);};
  b.addEventListener('pointerup',up);
  b.addEventListener('pointercancel',up);
  b.addEventListener('lostpointercapture',up);
});
$('#touchPad').addEventListener('contextmenu',e=>e.preventDefault());

document.addEventListener('contextmenu',e=>{if(e.target.closest('button,canvas,.tray-slot'))e.preventDefault();});
/* выход кнопкой «←» платформы (iframe выгружается): сессию «Дзена» записываем — у неё нет конца партии */
window.addEventListener('pagehide',()=>{if(currentScreen==='classic'&&E&&E.mode==='zen')endZen(false);});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&currentScreen==='classic'&&!G.paused&&E&&E.state!=='over'&&E.state!=='won')togglePause(true);
  if(document.hidden&&currentScreen==='blast')openPause();
});
