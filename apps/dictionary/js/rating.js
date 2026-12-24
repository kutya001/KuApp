'use strict';
/* ===== RATING ===== */
async function updateRating(){
  if(!canEdit())return;                        // гость в общий рейтинг не попадает
  const learned=Object.values(progress).filter(p=>p.known>=3).length;
  try{
    await KuCloud.rpc('dict_submit_quiz',{p_words_learned:learned,p_quiz_score:Math.round(qz.score/qz.words.length*100)});
    data.ratings=await DictApi.ratings();
    saveCache();
  }catch(e){toast('Результат не попал в рейтинг: '+e.message,'err')}
}

function renderRating(){
  const list=document.getElementById('rating-list');
  list.innerHTML='';
  const sorted=[...data.ratings].sort((a,b)=>(b.words_learned||0)-(a.words_learned||0)||(b.quiz_score||0)-(a.quiz_score||0));
  if(!sorted.length){list.innerHTML='<div class="empty"><div class="em-icon">🏆</div><p>Нет данных рейтинга.<br>Пройдите тест, чтобы появиться здесь.</p></div>';return}
  sorted.forEach((r,i)=>{
    const d=document.createElement('div');d.className='rating-item';
    const posClass=i<3?'p'+(i+1):'';
    d.innerHTML=`<div class="rating-pos ${posClass}">${i+1}</div>
      <div class="rating-name">${esc(r.login)}${r.is_me?' — вы':''}<div class="rating-detail">Тестов: ${r.quizzes_done||0} · Последний: ${r.last_active||'—'}</div></div>
      <div><div class="rating-score">${r.words_learned||0} слов</div><div class="rating-detail">${r.quiz_score||0}%</div></div>`;
    list.appendChild(d);
  });
}
