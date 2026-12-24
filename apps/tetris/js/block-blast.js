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
const blast={board:null,pieces:[],score:0,lines:0,combo:0,maxCombo:0,over:false,drag:null,particles:[],floaters:[],startTs:0,playMs:0};
const BTOT=BSHAPES.reduce((s,x)=>s+x.w,0);
function pickShape(){let r=Math.random()*BTOT;for(const s of BSHAPES){if((r-=s.w)<0)return s.m.map(row=>row.slice());}return BSHAPES[0].m.map(r2=>r2.slice());}
function newPieces(){
  const n=palette().length;
  blast.pieces=[0,1,2].map(()=>({m:pickShape(),ci:Math.floor(Math.random()*n),used:false}));
  drawTray();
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
function placePiece(idx,r,c){
  const p=blast.pieces[idx];let cells=0;
  for(let y=0;y<p.m.length;y++)for(let x=0;x<p.m[y].length;x++){
    if(!p.m[y][x])continue;
    blast.board[r+y][c+x]=p.ci;cells++;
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
      for(let i=0;i<4;i++)blast.particles.push({x:x*BCELL+BCELL/2,y:y*BCELL+BCELL/2,vx:(Math.random()-0.5)*0.36,vy:(Math.random()-0.8)*0.36,t:0,life:500+Math.random()*300,color:col,s:3+Math.random()*4});
      blast.board[y][x]=null;
    });
    addFloater(blast,'+'+fmt(gained),THEME.accent);
    if(blast.combo>1)addFloater(blast,'КОМБО ×'+blast.combo,'#ffd60a');
  }else blast.combo=0;
  if(blast.pieces.every(pp=>pp.used))newPieces();else drawTray();
  const remain=blast.pieces.filter(pp=>!pp.used);
  if(!remain.some(pp=>anyFit(pp.m)))endBlast();
  updateBlastHUD();
}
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
    const cs=Math.min(20,(W-14)/w,(H-14)/h);
    const ox=(W-w*cs)/2,oy=(H-h*cs)/2;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(m[y][x])drawBlock(ctx,ox+x*cs,oy+y*cs,cs,pal[p.ci]);
  });
}
function blastUpdate(dt){
  updateFx(blast,dt);
  if(blast.board&&!blast.over&&!pauseOpen())blast.playMs+=dt;   // время партии — без паузы
}
function blastDraw(){
  const ctx=bctx,W=blastCv._w,H=blastCv._h;
  const pal=palette();
  ctx.clearRect(0,0,W,H);
  for(let y=0;y<BS;y++)for(let x=0;x<BS;x++){
    const px=x*BCELL,py=y*BCELL;
    ctx.fillStyle=(x+y)%2?THEME.cellBg:'rgba(255,255,255,0.015)';
    roundRect(ctx,px+2,py+2,BCELL-4,BCELL-4,7);ctx.fill();
    if(blast.board&&blast.board[y][x]!=null)drawBlock(ctx,px+2,py+2,BCELL-4,pal[blast.board[y][x]]);
  }
  const d=blast.drag;
  if(d&&d.targetR!==undefined){
    const m=d.p.m;
    for(let y=0;y<m.length;y++)for(let x=0;x<m[y].length;x++){
      if(!m[y][x])continue;
      const px=(d.targetC+x)*BCELL+2,py=(d.targetR+y)*BCELL+2;
      ctx.fillStyle=d.valid?alphaC(pal[d.p.ci],0.45):'rgba(255,80,90,0.35)';
      roundRect(ctx,px,py,BCELL-4,BCELL-4,7);ctx.fill();
      if(d.valid){ctx.strokeStyle=alphaC(pal[d.p.ci],0.9);ctx.lineWidth=2;roundRect(ctx,px,py,BCELL-4,BCELL-4,7);ctx.stroke();}
    }
  }
  for(const p of blast.particles){
    ctx.globalAlpha=Math.max(0,1-p.t/p.life);
    ctx.fillStyle=p.color;roundRect(ctx,p.x-p.s/2,p.y-p.s/2,p.s,p.s,2);ctx.fill();
  }
  ctx.globalAlpha=1;
  for(const f of blast.floaters){
    const k=f.t/1000;
    ctx.globalAlpha=1-k;
    ctx.font='400 24px "Russo One"';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.shadowColor=f.color;ctx.shadowBlur=14;ctx.fillStyle=f.color;
    ctx.fillText(f.text,W/2,H*0.4-k*40+(f.row||0)*30);
    ctx.shadowBlur=0;
  }
  ctx.globalAlpha=1;
  const vg=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*0.45,W/2,H/2,Math.max(W,H)*0.78);
  vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,0.28)');
  ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
}
function drawDragLayer(){
  dctx.clearRect(0,0,dragCv._w,dragCv._h);
  const d=blast.drag;if(!d||d.px===undefined)return;
  const rect=blastCv.getBoundingClientRect();
  const scale=rect.width/blastCv._w;
  const cs=BCELL*scale;
  const m=d.p.m,w=m[0].length,h=m.length;
  const left=d.px-(w*cs)/2,top=d.py-d.lift-(h*cs)/2;
  const pal=palette();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(m[y][x])drawBlock(dctx,left+x*cs,top+y*cs,cs,pal[d.p.ci]);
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
function cancelBlastDrag(){blast.drag=null;$$('.tray-slot').forEach(s=>s.classList.remove('dragging'));}
document.addEventListener('pointermove',e=>{if(blast.drag&&e.pointerId===blast.drag.pointerId)onDragMove(e);});
document.addEventListener('pointerup',e=>{
  const d=blast.drag;if(!d||e.pointerId!==d.pointerId)return;
  cancelBlastDrag();
  if(d.valid&&currentScreen==='blast'&&!blast.over&&!pauseOpen())placePiece(d.idx,d.targetR,d.targetC);
});
document.addEventListener('pointercancel',cancelBlastDrag);
$$('#blastTray .tray-slot').forEach(slot=>{
  slot.addEventListener('pointerdown',e=>{
    if(blast.over||!blast.board||pauseOpen())return;
    const i=+slot.dataset.i;const p=blast.pieces[i];
    if(!p||p.used)return;
    e.preventDefault();
    /* захват указателя: pointerup придёт, даже если палец/мышь отпустили за пределами лотка или окна */
    try{slot.setPointerCapture(e.pointerId);}catch(err){}
    blast.drag={idx:i,p,pointerId:e.pointerId,valid:false,lift:24};
    slot.classList.add('dragging');
    onDragMove(e);
  });
});
function updateBlastHUD(){
  const sc=$('#bScore');
  if(sc.textContent!==fmt(blast.score)){sc.textContent=fmt(blast.score);popEl(sc);}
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
  blast.particles=[];blast.floaters=[];blast.drag=null;blast.startTs=performance.now();blast.playMs=0;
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
  showOver('blast','over','',rec);
}
