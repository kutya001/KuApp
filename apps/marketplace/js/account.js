'use strict';
/* ======================================================================
   VERIFICATION
   ====================================================================== */
function renderVerification(){
  const u=currentUser;
  const lv=getVerifLevel(u);
  const phoneOk=u.phoneVerified;
  const emailOk=u.emailVerified;
  const lvl1Desc=phoneOk&&!emailOk?'Телефон подтверждён ✓ · Укажите и подтвердите email':'Подтвердите номер телефона и привяжите email';
  const levels=[
    {lv:1,title:'Уровень 1 — Телефон + Email',desc:lvl1Desc,done:phoneOk&&emailOk},
    {lv:2,title:'Уровень 2 — Паспортные данные',desc:'Загрузите ИНН и скан паспорта (открывает доступ к чатам и заявкам)',done:u.verified>=2},
    {lv:3,title:'Уровень 3 — Лицензии (для продавцов)',desc:'Загрузите лицензии и сертификаты из реестра',done:u.verified>=3,sellerOnly:true}
  ];
  document.getElementById('verif-content').innerHTML=`
    <div class="section">
      <h3>Верификация аккаунта</h3>
      <p style="font-size:.82rem;color:var(--tx2);margin-bottom:16px">Повышайте уровень доверия для получения полного доступа</p>
      ${levels.filter(l=>!l.sellerOnly||u.role==='seller').map(l=>`
        <div style="background:var(--sf2);border:1px solid ${l.done?'rgba(0,229,160,.3)':'var(--bd)'};border-radius:var(--r);padding:14px;margin-bottom:10px">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <span style="font-size:.85rem;font-weight:700">${l.title}</span>
            <span style="font-size:.72rem;font-weight:700;color:${l.done?'var(--green)':'var(--tx3)'}">${l.done?'✅ Пройден':'⬜ Не пройден'}</span>
          </div>
          <div style="font-size:.78rem;color:var(--tx2)">${l.desc}</div>
          ${!l.done?`<button class="btn btn-blue btn-sm" style="margin-top:10px" onclick="passVerification(${l.lv})">Пройти верификацию</button>`:''}
        </div>
      `).join('')}
    </div>`;
}
async function passVerification(lv){
  if(lv===1){
    if(!currentUser.email){
      toast('Укажите email в профиле','err');
      openProfileEdit();
      return;
    }
  }
  const change=lv===1?{phoneVerified:true,emailVerified:true}:{verified:Math.max(currentUser.verified||0,lv)};
  if(!await commit('market_save_profile',{p:change},()=>Object.assign(currentUser,change))) return;
  toast('✅ Уровень '+lv+' пройден','ok');
  renderVerification();
  buildNavigation();
}

/* ======================================================================
   SUBSCRIPTION (seller)
   ====================================================================== */
function renderSubscription(){
  const cur=currentUser.subscription||'free';
  document.getElementById('sub-content').innerHTML=`
    <div class="section">
      <h3>Текущая подписка</h3>
      <div style="font-size:1.1rem;font-weight:800;color:var(--gold);margin-bottom:4px">${cur.toUpperCase()}</div>
      <p style="font-size:.78rem;color:var(--tx2)">Выберите план для расширения возможностей</p>
    </div>
    <div class="sub-grid">${SUBS.map(s=>
      `<div class="sub-card${s.id===cur?' current':''}" onclick="changeSub('${s.id}')">
        <div class="plan">${s.name}</div>
        <div class="price">${s.price==='0'?'Бесплатно':s.price+' сом'}<small>${s.period}</small></div>
        <div class="feat">${s.features.map(f=>'✓ '+f).join('<br>')}</div>
        ${s.id===cur?'<div style="margin-top:8px;font-size:.68rem;color:var(--blue);font-weight:700">Текущий план</div>':''}
      </div>`
    ).join('')}</div>`;
}
async function changeSub(plan){
  if(!await commit('market_save_profile',{p:{subscription:plan}},()=>{currentUser.subscription=plan})) return;
  toast('✅ Подписка изменена на '+plan.toUpperCase(),'ok');
  renderSubscription();
}

/* ======================================================================
   LOGOUT
   ====================================================================== */
function doLogout(){
  lsDel('stroymarket_uid');
  currentUser=null;navHistory=[];currentTab='';authPhone='';
  document.getElementById('auth-phone').value='';
  document.getElementById('auth-err').textContent='';
  showView('v-login');
}
