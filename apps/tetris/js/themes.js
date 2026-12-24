'use strict';
/* ==================== ТЕМЫ ==================== */
const THEMES={
  neon:{name:'Как в KuApp',bg:['#070b24','#151038','#0a2540'],panel:'rgba(255,255,255,.06)',panelBorder:'rgba(255,255,255,.13)',accent:'#00e5ff',accent2:'#ff4dd2',text:'#eef2ff',muted:'#8f9ac2',cellBg:'rgba(255,255,255,.035)',pieces:{I:'#00e5ff',O:'#ffd60a',T:'#c77dff',S:'#51f58b',Z:'#ff5d7d',J:'#5b8cff',L:'#ff9f43'},garbage:'#6b7396',glow:true},
  sunset:{name:'Закат',bg:['#1c0f2e','#4a1942','#8a3033'],panel:'rgba(255,255,255,.07)',panelBorder:'rgba(255,255,255,.14)',accent:'#ffb347',accent2:'#ff6b9d',text:'#ffeedd',muted:'#c49a8a',cellBg:'rgba(255,255,255,.04)',pieces:{I:'#ffd166',O:'#ff9f1c',T:'#ff5d8f',S:'#9ef01a',Z:'#ef476f',J:'#4d96ff',L:'#ff7b54'},garbage:'#8a6a78',glow:true},
  ocean:{name:'Океан',bg:['#02121f','#04304a','#065a60'],panel:'rgba(255,255,255,.06)',panelBorder:'rgba(255,255,255,.13)',accent:'#35e0c0',accent2:'#4da6ff',text:'#e8fbf5',muted:'#7fa8a0',cellBg:'rgba(255,255,255,.035)',pieces:{I:'#4dd8ff',O:'#ffd166',T:'#b388ff',S:'#2ee6a8',Z:'#ff7b7b',J:'#5e9bff',L:'#ffab5e'},garbage:'#56747a',glow:true},
  retro:{name:'Ретро',bg:['#051505','#0f380f','#1c4a1c'],panel:'rgba(155,188,15,.08)',panelBorder:'rgba(155,188,15,.22)',accent:'#9bbc0f',accent2:'#c6de41',text:'#d5e8a5',muted:'#7f9a55',cellBg:'rgba(155,188,15,.05)',pieces:{I:'#9bbc0f',O:'#e0f08a',T:'#5f9e3f',S:'#b4d94e',Z:'#3f7d2c',J:'#79b356',L:'#c8e06a'},garbage:'#4a5e33',glow:false},
  candy:{name:'Конфеты',bg:['#241a2e','#3d2a4e','#5a3a63'],panel:'rgba(255,255,255,.08)',panelBorder:'rgba(255,255,255,.16)',accent:'#ff8fc7',accent2:'#8fd8ff',text:'#fdf2ff',muted:'#b8a3c7',cellBg:'rgba(255,255,255,.045)',pieces:{I:'#8fe3ff',O:'#ffe38f',T:'#d8a6ff',S:'#a6ffc4',Z:'#ffa6b8',J:'#a6c4ff',L:'#ffc4a6'},garbage:'#9a8aa8',glow:true}
};
let THEME=THEMES.neon;
function applyTheme(key){
  if(!THEMES[key])key='neon';
  THEME=THEMES[key];settings.theme=key;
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
window.addEventListener('ku-theme',()=>applyTheme(settings.theme));
function palette(){return Object.values(THEME.pieces);}
/* цвет клетки поля: фигура или серый мусор «Копателя» */
function cellColor(t){return t==='G'?(THEME.garbage||'#6b7396'):(THEME.pieces[t]||'#ffffff');}
