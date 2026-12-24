'use strict';
/* ======================================================================
   AUTH
   ====================================================================== */
let authPhone='';
function startAuth(){
  loadDB();
  const phone=document.getElementById('auth-phone').value.trim();
  if(!phone){document.getElementById('auth-err').textContent='Введите номер телефона';return;}
  authPhone=phone;
  document.getElementById('otp-hint').textContent='Код отправлен на '+phone;
  document.querySelectorAll('.otp-inp').forEach(i=>i.value='');
  document.getElementById('otp-err').textContent='';
  showView('v-otp');
}
function verifyOTP(){
  const inputs=document.querySelectorAll('.otp-inp');
  let code=''; inputs.forEach(i=>code+=i.value);
  if(code.length<4){document.getElementById('otp-err').textContent='Введите 4-значный код';return;}
  loadDB();
  // Find existing user or create new one
  let u=DB.users.find(u=>u.phone===authPhone);
  if(!u){
    u={id:uid(),phone:authPhone,email:'',name:'',role:'buyer',phoneVerified:true,emailVerified:false,verified:0,buyerType:'individual'};
    DB.users.push(u);
  }
  u.phoneVerified=true;
  currentUser=u;
  saveDB();
  lsSet('stroymarket_uid',u.id);
  toast('✅ Номер подтверждён','ok');
  enterPlatform();
}
function resendOTP(){ toast('📱 Код отправлен повторно','ok'); }
function verifyVia(method){ toast('📱 Код отправлен через '+method,'ok'); }
function quickGoogleAuth(){
  loadDB();
  const u=DB.users.find(u=>u.id==='b1');
  if(u){currentUser=u;lsSet('stroymarket_uid',u.id);enterPlatform();}
}

// OTP input auto-focus
document.querySelectorAll('.otp-inp').forEach(inp=>{
  inp.addEventListener('input',function(){
    if(this.value.length===1){
      const next=this.nextElementSibling;
      if(next&&next.classList.contains('otp-inp')) next.focus();
    }
  });
  inp.addEventListener('keydown',function(e){
    if(e.key==='Backspace'&&!this.value){
      const prev=this.previousElementSibling;
      if(prev&&prev.classList.contains('otp-inp')){prev.focus();prev.value='';}
    }
  });
});
