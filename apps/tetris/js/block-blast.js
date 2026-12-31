'use strict';
/* ==================== BLOCK BLAST ==================== */
const blastCv=$('#blastCanvas'); let bctx=setupCanvas(blastCv,BS*BCELL,BS*BCELL,1);
const dragCv=$('#dragLayer'); let dctx;
const BSHAPES=[
  {m:[[1]],w:3},
  {m:[[1,1]],w:4},{m:[[1],[1]],w:4},
  {m:[[1,1,1]],w:4},{m:[[1],[1],[1]],w:4},
  {m:[[1,1,1,1]],w:3},{m:[[1],[1],[1],[1]],w:3},
  {m:[[1,1,1,1,1]],w:2},{m:[[1],[1],[1],[1],[1]],w:2},
  {m:[[1,1],[1,1]],w:4},
  {m:[[1,1,1],[1,1,1]],w:2},{m:[[1,1],[1,1],[1,1]],w:2},
  {m:[[1,1,1],[1,1,1],[1,1,1]],w:1},
  {m:[[1,0],[1,1]],w:3},{m:[[0,1],[1,1]],w:3},{m:[[1,1],[1,0]],w:3},{m:[[1,1],[0,1]],w:3},
  {m:[[1,0,0],[1,0,0],[1,1,1]],w:2},{m:[[1,1,1],[1,0,0],[1,0,0]],w:2},
  {m:[[1,1,1],[0,0,1],[0,0,1]],w:2},{m:[[0,0,1],[0,0,1],[1,1,1]],w:2},
  {m:[[1,0],[1,0],[1,1]],w:2},{m:[[1,1],[1,0],[1,0]],w:2},
  {m:[[1,1],[0,1],[0,1]],w:2},{m:[[0,1],[0,1],[1,1]],w:2},
  {m:[[1,1,1],[0,1,0]],w:2},{m:[[0,1,0],[1,1,1]],w:2},
  {m:[[1,0],[1,1],[1,0]],w:2},{m:[[0,1],[1,1],[0,1]],w:2},
  {m:[[0,1,1],[1,1,0]],w:2},{m:[[1,1,0],[0,1,1]],w:2},
  {m:[[1,0],[1,1],[0,1]],w:2},{m:[[0,1],[1,1],[1,0]],w:2}
];
const blast={board:null,pieces:[],score:0,lines:0,combo:0,maxCombo:0,over:false,drag:null,particles:[],floaters:[],startTs:0,playMs:0,
  placed:[],gone:[],back:null,trayT:0,shown:0,clock:0};   // анимации: постановка, исчезновение, возврат в лоток, раздача, счёт
