'use strict';
/* ==================== ОВЕРЛЕИ ==================== */
function hideOver(){$('#overOverlay').hidden=true;}
function showOver(mode,kind,reason,rec){
  lastMode=mode;
  const won=kind==='won';
  let title='ИГРА ОКОНЧЕНА';
  if(mode==='blast')title='НЕТ МЕСТА ДЛЯ ФИГУР!';
  else if(mode==='marathon'&&won)title='МАРАФОН ПРОЙДЕН! 🏁';
  else if(mode==='sprint')title=won?'СПРИНТ ЗАВЕРШЁН! 🏃':'СПРИНТ ПРОВАЛЕН';
  else if(mode==='dig')title=won?'ПОЛЕ РАСЧИЩЕНО! ⛏️':'КОПАТЕЛЬ ПРОВАЛЕН';
  else if(mode==='ultra'&&reason==='time')title='ВРЕМЯ ВЫШЛО! ⏱️';   // раньше так называлась и обычная потеря в Ультре
  else if(mode==='zen')title='СЕССИЯ ЗАВЕРШЕНА 🧘';
  const h2=$('#overTitle');h2.textContent=title;
  h2.classList.toggle('win',won||(mode==='ultra'&&reason==='time')||mode==='zen');
  const rs=$('#overReason');rs.hidden=!REASONS[reason];rs.textContent=REASONS[reason]||'';
  $('#overNewBest').hidden=!rec;
  const row=(k,v)=>`<div><span>${k}</span><b>${v}</b></div>`;
  let html='';
  if(mode==='blast'){
    html=row('Очки',fmt(blast.score))+row('Линии',blast.lines)+row('Макс. комбо','×'+blast.maxCombo);
  }else if(mode==='sprint'){
    html=row(won?'Время (40 линий)':'Время',fmtTimeMs(won?E.endTime:E.time))+row('Лучшее время',best.sprint?fmtTimeMs(best.sprint):'—')+row('Очки',fmt(E.score))+row('Линии',E.lines+'/40');
  }else if(mode==='dig'){
    html=row('Время',fmtTimeMs(won?E.endTime:E.time))+row('Лучшее время',best.dig?fmtTimeMs(best.dig):'—')+row('Мусор убран',(E.garbageRows-E.garbageLeft)+' / '+E.garbageRows)+row('Очки',fmt(E.score));
  }else if(mode==='ultra'){
    html=row('Очки',fmt(E.score))+row('Линии',E.lines)+row('Уровень',E.level)+row('Рекорд Ультры',fmt(best.ultra));
  }else if(mode==='zen'){
    html=row('Очки',fmt(E.score))+row('Линии',E.lines)+row('Время',fmtTime(E.time))+row('Рекорд Дзена',fmt(best.zen));
  }else{
    html=row('Очки',fmt(E.score))+row('Уровень',E.level+(E.startLevel>1&&E.level!==E.startLevel?' (старт '+E.startLevel+')':''))+row('Линии',mode==='marathon'?E.lines+'/150':E.lines)+row('Время',fmtTime(E.time));
    if(E.tetrises||E.tspins)html+=row('Тетрисы · T-Spin',E.tetrises+' · '+E.tspins);
  }
  $('#overStats').innerHTML=html;
  const oa=$('#overAch');oa.hidden=!sessionAch.length;
  oa.textContent=sessionAch.length?(sessionAch.length>1?'🏅 Новые достижения: ':'🏅 Новое достижение: ')+sessionAch.map(x=>x.replace(/^\S+\s/,'')).join(', '):'';
  $('#overOverlay').hidden=false;
  hideTopToast();   // о достижениях — строкой в окне
}

