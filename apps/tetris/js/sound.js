'use strict';
/* ==================== ЗВУК + МУЗЫКА ==================== */
let audioCtx=null,sfxGain=null,musicGain=null;
function ac(){
  if(!audioCtx){
    audioCtx=new(window.AudioContext||window.webkitAudioContext)();
    sfxGain=audioCtx.createGain();sfxGain.connect(audioCtx.destination);
    musicGain=audioCtx.createGain();musicGain.connect(audioCtx.destination);
    applyVolumes();
  }
  if(audioCtx.state==='suspended')audioCtx.resume();
  return audioCtx;
}
function applyVolumes(){
  if(!audioCtx)return;
  sfxGain.gain.value=settings.sound?settings.sfxVol:0;
  musicGain.gain.value=settings.music?settings.musicVol*0.6:0;
}
function tone(f,d,type,v,delay){
  if(!settings.sound)return;
  try{const c=ac(),o=c.createOscillator(),g=c.createGain(),t0=c.currentTime+(delay||0);
    o.type=type||'square';o.frequency.value=f;
    g.gain.setValueAtTime(v||0.04,t0);g.gain.exponentialRampToValueAtTime(0.0001,t0+d);
    o.connect(g);g.connect(sfxGain);o.start(t0);o.stop(t0+d+0.02);}catch(e){}
}
const sfx={
  move:()=>tone(220,0.05,'square',0.022),
  rotate:()=>tone(340,0.07,'square',0.03),
  soft:()=>tone(180,0.04,'triangle',0.028),
  hard:()=>{tone(140,0.08,'sawtooth',0.05);tone(90,0.1,'square',0.04,0.02);},
  lock:()=>tone(260,0.06,'triangle',0.04),
  clear:()=>[523,659,784].forEach((f,i)=>tone(f,0.09,'square',0.04,i*0.06)),
  tetris:()=>[523,659,784,1046].forEach((f,i)=>tone(f,0.12,'square',0.05,i*0.07)),
  tspin:()=>[440,554,659,880].forEach((f,i)=>tone(f,0.1,'sawtooth',0.045,i*0.05)),
  pc:()=>[523,659,784,1046,1318].forEach((f,i)=>tone(f,0.14,'triangle',0.05,i*0.07)),
  levelup:()=>[392,523,659].forEach((f,i)=>tone(f,0.1,'triangle',0.05,i*0.08)),
  hold:()=>tone(440,0.06,'sine',0.04),
  over:()=>[392,330,262,196].forEach((f,i)=>tone(f,0.18,'sawtooth',0.05,i*0.15)),
  win:()=>[523,659,784,1046,784,1046].forEach((f,i)=>tone(f,0.13,'square',0.05,i*0.09)),
  click:()=>tone(500,0.04,'sine',0.03),
  place:()=>tone(300,0.06,'triangle',0.04),
  combo:()=>[660,880].forEach((f,i)=>tone(f,0.08,'square',0.04,i*0.05)),
  ach:()=>[659,784,1046].forEach((f,i)=>tone(f,0.12,'sine',0.05,i*0.09)),
  zen:()=>[392,494,587,784].forEach((f,i)=>tone(f,0.3,'sine',0.035,i*0.12))
};
/* --- «Коробейники» --- */
const NOTES={A2:110,B2:123.47,D3:146.83,E2:82.41,A4:440,B4:493.88,C5:523.25,D5:587.33,E5:659.25,F5:698.46,G5:783.99,A5:880};
const MELODY=[
 ['E5',1],['B4',.5],['C5',.5],['D5',1],['C5',.5],['B4',.5],
 ['A4',1],['A4',.5],['C5',.5],['E5',1],['D5',.5],['C5',.5],
 ['B4',1],['B4',.5],['C5',.5],['D5',1],['E5',1],
 ['C5',1],['A4',1],['A4',2],
 [0,.5],['D5',1],['F5',.5],['A5',1],['G5',.5],['F5',.5],
 ['E5',1.5],['C5',.5],['E5',1],['D5',.5],['C5',.5],
 ['B4',1],['B4',.5],['C5',.5],['D5',1],['E5',1],
 ['C5',1],['A4',1],['A4',2]
];
const BASS_ROOTS=[110,110,82.41,110,146.83,110,82.41,110];
const LOOP_BEATS=32;
let LOOP_EVENTS=null;
function buildLoop(){
  LOOP_EVENTS=[];let t=0;
  for(const[n,b]of MELODY){if(n)LOOP_EVENTS.push({t,f:NOTES[n],d:b*0.92,v:'lead'});t+=b;}
  BASS_ROOTS.forEach((root,m)=>{
    for(let e=0;e<8;e++)LOOP_EVENTS.push({t:m*4+e*0.5,f:e%2?root*1.498:root,d:0.42,v:'bass'});
  });
}
const music={
  playing:false,loopStart:0,timer:null,bpm:134,oscs:[],
  start(level,calm){
    if(!settings.music)return;
    const c=ac();
    this.bpm=calm?108:bpmForLevel(level);   // в «Дзене» — спокойный темп
    this.playing=true;
    this.loopStart=c.currentTime+0.1;
    if(!this.timer)this.timer=setInterval(()=>this.schedule(),80);
    this.schedule();
  },
  schedule(){
    if(!this.playing)return;
    const c=ac();
    const spb=60/this.bpm;
    const loopDur=LOOP_BEATS*spb;
    let guard=0;
    while(this.loopStart<c.currentTime+0.45&&guard++<4){
      this.scheduleLoop(this.loopStart,spb);
      this.loopStart+=loopDur;
    }
  },
  scheduleLoop(t0,spb){
    const now=ac().currentTime;
    for(const ev of LOOP_EVENTS){
      const t=t0+ev.t*spb;
      if(t<now-0.05)continue;
      playMusicNote(ev.f,t,ev.d*spb,ev.v);
    }
  },
  setLevel(level){this.bpm=bpmForLevel(level);},
  stop(){
    this.playing=false;
    /* интервал планировщика тоже останавливаем: раньше он тикал всё время после первой партии */
    if(this.timer){clearInterval(this.timer);this.timer=null;}
    for(const o of this.oscs){try{o.stop();}catch(e){}}
    this.oscs=[];
  }
};
function bpmForLevel(lv){return Math.min(134+(lv-1)*4,200);}
function playMusicNote(f,t,d,v){
  try{
    const c=ac();
    const o=c.createOscillator(),g=c.createGain();
    o.type=v==='bass'?'triangle':'square';
    o.frequency.value=f;
    const vol=v==='bass'?0.055:0.04;
    g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(vol,t+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001,t+Math.max(0.09,d));
    o.connect(g);g.connect(musicGain);
    o.start(t);o.stop(t+Math.max(0.1,d)+0.05);
    music.oscs.push(o);
    o.onended=()=>{const i=music.oscs.indexOf(o);if(i>=0)music.oscs.splice(i,1);};
  }catch(e){}
}
