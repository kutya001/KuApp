'use strict';
/* ==================== РАЗМЕРЫ ПОЛЯ ==================== */
const HIDDEN=20, CELL=32, BCELL=45;   // HIDDEN — буфер над полем (Guideline: 20 строк), фигуры появляются в его нижних строках
let COLS=10, ROWS=20, BS=8;
function applyFieldSizeSettings(){
  COLS=clamp(settings.fieldW|0||10,6,12);
  ROWS=clamp(settings.fieldH|0||20,12,24);
  BS=clamp(settings.blastSize|0||8,6,10);
  settings.fieldW=COLS;settings.fieldH=ROWS;settings.blastSize=BS;
}
/* масштаб поля Тетриса: в компактной раскладке берём реальное место, которое осталось сетке между шапкой,
   кнопками и подсказкой; на компьютере — окно минус шапка/поля (и минус экранные кнопки, если включены) */
function classicScale(){
  const isMobile=isCompact();
  const lay=$('#classicLayout');
  const pad=padShown(), side=pad&&SIDE_PAD_MQ.matches;
  let availH,availW;
  if(isMobile&&currentScreen==='classic'&&lay.clientHeight>0){
    availH=lay.clientHeight-8;                        // рамка поля 3+3 и 1+1
    availW=lay.clientWidth-2*58-2*4-8;
  }else if(isMobile){availH=window.innerHeight-124-(pad&&!side?126:0);availW=window.innerWidth-144;}
  else{availH=window.innerHeight-185-(pad?padHeight()+8:0);availW=window.innerWidth-390;}
  if(side)availW=Math.min(availW,window.innerWidth-2*(padClusterW()+16)-2*58-2*4-8);   // кнопки по бокам
  const fit=Math.min(availH/(ROWS*CELL),availW/(COLS*CELL));
  return clamp(Math.min(settings.scale,fit),0.25,2.5);
}
function effectiveScale(cols,rows,cell){
  const isMobile=isCompact();
  /* компакт, Blast: шапка, показатели, лоток фигур 106+10, подсказка; по ширине поля экрана 12 + рамка 16 */
  const availH=window.innerHeight-(isMobile?318:305),availW=window.innerWidth-(isMobile?28:16);
  const fit=Math.min(availH/(rows*cell),availW/(cols*cell));
  return clamp(Math.min(settings.scale,fit),0.25,2.5);
}

/* ==================== ТЕТРИС: интерфейс к движку ==================== */
const playCv=$('#playCanvas'); let pctx=setupCanvas(playCv,COLS*CELL,ROWS*CELL,1);
const holdCv=$('#holdCanvas'); let hctx=setupCanvas(holdCv,112,76);
const nextCv=$('#nextCanvas'); let nctx;

let E=null;   // идущая партия (TE.create) или null
/* состояние интерфейса партии: режим, пауза, эффекты (частицы, надписи, следы сброса, вспышки) */
const G={mode:'marathon',paused:false,recorded:false,particles:[],floaters:[],trails:[],lockFlash:null,flashT:0};
const MODE_INFO={
  marathon:{title:'МАРАФОН · 150 ЛИНИЙ',hist:'🏁 Марафон'},
  classic:{title:'МАРАФОН · БЕЗ КОНЦА',hist:'♾️ Без конца'},
  sprint:{title:'СПРИНТ · 40 ЛИНИЙ',hist:'🏃 Спринт'},
  ultra:{title:'УЛЬТРА · 2 МИНУТЫ',hist:'⏱️ Ультра'},
  dig:{title:'КОПАТЕЛЬ',hist:'⛏️ Копатель'},
  zen:{title:'ДЗЕН',hist:'🧘 Дзен'},
  blast:{title:'BLOCK BLAST',hist:'🧩 Blast'}
};
function engineOpts(mode){
  return {mode,cols:COLS,rows:ROWS,hidden:HIDDEN,startLevel:settings.startLevel,
    das:settings.das*FRAME_MS,arr:settings.arr*FRAME_MS,sdf:settings.sdf,allow180:settings.rot180};
}
/* настройки управления меняются из паузы — применяем к идущей партии */
function applyHandling(){
  if(!E)return;
  const o=engineOpts(E.mode);
  E.das=o.das;E.arr=o.arr;E.sdf=o.sdf;E.allow180=o.allow180;
}
function canPlay(){return currentScreen==='classic'&&!!E&&!G.paused&&!modalOpen&&E.state!=='over'&&E.state!=='won';}