const BTOT=BSHAPES.reduce((s,x)=>s+x.w,0);
function pickShape(){let r=Math.random()*BTOT;for(const s of BSHAPES){if((r-=s.w)<0)return s.m.map(row=>row.slice());}return BSHAPES[0].m.map(r2=>r2.slice());}
function newPieces(){
  const n=palette().length;
  blast.pieces=[0,1,2].map(()=>({m:pickShape(),ci:Math.floor(Math.random()*n),used:false}));
  blast.trayT=CALM?0:1;drawTray();
}
function canPlace(m,r,c){
  for(let y=0;y<m.length;y++)for(let x=0;x<m[y].length;x++){
    if(!m[y][x])continue;
    const bx=c+x,by=r+y;
    if(bx<0||bx>=BS||by<0||by>=BS)return false;
    if(blast.board[by][bx]!=null)return false;
  }
  return true;
}
function anyFit(m){for(let r=0;r<=BS-m.length;r++)for(let c=0;c<=BS-m[0].length;c++)if(canPlace(m,r,c))return true;return false;}
function placePiece(idx,r,c,from){   // from — где фигура была видна в момент отпускания (в координатах поля)
  const p=blast.pieces[idx];let cells=0;
  const dx=from&&!CALM?from.x-c*BCELL:0,dy=from&&!CALM?from.y-r*BCELL:0;
  for(let y=0;y<p.m.length;y++)for(let x=0;x<p.m[y].length;x++){
    if(!p.m[y][x])continue;
    blast.board[r+y][c+x]=p.ci;cells++;blast.placed.push({x:c+x,y:r+y,dx,dy,t:0});
  }
  p.used=true;blast.score+=cells;sfx.place();vib(10);
  const rows=[],cols=[];
  for(let y=0;y<BS;y++)if(blast.board[y].every(v=>v!=null))rows.push(y);
  for(let x=0;x<BS;x++){let full=true;for(let y=0;y<BS;y++)if(blast.board[y][x]==null){full=false;break;}if(full)cols.push(x);}
  const n=rows.length+cols.length;
  if(n>0){
    blast.combo++;blast.maxCombo=Math.max(blast.maxCombo,blast.combo);
    const gained=100*n*blast.combo;
    blast.score+=gained;blast.lines+=n;
    stats.blastLines+=n;saveStats();
    if(stats.blastLines>=50)award('blast50');
    sfx.clear();if(blast.combo>1)sfx.combo();
    vib([20,30,20]);
    const set=new Set();
    rows.forEach(y=>{for(let x=0;x<BS;x++)set.add(y*BS+x);});
    cols.forEach(x=>{for(let y=0;y<BS;y++)set.add(y*BS+x);});
    const pal=palette();
    set.forEach(k=>{
      const y=Math.floor(k/BS),x=k%BS;const col=pal[blast.board[y][x]]||'#fff';
      const wait=Math.hypot(x-c-p.m[0].length/2+.5,y-r-p.m.length/2+.5)*28;   // волна от поставленной фигуры
      blast.gone.push({x,y,color:col,t:-wait,spin:Math.random()<.5?-1:1});
      if(!CALM)for(let i=0;i<4;i++)blast.particles.push({x:x*BCELL+BCELL/2,y:y*BCELL+BCELL/2,vx:(Math.random()-0.5)*0.36,vy:(Math.random()-0.8)*0.36,t:-wait,life:500+Math.random()*300,color:col,s:3+Math.random()*4});
      blast.board[y][x]=null;
    });
    blast.placed=blast.placed.filter(q=>blast.board[q.y][q.x]!=null);
    addFloater(blast,'+'+fmt(gained),THEME.accent);
    if(blast.combo>1)addFloater(blast,'КОМБО ×'+blast.combo,'#ffd60a');
  }else blast.combo=0;
  if(blast.pieces.every(pp=>pp.used))newPieces();else drawTray();
  const remain=blast.pieces.filter(pp=>!pp.used);
  if(!remain.some(pp=>anyFit(pp.m)))endBlast();
  updateBlastHUD();
}
const trayCell=m=>Math.min(20,82/m[0].length,82/m.length);
function drawTray(){
  const pal=palette();
  $$('#blastTray .tray-slot').forEach((slot,i)=>{
    const cv=slot.querySelector('canvas');
    /* с учётом devicePixelRatio — на телефонах фигуры в лотке были размытыми */
    const ctx=cv._ctx||(cv._ctx=setupCanvas(cv,96,96));
    const W=96,H=96;
    ctx.clearRect(0,0,W,H);
    const p=blast.pieces[i];
    slot.classList.toggle('used',!p||p.used);
    if(!p||p.used)return;
    const m=p.m,w=m[0].length,h=m.length;
    if((blast.drag&&blast.drag.idx===i)||(blast.back&&blast.back.idx===i))return;   // фигура сейчас в руке или летит обратно
    const k=clamp((1-blast.trayT)*1.6-i*.3,0,1),cs=trayCell(m)*Math.max(.01,easeBack(k));
    const ox=(W-w*cs)/2,oy=(H-h*cs)/2;
    ctx.globalAlpha=blast.board&&!anyFit(m)?.35:1;   // не помещается никуда — бледная
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(m[y][x])drawBlock(ctx,ox+x*cs,oy+y*cs,cs,pal[p.ci]);
    ctx.globalAlpha=1;
  });
}
function blastUpdate(dt){
  updateFx(blast,dt);
  blast.clock+=dt;
  blast.placed=blast.placed.filter(q=>(q.t+=dt)<300);
  blast.gone=blast.gone.filter(q=>(q.t+=dt)<360);
  if(blast.trayT>0){blast.trayT=Math.max(0,blast.trayT-dt/420);drawTray();}
  const d=blast.drag,b=blast.back;
  if(d&&d.px!==undefined){   // фигура вырастает из лотка и мягко догоняет палец
    const g=dragGoal(d),q=CALM?.01:1;
    d.vx=glide(d.vx,g.x,dt,20*q,.2);d.vy=glide(d.vy,g.y,dt,20*q,.2);d.vc=glide(d.vc,g.cs,dt,45*q,.1);
  }
  if(b&&(b.t+=dt)>=(CALM?1:230)){blast.back=null;drawTray();}
  if(blast.shown!==blast.score){
    blast.shown=CALM||blast.score<blast.shown?blast.score:Math.min(blast.score,blast.shown+Math.max(1,Math.round((blast.score-blast.shown)*(1-Math.exp(-dt/90)))));
    $('#bScore').textContent=fmt(blast.shown);
  }
  if(blast.board&&!blast.over&&!pauseOpen())blast.playMs+=dt;   // время партии — без паузы
}
function blastDraw(){
  const ctx=bctx,W=blastCv._w,H=blastCv._h;
  const pal=palette();
  ctx.clearRect(0,0,W,H);
  drawField(ctx,blastCv,BS,BS,BCELL,7);
  const d=blast.drag,hot=d&&d.valid?blastLines(d.p.m,d.targetR,d.targetC):null;   // линии, которые взорвутся, если отпустить
  const late=[],Z=BCELL-3,rad=THEME.style?0:8;
  const cell=(x,y,q)=>{
    let X=x*BCELL+1.5,Y=y*BCELL+1.5,z=1;
    if(q){const e=1-easeOut(Math.min(1,q.t/110)),k=(q.t-80)/220;X+=q.dx*e;Y+=q.dy*e;if(k>0&&!CALM)z=1+.13*Math.sin(Math.PI*2*k)*(1-k);}   // долетает и пружинит
    const lit=hot&&hot.has(y*BS+x),s=Z*z,o=(Z-s)/2;
    drawBlock(ctx,X+o,Y+o,s,pal[lit?d.p.ci:blast.board[y][x]]);
    if(lit){ctx.fillStyle=`rgba(255,255,255,${(.26+(CALM?0:.16*Math.sin(blast.clock/110))).toFixed(3)})`;roundRect(ctx,X,Y,Z,Z,rad);ctx.fill();}
  };
  if(blast.board)for(let y=0;y<BS;y++)for(let x=0;x<BS;x++)if(blast.board[y][x]!=null){
    const q=blast.placed.find(p=>p.x===x&&p.y===y);
    if(q)late.push([x,y,q]);else cell(x,y);
  }
  if(d&&d.targetR!==undefined){
    const m=d.p.m;
    for(let y=0;y<m.length;y++)for(let x=0;x<m[y].length;x++){
      if(!m[y][x])continue;
      const px=(d.targetC+x)*BCELL+2,py=(d.targetR+y)*BCELL+2;
      if(d.valid){ctx.globalAlpha=.45;drawBlock(ctx,px-.5,py-.5,Z,pal[d.p.ci]);ctx.globalAlpha=1;}
      else{ctx.fillStyle='rgba(255,80,90,0.3)';roundRect(ctx,px,py,BCELL-4,BCELL-4,rad);ctx.fill();}
    }
  }
  late.forEach(q=>cell(...q));
  for(const q of blast.gone){
    if(q.t<0)drawBlock(ctx,q.x*BCELL+1.5,q.y*BCELL+1.5,Z,q.color);
    else drawVanish(ctx,q.x*BCELL+1.5,q.y*BCELL+1.5,Z,q.color,q.t/360,q.spin);
  }
  drawParticles(ctx,blast.particles);
  drawFloaters(ctx,blast.floaters,W,H*.4,28);
}
/* клетки линий, которые заполнит фигура m в (r,c); null — ни одной */
function blastLines(m,r,c){
  const has=(x,y)=>blast.board[y][x]!=null||!!(m[y-r]&&m[y-r][x-c]),set=new Set(),all=[...Array(BS).keys()];
  for(const i of all){
    if(all.every(x=>has(x,i)))all.forEach(x=>set.add(i*BS+x));
    if(all.every(y=>has(i,y)))all.forEach(y=>set.add(y*BS+i));
  }
  return set.size?set:null;
}
/* куда должна прийти фигура в руке: левый верхний угол и размер клетки на экране */
function dragGoal(d){
  const cs=BCELL*blastCv.getBoundingClientRect().width/blastCv._w;
  return{cs,x:d.px-d.p.m[0].length*cs/2,y:d.py-d.lift-d.p.m.length*cs/2};
}
function drawDragLayer(){
  dctx.clearRect(0,0,dragCv._w,dragCv._h);
  const pal=palette(),put=(p,X,Y,cs,shadow)=>p.m.forEach((row,y)=>row.forEach((v,x)=>{
    if(!v)return;
    if(shadow){dctx.fillStyle='rgba(0,0,0,.3)';roundRect(dctx,X+x*cs+2,Y+y*cs+cs*.16,cs-4,cs-2,THEME.style?0:cs*.2);dctx.fill();}
    else drawBlock(dctx,X+x*cs,Y+y*cs,cs,pal[p.ci]);
  }));
  const d=blast.drag,b=blast.back;
  if(d&&d.px!==undefined){put(d.p,d.vx,d.vy,d.vc,true);put(d.p,d.vx,d.vy,d.vc);}
  if(b){const e=easeOut(Math.min(1,b.t/230)),t=trayPos(b.idx),m=(u,v)=>u+(v-u)*e;put(b.p,m(b.x,t.x),m(b.y,t.y),m(b.cs,t.cs));}
}
/* где фигура лежит в лотке (в координатах экрана) */
function trayPos(i){
  const m=blast.pieces[i].m,q=$$('#blastTray .tray-slot')[i].querySelector('canvas').getBoundingClientRect(),cs=trayCell(m)*q.width/96;
  return{cs,x:q.left+(q.width-m[0].length*cs)/2,y:q.top+(q.height-m.length*cs)/2};
}
function onDragMove(e){
  const d=blast.drag;if(!d)return;
  d.px=e.clientX;d.py=e.clientY;
  d.lift=e.pointerType==='touch'?70:24;
  const rect=blastCv.getBoundingClientRect();
  const scale=rect.width/blastCv._w;
  const cs=BCELL*scale;
  const m=d.p.m,w=m[0].length,h=m.length;
  const left=e.clientX-rect.left-(w*cs)/2;
  const top=e.clientY-rect.top-d.lift-(h*cs)/2;
  d.targetC=Math.round(left/cs);d.targetR=Math.round(top/cs);
  d.valid=canPlace(m,d.targetR,d.targetC);
}
function cancelBlastDrag(){
  const d=blast.drag;blast.drag=null;
  if(d&&d.vx!==undefined&&blast.pieces[d.idx]===d.p&&!d.p.used){blast.back={idx:d.idx,p:d.p,x:d.vx,y:d.vy,cs:d.vc,t:0};drawTray();}   // не поставили — летит обратно
  $$('.tray-slot').forEach(s=>s.classList.remove('dragging'));}
