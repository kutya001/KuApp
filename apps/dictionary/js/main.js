'use strict';
/* ===== TTS ===== */
function speak(text,langCode){
  if(!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text);
  u.lang=LANG_CODES[langCode]||langCode;
  u.rate=0.85;
  speechSynthesis.speak(u);
}

/* ===== UTILS ===== */
function shuffle(a){const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b}

function toast(msg,type){
  const t=document.getElementById('toast');
  t.textContent=msg;
  t.className=type||'';
  t.classList.add('show');
  clearTimeout(t._tid);
  t._tid=setTimeout(()=>t.classList.remove('show'),2500);
}

function showLoader(on){document.getElementById('loader').classList.toggle('show',on)}

function toggleHelp(){
  const h=document.getElementById('help-box');
  h.style.display=h.style.display==='none'?'block':'none';
}

/* ===== START ===== */
document.addEventListener('DOMContentLoaded',init);