function startClassic(mode){
  if(!TE.MODES[mode])mode='marathon';
  G.mode=mode;lastMode=mode;
  E=TE.create(engineOpts(mode));
  G.particles=[];G.floaters=[];G.trails=[];G.lockFlash=null;G.flashT=0;G.paused=false;G.recorded=false;
  swipe=null;padReleaseAll();sessionAch=[];
  $('#classicTitle').textContent=mode==='dig'?'КОПАТЕЛЬ · '+E.garbageRows+' '+plural(E.garbageRows,'ЛИНИЯ','ЛИНИИ','ЛИНИЙ'):MODE_INFO[mode].title;
  $('#pauseOverlay').hidden=true;hideOver();
  showScreen('classic');
  updatePadVisibility();   // включает/выключает экранные кнопки и пересчитывает размер поля
  updateHUD();drawNext();drawHold();
  stats.games++;
  award('first_game');if(stats.games>=10)award('games10');if(stats.games>=50)award('games50');
  saveStats();
  music.stop();music.start(E.level,mode==='zen');
}

/* события движка → звук, эффекты, статистика, достижения, конец партии */
function handleEvents(){
  if(!E)return;
  const evs=E.drain();
  if(!evs.length)return;
  let hud=false;
  for(const e of evs){
    switch(e.t){
      case 'move':sfx.move();break;
      case 'rotate':sfx.rotate();vib(5);break;
      case 'soft':sfx.soft();hud=true;break;
      case 'hard':
        if(e.dist>0)e.m.forEach((row,y)=>row.forEach((v,x)=>{
          if(v)G.trails.push({x:(e.x+x)*CELL+CELL/2,y0:(e.y0+y-E.hidden)*CELL,y1:(e.y1+y-E.hidden)*CELL,t:0,life:220,color:cellColor(e.type)});
        }));
        sfx.hard();vib(10);shakeBoard();hud=true;break;
      case 'hold':sfx.hold();break;
      case 'spawn':drawNext();drawHold();break;
      case 'lock':sfx.lock();vib(15);G.lockFlash={cells:e.cells.filter(c=>c.y>=E.hidden),t:0};hud=true;break;
      case 'clear':onClear(e);hud=true;break;
      case 'level':
        sfx.levelup();G.flashT=1;music.setLevel(e.level);addFloater(G,'УРОВЕНЬ '+e.level+'!',THEME.accent2);
        if(e.level>=10)award('lvl10');hud=true;break;
      case 'garbage':hud=true;break;
      case 'zen':addFloater(G,'🧘 −'+e.rows+' '+plural(e.rows,'ряд','ряда','рядов'),THEME.accent);G.flashT=Math.max(G.flashT,0.7);sfx.zen();break;
      case 'won':case 'over':finishGame(e.t,e.reason,true);break;
    }
  }
  if(hud)updateHUD();
}
function onClear(e){
  const n=e.n,ts=e.tspin;
  if(n){sfx.clear();if(n===4){sfx.tetris();shakeBoard();}spawnClearParticles(e.rows);}
  if(ts){sfx.tspin();G.flashT=Math.max(G.flashT,0.6);}
  let label='',color='#ffffff';
  if(ts){label=(ts==='mini'?'MINI T-SPIN':'T-SPIN')+(n?' '+['','SINGLE','DOUBLE','TRIPLE'][n]:'')+(ts==='full'&&n>=2?'!':'');color=THEME.pieces.T;}
  else if(n===4){label='ТЕТРИС!';color=THEME.accent;}
  else if(n){label=['','SINGLE','DOUBLE!','TRIPLE!'][n];}
  if(e.b2b)label='B2B '+label;
  if(label)addFloater(G,label+' +'+fmt(e.pts),color);
  if(e.combo>0){addFloater(G,'КОМБО ×'+e.combo+' +'+fmt(e.comboPts),'#ffd60a');if(e.combo>1)sfx.combo();}
  if(e.pc){addFloater(G,'✨ PERFECT CLEAR! +'+fmt(e.pcPts),'#ffffff');G.flashT=1;sfx.pc();vib([40,60,40,60,80]);stats.pcs++;award('pc');}
  if(n){
    stats.lines+=n;award('first_line');
    if(stats.lines>=100)award('lines100');
    if(stats.lines>=1000)award('lines1000');
    if(G.mode==='zen'){stats.zenLines+=n;if(stats.zenLines>=100)award('zen');}
  }
  if(n===4){stats.tetrises++;award('tetris');}
  if(ts){stats.tspins++;award('tspin');if(ts==='full'&&n===3)award('tst');}
  stats.maxCombo=Math.max(stats.maxCombo,e.combo);
  if(e.combo>=5)award('combo5');
  if(e.combo>=10)award('combo10');
  if(e.b2bCount>=3)award('b2b3');
  if(E.score>=10000)award('s10k');
  if(E.score>=100000)award('s100k');
  saveStats();
}
function shakeBoard(){const el=$('#classicBoardWrap');el.classList.remove('shake');void el.offsetWidth;el.classList.add('shake');}

