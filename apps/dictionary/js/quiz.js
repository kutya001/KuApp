'use strict';
/* ===== QUIZ ===== */
function initQuiz(limit){
  limit=limit||99999;
  const words=getWords(ui.category);
  if(words.length<2){toast('Нужно минимум 2 слова для теста','err');goBack();return}
  qz={words:shuffle([...words]).slice(0,Math.min(words.length,limit)),index:0,score:0,answered:false,allWords:words};
  document.getElementById('qz-done').style.display='none';
  document.getElementById('qz-total').textContent=qz.words.length;
  showQuizQ();
}

function startQuiz(){openSessionConfig('quiz')}

function showQuizQ(){
  if(qz.index>=qz.words.length){showQuizDone();return}
  qz.answered=false;
  const w=qz.words[qz.index];
  document.getElementById('qz-score').textContent=qz.score;
  document.getElementById('qz-prog').style.width=Math.round((qz.index/qz.words.length)*100)+'%';
  document.getElementById('qz-lang').textContent=getLangName(w.langFrom)+' → '+getLangName(w.langTo);
  document.getElementById('qz-question').textContent=w.wordFrom;
  document.getElementById('qz-next').style.display='none';

  // Generate options
  const correct=w.wordTo;
  const pool=qz.allWords.filter(x=>x.wordTo!==correct&&x.langTo===w.langTo);
  const wrongs=shuffle(pool).slice(0,3).map(x=>x.wordTo);
  // If not enough wrong answers, fill with dummy
  while(wrongs.length<3) wrongs.push('—');
  const opts=shuffle([correct,...wrongs]);

  const container=document.getElementById('qz-opts');
  container.innerHTML='';
  opts.forEach(opt=>{
    const btn=document.createElement('button');
    btn.className='quiz-opt';
    btn.textContent=opt;
    btn.addEventListener('click',()=>answerQuiz(btn,opt,correct,w));
    container.appendChild(btn);
  });
}

function answerQuiz(btn,selected,correct,w){
  if(qz.answered) return;
  qz.answered=true;
  const isCorrect=selected===correct;
  if(isCorrect) qz.score++;

  // Update progress
  const key=wordKey(w);
  if(!progress[key]) progress[key]={known:0,attempts:0,lastSeen:0};
  progress[key].attempts++;
  progress[key].lastSeen=Date.now();
  if(isCorrect) progress[key].known=Math.min((progress[key].known||0)+1,5);
  else progress[key].known=Math.max((progress[key].known||0)-1,0);
  saveProgress();

  document.querySelectorAll('.quiz-opt').forEach(b=>{
    b.classList.add('disabled');
    if(b.textContent===correct) b.classList.add('correct');
  });
  if(!isCorrect) btn.classList.add('wrong');

  document.getElementById('qz-score').textContent=qz.score;
  if(navigator.vibrate) navigator.vibrate(isCorrect?10:[20,30,20]);

  document.getElementById('qz-next').style.display='block';
}

function nextQuizQ(){qz.index++;showQuizQ()}

function showQuizDone(){
  document.getElementById('qz-done').style.display='block';
  document.getElementById('qz-opts').innerHTML='';
  document.getElementById('qz-next').style.display='none';
  document.getElementById('qz-prog').style.width='100%';
  const wrong=qz.words.length-qz.score;
  document.getElementById('qzd-correct').textContent=qz.score;
  document.getElementById('qzd-wrong').textContent=wrong;
  document.getElementById('qzd-pct').textContent=Math.round(qz.score/qz.words.length*100)+'%';
  document.querySelector('#v-quiz .quiz-score').style.display='none';
  document.querySelector('#v-quiz .quiz-lang').style.display='none';
  document.querySelector('#v-quiz .quiz-question').style.display='none';
  updateRating();
}