/* ==================== ИСТОРИЯ ==================== */
function addHistory(rec){
  rec.id=uid();rec.date=new Date().toISOString();
  history.unshift(rec);if(history.length>100)history.length=100;
  store.set('t_history',history);
  refreshMenuStats();
}
function renderHistory(){
  const list=$('#historyList');
  if(!history.length){list.innerHTML='<p class="empty">Пока нет сохранённых игр. Сыграйте первую! 🎮</p>';return;}
  /* все поля — через num()/esc(): историю можно импортировать из файла, строки не должны попадать в разметку */
  list.innerHTML=history.slice(0,50).map(h=>{
    h=obj(h);
    const d=new Date(h.date);
    const ds=isNaN(d)?'':d.toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit'})+' '+d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
    const score=fmt(num(h.score)),lines=num(h.lines);
    const info=MODE_INFO[h.mode];
    let scoreStr,extra;
    if(h.mode==='sprint'){
      if(h.failed){scoreStr=lines+'/40';extra=`не завершён • ${fmtTimeMs(num(h.time))} • ${score} очков`;}
      else{scoreStr=fmtTimeMs(num(h.time));extra=`40 линий • ${score} очков`;}
    }else if(h.mode==='dig'){
      if(h.failed){scoreStr='—';extra=`не расчищен • осталось ${num(h.left)} • ${fmtTimeMs(num(h.time))}`;}
      else{scoreStr=fmtTimeMs(num(h.time));extra=`мусор расчищен • линии ${lines} • ${score} очков`;}
    }else if(h.mode==='blast'){scoreStr=score;extra=`комбо ×${num(h.combo)} • линии ${lines}`;}
    else if(h.mode==='zen'){scoreStr=score;extra=`линии ${lines}`;}
    else{
      scoreStr=score;extra=`уровень ${num(h.level,1)||1} • линии ${lines}`;
      if(h.mode==='marathon')extra=(h.won?'пройден • ':'')+extra;
      if(num(h.start)>1)extra+=` • старт с ${num(h.start)}`;
    }
    if(h.field)extra+=' • поле '+h.field;
    return `<div class="hist-item"><div class="hist-mode">${esc(info?info.hist:(h.mode||'—'))}</div><div class="hist-score">${esc(scoreStr)}</div><div class="hist-meta">${esc(extra)} • ${num(h.dur)} с${ds?' • '+esc(ds):''}</div></div>`;
  }).join('');
}
function refreshMenuStats(){
  const v=settings.marathon==='endless'?'classic':'marathon';
  $('#menuBestMarathon').textContent=(v==='classic'?'Без конца':'150 линий')+' · Рекорд: '+fmt(best[v]);
  $('#menuBestSprint').textContent='Лучшее время: '+(best.sprint?fmtTimeMs(best.sprint):'—');
  $('#menuBestUltra').textContent='Рекорд: '+fmt(best.ultra);
  $('#menuBestDig').textContent=best.dig?'Лучшее: '+fmtTimeMs(best.dig):'10 линий мусора';
  $('#menuBestZen').textContent=stats.zenLines?'Линий: '+fmt(stats.zenLines):'Без проигрыша';
  $('#menuBestBlast').textContent='Рекорд: '+fmt(best.blast);
  /* счётчики из stats (как в окне «Статистика»): история хранит только 100 последних игр и упиралась в 100 */
  $('#menuStats').textContent=`Сыграно игр: ${fmt(stats.games)} • Суммарно очков: ${fmt(stats.score)} • Достижений: ${Object.keys(unlocked).length}/${ACHIEVEMENTS.length}`;
  $$('#segMarathon button').forEach(b=>b.classList.toggle('active',b.dataset.v===settings.marathon));
  $('#stLevel b').textContent=settings.startLevel;
}