function classicUpdate(dt){
  if(E){E.update(dt);handleEvents();}
  updateFx(G,dt);
  if(E&&(E.mode==='sprint'||E.mode==='ultra'||E.mode==='dig'||E.mode==='zen'))updateTimer();
}
function updateFx(o,dt){
  for(let i=o.particles.length-1;i>=0;i--){
    const p=o.particles[i];p.t+=dt;
    if(p.t>=p.life){o.particles.splice(i,1);continue;}
    p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=0.0016*dt;
  }
  for(let i=o.floaters.length-1;i>=0;i--){
    const f=o.floaters[i];f.t+=dt;
    if(f.t>=1000)o.floaters.splice(i,1);
  }
  if(o.trails)for(let i=o.trails.length-1;i>=0;i--){
    o.trails[i].t+=dt;if(o.trails[i].t>=o.trails[i].life)o.trails.splice(i,1);
  }
  if(o.lockFlash){o.lockFlash.t+=dt;if(o.lockFlash.t>=180)o.lockFlash=null;}
  if(o.flashT>0)o.flashT=Math.max(0,o.flashT-dt/400);
}
/* одновременные надписи (ТЕТРИС, КОМБО, PERFECT CLEAR) — столбиком, а не друг на друге */
function addFloater(o,text,color){
  const row=o.floaters.filter(f=>f.t<150).length;
  o.floaters.push({text,color,t:0,row});
}
function spawnClearParticles(rows){
  for(const r of rows)for(let x=0;x<E.cols;x++){
    const col=cellColor(E.board[r][x]);
    for(let i=0;i<3;i++)G.particles.push({
      x:x*CELL+16,y:(r-E.hidden)*CELL+16,
      vx:(Math.random()-0.5)*0.32,vy:(Math.random()-0.75)*0.32,
      t:0,life:550+Math.random()*350,color:col,s:3+Math.random()*4
    });
  }
}

