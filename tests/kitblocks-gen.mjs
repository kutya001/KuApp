/* Поиск уровней «Побега» (на сайт не нужен): отжиг расстановки, оценка — самое далёкое от выезда положение связной области.
 *   node tests/kitblocks-gen.mjs найти out.json 600 77 [прежние.json …] — искать 600 с от зерна 77; с прежними находками — улучшать их самые трудные
 *   node tests/kitblocks-gen.mjs выбрать a.json b.json …               — отобрать 120 непохожих и записать apps/escape/js/levels.js */
import fs from 'node:fs'; import vm from 'node:vm';
const [cmd, ...arg] = process.argv.slice(2);
if (cmd === 'выбрать') pick(arg); else if (cmd === 'найти') find(...arg); else console.log('см. начало файла');
function find(out, secs, sd = 1, ...old) {
secs = +secs; sd = +sd;
const rnd=()=>{sd=sd+0x6D2B79F5|0;let t=Math.imul(sd^sd>>>15,1|sd);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}; const ri=n=>rnd()*n|0;
const HS=1<<18, keys=new Float64Array(HS), val=new Int32Array(HS), stamp=new Int32Array(HS); let st=0; const LIM=25000; const order=new Float64Array(LIM+50), dist=new Int16Array(LIM+50);
const g=new Int8Array(36);
function idx(k){let h=Math.imul((k%4294967291)>>>0,2654435761)>>>0; h=(h^(h>>>15))&(HS-1); while(stamp[h]===st&&keys[h]!==k)h=(h+1)&(HS-1); return h}
function grid(cs){const q=new Int8Array(36).fill(-1); for(let i=0;i<cs.length;i++){const c=cs[i];for(let j=0;j<c.l;j++){const a=c.v?(c.p+j)*6+c.k:c.k*6+c.p+j; if(q[a]>=0)return null;q[a]=i}}return q}
function ev(cs){ // cs: cars; returns {d, state, size}
  const n=cs.length,W=cs.map((_,i)=>5**i),p=new Int8Array(n); st++; let s0=0; cs.forEach((c,i)=>s0+=c.p*W[i]); let h=idx(s0);stamp[h]=st;keys[h]=s0;val[h]=0;order[0]=s0;let cnt=1;
  const each=(s,f)=>{let r=s;for(let i=0;i<n;i++){p[i]=r%5;r=(r-p[i])/5} g.fill(-1);for(let i=0;i<n;i++){const c=cs[i],d=c.v?6:1;let q=c.v?p[i]*6+c.k:c.k*6+p[i];for(let j=0;j<c.l;j++,q+=d)g[q]=i}
    for(let i=0;i<n;i++){const c=cs[i],d=c.v?6:1,b=c.v?c.k:c.k*6; for(let a=p[i]-1;a>=0&&g[b+a*d]<0;a--)f(s+(a-p[i])*W[i]); for(let a=p[i]+1;a+c.l<=6&&g[b+(a+c.l-1)*d]<0;a++)f(s+(a-p[i])*W[i])}};
  for(let i=0;i<cnt;i++){ if(cnt>LIM-40)return null; each(order[i],t=>{const h=idx(t);if(stamp[h]!==st){stamp[h]=st;keys[h]=t;val[h]=cnt;order[cnt++]=t}}) }
  const Q=[]; dist.fill(-1,0,cnt); for(let i=0;i<cnt;i++)if(order[i]%5===4){dist[i]=0;Q.push(i)} if(!Q.length)return null;
  for(let a=0;a<Q.length;a++){const i=Q[a];each(order[i],t=>{const j=val[idx(t)];if(dist[j]<0){dist[j]=dist[i]+1;Q.push(j)}})}
  const m=Q[Q.length-1]; return {d:dist[m],s:order[m],size:cnt};
}
const str=(cs,s)=>{const q=Array(36).fill('.');cs.forEach((c,i)=>{const p=s%5;s=(s-p)/5;for(let j=0;j<c.l;j++)q[c.v?(p+j)*6+c.k:c.k*6+p+j]=String.fromCharCode(65+i)});return q.join('')};
const rc=()=>{const l=rnd()<.68?2:3;return{l,v:rnd()<.55,k:ri(6),p:ri(7-l)}};
function init(n){for(;;){const cs=[{l:2,v:false,k:2,p:ri(2)}];let t=0;while(cs.length<n&&t++<200){const c=rc();if(!c.v&&c.k===2)continue;cs.push(c);if(!grid(cs))cs.pop()}if(cs.length>=n)return cs}}
const top=old.flatMap(f=>JSON.parse(fs.readFileSync(f))).filter(q=>q.d>=28); const bank=new Map();
const parse=s=>[...new Set(s)].filter(c=>c!=='.').sort().map(c=>{const a=[...s].flatMap((q,i)=>q===c?[i]:[]),v=a[1]-a[0]===6;return{l:a.length,v,k:v?a[0]%6:a[0]/6|0,p:v?a[0]/6|0:a[0]%6}});
const pickTop=()=>{const l=[...top,...[...bank].filter(q=>q[1][0]>=33).map(([s])=>({s}))];return parse(l[ri(l.length)].s)}; const end=Date.now()+secs*1000; let runs=0;
const save=()=>fs.writeFileSync(out,JSON.stringify([...bank].map(([s,d])=>({s,d:d[0],n:d[1],z:d[2]}))));
while(Date.now()<end){ runs++; const tn=5+ri(9); let cs=top.length?pickTop():init(tn),e=ev(cs),sc=e?e.d:-1,T=top.length?1.3:2.2; const cap=300;
  for(let it=0;it<cap&&Date.now()<end;it++){T*=.988; const nc=cs.map(c=>({...c}));const r=rnd();
    if(r<.25&&nc.length>4)nc.splice(1+ri(nc.length-1),1); if((r>=.15&&r<.6)&&nc.length<13)nc.push(rc()); else if(r>=.6){const i=1+ri(nc.length-1);nc[i]=rc()}
    if(nc.some((c,i)=>i&&!c.v&&c.k===2)||!grid(nc))continue; const q=ev(nc); if(!q)continue; const s2=q.d-nc.length*.05;
    if(s2>=sc||rnd()<Math.exp((s2-sc)/T)){cs=nc;sc=s2; if(q.d>=3)bank.set(str(nc,q.s),[q.d,nc.length,q.size])}}
  if(runs%5===0)save(); }
save(); const hist={}; for(const [,d] of bank)hist[d[0]]=(hist[d[0]]||0)+1; console.log(runs,bank.size,JSON.stringify(hist));
}
function pick(files) {
const c0=vm.createContext({});vm.runInContext(fs.readFileSync(new URL('../apps/escape/js/logic.js', import.meta.url),'utf8')+';globalThis.X=Park',c0);const P=c0.X,all=files.flatMap(f=>JSON.parse(fs.readFileSync(f)));
const max=Math.max(...all.map(q=>q.d)),pts=[[1,3],[10,5],[25,8],[45,12],[65,16],[85,21],[105,28],[120,max]];const T=n=>{for(let i=1;i<pts.length;i++)if(n<=pts[i][0]){const[a,x]=pts[i-1],[b,y]=pts[i];return Math.round(x+(y-x)*(n-a)/(b-a))}};
const diff=(a,b)=>{let d=0;for(let i=0;i<36;i++)if((a[i]==='.')!==(b[i]==='.')||(a[i]==='A')!==(b[i]==='A'))d++;return d};
// подписи буквами зависят от порядка — сравниваем ещё и форму машин
const sig=s=>{let r='';for(let i=0;i<36;i++){const c=s[i];r+=c==='.'?'.':s[i+1]===c&&i%6<5||s[i-1]===c&&i%6?'h':'v'}return r},sd=(a,b)=>{let d=0;for(let i=0;i<36;i++)if(a[i]!==b[i])d++;return d};
all.forEach(q=>q.g=sig(q.s));const got=[];
for(let n=120;n>=1;n--){const t=T(n);let best=null,bv=1e9;for(const q of all){const e=Math.abs(q.d-t);if(e>3||q.u)continue;const near=got.length?Math.min(...got.map(o=>sd(o.g,q.g))):36;if(near<9)continue;const v=e*6+Math.max(0,15-near)*1.5+q.n*(n<40?1.2:.2)+(n<40&&q.n<5?4:0);if(v<bv){bv=v;best=q}}if(!best){console.log('нет',n,t);continue}best.u=1;got.push(best)}
got.sort((a,b)=>a.d-b.d||a.n-b.n);let mt=0;for(const q of got){const c=P.parse(q.s),t=performance.now(),r=P.solve(c,c.map(x=>x.p));mt=Math.max(mt,performance.now()-t);if(!r||r.length!==q.d)throw new Error(q.s+' '+q.d+' '+(r&&r.length))}
console.log(got.length,got.map(q=>q.d).join(' '),'макс. решение мс',mt);
let o="'use strict';\n/* Уровни «Побега» по возрастанию трудности: «наименьшее число ходов:стоянка» (36 букв построчно, A — красный грузовик).\n * Найдены перебором заранее: случайные стоянки, для каждой — самое далёкое от выезда положение; минимум проверяет решатель в tests/kitblocks.test.mjs. */\nconst LEVELS = `\n";for(let i=0;i<got.length;i+=4)o+=got.slice(i,i+4).map(q=>q.d+':'+q.s).join(' ')+'\n';o+="`.trim().split(/\\s+/).map(s => { const [min, map] = s.split(':'); return { min: +min, map }; });\n";
fs.writeFileSync(new URL('../apps/escape/js/levels.js', import.meta.url),o);
}
