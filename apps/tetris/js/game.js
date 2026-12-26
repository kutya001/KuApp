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
/* толщина рамки поля с обеих сторон: в неоне 3+3 и линия 1+1, в оригинальной — кирпич/корпус */
const frameW=()=>isOriginal()?16:8;
/* масштаб поля Тетриса: в компактной раскладке берём реальное место, которое осталось сетке между шапкой,
   кнопками и подсказкой; на компьютере — окно минус шапка/поля (и минус экранные кнопки, если включены) */
function classicScale(){
  const isMobile=isCompact();
  const lay=$('#classicLayout');
  const pad=padShown(), side=pad&&SIDE_PAD_MQ.matches;
  let availH,availW;
  if(isMobile&&currentScreen==='classic'&&lay.clientHeight>0){
    availH=lay.clientHeight-frameW();
    availW=lay.clientWidth-2*58-2*4-frameW();
  }else if(isMobile){availH=window.innerHeight-124-(pad&&!side?126:0);availW=window.innerWidth-144;}
  else{availH=window.innerHeight-185-(pad?padHeight()+8:0);availW=window.innerWidth-390;}
  if(side)availW=Math.min(availW,window.innerWidth-2*(padClusterW()+16)-2*58-2*4-frameW());   // кнопки по бокам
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
const G={mode:'marathon',paused:false,recorded:false,particles:[],floaters:[],trails:[],lockFlash:null,flashT:0,
  vis:null,cols:null,drop:null,wave:null,shown:0,nextT:0,holdT:0,nextKey:''};   // плавность: см. smoothUpdate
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
  G.particles=[];G.floaters=[];G.trails=[];G.lockFlash=null;G.flashT=0;G.vis=null;G.cols=null;G.drop=null;G.wave=null;G.shown=0;G.nextT=0;G.holdT=0;G.nextKey='';G.paused=false;G.recorded=false;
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
        if(e.dist>0)for(let x=0;x<e.m[0].length;x++){   // световой след — по одному на столбец фигуры
          const top=e.m.findIndex(r=>r[x]);if(top<0)continue;
          let bot=top;e.m.forEach((r,y)=>{if(r[x])bot=y;});
          G.trails.push({x:(e.x+x)*CELL,y0:(e.y0+top-E.hidden)*CELL,y1:(e.y1+top-E.hidden)*CELL,t:0,life:300,color:cellColor(e.type)});
          dust(e.x+x,e.y1+bot-E.hidden+1,cellColor(e.type));
        }
        sfx.hard();vib(10);shakeBoard();hud=true;break;
      case 'hold':sfx.hold();G.holdT=CALM?0:1;break;
      case 'spawn':{const k=E.queue.join('');if(k!==G.nextKey){G.nextT=G.nextKey&&!CALM?1:0;G.nextKey=k;}drawNext();drawHold();break;}
      case 'lock':sfx.lock();vib(15);G.drop=null;G.lockFlash={cells:e.cells.filter(c=>c.y>=E.hidden),t:0};hud=true;break;
      case 'clear':onClear(e);hud=true;break;
      case 'level':
        sfx.levelup();G.wave={t:0,color:THEME.accent2};music.setLevel(e.level);addFloater(G,'УРОВЕНЬ '+e.level+'!',THEME.accent2);
        if(e.level>=10)award('lvl10');hud=true;break;
      case 'garbage':hud=true;break;
      case 'zen':G.drop={off:Array(E.total).fill(e.rows),t:0};addFloater(G,'🧘 −'+e.rows+' '+plural(e.rows,'ряд','ряда','рядов'),THEME.accent);G.flashT=Math.max(G.flashT,0.7);sfx.zen();break;
      case 'won':case 'over':finishGame(e.t,e.reason,true);break;
    }
  }
  if(hud)updateHUD();
}
function onClear(e){
  const n=e.n,ts=e.tspin;
  if(n){sfx.clear();if(n===4){sfx.tetris();shakeBoard();G.wave={t:0,color:THEME.accent};}spawnClearParticles(e.rows);dropPlan(e.rows);popScore=true;}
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

/* ---------- плавность ----------
   Движок ходит целыми клетками, а на экране фигура, ряды и очки доезжают до своих мест за доли секунды.
   На правила это не влияет: движок про показ не знает. Всё считается по времени, а не по кадрам. */
const CALM=window.matchMedia('(prefers-reduced-motion:reduce)').matches;
const easeOut=k=>1-Math.pow(1-k,3), easeBack=k=>{k-=1;return 1+2.6*k*k*k+1.6*k*k;};
const glide=(v,to,dt,tau,eps)=>{const n=to+(v-to)*Math.exp(-dt/tau);return Math.abs(n-to)<(eps||.004)?to:n;};
let popScore=false;
/* на сколько рядов опустится каждый ряд, когда очищенные исчезнут */
function dropPlan(rows){
  const off=Array(E.total).fill(0);let to=E.total-1;
  for(let y=E.total-1;y>=0;y--)if(!rows.includes(y)){off[to]=to-y;to--;}
  for(;to>=0;to--)off[to]=rows.length;
  G.drop={off,t:0,wait:true};      // ждём конца вспышки
}
function smoothUpdate(dt){
  const c=E.cur;
  if(G.drop){
    if(G.drop.wait){if(E.state!=='clearing')G.drop.wait=false;}
    else if((G.drop.t+=dt)>=DROP_MS||CALM)G.drop=null;
  }
  if(!c)G.vis=null;
  else{
    let v=G.vis;
    if(!v||v.ref!==c)v=G.vis={ref:c,x:c.x,y:c.y-(CALM?0:.55),rot:c.rot,ang:0,a:CALM?1:0};
    if(v.rot!==c.rot){const d=(c.rot-v.rot+4)%4;v.ang+=CALM?0:d===1?-Math.PI/2:d===3?Math.PI/2:Math.PI;v.rot=c.rot;}
    const q=CALM?.01:1;
    v.x=clamp(glide(v.x,c.x,dt,26*q),c.x-1.6,c.x+1.6);v.y=clamp(glide(v.y,c.y,dt,34*q),c.y-1.2,c.y+1.2);
    v.ang=glide(v.ang,0,dt,30*q,.01);v.a=glide(v.a,1,dt,45*q,.02);
  }
  if(G.wave&&(G.wave.t+=dt)>=600)G.wave=null;
  if(G.nextT>0){G.nextT=Math.max(0,G.nextT-dt/240);drawNext();}
  if(G.holdT>0){G.holdT=Math.max(0,G.holdT-dt/220);drawHold();}
  if(G.shown!==E.score){
    G.shown=CALM||E.score<G.shown?E.score:Math.min(E.score,G.shown+Math.max(1,Math.round((E.score-G.shown)*(1-Math.exp(-dt/80)))));
    showScore();
  }
}
const DROP_MS=190;
function rowShift(y){   // смещение ряда вверх (в клетках), пока он падает: разгон, как под тяжестью
  const d=G.drop;if(!d||d.wait||!d.off[y])return 0;
  const k=Math.min(1,d.t/DROP_MS);return d.off[y]*(1-k*k);
}
function dust(cx,cy,color){
  if(CALM)return;
  for(let i=0;i<5;i++)G.particles.push({x:(cx+Math.random())*CELL,y:cy*CELL-2,vx:(Math.random()-.5)*.16,vy:-Math.random()*.09,g:.0002,t:0,life:260+Math.random()*220,color:i%2?'#ffffff':color,s:2+Math.random()*3});
}
function classicUpdate(dt){
  if(E){E.update(dt);handleEvents();smoothUpdate(dt);}
  updateFx(G,dt);
  if(E&&(E.mode==='sprint'||E.mode==='ultra'||E.mode==='dig'||E.mode==='zen'))updateTimer();
}
function updateFx(o,dt){
  for(let i=o.particles.length-1;i>=0;i--){
    const p=o.particles[i];p.t+=dt;
    if(p.t>=p.life){o.particles.splice(i,1);continue;}
    if(p.t<0)continue;   // ещё не вылетела: волна очистки до клетки не дошла
    p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=(p.g||0.0012)*dt;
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
/* очистка идёт от середины ряда к краям: когда (доля времени очистки) начинает исчезать клетка столбца x */
const clearDelay=x=>.12+.42*Math.abs((x+.5)/E.cols-.5)*2;
function spawnClearParticles(rows){
  if(CALM)return;
  for(const r of rows)for(let x=0;x<E.cols;x++){
    const col=cellColor(E.board[r][x]);
    for(let i=0;i<4;i++)G.particles.push({
      x:x*CELL+16,y:(r-E.hidden)*CELL+16,
      vx:(Math.random()-0.5)*0.32,vy:(Math.random()-0.75)*0.32,
      t:-clearDelay(x)*TE.CLEAR_MS,life:550+Math.random()*350,color:col,s:3+Math.random()*5
    });
  }
}

/* ---------- отрисовка ---------- */
/* Блок рисуется один раз на цвет и размер и дальше копируется картинкой: детальнее прежнего и при этом быстрее.
   Свечение — отдельная картинка с полями в полклетки. */
const blockCache=new Map();
function cached(key,size,paint){
  let c=blockCache.get(key);if(c)return c;
  if(blockCache.size>400)blockCache.clear();
  c=document.createElement('canvas');c.width=c.height=size;paint(c.getContext('2d'));
  blockCache.set(key,c);return c;
}
/* Классические блоки: brick — плотный квадрат с фаской; pocket — узоры четырёх оттенков карманной приставки; term — «[ ]» терминала */
const POCKET=['#26320f','#55692f','#8c9d58','#bfcc92'];
function classicBlock(g,s,color){
  const st=THEME.style,box=(c,k)=>{g.fillStyle=c;const m=Math.round(s*k);g.fillRect(m,m,s-2*m,s-2*m);};
  if(st==='term'){
    g.strokeStyle=color;g.lineWidth=Math.max(1,s*.09);g.lineCap='butt';g.beginPath();
    for(const d of [-1,1]){const x=s/2+d*s*.36,q=x-d*s*.17;g.moveTo(q,s*.18);g.lineTo(x,s*.18);g.lineTo(x,s*.82);g.lineTo(q,s*.82);}
    g.stroke();return;
  }
  if(st==='pocket'){
    const P=POCKET,i=Object.values(THEME.pieces).indexOf(color);
    box(P[0],0);
    if(i===0){box(P[1],.1);box(P[2],.3);}
    else if(i===1){box(P[3],.1);box(P[0],.32);}
    else if(i===2){box(P[2],.1);box(P[0],.26);box(P[2],.36);}
    else if(i===3){box(P[2],.1);box(P[1],.28);}
    else if(i===4){box(P[1],.1);box(P[3],.24);box(P[0],.36);}
    else if(i===5){box(P[1],.1);g.fillStyle=P[3];g.fillRect(Math.round(s*.2),Math.round(s*.2),Math.round(s*.26),Math.round(s*.26));}
    else if(i===6){box(P[3],.1);box(P[2],.24);}
    else{box(P[2],.1);g.fillStyle=P[1];g.fillRect(s*.1,s*.46,s*.8,Math.max(1,s*.09));}   // мусор
    return;
  }
  const e=Math.max(1,Math.round(s*.035)),q=Math.round(s*.17),a=e,b=s-e;
  g.fillStyle='#050507';g.fillRect(0,0,s,s);
  const poly=(c,...p)=>{g.fillStyle=c;g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.fill();};
  g.fillStyle=color;g.fillRect(a,a,b-a,b-a);
  poly(shade(color,.58),[a,a],[b,a],[b-q,a+q],[a+q,a+q]);poly(shade(color,.3),[a,a],[a+q,a+q],[a+q,b-q],[a,b]);
  poly(shade(color,-.32),[b,a],[b,b],[b-q,b-q],[b-q,a+q]);poly(shade(color,-.52),[a,b],[a+q,b-q],[b-q,b-q],[b,b]);
  g.fillStyle=shade(color,.75);const h=Math.max(1,Math.round(s*.08));g.fillRect(a+q+h*.6,a+q+h*.6,h*2,h);g.fillRect(a+q+h*.6,a+q+h*.6,h,h*2);   // уголок-блик, как на старых спрайтах
}
function blockSprite(color,s){
  return cached((THEME.style||'')+color+'|'+s,s,g=>{
    if(THEME.style){classicBlock(g,s,color);return;}
    const e=Math.max(.5,s*.03),r=s*.2,q=s*.12,lin=(y0,y1,a,b,m)=>{const l=g.createLinearGradient(0,y0,0,y1);l.addColorStop(0,a);if(m)l.addColorStop(.5,m);l.addColorStop(1,b);return l;};
    g.fillStyle=lin(0,s,shade(color,.55),shade(color,-.55),shade(color,-.05));roundRect(g,e,e,s-2*e,s-2*e,r);g.fill();   // ободок: свет сверху, тень снизу
    g.save();roundRect(g,q,q*.9,s-2*q,s-2*q,r*.72);g.clip();                                        // лицевая грань
    g.fillStyle=lin(q,s-q,shade(color,.3),shade(color,-.2),color);g.fillRect(0,0,s,s);
    const rg=g.createRadialGradient(s*.5,s*.98,0,s*.5,s*.98,s*.6);rg.addColorStop(0,'rgba(255,255,255,.26)');rg.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=rg;g.fillRect(0,0,s,s);
    g.fillStyle=lin(q,s*.52,'rgba(255,255,255,.55)','rgba(255,255,255,.05)');                       // блик-дуга
    g.beginPath();g.moveTo(0,0);g.lineTo(s,0);g.lineTo(s,s*.34);g.quadraticCurveTo(s*.5,s*.56,0,s*.44);g.fill();
    g.restore();
    g.fillStyle='rgba(255,255,255,.85)';g.beginPath();g.ellipse(s*.27,s*.23,s*.085,s*.05,-.5,0,Math.PI*2);g.fill();
    g.strokeStyle='rgba(0,0,0,.28)';g.lineWidth=Math.max(1,s*.025);roundRect(g,e,e,s-2*e,s-2*e,r);g.stroke();
  });
}
function glowSprite(color,s){
  return cached('*'+color+'|'+s,s*2,g=>{
    g.shadowColor=alphaC(color,.85);g.shadowBlur=s*.42;g.fillStyle=alphaC(color,.9);roundRect(g,s*.54,s*.54,s*.92,s*.92,s*.2);g.fill();
  });
}
const pxOf=(ctx,s)=>{const t=ctx.getTransform();return Math.max(4,Math.round(s*Math.hypot(t.a,t.b)));};
function drawBlock(ctx,x,y,s,color){ctx.drawImage(blockSprite(color,pxOf(ctx,s)),x,y,s,s);}
function drawGlow(ctx,x,y,s,color){if(THEME.glow)ctx.drawImage(glowSprite(color,pxOf(ctx,s)),x-s/2,y-s/2,s*2,s*2);}
/* фигура в клетках (px,py); ang — остаток поворота вокруг центра её рамки */
function drawShape(ctx,m,px,py,type,ang){
  const color=cellColor(type),h=m.length*CELL/2,w=m[0].length*CELL/2;
  ctx.save();ctx.translate(px*CELL+w,(py-E.hidden)*CELL+h);if(ang)ctx.rotate(ang);
  for(const f of [drawGlow,drawBlock])for(let y=0;y<m.length;y++)for(let x=0;x<m[y].length;x++)if(m[y][x])f(ctx,x*CELL-w,y*CELL-h,CELL,color);
  ctx.restore();
}
/* светлее на треть, чтобы контур читался на чёрном */
function mixWhite(hex){const c=hexToRgb(hex),f=v=>Math.round(v+(255-v)*.35).toString(16).padStart(2,'0');return'#'+f(c.r)+f(c.g)+f(c.b);}
/* место приземления: общий контур фигуры, а не отдельные клетки */
function drawGhost(ctx,m,px,py,type,ts){
  const color=THEME.ghost||cellColor(type),at=(x,y)=>m[y]&&m[y][x],p=THEME.style?2:3;
  ctx.save();ctx.translate(px*CELL,(py-E.hidden)*CELL);
  ctx.beginPath();
  for(let y=0;y<m.length;y++)for(let x=0;x<m[y].length;x++)if(m[y][x]){
    const l=at(x-1,y)?0:p,r=at(x+1,y)?0:p,t=at(x,y-1)?0:p,b=at(x,y+1)?0:p;
    ctx.rect(x*CELL+l,y*CELL+t,CELL-l-r,CELL-t-b);
  }
  ctx.fillStyle=alphaC(color,THEME.style?.22:.15);ctx.fill();
  ctx.beginPath();
  for(let y=0;y<m.length;y++)for(let x=0;x<m[y].length;x++)if(m[y][x]){
    const L=!at(x-1,y),R=!at(x+1,y),T=!at(x,y-1),B=!at(x,y+1),x0=x*CELL,y0=y*CELL,x1=x0+CELL,y1=y0+CELL;
    const line=(a,b,c,d)=>{ctx.moveTo(a,b);ctx.lineTo(c,d);};
    /* во внутреннем углу линия продолжается за край клетки, чтобы контур замкнулся */
    if(T)line(L?x0+p:x0-(at(x-1,y-1)?p:0),y0+p,R?x1-p:x1+(at(x+1,y-1)?p:0),y0+p);
    if(B)line(L?x0+p:x0-(at(x-1,y+1)?p:0),y1-p,R?x1-p:x1+(at(x+1,y+1)?p:0),y1-p);
    if(L)line(x0+p,T?y0+p:y0-(at(x-1,y-1)?p:0),x0+p,B?y1-p:y1+(at(x-1,y+1)?p:0));
    if(R)line(x1-p,T?y0+p:y0-(at(x+1,y-1)?p:0),x1-p,B?y1-p:y1+(at(x+1,y+1)?p:0));
  }
  ctx.strokeStyle=alphaC(THEME.style==='brick'?mixWhite(color):color,THEME.style?.95:.7+(CALM?0:.18*Math.sin(ts*.006)));ctx.lineWidth=2.2;ctx.lineCap=ctx.lineJoin=THEME.style?'square':'round';ctx.stroke();
  ctx.restore();
}
/* пустое поле: свет сверху, лунки клеток, затемнение по краям. Меняется только с размером и темой — рисуется один раз */
const fields=new WeakMap();
function classicField(g,W,H,cols,rows,cell){
  const st=THEME.style;g.fillStyle=THEME.bg[0];g.fillRect(0,0,W,H);
  if(st==='term'){   // как на первой «Электронике»: точка в каждой пустой клетке
    g.fillStyle='#1f7a39';for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)g.fillRect((x+.5)*cell-1.5,(y+.72)*cell,3,3);
    g.fillStyle='rgba(0,0,0,.28)';for(let y=0;y<H;y+=4)g.fillRect(0,y,W,1.4);
    return;
  }
  g.fillStyle=st==='pocket'?'rgba(38,50,15,.10)':'rgba(255,255,255,.085)';
  for(let x=1;x<cols;x++)g.fillRect(x*cell-.5,0,1,H);
  for(let y=1;y<rows;y++)g.fillRect(0,y*cell-.5,W,1);
  if(st==='pocket'){const l=g.createLinearGradient(0,0,W,H);l.addColorStop(0,'rgba(255,255,255,.14)');l.addColorStop(.5,'rgba(255,255,255,0)');l.addColorStop(1,'rgba(38,50,15,.10)');g.fillStyle=l;g.fillRect(0,0,W,H);}
}
function drawField(ctx,cv,cols,rows,cell,r){
  const key=[cv.width,cv.height,cols,rows,THEME.name].join();let f=fields.get(cv);
  if(!f||f.key!==key){
    const c=document.createElement('canvas'),W=cv._w,H=cv._h;c.width=cv.width;c.height=cv.height;
    const g=c.getContext('2d');g.scale(cv.width/W,cv.height/H);
    if(THEME.style)classicField(g,W,H,cols,rows,cell);else{
    const l=g.createLinearGradient(0,0,0,H);l.addColorStop(0,alphaC(THEME.accent,.13));l.addColorStop(.5,alphaC(THEME.accent,.03));l.addColorStop(1,alphaC(THEME.accent2,.11));
    g.fillStyle=l;g.fillRect(0,0,W,H);
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const X=x*cell+1,Y=y*cell+1,z=cell-2;
      g.fillStyle='rgba(255,255,255,.055)';roundRect(g,X,Y,z,z,r);g.fill();
      g.fillStyle=(x+y)%2?'rgba(6,8,28,.62)':'rgba(6,8,28,.72)';roundRect(g,X+.6,Y,z-1.2,z-1.2,r);g.fill();
    }
    const v=g.createRadialGradient(W/2,H/2,Math.min(W,H)*.45,W/2,H/2,Math.max(W,H)*.78);
    v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.34)');g.fillStyle=v;g.fillRect(0,0,W,H);
    }
    fields.set(cv,f={key,c});
  }
  ctx.drawImage(f.c,0,0,cv._w,cv._h);
}
/* надписи: выпрыгивают, поднимаются, тают; обводка вместо размытой тени — чётче и дешевле */
function drawFloaters(ctx,list,W,y0,max){
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
  for(const f of list){
    const k=f.t/1000,fs=Math.max(12,Math.min(max,W/(f.text.length*.62)))*(CALM?1:.5+.5*easeBack(Math.min(1,k*5)));   // длинная надпись ужимается по ширине поля
    ctx.globalAlpha=k>.6?(1-k)/.4:1;ctx.font='400 '+fs.toFixed(1)+'px "Russo One"';
    const y=y0-easeOut(k)*46+(f.row||0)*30;
    ctx.lineWidth=fs*.24;ctx.strokeStyle=THEME.style==='pocket'?'#26320f':'rgba(5,7,26,.82)';ctx.strokeText(f.text,W/2,y);
    ctx.fillStyle=THEME.mono||f.color;ctx.fillText(f.text,W/2,y);
  }
  ctx.globalAlpha=1;
}
function drawParticles(ctx,list){
  for(const p of list){
    if(p.t<0)continue;
    const k=p.t/p.life,s=p.s*(1-k*.5);
    ctx.globalAlpha=1-k*k;ctx.fillStyle=THEME.mono&&p.color==='#ffffff'?THEME.mono:p.color;ctx.fillRect(p.x-s/2,p.y-s/2,s,s);
  }
  ctx.globalAlpha=1;
}
/* исчезающий блок: k 0…1 — вспышка, рост, сжатие с поворотом */
function drawVanish(ctx,x,y,s,color,k,spin){
  const z=k<.22?1+.7*k:1.15*(1-easeOut((k-.22)/.78));if(z<=.02)return;
  ctx.save();ctx.translate(x+s/2,y+s/2);if(!CALM&&!THEME.style)ctx.rotate(spin*k*k);
  ctx.globalAlpha=1-k*k;const px=pxOf(ctx,s);ctx.scale(z,z);ctx.drawImage(blockSprite(color,px),-s/2,-s/2,s,s);
  ctx.fillStyle=`rgba(255,255,255,${(.9*(1-k)).toFixed(3)})`;roundRect(ctx,-s/2+1,-s/2+1,s-2,s-2,THEME.style?0:s*.2);ctx.fill();
  ctx.restore();
}
function classicDraw(ts){
  const ctx=pctx,W=playCv._w,H=playCv._h;ts=ts||0;
  ctx.clearRect(0,0,W,H);
  drawField(ctx,playCv,COLS,ROWS,CELL,5);
  if(!E)return;
  const cls=!!THEME.style,rad=cls?0:6;   // классика: без столбов света и волн, углы прямые
  const hid=E.hidden,B=E.board,c=E.cur,v=G.vis&&G.vis.ref===c?G.vis:null;
  let topFilled=E.total;
  for(let y=0;y<E.total;y++){if(B[y].some(v=>v)){topFilled=y;break;}}
  const danger=E.mode==='zen'?0:clamp(1-(topFilled-hid)/(ROWS*0.5),0,1);   // в «Дзене» без тревожной подсветки
  if(danger>0&&!THEME.mono){
    const a=(0.12+0.10*Math.sin(ts*0.004))*danger;
    const dg=ctx.createLinearGradient(0,0,0,H*0.45);
    dg.addColorStop(0,`rgba(255,60,80,${a})`);dg.addColorStop(1,'rgba(255,60,80,0)');
    ctx.fillStyle=dg;ctx.fillRect(0,0,W,H*0.45);
  }
  /* столб света под фигурой — видно, над какими столбцами она висит */
  if(c&&v&&!cls&&E.state==='fall'){
    let x0=9,x1=-1;c.m.forEach(r=>r.forEach((q,x)=>{if(q){x0=Math.min(x0,x);x1=Math.max(x1,x);}}));
    const y0=Math.max(0,(v.y-hid+1)*CELL),lg=ctx.createLinearGradient(0,y0,0,H);
    lg.addColorStop(0,alphaC(cellColor(c.type),.13));lg.addColorStop(1,alphaC(cellColor(c.type),.02));
    ctx.fillStyle=lg;ctx.fillRect((v.x+x0)*CELL,y0,(x1-x0+1)*CELL,H-y0);
  }
  const clearing=E.state==='clearing',ck=clearing?E.clearT/TE.CLEAR_MS:0;
  for(let y=hid;y<E.total;y++){
    const Y=(y-hid-rowShift(y))*CELL,gone=clearing&&E.clearRows.includes(y);
    for(let x=0;x<COLS;x++){
      const t=B[y][x];if(!t)continue;
      const k=gone?(ck-clearDelay(x))/.46:0;
      if(k>0){if(k<1)drawVanish(ctx,x*CELL,Y,CELL,cellColor(t),k,x<COLS/2?-1:1);}
      else drawBlock(ctx,x*CELL,Y,CELL,cellColor(t));
    }
    if(gone&&!cls){   // луч вдоль ряда от середины к краям
      const w=W*easeOut(Math.min(1,ck*2.2))/2,h=CELL*.9*(1-ck),a=.75*(1-ck),bg=ctx.createLinearGradient(W/2-w,0,W/2+w,0);
      bg.addColorStop(0,'rgba(255,255,255,0)');bg.addColorStop(.5,`rgba(255,255,255,${a})`);bg.addColorStop(1,'rgba(255,255,255,0)');
      ctx.fillStyle=bg;ctx.fillRect(W/2-w,Y+(CELL-h)/2,w*2,h);ctx.fillRect(W/2-w,Y+(CELL-h/4)/2,w*2,h/4);
    }
  }
  /* клетки, зафиксированные выше поля (по Guideline это ещё не проигрыш), — красная метка у верхнего края столбца */
  for(let x=0;x<COLS;x++){
    let over=false;for(let y=hid-4;y<hid;y++)if(y>=0&&B[y][x]){over=true;break;}
    if(!over)continue;
    const og=ctx.createLinearGradient(0,0,0,CELL*0.7);
    og.addColorStop(0,'rgba(255,93,125,.95)');og.addColorStop(1,'rgba(255,93,125,0)');
    ctx.fillStyle=og;ctx.fillRect(x*CELL+2,0,CELL-4,CELL*0.7);
  }
  if(c&&settings.ghost&&E.state==='fall'&&!G.drop){   // пока ряды падают, контур лёг бы поверх них
    const gy=E.ghostY();
    if(gy!==c.y)drawGhost(ctx,c.m,c.x,gy,c.type,ts);
  }
  if(c){
    if(v)ctx.globalAlpha=v.a;
    drawShape(ctx,c.m,v?v.x:c.x,v?v.y:c.y,c.type,v?v.ang:0);
    ctx.globalAlpha=1;
    /* перед фиксацией фигура светлеет: видно, сколько осталось времени её сдвинуть */
    if(E.lockT>0&&E.state==='fall'){
      ctx.fillStyle=`rgba(255,255,255,${(.32*Math.min(1,E.lockT/TE.LOCK_DELAY)).toFixed(3)})`;
      for(let y=0;y<c.m.length;y++)for(let x=0;x<c.m[y].length;x++)if(c.m[y][x]&&c.y+y>=hid&&!(v&&v.ang)){roundRect(ctx,((v?v.x:c.x)+x)*CELL+1,((v?v.y:c.y)+y-hid)*CELL+1,CELL-2,CELL-2,rad);ctx.fill();}
    }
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
    const k=G.lockFlash.t/180;
    ctx.fillStyle=`rgba(255,255,255,${0.6*(1-k)*(1-k)})`;
    for(const cl of G.lockFlash.cells){
      roundRect(ctx,cl.x*CELL+1,(cl.y-hid)*CELL+1,CELL-2,CELL-2,rad);ctx.fill();
    }
  }
  for(const tr of G.trails){
    const k=tr.t/tr.life,a=0.5*(1-k)*(1-k),y0=Math.max(0,tr.y0+(tr.y1-tr.y0)*k*.6),w=(CELL-6)*(1-k*.6);if(tr.y1<=y0)continue;
    const gr=ctx.createLinearGradient(0,y0,0,tr.y1);
    gr.addColorStop(0,alphaC(tr.color,0));gr.addColorStop(1,alphaC(tr.color,a));
    ctx.fillStyle=gr;ctx.fillRect(tr.x+(CELL-w)/2,y0,w,tr.y1-y0);
  }
  if(G.wave&&!cls){   // новый уровень и «тетрис» — цветная волна снизу вверх
    const k=G.wave.t/600,y=H*(1-easeOut(k)*1.3),wg=ctx.createLinearGradient(0,y,0,y+H*.32),a=.45*(1-k);
    wg.addColorStop(0,alphaC(G.wave.color,0));wg.addColorStop(.12,alphaC(G.wave.color,a));wg.addColorStop(1,alphaC(G.wave.color,0));
    ctx.fillStyle=wg;ctx.fillRect(0,y,W,H*.32);
  }
  drawParticles(ctx,G.particles);
  drawFloaters(ctx,G.floaters,W,H*0.42,24);
  if(G.flashT>0){ctx.fillStyle=`rgba(255,255,255,${0.2*G.flashT*G.flashT})`;ctx.fillRect(0,0,W,H);}
  if(E.state==='countdown'){
    ctx.fillStyle='rgba(0,0,0,0.45)';ctx.fillRect(0,0,W,H);
    const n=3-Math.floor(E.countT/550),k=(E.countT%550)/550,z=CALM?1:1.5-.5*easeOut(Math.min(1,k*2.2));
    ctx.save();ctx.translate(W/2,H/2);ctx.scale(z,z);ctx.globalAlpha=Math.min(1,k*6)*(k>.7?(1-k)/.3:1);
    ctx.font='400 84px "Russo One"';ctx.textAlign='center';ctx.textBaseline='middle';
    if(cls){ctx.lineJoin='round';ctx.lineWidth=12;ctx.strokeStyle='#0a0a0c';ctx.strokeText(n>0?n:'GO!',0,0);}else{ctx.shadowColor=THEME.accent;ctx.shadowBlur=34;}
    ctx.fillStyle=THEME.accent;
    ctx.fillText(n>0?n:'GO!',0,0);ctx.restore();
    if(E.mode==='marathon'||E.mode==='classic'){
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='400 18px "Russo One"';ctx.fillStyle=THEME.text;ctx.globalAlpha=.85;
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
  const z=G.holdT>0?Math.max(.1,easeBack(1-G.holdT)):1,w=holdCv._w,h=holdCv._h;
  hctx.save();hctx.translate(w/2,h/2);hctx.scale(z,z);drawMini(hctx,E.holdType,0,0,w-14,h-14);hctx.restore();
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
  /* место i-й фигуры; дробное i — между местами: очередь едет вверх, когда фигура ушла на поле */
  const at=i=>({y:i?first+(i-.5)*rest:first/2,w:W-(i?16:10),h:(i?rest:first)-(i?10:8),a:i===0?1:i>4?0:.62});
  for(let i=0;i<5;i++){
    const t=E.queue[i];if(!t)continue;
    const k=G.nextT*G.nextT,p=at(i),q=at(i+1),m=(u,v)=>u+(v-u)*k;
    nctx.globalAlpha=m(p.a,q.a);
    drawMini(nctx,t,W/2,m(p.y,q.y),m(p.w,q.w),m(p.h,q.h));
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
/* очки набегают плавно (G.shown догоняет E.score) */
function showScore(){const v=fmt(G.shown);for(const id of ['#cScore','#cScoreTop']){const el=$(id);if(el.textContent!==v)el.textContent=v;}}
function updateHUD(){
  if(!E)return;
  const m=E.mode;
  if(CALM)G.shown=E.score;
  showScore();
  if(popScore){popScore=false;popEl($('#cScore'));}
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
  const timed=mode==='sprint'||mode==='dig';
  if(E.pieces>9&&(mode!=='zen'||show))KuArcade.finish(won?'win':timed?'loss':'done',timed&&!won?{}:{score:timed?Math.round(E.endTime):score,lower:timed,mode:mode+(h.field?' '+h.field:'')});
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