/* ---------- отрисовка ---------- */
function drawBlock(ctx,x,y,s,color){
  ctx.save();
  const r=s*0.2;
  const isMobile=compact;   /* обновляется раз в кадр в loop() */
  if(!isMobile&&THEME.glow){ctx.shadowColor=alphaC(color,0.8);ctx.shadowBlur=Math.min(14,s*0.5);}
  const g=ctx.createLinearGradient(x,y,x,y+s);
  g.addColorStop(0,shade(color,0.45));g.addColorStop(0.5,color);g.addColorStop(1,shade(color,-0.4));
  ctx.fillStyle=g;roundRect(ctx,x+1,y+1,s-2,s-2,r);ctx.fill();
  if(!isMobile)ctx.shadowBlur=0;
  const hg=ctx.createLinearGradient(x,y,x,y+s*0.55);
  hg.addColorStop(0,'rgba(255,255,255,0.5)');hg.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=hg;roundRect(ctx,x+s*0.08,y+s*0.08,s*0.84,s*0.44,r*0.8);ctx.fill();
  const sg=ctx.createLinearGradient(x,y+s*0.5,x,y+s);
  sg.addColorStop(0,'rgba(0,0,0,0)');sg.addColorStop(1,'rgba(0,0,0,0.35)');
  ctx.fillStyle=sg;roundRect(ctx,x+s*0.08,y+s*0.5,s*0.84,s*0.42,r*0.8);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,0.65)';
  ctx.beginPath();ctx.arc(x+s*0.26,y+s*0.26,s*0.09,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='rgba(255,255,255,0.14)';ctx.lineWidth=1;
  roundRect(ctx,x+1.5,y+1.5,s-3,s-3,r);ctx.stroke();
  ctx.restore();
}
function drawShape(ctx,m,px,py,type,ghost){
  const color=cellColor(type),hid=E.hidden;
  for(let y=0;y<m.length;y++)for(let x=0;x<m[y].length;x++){
    if(!m[y][x])continue;
    const sy=py+y;if(sy<hid)continue;
    const X=(px+x)*CELL,Y=(sy-hid)*CELL;
    if(ghost){
      ctx.fillStyle=alphaC(color,0.10);roundRect(ctx,X+3,Y+3,CELL-6,CELL-6,6);ctx.fill();
      ctx.strokeStyle=alphaC(color,0.55);ctx.lineWidth=2;roundRect(ctx,X+3,Y+3,CELL-6,CELL-6,6);ctx.stroke();
    }else drawBlock(ctx,X,Y,CELL,color);
  }
}
function classicDraw(ts){
  const ctx=pctx,W=playCv._w,H=playCv._h;
  ctx.clearRect(0,0,W,H);
  for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){
    ctx.fillStyle=(x+y)%2?THEME.cellBg:'rgba(255,255,255,0.015)';
    roundRect(ctx,x*CELL+1.5,y*CELL+1.5,CELL-3,CELL-3,5);ctx.fill();
  }
  if(!E)return;
  const hid=E.hidden,B=E.board;
  let topFilled=E.total;
  for(let y=0;y<E.total;y++){if(B[y].some(v=>v)){topFilled=y;break;}}
  const danger=E.mode==='zen'?0:clamp(1-(topFilled-hid)/(ROWS*0.5),0,1);   // в «Дзене» без тревожной подсветки
  if(danger>0){
    const a=(0.10+0.10*Math.abs(Math.sin((ts||0)*0.005)))*danger;
    const dg=ctx.createLinearGradient(0,0,0,H*0.45);
    dg.addColorStop(0,`rgba(255,60,80,${a})`);dg.addColorStop(1,'rgba(255,60,80,0)');
    ctx.fillStyle=dg;ctx.fillRect(0,0,W,H*0.45);
  }
  const clearing=E.state==='clearing';
  const sweepX=clearing?(E.clearT/TE.CLEAR_MS)*(W+CELL*2)-CELL:-1;
  for(let y=hid;y<E.total;y++)for(let x=0;x<COLS;x++){
    const t=B[y][x];if(!t)continue;
    if(clearing&&E.clearRows.includes(y)&&(x+0.5)*CELL<sweepX)continue;
    drawBlock(ctx,x*CELL,(y-hid)*CELL,CELL,cellColor(t));
  }
  /* клетки, зафиксированные выше поля (по Guideline это ещё не проигрыш), — красная метка у верхнего края столбца */
  for(let x=0;x<COLS;x++){
    let over=false;for(let y=hid-4;y<hid;y++)if(y>=0&&B[y][x]){over=true;break;}
    if(!over)continue;
    const og=ctx.createLinearGradient(0,0,0,CELL*0.7);
    og.addColorStop(0,'rgba(255,93,125,.95)');og.addColorStop(1,'rgba(255,93,125,0)');
    ctx.fillStyle=og;ctx.fillRect(x*CELL+2,0,CELL-4,CELL*0.7);
  }
  if(clearing&&E.clearRows.length){
    const top=(Math.min(...E.clearRows)-hid)*CELL;
    const bot=(Math.max(...E.clearRows)-hid+1)*CELL;
    const bg=ctx.createLinearGradient(sweepX-CELL*1.6,0,sweepX,0);
    bg.addColorStop(0,'rgba(255,255,255,0)');bg.addColorStop(1,'rgba(255,255,255,0.95)');
    ctx.fillStyle=bg;ctx.fillRect(Math.max(0,sweepX-CELL*1.6),top,Math.min(W,CELL*1.6),bot-top);
  }
  const c=E.cur;
  if(c&&settings.ghost&&E.state==='fall'){
    const gy=E.ghostY();
    if(gy!==c.y)drawShape(ctx,c.m,c.x,gy,c.type,true);
  }
  if(c){
    drawShape(ctx,c.m,c.x,c.y,c.type,false);
    /* часть фигуры ещё над полем (при высокой стопке она может появиться целиком в строках 21–22) —
       полоска её цвета у верхнего края в этих столбцах */
    const col=cellColor(c.type);
    for(let x=0;x<c.m[0].length;x++){
      let above=false;for(let y=0;y<c.m.length;y++)if(c.m[y][x]&&c.y+y<hid){above=true;break;}
      if(!above)continue;
      const pg=ctx.createLinearGradient(0,0,0,CELL*0.45);
      pg.addColorStop(0,alphaC(col,0.95));pg.addColorStop(1,alphaC(col,0));
      ctx.fillStyle=pg;ctx.fillRect((c.x+x)*CELL+3,0,CELL-6,CELL*0.45);
    }
  }
  if(G.lockFlash){
    const a=0.55*(1-G.lockFlash.t/180);
    ctx.fillStyle=`rgba(255,255,255,${a})`;
    for(const cl of G.lockFlash.cells){
      roundRect(ctx,cl.x*CELL+2,(cl.y-hid)*CELL+2,CELL-4,CELL-4,6);ctx.fill();
    }
  }
  for(const tr of G.trails){
    const a=0.35*(1-tr.t/tr.life);
    const gr=ctx.createLinearGradient(0,tr.y0,0,tr.y1);
    gr.addColorStop(0,alphaC(tr.color,0));gr.addColorStop(1,alphaC(tr.color,a));
    ctx.fillStyle=gr;ctx.fillRect(tr.x-4,Math.max(0,tr.y0),8,tr.y1-Math.max(0,tr.y0));
  }
  for(const p of G.particles){
    ctx.globalAlpha=Math.max(0,1-p.t/p.life);
    ctx.fillStyle=p.color;roundRect(ctx,p.x-p.s/2,p.y-p.s/2,p.s,p.s,2);ctx.fill();
  }
  ctx.globalAlpha=1;
  ctx.textAlign='center';ctx.textBaseline='middle';
  for(const f of G.floaters){
    const k=f.t/1000;
    const fs=Math.max(12,Math.min(22,W/(f.text.length*0.62)));   // длинная надпись («B2B T-SPIN DOUBLE! +1 800») ужимается по ширине поля
    ctx.globalAlpha=1-k;
    ctx.font='400 '+fs.toFixed(1)+'px "Russo One"';
    ctx.shadowColor=f.color;ctx.shadowBlur=14;ctx.fillStyle=f.color;
    ctx.fillText(f.text,W/2,H*0.42-k*46+f.row*30);
    ctx.shadowBlur=0;
  }
  ctx.globalAlpha=1;
  if(G.flashT>0){ctx.fillStyle=`rgba(255,255,255,${0.22*G.flashT})`;ctx.fillRect(0,0,W,H);}
  const vg=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*0.45,W/2,H/2,Math.max(W,H)*0.78);
  vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,0.30)');
  ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
  if(E.state==='countdown'){
    ctx.fillStyle='rgba(0,0,0,0.45)';ctx.fillRect(0,0,W,H);
    const n=3-Math.floor(E.countT/550);
    ctx.font='400 84px "Russo One"';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.shadowColor=THEME.accent;ctx.shadowBlur=34;ctx.fillStyle=THEME.accent;
    ctx.fillText(n>0?n:'GO!',W/2,H/2);ctx.shadowBlur=0;
    if(E.mode==='marathon'||E.mode==='classic'){
      ctx.font='400 18px "Russo One"';ctx.fillStyle=THEME.text;ctx.globalAlpha=.85;
      ctx.fillText('УРОВЕНЬ '+E.level,W/2,H/2+70);ctx.globalAlpha=1;
    }
  }
}
function drawMini(ctx,type,cx,cy,maxW,maxH){
  const m=TE.SHAPES[type][0];let minX=9,maxX=-1,minY=9,maxY=-1;
  for(let y=0;y<m.length;y++)for(let x=0;x<m[y].length;x++)if(m[y][x]){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  const w=maxX-minX+1,h=maxY-minY+1;
  const cs=Math.min(maxW/w,maxH/h,22);
  const ox=cx-w*cs/2,oy=cy-h*cs/2;
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++)if(m[y][x])drawBlock(ctx,ox+(x-minX)*cs,oy+(y-minY)*cs,cs,cellColor(type));
}
function drawHold(){
  hctx.clearRect(0,0,holdCv._w,holdCv._h);
  if(!E||!E.holdType)return;
  hctx.globalAlpha=E.canHold?1:0.35;   // после удержания — серая, пока фигура не зафиксируется
  drawMini(hctx,E.holdType,holdCv._w/2,holdCv._h/2,holdCv._w-14,holdCv._h-14);
  hctx.globalAlpha=1;
}
function sizeNextCanvas(){
  const isMobile=isCompact();
  nctx=setupCanvas(nextCv,isMobile?52:112,isMobile?196:300);
}
/* 5 следующих фигур: первая крупнее и ярче */
function drawNext(){
  if(!nctx)return;
  const W=nextCv._w,H=nextCv._h;
  nctx.clearRect(0,0,W,H);
  if(!E)return;
  const first=H*0.25,rest=(H-first)/4;
  for(let i=0;i<5;i++){
    const t=E.queue[i];if(!t)continue;
    const slotH=i?rest:first,top=i?first+(i-1)*rest:0;
    nctx.globalAlpha=i===0?1:0.62;
    drawMini(nctx,t,W/2,top+slotH/2,W-(i?16:10),slotH-(i?10:8));
  }
  nctx.globalAlpha=1;
}
function popEl(el){if(!el)return;el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop');}
function modeBestText(mode){
  switch(mode){
    case 'sprint':return best.sprint?fmtTimeMs(best.sprint):'—';
    case 'dig':return best.dig?fmtTimeMs(best.dig):'—';
    default:return fmt(best[mode]||0);
  }
}
function updateTimer(){
  if(!E)return;
  const tw=$('#cTimer');
  if(E.mode==='ultra')tw.textContent=fmtTime(E.timeLeft+999);   // обратный отсчёт: 0:00 — когда время вышло
  else if(E.mode==='zen')tw.textContent=fmtTime(E.time);
  else tw.textContent=fmtTimeMs(E.finish?E.endTime:E.time);
  if(E.mode==='ultra')$('#cProg').style.width=(E.timeLeft/120000*100)+'%';
}
function updateHUD(){
  if(!E)return;
  const m=E.mode;
  const sc=$('#cScore'),scTop=$('#cScoreTop'),val=fmt(E.score);
  if(sc.textContent!==val){sc.textContent=val;popEl(sc);}
  if(scTop.textContent!==val)scTop.textContent=val;
  $('#cLevel').textContent=E.level;
  $('#cLevelWrap').hidden=m==='sprint'||m==='dig'||m==='zen';   // там уровень не меняется
  $('#cLines').textContent=m==='sprint'?E.lines+'/40':m==='marathon'?E.lines+'/150':E.lines;
  $('#cBest').textContent=modeBestText(m);
  const gw=$('#cGarbageWrap');gw.hidden=m!=='dig';
  if(m==='dig')$('#cGarbage').textContent=E.garbageLeft;
  const timed=m==='sprint'||m==='ultra'||m==='dig'||m==='zen';
  $('#cTimerWrap').hidden=!timed;
  $('#cTimerLabel').textContent=m==='ultra'?'Осталось':'Время';
  $('#cProgWrap').hidden=m==='zen';
  const pl=$('#cProgLabel'),pb=$('#cProg');
  if(m==='sprint'){pl.textContent='Линии';pb.style.width=Math.min(100,E.lines/40*100)+'%';}
  else if(m==='ultra'){pl.textContent='Время';}
  else if(m==='dig'){pl.textContent='Убрано';pb.style.width=((E.garbageRows-E.garbageLeft)/Math.max(1,E.garbageRows)*100)+'%';}
  else if(m==='marathon'&&E.level>=15){pl.textContent='До финиша';pb.style.width=Math.min(100,E.lines/150*100)+'%';}
  else{pl.textContent='До уровня';pb.style.width=((E.lines%10)*10)+'%';}
  if(timed)updateTimer();
  $('#cB2B').hidden=!E.b2b;
  const cp=$('#cComboPanel');
  if(E.combo>0){cp.hidden=false;$('#cCombo').textContent=E.combo;}else cp.hidden=true;
}

/* ---------- конец партии ---------- */
const REASONS={blockout:'Новой фигуре негде появиться',lockout:'Фигура зафиксировалась выше поля'};
function finishGame(kind,reason,show){
  if(!E||G.recorded)return;
  G.recorded=true;
  music.stop();padReleaseAll();E.releaseAll();
  const mode=E.mode,score=E.score,won=kind==='won';
  const dur=Math.round(E.time/1000);   // только время игры: без паузы и отсчёта (раньше считалось по часам)
  stats.score+=score;stats.playTime+=dur;
  const h={mode,score,lines:E.lines,level:E.level,dur};
  if(E.cols!==10||E.rows!==20)h.field=E.cols+'×'+E.rows;
  let rec=false;
  if(mode==='sprint'||mode==='dig'){
    const key=mode,t=won?E.endTime:E.time;
    h.time=t;
    if(won){
      rec=!best[key]||t<best[key];if(rec)best[key]=t;
      if(mode==='sprint'){stats.bestSprint=stats.bestSprint?Math.min(stats.bestSprint,t):t;award('sprint');}
      else{stats.bestDig=stats.bestDig?Math.min(stats.bestDig,t):t;stats.digWins++;award('dig');}
    }else h.failed=true;
    if(mode==='dig')h.left=E.garbageLeft;
  }else{
    rec=score>(best[mode]||0);if(rec)best[mode]=score;
    if(mode==='marathon'||mode==='classic')h.start=E.startLevel;
    if(mode==='marathon'){h.won=won;if(won){stats.marathonWins++;award('marathon');}}
    if(mode==='ultra'){stats.ultraBest=Math.max(stats.ultraBest,best.ultra);if(score>=50000)award('ultra50k');}
  }
  saveBest();saveStats();
  if(mode!=='zen'||E.pieces>0)addHistory(h);   // пустую сессию «Дзена» не записываем
  if(won||(mode==='ultra'&&reason==='time')){sfx.win();vib([40,40,40,40,120]);}
  else if(mode!=='zen'){sfx.over();vib([80,60,80]);}
  if(show)showOver(mode,kind,reason,rec);
  refreshMenuStats();
}
/* «Дзен» не заканчивается сам: сессию завершает игрок (кнопка в паузе), а «Заново» и «В меню» записывают её тихо */
function endZen(show){
  if(!E||E.mode!=='zen'||G.recorded)return;
  E.state='over';E.finish={kind:'over',reason:'end'};E.endTime=E.time;
  finishGame('over','end',show);
}
function togglePause(force){
  if(!E||E.state==='over'||E.state==='won')return;
  G.paused=force!==undefined?force:!G.paused;
  $('#btnPauseFinish').hidden=E.mode!=='zen';
  $('#pauseOverlay').hidden=!G.paused;
  if(G.paused){music.stop();E.releaseAll();swipe=null;padReleaseAll();hideTopToast();}else music.start(E.level,E.mode==='zen');
}
/* Пауза — общая для классики и Block Blast (у Blast нет таймеров, пауза = меню с «В меню») */
function pauseOpen(){return !$('#pauseOverlay').hidden;}
function openPause(){
  if(currentScreen==='classic'){togglePause(true);return;}
  if(currentScreen==='blast'&&blast.board&&!blast.over){cancelBlastDrag();$('#btnPauseFinish').hidden=true;$('#pauseOverlay').hidden=false;hideTopToast();}
}
function resumeGame(){
  if(currentScreen==='classic')togglePause(false);
  else $('#pauseOverlay').hidden=true;
}
function restartGame(){
  if(currentScreen==='blast'){startBlast();return;}
  if(E&&E.mode==='zen')endZen(false);
  startClassic(G.mode);
}
/* Выход в меню. Раньше «В меню» вызывал togglePause(false) → music.start(): «Коробейники» играли в меню */
function quitToMenu(){
  if(currentScreen==='classic'&&E&&E.mode==='zen')endZen(false);
  music.stop();
  G.paused=false;E=null;swipe=null;padReleaseAll();
  cancelBlastDrag();
  $('#pauseOverlay').hidden=true;hideOver();
  showScreen('menu');refreshMenuStats();
}
