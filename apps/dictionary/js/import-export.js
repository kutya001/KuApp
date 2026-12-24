'use strict';
/* ===== BULK IMPORT ===== */
async function bulkImport(){
  const cat=document.getElementById('imp-cat').value;
  const text=document.getElementById('imp-text').value.trim();
  if(!editGuard())return;
  if(!cat||!text){toast('Выберите категорию и введите слова','err');return}
  const lines=text.split('\n').map(l=>l.trim()).filter(Boolean);
  if(!lines.length){toast('Нет строк для импорта','err');return}

  const rows=[];
  for(const line of lines){
    const sep=line.includes('\t')?'\t':'|';
    const parts=line.split(sep).map(p=>p.trim());
    if(parts.length<2) continue;
    if(!parts[0]||!parts[1]) continue;
    rows.push(wordToRow({category:cat,langFrom:ui.langFrom,wordFrom:parts[0],langTo:ui.langTo,wordTo:parts[1],transcription:parts[2]}));
  }
  if(!rows.length){toast('Не удалось разобрать строки','err');return}

  showLoader(true);
  try{
    data.words.push(...(await DictApi.add('dict_words',rows)).map(wordFromRow));
    saveCache();
    document.getElementById('imp-text').value='';
    toast(`Импортировано ${rows.length} слов`,'ok');
    if(ui.view==='home') renderHome();
  }catch(e){toast('Ошибка: '+e.message,'err')}
  showLoader(false);
}

/* ===== JSON EXPORT / IMPORT ===== */
function exportJSON(){
  const lf=document.getElementById('exp-lf').value;
  const lt=document.getElementById('exp-lt').value;
  const cat=document.getElementById('exp-cat').value;
  const words=data.words.filter(w=>w.langFrom===lf&&w.langTo===lt&&(!cat||w.category===cat));
  if(!words.length){toast('Нет слов для экспорта','err');return}
  const exportData={langFrom:lf,langTo:lt,category:cat||'all',exported:new Date().toISOString(),words:words.map(w=>({category:w.category,wordFrom:w.wordFrom,wordTo:w.wordTo,transcription:w.transcription||''}))};
  const blob=new Blob([JSON.stringify(exportData,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);
  a.download=`words_${lf}_${lt}${cat?'_'+cat:''}_${Date.now()}.json`;
  a.click();URL.revokeObjectURL(a.href);
  toast('Экспортировано '+words.length+' слов','ok');
}

function exportToClipboard(){
  const lf=document.getElementById('exp-lf').value;
  const lt=document.getElementById('exp-lt').value;
  const cat=document.getElementById('exp-cat').value;
  const words=data.words.filter(w=>w.langFrom===lf&&w.langTo===lt&&(!cat||w.category===cat));
  if(!words.length){toast('Нет слов для экспорта','err');return}
  const exportData={langFrom:lf,langTo:lt,category:cat||'all',words:words.map(w=>({category:w.category,wordFrom:w.wordFrom,wordTo:w.wordTo,transcription:w.transcription||''}))};
  navigator.clipboard.writeText(JSON.stringify(exportData,null,2)).then(()=>toast('Скопировано в буфер обмена','ok')).catch(()=>toast('Не удалось скопировать','err'));
}

function onImportFile(event){
  const file=event.target.files[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=function(e){
    const result=parseImportRaw(e.target.result);
    if(!result.ok){toast('❌ '+result.error.split('\n')[0],'err');return}
    importJSON(result.json);
  };
  reader.readAsText(file);
  event.target.value='';
}

async function importJSON(json){
  if(!json.words||!Array.isArray(json.words)){toast('Неверный формат JSON','err');return}
  if(!editGuard())return;
  const lf=json.langFrom||ui.langFrom;
  const lt=json.langTo||ui.langTo;
  showLoader(true);
  // свежий словарь: по старой копии в памяти нашлись бы ложные повторы
  try{ data.words=await DictApi.words(); }
  catch(e){toast('Импорт отменён: '+e.message,'err');showLoader(false);return}
  let added=0,updated=0,skipped=0;
  const newRows=[];
  const updates=[];
  for(const w of json.words){
    if(!w.wordFrom||!w.wordTo){skipped++;continue}
    const cat=w.category||json.category||'general';
    const existing=data.words.findIndex(x=>x.langFrom===lf&&x.langTo===lt&&x.wordFrom.toLowerCase()===w.wordFrom.toLowerCase());
    if(existing>=0){
      const old=data.words[existing];
      if(old.wordTo===w.wordTo&&old.transcription===(w.transcription||'')){skipped++;continue}
      updates.push({idx:existing,row:wordToRow({category:cat,langFrom:lf,wordFrom:w.wordFrom,langTo:lt,wordTo:w.wordTo,transcription:w.transcription})});
      updated++;
    }else{
      newRows.push(wordToRow({category:cat,langFrom:lf,wordFrom:w.wordFrom,langTo:lt,wordTo:w.wordTo,transcription:w.transcription}));
      added++;
    }
  }
  if(!added&&!updated){
    toast(`Нечего импортировать: все ${skipped} слов уже в базе`,'ok');
    showLoader(false);
    return;
  }
  try{
    if(newRows.length) data.words.push(...(await DictApi.add('dict_words',newRows)).map(wordFromRow));
    for(let i=0;i<updates.length;i+=8){          // по 8 запросов сразу
      await Promise.all(updates.slice(i,i+8).map(async u=>{data.words[u.idx]=wordFromRow(await DictApi.save('dict_words','id',data.words[u.idx].id,u.row))}));
    }
    saveCache();
    const msg=`Импорт: +${added} новых, ↻${updated} обновлено, =${skipped} пропущено`;
    toast(msg,'ok');
    logEvent('import',msg);
    if(ui.view==='home')renderHome();
  }catch(e){
    const errMsg='Ошибка импорта: '+e.message;
    toast(errMsg,'err');
    logEvent('import_error',errMsg);
  }
  showLoader(false);
}