document.addEventListener('pointermove',e=>{if(blast.drag&&e.pointerId===blast.drag.pointerId)onDragMove(e);});
document.addEventListener('pointerup',e=>{
  const d=blast.drag;if(!d||e.pointerId!==d.pointerId)return;
  cancelBlastDrag();
  if(d.valid&&currentScreen==='blast'&&!blast.over&&!pauseOpen()){
    const q=blastCv.getBoundingClientRect(),k=blastCv._w/q.width;
    blast.back=null;placePiece(d.idx,d.targetR,d.targetC,{x:(d.vx-q.left)*k,y:(d.vy-q.top)*k});
  }
});
document.addEventListener('pointercancel',e=>{if(blast.drag&&e.pointerId===blast.drag.pointerId)cancelBlastDrag();});
$$('#blastTray .tray-slot').forEach(slot=>{
  slot.addEventListener('pointerdown',e=>{
    if(blast.over||!blast.board||pauseOpen()||blast.drag)return;   // фигура уже в руке — второй палец её не подменяет
    const i=+slot.dataset.i;const p=blast.pieces[i];
    if(!p||p.used)return;
    e.preventDefault();
    /* захват указателя: pointerup придёт, даже если палец/мышь отпустили за пределами лотка или окна */
    try{slot.setPointerCapture(e.pointerId);}catch(err){}
    blast.back=null;
    const t=trayPos(i);
    blast.drag={idx:i,p,pointerId:e.pointerId,valid:false,lift:24,vx:t.x,vy:t.y,vc:t.cs};
    slot.classList.add('dragging');
    onDragMove(e);drawTray();
  });
});
function updateBlastHUD(){
  if(blast.score-blast.shown>=50)popEl($('#bScore'));   // сами очки набегают в blastUpdate
  $('#bBest').textContent=fmt(Math.max(best.blast,blast.score));
  $('#bLines').textContent=blast.lines;
  const cw=$('#bComboWrap');
  if(blast.combo>=2){cw.hidden=false;$('#bCombo').textContent='×'+blast.combo;}else cw.hidden=true;
}
function startBlast(){
  music.stop();E=null;
  lastMode='blast';
  blast.board=Array.from({length:BS},()=>Array(BS).fill(null));
  blast.score=0;blast.lines=0;blast.combo=0;blast.maxCombo=0;blast.over=false;
  blast.particles=[];blast.floaters=[];blast.drag=null;blast.back=null;blast.placed=[];blast.gone=[];blast.shown=0;$('#bScore').textContent='0';blast.startTs=performance.now();blast.playMs=0;
  stats.games++;award('first_game');if(stats.games>=10)award('games10');if(stats.games>=50)award('games50');
  saveStats();
  $('#pauseOverlay').hidden=true;hideOver();showScreen('blast');sessionAch=[];
  newPieces();updateBlastHUD();
}
function endBlast(){
  blast.over=true;sfx.over();vib([80,60,80]);
  const dur=Math.round(blast.playMs/1000);
  stats.score+=blast.score;stats.playTime+=dur;saveStats();
  const rec=blast.score>best.blast;
  if(rec){best.blast=blast.score;saveBest();}
  addHistory({mode:'blast',score:blast.score,lines:blast.lines,combo:blast.maxCombo,dur});
  KuArcade.finish('done',{score:blast.score,mode:'blast'});
  showOver('blast','over','',rec);
}
