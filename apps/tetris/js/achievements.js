'use strict';
/* ==================== ЭКРАНЫ ==================== */
let currentScreen='menu', modalOpen=false, lastMode='marathon';
function showScreen(id){currentScreen=id;$$('.screen').forEach(s=>s.classList.toggle('active',s.id==='screen-'+id));}

/* ==================== ДОСТИЖЕНИЯ ==================== */
const ACHIEVEMENTS=[
 {id:'first_game',icon:'🎮',name:'Первый шаг',desc:'Сыграйте первую игру'},
 {id:'first_line',icon:'➖',name:'Разминка',desc:'Очистите первую линию'},
 {id:'tetris',icon:'💎',name:'Тетрис!',desc:'Очистите 4 линии за раз'},
 {id:'tspin',icon:'🌀',name:'Крутой финт',desc:'Сделайте T-Spin'},
 {id:'tst',icon:'🌪️',name:'Тройной финт',desc:'Сделайте T-Spin Triple'},
 {id:'pc',icon:'✨',name:'Идеальная чистота',desc:'Соберите Perfect Clear'},
 {id:'combo5',icon:'🔥',name:'Разогрев',desc:'Достигните комбо ×5'},
 {id:'combo10',icon:'☄️',name:'Неудержимый',desc:'Достигните комбо ×10'},
 {id:'b2b3',icon:'⚡',name:'Серия!',desc:'Back-to-Back ×3 подряд'},
 {id:'s10k',icon:'🥉',name:'Новичок',desc:'10 000 очков за игру'},
 {id:'s100k',icon:'🥇',name:'Мастер',desc:'100 000 очков за игру'},
 {id:'lvl10',icon:'🚀',name:'Высота',desc:'Достигните 10 уровня'},
 {id:'lines100',icon:'📏',name:'Сотня',desc:'100 линий всего'},
 {id:'lines1000',icon:'🏗️',name:'Архитектор',desc:'1000 линий всего'},
 {id:'games10',icon:'🕹️',name:'Завсегдатай',desc:'Сыграйте 10 игр'},
 {id:'games50',icon:'👾',name:'Ветеран',desc:'Сыграйте 50 игр'},
 {id:'marathon',icon:'🏁',name:'Марафонец',desc:'Пройдите Марафон: 150 линий'},
 {id:'sprint',icon:'🏃',name:'Спринтер',desc:'Завершите Спринт 40'},
 {id:'ultra50k',icon:'⏱️',name:'Ультрамарафонец',desc:'50 000 очков в Ультре'},
 {id:'dig',icon:'⛏️',name:'Шахтёр',desc:'Расчистите мусор в Копателе'},
 {id:'zen',icon:'🧘',name:'Нирвана',desc:'100 линий в Дзене'},
 {id:'blast50',icon:'🧩',name:'Подрывник',desc:'50 линий в Block Blast'}
];
const ACH_MAP={};ACHIEVEMENTS.forEach(a=>ACH_MAP[a.id]=a);
/* только известные достижения с датой-числом: мусор в хранилище раньше завышал счётчик «N / 18» */
function cleanAch(u){const r={};u=obj(u);ACHIEVEMENTS.forEach(a=>{if(u[a.id])r[a.id]=num(u[a.id])||Date.now();});return r;}
unlocked=cleanAch(unlocked);
let sessionAch=[];   // достижения, открытые в текущей партии, — строкой в окне итогов
function award(id){
  if(unlocked[id])return;
  const a=ACH_MAP[id];if(!a)return;
  unlocked[id]=Date.now();store.set('t_ach',unlocked);
  if(currentScreen==='classic'||currentScreen==='blast')sessionAch.push(a.icon+' '+a.name);
  toast('🏅 Достижение: '+a.name+' — '+a.desc,'ach',3200);
  sfx.ach();vib([30,50,30]);
}
function renderAch(){
  $('#achCount').textContent=Object.keys(unlocked).length+' / '+ACHIEVEMENTS.length;
  $('#achGrid').innerHTML=ACHIEVEMENTS.map(a=>{
    const ts=unlocked[a.id];
    const d=ts?new Date(ts).toLocaleDateString('ru-RU',{day:'2-digit',month:'2-digit',year:'2-digit'}):'';
    return `<div class="ach-card ${ts?'done':'locked'}"><div class="aic">${a.icon}</div><div class="anm">${a.name}</div><div class="ads">${a.desc}</div>${ts?`<div class="adt">${d}</div>`:''}</div>`;
  }).join('');
}
function renderStatsModal(){
  const items=[
    ['🕹️',fmt(stats.games),'Игр сыграно'],
    ['💰',fmt(stats.score),'Очков всего'],
    ['➖',fmt(stats.lines),'Линий всего'],
    ['💎',fmt(stats.tetrises),'Тетрисов (4 линии)'],
    ['🌀',fmt(stats.tspins),'T-Spin\'ов'],
    ['✨',fmt(stats.pcs),'Perfect Clear'],
    ['🔥','×'+stats.maxCombo,'Макс. комбо'],
    ['🏁',fmt(stats.marathonWins),'Марафонов пройдено'],
    ['🏃',stats.bestSprint?fmtTimeMs(stats.bestSprint):'—','Лучший спринт'],
    ['⏱️',fmt(stats.ultraBest),'Рекорд Ультры'],
    ['⛏️',stats.bestDig?fmtTimeMs(stats.bestDig):'—','Лучший Копатель'],
    ['🧘',fmt(stats.zenLines),'Линий в Дзене'],
    ['🧩',fmt(stats.blastLines),'Линий в Blast'],
    ['⏳',fmtTime(stats.playTime*1000),'Время в игре'],
    ['🏅',Object.keys(unlocked).length+' / '+ACHIEVEMENTS.length,'Достижения']
  ];
  $('#statsGrid').innerHTML=items.map(i=>`<div class="st-card"><div class="si">${i[0]}</div><div class="sv">${i[1]}</div><div class="sl">${i[2]}</div></div>`).join('');
}
