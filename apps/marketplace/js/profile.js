'use strict';
/* ======================================================================
   PROFILE
   ====================================================================== */
function renderProfile(){
  const u=currentUser;
  const isSeller=u.role==='seller';
  const verifLabel=['Не верифицирован','Телефон + Email','Паспортные данные','Лицензии и сертификаты'];
  const verifDotClass=['','l1','l2','l3'];
  const vl=getVerifLevel(u);
  document.getElementById('profile-content').innerHTML=`
    <div class="profile-hdr">
      <div class="profile-av">${isSeller?'🏪':'👤'}</div>
      <div class="profile-name">${esc(u.name||'Не указано')}</div>
      <div class="profile-role">${isSeller?'Продавец / Поставщик':'Покупатель'}</div>
      <div class="verif-level"><span class="dot ${verifDotClass[vl]}"></span> Уровень ${vl}: ${verifLabel[vl]}</div>
    </div>
    <div class="profile-sec">
      <h4>Контакты</h4>
      <div class="profile-row"><span class="lbl">Телефон</span><span class="val">${esc(u.phone||'—')}</span></div>
      <div class="profile-row"><span class="lbl">Email</span><span class="val">${esc(u.email||'—')}</span></div>
    </div>
    ${isSeller?`<div class="profile-sec">
      <h4>Компания</h4>
      <div class="profile-row"><span class="lbl">Название</span><span class="val">${esc(u.company||'—')}</span></div>
      <div class="profile-row"><span class="lbl">ИНН</span><span class="val">${esc(u.inn||'—')}</span></div>
      <div class="profile-row"><span class="lbl">Подписка</span><span class="val" style="color:var(--gold)">${(u.subscription||'free').toUpperCase()}</span></div>
    </div>`:''}
    ${!isSeller?`<div class="profile-sec">
      <h4>Тип покупателя</h4>
      <div class="profile-row"><span class="lbl">Тип</span><span class="val">${u.buyerType==='company'?'Юр. лицо (Застройщик)':'Физ. лицо'}</span></div>
      ${u.company?`<div class="profile-row"><span class="lbl">Компания</span><span class="val">${esc(u.company)}</span></div>`:''}
    </div>`:''}
    <div class="profile-sec">
      <button class="btn btn-blue" onclick="openProfileEdit()">✏️ Редактировать профиль</button>
      <button class="btn btn-ghost" style="margin-top:8px" onclick="switchTab('verification')">🛡️ Верификация</button>
      ${isSeller?`<button class="btn btn-ghost" style="margin-top:8px" onclick="switchTab('subscription')">⭐ Подписка</button>`:''}
      ${cloudMode?'':'<button class="btn btn-red" style="margin-top:8px" onclick="doLogout()">🚪 Выйти</button>'}
    </div>`;
}

function openProfileEdit(){
  const u=currentUser;
  const isSeller=u.role==='seller';
  document.getElementById('profile-edit-form').innerHTML=`
    <div class="form-group"><label>Имя / Название</label><input class="inp-field" id="pe-name" value="${esc(u.name)}"></div>
    <div class="form-group"><label>Телефон ${u.phoneVerified&&!cloudMode?'✅':''}</label><input class="inp-field" id="pe-phone" value="${esc(u.phone)}" inputmode="tel" ${cloudMode?'placeholder="+996 555 123 456"':'readonly style="opacity:.6"'}></div>
    <div class="form-group"><label>Email ${u.emailVerified?'✅':'⚠️ не подтверждён'}</label><input class="inp-field" id="pe-email" type="email" value="${esc(u.email||'')}" placeholder="email@mail.com"></div>
    <div class="form-group"><label>Роль</label>
      <select class="inp-field" id="pe-role" onchange="toggleProfileRoleFields()">
        <option value="buyer" ${u.role==='buyer'?'selected':''}>Покупатель</option>
        <option value="seller" ${u.role==='seller'?'selected':''}>Продавец</option>
      </select>
    </div>
    <div id="pe-role-fields">
    ${isSeller?`
      <div class="form-group"><label>Компания</label><input class="inp-field" id="pe-company" value="${esc(u.company||'')}"></div>
      <div class="form-group"><label>ИНН</label><input class="inp-field" id="pe-inn" value="${esc(u.inn||'')}"></div>
    `:`
      <div class="form-group"><label>Тип покупателя</label>
        <select class="inp-field" id="pe-btype">
          <option value="individual" ${u.buyerType==='individual'?'selected':''}>Физ. лицо</option>
          <option value="company" ${u.buyerType==='company'?'selected':''}>Юр. лицо (Застройщик)</option>
        </select>
      </div>
      <div class="form-group"><label>Компания (если юр. лицо)</label><input class="inp-field" id="pe-company" value="${esc(u.company||'')}"></div>
    `}
    </div>
    <button class="btn btn-blue" onclick="saveProfile()">💾 Сохранить</button>`;
  switchTab('profile-edit');
}
function toggleProfileRoleFields(){
  const role=document.getElementById('pe-role').value;
  const u=currentUser;
  document.getElementById('pe-role-fields').innerHTML=role==='seller'?`
    <div class="form-group"><label>Компания</label><input class="inp-field" id="pe-company" value="${esc(u.company||'')}"></div>
    <div class="form-group"><label>ИНН</label><input class="inp-field" id="pe-inn" value="${esc(u.inn||'')}"></div>
  `:`
    <div class="form-group"><label>Тип покупателя</label>
      <select class="inp-field" id="pe-btype">
        <option value="individual" ${u.buyerType==='individual'?'selected':''}>Физ. лицо</option>
        <option value="company" ${u.buyerType==='company'?'selected':''}>Юр. лицо (Застройщик)</option>
      </select>
    </div>
    <div class="form-group"><label>Компания (если юр. лицо)</label><input class="inp-field" id="pe-company" value="${esc(u.company||'')}"></div>
  `;
}
async function saveProfile(){
  const u=currentUser, val=id=>document.getElementById(id)?.value.trim();
  const p={name:val('pe-name')||u.name,email:val('pe-email'),role:val('pe-role')||u.role,company:val('pe-company')||''};
  if(cloudMode) p.phone=val('pe-phone');
  p.emailVerified=u.emailVerified&&p.email===u.email;                 // новый адрес нужно подтвердить заново
  if(p.role==='seller'){ p.inn=val('pe-inn')||''; p.subscription=u.subscription||'free'; }
  else p.buyerType=val('pe-btype')||'individual';
  if(!await commit('market_save_profile',{p},()=>Object.assign(u,p))) return;
  toast('✅ Профиль сохранён','ok');
  buildNavigation();goBack();
}
