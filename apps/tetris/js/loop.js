'use strict';
/* ==================== ФОН ==================== */
const bgC=$('#bgFx'); let bgX,bgPieces=[];
function sizeBg(){bgX=setupCanvas(bgC,window.innerWidth,window.innerHeight);}
function newBgPiece(){
  const types=TE.TYPES;
  return{type:types[Math.floor(Math.random()*types.length)],x:Math.random()*bgC._w,y:Math.random()*bgC._h,s:14+Math.random()*18,vy:0.015+Math.random()*0.045,a:0.04+Math.random()*0.09};
}
function drawOrb(x,y,r,color,a){
  const g=bgX.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,alphaC(color,a));g.addColorStop(1,alphaC(color,0));
  bgX.fillStyle=g;bgX.fillRect(x-r,y-r,r*2,r*2);
}
function bgDraw(dt,ts){
  if(compact&&currentScreen==='classic')return;
  const W=bgC._w,H=bgC._h;
  bgX.clearRect(0,0,W,H);
  const t=ts*0.00012;
  const R=Math.max(W,H);
  drawOrb(W*(0.22+0.1*Math.sin(t*1.3)),H*(0.28+0.12*Math.cos(t)),R*0.42,THEME.accent,0.09);
  drawOrb(W*(0.78+0.12*Math.cos(t*0.9)),H*(0.72+0.1*Math.sin(t*1.1)),R*0.46,THEME.accent2,0.07);
  drawOrb(W*(0.5+0.15*Math.sin(t*0.7)),H*(0.12+0.08*Math.cos(t*0.8)),R*0.3,THEME.pieces.T,0.05);
  bgX.strokeStyle='rgba(255,255,255,0.026)';bgX.lineWidth=1;
  const off=(ts*0.008)%64;
  bgX.beginPath();
  for(let x=-64+off;x<W;x+=64){bgX.moveTo(x,0);bgX.lineTo(x,H);}
  for(let y=-64+off;y<H;y+=64){bgX.moveTo(0,y);bgX.lineTo(W,y);}
  bgX.stroke();
  for(const p of bgPieces){
    p.y+=p.vy*dt;
    if(p.y>H+130){Object.assign(p,newBgPiece());p.y=-130;}
    const m=TE.SHAPES[p.type][0];
    bgX.globalAlpha=p.a;bgX.fillStyle=THEME.pieces[p.type];
    for(let yy=0;yy<m.length;yy++)for(let xx=0;xx<m[yy].length;xx++)if(m[yy][xx]){
      roundRect(bgX,p.x+xx*p.s,p.y+yy*p.s,p.s-2,p.s-2,4);bgX.fill();
    }
  }
  bgX.globalAlpha=1;
}

/* ==================== ГЛАВНЫЙ ЦИКЛ ==================== */
let lastT=performance.now();
function loop(ts){
  const dt=Math.max(0,Math.min(50,ts-lastT));lastT=ts;
  isCompact();
  bgDraw(dt,ts);
  if(currentScreen==='classic'){if(!G.paused&&!modalOpen)classicUpdate(dt);classicDraw(ts);}
  else if(currentScreen==='blast'){blastUpdate(dt);blastDraw();drawDragLayer();}
  requestAnimationFrame(loop);
}
