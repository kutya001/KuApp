'use strict';
/* ==================== ТЕМЫ ==================== */
const THEMES={
  neon:{name:'Как в KuApp',bg:['#070b24','#151038','#0a2540'],panel:'rgba(255,255,255,.06)',panelBorder:'rgba(255,255,255,.13)',accent:'#00e5ff',accent2:'#ff4dd2',text:'#eef2ff',muted:'#8f9ac2',cellBg:'rgba(255,255,255,.035)',pieces:{I:'#00e5ff',O:'#ffd60a',T:'#c77dff',S:'#51f58b',Z:'#ff5d7d',J:'#5b8cff',L:'#ff9f43'},garbage:'#6b7396',glow:true},
  sunset:{name:'Закат',bg:['#1c0f2e','#4a1942','#8a3033'],panel:'rgba(255,255,255,.07)',panelBorder:'rgba(255,255,255,.14)',accent:'#ffb347',accent2:'#ff6b9d',text:'#ffeedd',muted:'#c49a8a',cellBg:'rgba(255,255,255,.04)',pieces:{I:'#ffd166',O:'#ff9f1c',T:'#ff5d8f',S:'#9ef01a',Z:'#ef476f',J:'#4d96ff',L:'#ff7b54'},garbage:'#8a6a78',glow:true},
  ocean:{name:'Океан',bg:['#02121f','#04304a','#065a60'],panel:'rgba(255,255,255,.06)',panelBorder:'rgba(255,255,255,.13)',accent:'#35e0c0',accent2:'#4da6ff',text:'#e8fbf5',muted:'#7fa8a0',cellBg:'rgba(255,255,255,.035)',pieces:{I:'#4dd8ff',O:'#ffd166',T:'#b388ff',S:'#2ee6a8',Z:'#ff7b7b',J:'#5e9bff',L:'#ffab5e'},garbage:'#56747a',glow:true},
  retro:{name:'Ретро',bg:['#051505','#0f380f','#1c4a1c'],panel:'rgba(155,188,15,.08)',panelBorder:'rgba(155,188,15,.22)',accent:'#9bbc0f',accent2:'#c6de41',text:'#d5e8a5',muted:'#7f9a55',cellBg:'rgba(155,188,15,.05)',pieces:{I:'#9bbc0f',O:'#e0f08a',T:'#5f9e3f',S:'#b4d94e',Z:'#3f7d2c',J:'#79b356',L:'#c8e06a'},garbage:'#4a5e33',glow:false},
  candy:{name:'Конфеты',bg:['#241a2e','#3d2a4e','#5a3a63'],panel:'rgba(255,255,255,.08)',panelBorder:'rgba(255,255,255,.16)',accent:'#ff8fc7',accent2:'#8fd8ff',text:'#fdf2ff',muted:'#b8a3c7',cellBg:'rgba(255,255,255,.045)',pieces:{I:'#8fe3ff',O:'#ffe38f',T:'#d8a6ff',S:'#a6ffc4',Z:'#ffa6b8',J:'#a6c4ff',L:'#ffc4a6'},garbage:'#9a8aa8',glow:true}
};
/* Оригинальная графика (KuTheme.art()==='original'): три классических вида. style — чем рисовать блоки и поле (см. blockSprite).
   Выбор — settings.look; цветные темы выше живут только в неоновой графике, их выбор (settings.theme) при этом не теряется. */
const LOOKS={
  brick:{name:'Аркада 80-х',style:'brick',bg:['#07080d','#07080d','#07080d'],accent:'#ffd23f',accent2:'#ff7a45',text:'#ffffff',muted:'#b9bfcc',pieces:{I:'#19b0d6',O:'#f0bd18',T:'#a23cc6',S:'#3eab38',Z:'#db3027',J:'#2b5fd2',L:'#ee7a18'},garbage:'#868c97',glow:false},
  pocket:{name:'Карманная',style:'pocket',bg:['#bfcc92','#bfcc92','#bfcc92'],accent:'#eef5cf',accent2:'#eef5cf',text:'#eef5cf',muted:'#4b5e2a',mono:'#eef5cf',ghost:'#33421a',pieces:{I:'#2a3714',O:'#33421a',T:'#3c4d20',S:'#455827',Z:'#4b5e2a',J:'#54682f',L:'#5e7336'},garbage:'#6d8142',glow:false},
  term:{name:'Терминал 1984',style:'term',bg:['#020a04','#020a04','#020a04'],accent:'#7dff9a',accent2:'#7dff9a',text:'#7dff9a',muted:'#35a855',mono:'#b8ffc8',ghost:'#2c9a4a',pieces:{I:'#3ee86a',O:'#3fe86b',T:'#40e86c',S:'#41e86d',Z:'#42e86e',J:'#43e86f',L:'#44e870'},garbage:'#2c9a4a',glow:false}
};
const isOriginal=()=>KuTheme.art()==='original';
let THEME=THEMES.neon;
function applyTheme(key){
  if(!THEMES[key])key='neon';
  settings.theme=key;
  if(isOriginal()){
    if(!LOOKS[settings.look])settings.look='brick';
    THEME=LOOKS[settings.look];const d=document.documentElement;
    d.dataset.theme=KuTheme.get();d.dataset.look=settings.look;
    Object.keys(THEME.pieces).forEach(k=>d.style.setProperty('--p'+k,LOOKS.brick.pieces[k]));   // меню и логотип — всегда в цветах фигур
    ['bg1','bg2','bg3','panel','panel-border','accent','accent2','text','muted'].forEach(k=>d.style.removeProperty('--'+k));
    saveSettings();return;
  }
  delete document.documentElement.dataset.look;
  THEME=THEMES[key];
  const r=document.documentElement.style, platform=KuTheme.get();
  /* «Как в KuApp» берёт цвета темы платформы (themes.css); свои темы игры тёмные и живут на неоновом наборе */
  document.documentElement.dataset.theme=key==='neon'?platform:'neon';
  ['I','O','T','S','Z','J','L'].forEach(k=>r.setProperty('--p'+k,THEME.pieces[k]));
  if(key==='neon'){['bg1','bg2','bg3','panel','panel-border','accent','accent2','text','muted'].forEach(k=>r.removeProperty('--'+k));saveSettings();return;}
  r.setProperty('--bg1',THEME.bg[0]);r.setProperty('--bg2',THEME.bg[1]);r.setProperty('--bg3',THEME.bg[2]);
  r.setProperty('--panel',THEME.panel);r.setProperty('--panel-border',THEME.panelBorder);
  r.setProperty('--accent',THEME.accent);r.setProperty('--accent2',THEME.accent2);
  r.setProperty('--text',THEME.text);r.setProperty('--muted',THEME.muted);
  saveSettings();
}
/* тему выбрали прямо в игре — своя раскраска игры («Закат», «Океан»…) уступает ей, иначе выбор не был бы виден */
window.addEventListener('ku-theme',()=>{applyTheme('neon');renderThemes();redrawLook();});
/* сменили графику (набор следом пришлёт resize — он пересчитает размеры и перерисует HOLD/NEXT) */
function redrawLook(){bgKey='';drawHold();drawNext();if(blast.board)drawTray();}
window.addEventListener('ku-art',()=>{applyTheme(settings.theme);renderThemes();redrawLook();});
function palette(){return Object.values(THEME.pieces);}
/* цвет клетки поля: фигура или серый мусор «Копателя» */
function cellColor(t){return t==='G'?(THEME.garbage||'#6b7396'):(THEME.pieces[t]||'#ffffff');}
