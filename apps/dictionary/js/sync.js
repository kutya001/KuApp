'use strict';
/* ===== SYNC ===== */
async function syncData(){
  showLoader(true);
  try{
    const parts=['languages','categories','words','ratings'];
    const results=await Promise.allSettled(parts.map(p=>DictApi[p]()));
    // что загрузилось — берём, остальное остаётся из памяти устройства
    results.forEach((r,i)=>{if(r.status==='fulfilled')data[parts[i]]=r.value});
    const failed=results.slice(0,3).find(r=>r.status==='rejected');
    saveCache();
    initLangSelectors();
    if(failed) toast((data.words.length?'Показан сохранённый словарь. ':'')+failed.reason.message,'err');
    else toast('Данные обновлены ✓','ok');
    if(ui.view==='home') renderHome();
    else if(ui.view==='settings') renderSettings();
  }catch(e){
    console.error(e);
    toast('Ошибка: '+e.message,'err');
  }
  showLoader(false);
}

/* ===== LANG SELECTORS ===== */
function initLangSelectors(){
  const sf=document.getElementById('sel-from'),st=document.getElementById('sel-to');
  sf.innerHTML='';st.innerHTML='';
  const langs=data.languages.length?data.languages:[{code:'ru',name:'Русский'},{code:'en',name:'English'}];
  langs.forEach(l=>{
    sf.appendChild(new Option(l.name,l.code));
    st.appendChild(new Option(l.name,l.code));
  });
  sf.value=ui.langFrom||langs[0]?.code||'ru';
  st.value=ui.langTo||(langs[1]?.code||langs[0]?.code||'en');
  ui.langFrom=sf.value; ui.langTo=st.value;
}

function onLangChange(){
  ui.langFrom=document.getElementById('sel-from').value;
  ui.langTo=document.getElementById('sel-to').value;
  saveCfg();
  renderHome();
}

function swapLangs(){
  const t=ui.langFrom; ui.langFrom=ui.langTo; ui.langTo=t;
  document.getElementById('sel-from').value=ui.langFrom;
  document.getElementById('sel-to').value=ui.langTo;
  saveCfg(); renderHome();
}