/* ==================== НАСТРОЙКИ ==================== */
function renderThemes(){
  const grid=$('#themeGrid');
  if(isOriginal()){   // оригинальная графика: вид поля и блоков
    grid.innerHTML=Object.keys(LOOKS).map(k=>`<button class="theme-card ${k===settings.look?'active':''}" data-look="${k}"><span class="theme-prev" style="background:${LOOKS[k].bg[0]}"></span><span class="theme-name">${LOOKS[k].name}</span></button>`).join('');
    grid.querySelectorAll('.theme-card').forEach(b=>{
      const cv=document.createElement('canvas');b.firstChild.append(cv);
      const c=setupCanvas(cv,84,36),was=THEME;THEME=LOOKS[b.dataset.look];
      [['T',0,1],['T',1,1],['T',2,1],['T',1,0],['Z',3,0],['Z',4,0],['Z',4,1],['L',3,1]].forEach(([t,x,y])=>drawBlock(c,4+x*16,2+y*16,16,cellColor(t)));
      THEME=was;
      b.addEventListener('click',()=>{settings.look=b.dataset.look;applyTheme(settings.theme);renderThemes();redrawLook();sfx.click();});
    });
    return;
  }
  grid.innerHTML=Object.entries(THEMES).map(([k,t])=>{
    const sw=Object.values(t.pieces).slice(0,4).map(c=>`<i style="background:${c}"></i>`).join('');
    return `<button class="theme-card ${k===settings.theme?'active':''}" data-theme="${k}"><span class="theme-prev" style="background:linear-gradient(135deg,${t.bg[0]},${t.bg[1]},${t.bg[2]})">${sw}</span><span class="theme-name">${t.name}</span></button>`;
  }).join('');
  /* HOLD/NEXT/лоток Blast рисуются не каждый кадр — перерисовать новыми цветами (тема меняется и из паузы) */
  grid.querySelectorAll('.theme-card').forEach(b=>b.addEventListener('click',()=>{applyTheme(b.dataset.theme);renderThemes();drawHold();drawNext();if(blast.board)drawTray();sfx.click();}));
}
function setStepper(id,val){$(id+' b').textContent=val;}
const msText=f=>Math.round(f*FRAME_MS)+' мс';
const sdfText=v=>v?'×'+v:'∞';
function refreshSettingsUI(){
  setStepper('#stW',settings.fieldW);
  setStepper('#stH',settings.fieldH);
  setStepper('#stB',settings.blastSize);
  setStepper('#stDas',msText(settings.das));
  setStepper('#stArr',settings.arr?msText(settings.arr):'0 мс');
  setStepper('#stSdf',sdfText(settings.sdf));
  $('#opt180').checked=settings.rot180;
  $('#optPad').checked=settings.pad;
  $('#optScale').value=Math.round(settings.scale*100);
  $('#scaleVal').textContent=Math.round(settings.scale*100)+'%';
  $('#optSound').checked=settings.sound;
  $('#optMusic').checked=settings.music;
  $('#optMusicVol').value=Math.round(settings.musicVol*100);
  $('#musicVolVal').textContent=Math.round(settings.musicVol*100)+'%';
  $('#optSfxVol').value=Math.round(settings.sfxVol*100);
  $('#sfxVolVal').textContent=Math.round(settings.sfxVol*100)+'%';
  $('#optVibro').checked=settings.vibration;
  $('#optGhost').checked=settings.ghost;
}
function wireStepper(id,key,min,max){
  const el=$(id);const btns=el.querySelectorAll('button');
  btns[0].addEventListener('click',()=>{settings[key]=clamp(settings[key]-1,min,max);setStepper(id,settings[key]);onFieldSizeChange();});
  btns[1].addEventListener('click',()=>{settings[key]=clamp(settings[key]+1,min,max);setStepper(id,settings[key]);onFieldSizeChange();});
}
/* степпер со своим набором значений (DAS/ARR в кадрах, мягкий сброс — по списку) */
function wireValueStepper(id,key,values,text,onChange){
  const btns=$(id).querySelectorAll('button');
  const step=d=>{
    let i=values.indexOf(settings[key]);if(i<0)i=values.indexOf(DEF_SETTINGS[key]);
    i=clamp(i+d,0,values.length-1);settings[key]=values[i];
    setStepper(id,text(settings[key]));saveSettings();onChange&&onChange();sfx.click();
  };
  btns[0].addEventListener('click',()=>step(-1));
  btns[1].addEventListener('click',()=>step(1));
}
/* Размер поля поменялся (настройки, «Полный сброс», импорт): идущую партию начинаем заново,
   но оставляем на паузе — настройки открыты поверх паузы, а раньше новая партия шла под окном настроек */
function applyFieldSize(){
  const prevC=COLS+'x'+ROWS,prevB=BS;
  applyFieldSizeSettings();
  applyBoardGeometry();
  if(currentScreen==='classic'&&E&&E.state!=='over'&&E.state!=='won'&&prevC!==COLS+'x'+ROWS){
    if(E.mode==='zen')endZen(false);
    startClassic(G.mode);togglePause(true);
  }
  else if(currentScreen==='blast'&&blast.board&&!blast.over&&prevB!==BS){startBlast();$('#btnPauseFinish').hidden=true;$('#pauseOverlay').hidden=false;}
}
function onFieldSizeChange(){
  saveSettings();
  applyFieldSize();
}
function applyBoardGeometry(){
  const isMobile=isCompact();
  hctx=setupCanvas(holdCv,isMobile?52:112,isMobile?52:76);
  sizeNextCanvas();
  pctx=setupCanvas(playCv,COLS*CELL,ROWS*CELL,classicScale());
  bctx=setupCanvas(blastCv,BS*BCELL,BS*BCELL,effectiveScale(BS,BS,BCELL));
  drawHold();drawNext();   /* setupCanvas очищает канвас — после поворота экрана HOLD/NEXT были пустыми */
}
function storageSize(){
  let t=0;
  for(const k of T_KEYS){
    try{const v=localStorage.getItem(k);if(v)t+=v.length*2;}catch(e){}
  }
  return t;
}
function updateStorageInfo(){
  $('#storageInfo').textContent=`Занято в кэше: ${(storageSize()/1024).toFixed(1)} КБ • Игр: ${history.length} • Достижений: ${Object.keys(unlocked).length}/${ACHIEVEMENTS.length} • Рекорды: Марафон ${fmt(best.marathon)} / Без конца ${fmt(best.classic)} / Спринт ${best.sprint?fmtTimeMs(best.sprint):'—'} / Ультра ${fmt(best.ultra)} / Копатель ${best.dig?fmtTimeMs(best.dig):'—'} / Дзен ${fmt(best.zen)} / Blast ${fmt(best.blast)}`;
}
