'use strict';
/* ═══ 3D и 2.5D: WebGL 2 (если его нет — WebGL 1) без библиотек ═══
 * Из чего складывается скорость:
 *  · одинаковые вершины модели хранятся один раз (pack) — видеокарта считает их втрое меньше;
 *  · мир порезан на куски с границами: рисуется только то, что попало в кадр, от ближнего к дальнему;
 *  · дальние деревья и животные — упрощённые (Mesh.q);
 *  · фактура предмета — одно чтение картинки шума, номер материала разбирается в вершинном шейдере; узоры (материал 12) лежат в той же картинке;
 *  · тень — сравнение глубины самой видеокартой: вместо тринадцати чтений — четыре;
 *  · не успеваем к кадру — GOV снижает чёткость и густоту травы ступенями, а не рывком. */
const LIGHT = (() => { const l = Math.hypot(.55, 1, .42); return [.55 / l, 1 / l, .42 / l]; })(), STAT = { tris: 0, calls: 0 };
let G2 = false, NT = null, OT = null, sm = null, sd = null, dots = null, PD = null, PS = null, PP = null, P = null, glDead = false;
let chunks = [], grass = [], outer = [], meadow = [], ground = null, far = null, river = null, disc = null, quad = null, shadowDirty = true, occDirty = true, dyn = new Map();
const GMAX = 32;                                          // на сколько клеток вокруг фермы растёт трава

/* ── Качество: 0 — всё, дальше проще. Ступень подбирается по времени кадра и запоминается ── */
const GRADE = [{ k: 1, grass: 1, taps: 4 }, { k: .85, grass: .75, taps: 4 }, { k: .75, grass: .5, taps: 1 }, { k: .66, grass: .3, taps: 1 }, { k: .6, grass: 0, taps: 1, low: 1 }];
const GOV = {
  lv: 0, n: 0, bad: 0, sum: 0, good: 0, fail: [0, 0, 0, 0, 0], since: 0, from: null, stuck: false,
  /** Раз в 50 кадров: больше трети опоздали — ступень ниже; полминуты всё гладко — пробуем выше (не вышло дважды — больше не пробуем).
   *  Стало проще, а быстрее не стало — дело не в картинке (экран сам держит 30 кадров): возвращаем как было. */
  step(dt) {
    if (cfg.low || this.stuck || cam.mode === '2d' || dt >= .1 || dt <= 0) return; this.n++; this.sum += dt; if (dt > .0215) this.bad++; if (this.n < 50) return;
    const share = this.bad / this.n, avg = this.sum / this.n; this.n = this.bad = this.sum = 0; this.since++;
    if (this.from && this.lv >= 2 && share > .34 && avg > this.from.avg * .94) { this.stuck = true; this.set(this.from.lv); return; }
    if (share > .34 && this.lv < GRADE.length - 1) { this.from = this.from || { lv: this.lv, avg }; if (this.since < 12) this.fail[this.lv]++; this.set(this.lv + (avg > .045 && this.lv < 3 ? 2 : 1)); return; }
    if (share < .06) this.from = null; this.good = share < .06 ? this.good + 1 : 0; if (this.good > 36 && this.lv && this.fail[this.lv - 1] < 2) this.set(this.lv - 1);
  },
  set(v) { this.lv = Math.max(0, Math.min(GRADE.length - 1, v)); this.good = this.since = this.n = this.bad = this.sum = 0; if (cfg.lv !== this.lv) { cfg.lv = this.lv; saveCfg(); } shadowDirty = true; },
  reset() { this.fail.fill(0); this.from = null; this.stuck = false; this.set(0); }
};
const low = () => cfg.low || !!GRADE[GOV.lv].low;
/** Точек на экране — не больше, чем нужно глазу: на 4K-мониторе картинка считается мельче и растягивается. */
function glSize() { const k = cfg.low ? Math.min(1, DPR) : DPR * GRADE[GOV.lv].k, cap = low() ? 1.3e6 : 2.5e6, s = Math.min(k, Math.sqrt(cap / (W * H))); return [Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s))]; }

/* ── Шейдеры. Пишутся на GLSL ES 1.00, для WebGL 2 переводятся в 3.00 (up300). Фрагменты короткие: у каждой поверхности свой ── */
const MTP = [ // материал (MAT): шаг фактуры u, v; темнее всего, размах; рельеф, блик, его острота, мягкость света
  [1.3, 1.3, .94, .12, 0, 0, 30, 0], [3.1, .35, .72, .5, 0, .04, 20, 0], [1.3, 1.3, .9, .2, .1, .05, 14, 0], [.9, .9, .7, .52, .5, .07, 24, 0], [2.1, 2.1, .66, .66, .7, .05, 12, .55], [3.3, 3.3, .6, .75, .8, 0, 30, 0],
  [5, .9, .66, .6, 0, .04, 14, .35], [1, 1, 1, 0, 0, 1, 80, 0], [.6, .6, .93, .13, 0, 0, 30, 0], [1.3, 1.3, .93, .14, 0, .85, 40, 0], [2.6, 2.6, .84, .28, .12, .03, 10, .28], [1.7, 1.7, .9, .18, .12, 0, 30, .1], [0, 0, 1, 0, 0, .03, 14, .12]];
const VS = `attribute vec3 aP;attribute vec4 aN;attribute vec4 aC;uniform mat4 uVP,uM,uL;uniform float uT;uniform vec3 uF;varying vec3 vN,vS;varying vec4 vC,vW;
#ifdef OBJ
uniform vec4 uMa[16],uMb[16];uniform vec3 uPa[24],uPb[24];varying vec3 vL,vO;varying vec4 vA,vB;
#endif
void main(){vec4 p=uM*vec4(aP,1.);float gu=sin(uT*.9+p.x*.31+p.z*.17)*.5+.5;float sw=aN.w;
#ifdef OBJ
int m=int(floor(aC.a*15.+.5));if(m==12)sw=0.;
#endif
float s=sw*(.1+.12*gu);p.x+=sin(uT*1.7+p.x*1.1+p.z*.7)*s+s*.5*gu;p.z+=cos(uT*1.3+p.z*1.2)*s*.5;
#ifndef GROUND
vec2 q=p.xz-uF.xy;float k=max(sw,0.)*smoothstep(uF.z,0.,length(q));p.xz+=normalize(q+.001)*k*.3;p.y-=k*.12;
#endif
vN=mat3(uM)*aN.xyz;vC=aC;vW=vec4(p.xyz,smoothstep(.75,1.7,sin(p.x*.13+uT*.045)+sin(p.z*.11-uT*.03+sin(p.x*.07)*1.4)+sin((p.x+p.z)*.19+uT*.02)*.5));
#ifdef OBJ
vL=aP;vO=aN.xyz;vA=uMa[m];vB=uMb[m];if(m==12){float t=floor(aC.b*255.+.5),r=floor(t/4.);int k=int(floor(aN.w*127.+.5));vL=vec3((vec2(t-r*4.,r)+aC.rg*.976+.012)*.25,0.);vC.rgb=uPa[k];vA=vec4(uPb[k],t>11.5?1.:0.);}
#endif
#ifdef GRASS
vC.rgb*=.92+.2*gu*max(aN.w,0.)*2.;
#endif
vS=(uL*vec4(p.xyz+normalize(vN)*.05,1.)).xyz*.5+.5;gl_Position=uVP*p;}`;
const FHEAD = `precision highp float;precision highp int;
#ifdef HW
precision highp sampler2DShadow;uniform sampler2DShadow uSh,uDs;
#else
uniform sampler2D uSh,uDs;
#endif
varying vec3 vN,vS;varying vec4 vC,vW;uniform sampler2D uNo,uOc;uniform vec3 uD,uSun,uAmb,uFog,uSky,uEye,uTint;uniform vec4 uP,uLm[6],uW;uniform float uT,uSm,uDy,uLn,uNr,uNe;
#ifdef HW
float cmp(vec2 u,float z){return texture(uSh,vec3(u,z));}float cmd(vec2 u,float z){return texture(uDs,vec3(u,z));}
#else
float dep(vec4 e){return dot(e,vec4(1.,1./255.,1./65025.,1./16581375.));}float cmp(vec2 u,float z){return step(z,dep(texture2D(uSh,u)));}float cmd(vec2 u,float z){return step(z,dep(texture2D(uDs,u)));}
#endif
float shade(){if(uP.x<.5)return 1.;vec3 s=vS;vec2 e=min(s.xy,1.-s.xy);float m=min(e.x,e.y),z=s.z-BIAS,a;
#ifdef SOFT
a=(cmp(s.xy+vec2(-.5,-1.3)*uSm,z)+cmp(s.xy+vec2(1.3,-.5)*uSm,z)+cmp(s.xy+vec2(.5,1.3)*uSm,z)+cmp(s.xy+vec2(-1.3,.5)*uSm,z))*.25;
#else
a=cmp(s.xy,z);
#endif
#ifndef LOW
if(uDy>.5)a=min(a,cmd(s.xy,z-.0005));
#endif
return m<.004||s.z>1.?1.:mix(1.,a,smoothstep(.004,.05,m));}
vec3 skyAt(vec3 r){return mix(uFog,uSky,smoothstep(0.,.5,r.y));}
vec4 done(vec3 c,vec3 n,vec3 V,float sh,float wrap,float sp,float pw,float refl,float gl,vec3 em){
sh*=1.-.3*vW.w*uP.x;float up=smoothstep(.55,.95,n.y);c*=1.-uW.x*.22*up;sp+=uW.x*.4*up;refl+=uW.x*.16*up;
float d=dot(n,uD);d=mix(max(d,0.),d*.5+.5,wrap);vec3 l=uAmb*mix(vec3(.64,.6,.52),vec3(1.06,1.08,1.12),n.y*.5+.5)+uSun*(d*.96*sh);
if(uLn>.5)for(int i=0;i<6;i++){vec3 q=uLm[i].xyz-vW.xyz;float r=dot(q,q);l+=vec3(1.,.7,.36)*uLm[i].w*(max(dot(n,q)/sqrt(r+.01),0.)*.8+.2)/(1.+r*1.1);}
vec3 o=c*l;float bk=max(dot(-V,uD),0.);o+=c*uSun*(wrap*sh*bk*bk*bk*.8);vec3 H=normalize(V+uD);o+=uSun*sp*sh*pow(max(dot(n,H),0.),pw);if(refl>0.){float f=refl*(.25+.75*pow(1.-max(dot(n,V),0.),3.));o=mix(o,skyAt(reflect(-V,n)),f);}
o=mix(o,vec3(1.,.8,.42)*1.12,gl*uP.y);if(uNe>.5){
#ifdef OBJ
float r=1.-max(dot(n,V),0.);em+=mix(vec3(1.,.2,.8),vec3(.1,.85,1.),n.y*.5+.5)*r*r*r*.55;
#endif
o=o*vec3(.9,.85,1.15)+em;}
float y=dot(o,vec3(.3,.59,.11));o=mix(vec3(y),o,1.07);o=o/(1.+max(o-.72,0.)*.55);o=mix(o,uTint,uP.z);float ds=distance(vW.xyz,uEye);
if(uP.w>0.){float f=1.-exp(-max(ds-uP.w,0.)*.0046);o=mix(o,uFog+uSun*.3*pow(bk,10.),f);o=mix(o,uFog*1.03,uW.y*.75*exp(-max(vW.y,0.)*1.2)*(1.-exp(-ds*.035)));}
return vec4(o,1.);}
`;
const FS = {
  // предметы: одно чтение фактуры, черепица и доски — счётом
  obj: `varying vec3 vL,vO;varying vec4 vA,vB;
void main(){
#ifdef NEAR
if(uNr>0.){float q=distance(vW.xyz,uEye)/uNr;if(q<1.&&fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.99,78.23)))*43758.5)>q*q*q)discard;}
#endif
vec3 n=normalize(vN),V=normalize(uEye-vW.xyz),c=vC.rgb;float mt=floor(vC.a*15.+.5),gl=0.,sp=vB.y,pw=vB.z,wrap=vB.w,refl=0.;
if(mt>14.5){gl=1.;sp=.7;pw=60.;refl=.3;}
else if(mt>11.5&&mt<12.5){float o=texture2D(uNo,vL.xy).a,e=clamp(distance(vW.xyz,uEye)*.016,.05,.42);c=mix(c,vA.rgb,vA.w>.5?o:smoothstep(.5-e,.5+e,o));if(abs(vO.y)<.75)c*=mix(.74,1.,smoothstep(-.02,.35,vW.y));}
#ifndef LOW
else{vec3 a=abs(vO);bool top=a.y>a.x&&a.y>a.z;vec2 u=top?vL.xz:a.x>a.z?vL.zy:vL.xy,w=u;if(mt>.5&&mt<1.5&&a.y>.5)w=w.yx;if(mt>6.5&&mt<7.5)w=vW.xz*.6+uT*vec2(.02,.03);
vec4 t=texture2D(uNo,w*vA.xy);float g=mt>.5&&mt<1.5||mt>5.5&&mt<6.5||mt>9.5&&mt<10.5?t.g:t.r;c*=vA.z+vA.w*g;n=normalize(n+(t.rgb-.5)*vB.x);
if(mt>1.5&&mt<2.5){vec2 q=a.z>a.x?vL.xy:vL.zy;q.y/=.085;float r=floor(q.y);q.x=q.x/.13+mod(r,2.)*.5;vec2 f=fract(q);float h=fract(sin(dot(vec2(floor(q.x),r),vec2(12.99,78.23)))*43758.5);c*=(.8+.36*h)*mix(.6,1.,smoothstep(0.,.32,f.y))*mix(.8,1.,smoothstep(0.,.1,f.x)*smoothstep(1.,.9,f.x));}
else if(mt>6.5&&mt<7.5){n=normalize(vec3((t.r-.5)*.8,1.,(t.g-.5)*.8));refl=.42;}
else if(mt>7.5&&mt<8.5){if(a.y<.6){float y=vL.y/.115,f=fract(y);c*=mix(.72,1.,smoothstep(0.,.14,f))*(.96+.08*fract(sin(floor(y)*78.23)*43758.5));}}
else if(mt>8.5&&mt<9.5)refl=.2;
if(a.y<.75)c*=mix(.68,1.,smoothstep(-.02,.4,vW.y));}
#endif
if((mt<3.5||mt>4.5)&&dot(n,V)<0.)n=-n;
gl_FragColor=done(c,n,V,shade(),wrap,sp,pw,refl,gl,vec3(0.));}`,
  // земля: трава двух видов, сухие пятна, цветы точками, тропа и песок (vC.a — их доля)
  ground: `void main(){vec3 n=normalize(vN),V=normalize(uEye-vW.xyz),em=vec3(0.);vec2 p=vW.xz;vec4 a=texture2D(uNo,p*.043),b=texture2D(uNo,p*.31),oc=texture2D(uOc,(p+4.)/32.);
#ifdef LOW
vec4 d=b;
#else
vec4 d=texture2D(uNo,p*1.7);
#endif
vec3 g=mix(vec3(.25,.4,.15),vec3(.43,.55,.22),a.r*.7+b.b*.4);g=mix(g,vec3(.55,.53,.24),smoothstep(.56,.86,a.b)*.5);g=mix(g,mix(vec3(.34,.54,.19),vec3(.48,.64,.27),a.r*.6+b.b*.4),oc.g*.85);g*=.78+.44*(d.r*.6+b.r*.4);
vec2 q=floor(p);g*=1.+(mod(q.x+q.y,2.)-.5)*.06*oc.g;float k=smoothstep(.38,.62,vC.a+(b.r-.5)*.45+(d.g-.5)*.2);vec3 c=mix(g,vC.rgb*(.72+.56*(d.r*.6+b.b*.4)),k);n=normalize(n+vec3(b.r-.5,0.,b.g-.5)*.35);float ds=distance(vW.xyz,uEye);
#ifndef LOW
{vec2 w=p*2.7,i=floor(w),f=fract(w)-.5;float h=fract(sin(dot(i,vec2(12.99,78.23)))*43758.5),m=smoothstep(.5,.66,a.g*.6+a.b*.5)*(1.-oc.g*.55);if(h<.6*m){vec2 o=(vec2(fract(h*173.3),fract(h*917.7))-.5)*.7;float r=length(f-o);vec3 fc=h<.17?vec3(1.,.97,.9):h<.32?vec3(1.,.82,.25):h<.5?vec3(.92,.17,.1):vec3(.62,.54,.95);c=mix(c,fc,smoothstep(.13,.085,r)*(1.-k)*(1.-oc.r)*smoothstep(34.,12.,ds));}}
#endif
float sh=shade()*(1.-.34*oc.r);c*=1.-.2*oc.r;
if(uNe>.5){vec2 w=abs(fract(p)-.5),W=abs(fract(p/6.)-.5);float z=smoothstep(60.,8.,ds);em=(vec3(0.,.55,.8)*smoothstep(.465,.497,max(w.x,w.y))*.55*oc.g+vec3(1.,.15,.75)*smoothstep(.49,.499,max(W.x,W.y))*.7)*z;}
gl_FragColor=done(c,n,V,sh,0.,0.,30.,0.,0.,em);}`,
  // река (vC.a — глубина): рябь двух размеров, пена у берега, блёстки
  river: `void main(){vec2 p=vW.xz;vec4 a=texture2D(uNo,p*vec2(.13,.075)+vec2(.006,-.05)*uT),b=texture2D(uNo,p*.27+vec2(-.02,-.06)*uT);float g=vC.a;vec3 V=normalize(uEye-vW.xyz),n=normalize(vec3((a.r+b.g-1.)*.55,1.,(a.g+b.r-1.)*.55));
vec3 c=mix(vec3(.42,.7,.62),vec3(.05,.33,.47),smoothstep(0.,.9,g));c*=.9+.25*a.b;float fm=smoothstep(.2,.0,g+(b.b-.5)*.35+sin(uT*.8+p.y*1.7)*.03);c=mix(c,vec3(.94,.98,1.),max(fm*.8,smoothstep(.74,.82,b.r*.6+a.g*.45)*.35));
vec3 em=uNe>.5?vec3(0.,.5,.75)*(.25+.5*smoothstep(.35,0.,g)):vec3(0.);float sh=shade();vec4 o=done(c,n,V,sh,0.,1.2,110.,.6,0.,em);float s=step(.985,fract(sin(dot(floor(p*9.),vec2(12.99,78.23)))*43758.5+uT*.35));o.rgb+=uSun*s*sh*max(n.x+n.z,0.)*1.6*smoothstep(26.,6.,distance(vW.xyz,uEye));gl_FragColor=o;}`,
  // травинки: без фактур, свет проходит насквозь
  grass: `void main(){vec3 V=normalize(uEye-vW.xyz);gl_FragColor=done(vC.rgb,normalize(vN),V,shade(),.55,0.,30.,0.,0.,vec3(0.));}`
};
const VSD = 'attribute vec3 aP;uniform mat4 uL,uM;varying float z;void main(){gl_Position=uL*uM*vec4(aP,1.);z=gl_Position.z*.5+.5;}', FSD = 'precision highp float;varying float z;void main(){\n#ifndef HW\nvec4 e=fract(vec4(1.,255.,65025.,16581375.)*min(z,.9999));gl_FragColor=e-e.yzww*vec4(1./255.,1./255.,1./255.,0.);\n#endif\n}';
// небо: градиент, солнце или луна, облака со светлым краем к солнцу, звёзды, радуга после дождя
const VSS = 'attribute vec3 aP;varying vec2 p;void main(){p=aP.xy;gl_Position=vec4(aP.xy,.9999,1.);}', FSS = `precision highp float;varying vec2 p;uniform vec3 uR,uU,uF,uD,uSun,a,b;uniform vec4 uQ;uniform sampler2D uNo;
void main(){vec3 d=normalize(uF+p.x*uR+p.y*uU);float h=max(d.y,0.),m=max(dot(d,uD),0.),nt=uQ.x;vec3 c=mix(b,a,smoothstep(0.,.5,h));vec3 s=normalize(uSun+.001);
c+=s*(pow(m,6.)*.14+pow(m,60.)*.3+pow(m,400.)*.35)*(1.-uQ.y*.8)*(1.-nt*.6);float disc=smoothstep(.9986,.9992,m);
if(nt>.05){vec3 q=d*70.,g=floor(q);float r=fract(sin(dot(g,vec3(12.98,78.23,37.72)))*43758.5);float l=length(fract(q)-.5);c+=step(.972,r)*smoothstep(.32,.05,l)*(.6+.4*sin(uQ.z*2.+r*90.))*nt*smoothstep(.02,.25,h)*(1.-uQ.y);}
if(uQ.w>0.){vec3 v=normalize(vec3(-uD.x,-.12,-uD.z));float t=(acos(clamp(dot(d,v),-1.,1.))-.66)/.058;vec3 r=clamp(1.15-abs(t-vec3(.86,.52,.16))*vec3(2.7,3.2,2.9),0.,1.);c=mix(c,c*.62+r*.62,uQ.w*.6*smoothstep(0.,.25,t)*smoothstep(1.,.8,t)*smoothstep(.0,.12,h));}
c=mix(c,mix(vec3(1.,.96,.82),vec3(.93,.95,1.),nt)*1.05,disc*(1.-uQ.y*.9));
if(h>.01){vec2 u=d.xz/(h+.22),g=vec2(uQ.z*.0011);vec4 x=texture2D(uNo,u*.055+g),y=texture2D(uNo,u*.17-uQ.z*.0007);float k=x.b*.7+y.r*.42+uQ.y*.3,e=smoothstep(.57,.82,k)*smoothstep(.01,.16,h);
#ifdef LOW
float l=.6;
#else
float l=clamp((x.b-texture2D(uNo,(u+uD.xz/(uD.y+.35)*.55)*.055+g).b)*2.4+.55,0.,1.);
#endif
vec3 w=mix(vec3(.8,.85,.94),vec3(1.1,1.09,1.08),l)*mix(vec3(1.),vec3(.72,.75,.8),uQ.y*.7)*mix(vec3(.76)+s*.26,vec3(.17,.2,.32),nt);c=mix(c,w,e*(.92-nt*.35));}
gl_FragColor=vec4(c,1.);}`;
// точки: дым, капли, светлячки, пыль. aN — цвет (умножен на прозрачность), aC.x — размер
const VSP = 'attribute vec3 aP;attribute vec4 aN;attribute vec4 aC;uniform mat4 uVP;uniform float uPx;varying vec4 c;void main(){gl_Position=uVP*vec4(aP,1.);gl_PointSize=clamp(aC.x*uPx/gl_Position.w,1.,240.);c=aN;}', FSP = 'precision mediump float;varying vec4 c;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=c*smoothstep(1.,.15,d);}';

const up300 = (s, frag) => { s = s.replace(/\battribute\b/g, 'in').replace(/\bvarying\b/g, frag ? 'in' : 'out').replace(/\btexture2D\b/g, 'texture'); return frag ? s.replace(/^(precision \w+ float;)/m, '$1out highp vec4 fragC;').replace(/\bgl_FragColor\b/g, 'fragC') : s; };
function prog(v, f, defs = '') {
  const p = gl.createProgram(), D = (G2 ? '#version 300 es\n#define HW\n#define BIAS .0007\n' : '#define BIAS .0016\n') + defs;
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, D + (G2 ? up300(s, t === gl.FRAGMENT_SHADER) : s)); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
  ['aP', 'aN', 'aC'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace('[0]', '')] = gl.getUniformLocation(p, a.name); } return { p, u };
}
let mains = {};
/** Набор программ для ступени качества: l — экономная, s — мягкая тень, h — без неё. */
function mainProgs() {
  const k = low() ? 'l' : GRADE[GOV.lv].taps > 1 ? 's' : 'h'; if (mains[k]) return mains[k]; const d = k === 'l' ? '#define LOW\n' : k === 's' ? '#define SOFT\n' : '', mk = (n, a = '') => prog(VS, FHEAD + FS[n], d + a);
  const r = { obj: mk('obj', '#define OBJ\n'), near: mk('obj', '#define OBJ\n#define NEAR\n'), ground: mk('ground', '#define GROUND\n'), river: mk('river', '#define GROUND\n'), grass: mk('grass', '#define GRASS\n') };
  const A = new Float32Array(64), B = new Float32Array(64), pal = k => { const r = new Float32Array(72); PALV.forEach((v, i) => r.set([v[k] >> 16, v[k] >> 8 & 255, v[k] & 255].map(q => q / 255), i * 3)); return r; }; MTP.forEach((v, i) => { A.set(v.slice(0, 4), i * 4); B.set(v.slice(4), i * 4); }); for (const q of [r.obj, r.near]) { gl.useProgram(q.p); gl.uniform4fv(q.u.uMa, A); gl.uniform4fv(q.u.uMb, B); gl.uniform3fv(q.u.uPa, pal(0)); gl.uniform3fv(q.u.uPb, pal(1)); }
  for (const n in r) { gl.useProgram(r[n].p); const u = r[n].u; gl.uniform1i(u.uSh, 0); gl.uniform1i(u.uDs, 1); gl.uniform1i(u.uNo, 2); gl.uniform1i(u.uOc, 3); gl.uniform3f(u.uTint, 1, 1, 1); } return mains[k] = r;
}

/* ── Вершины: 20 байт — место 3×f32, нормаль и качание 4×i8, цвет и материал 4×u8 (15 — светится ночью) ── */
/** Модель → сжатая заготовка: повторы вершин убраны, остались номера. r — четверти оборота. */
function pack(m, r = 0) {
  const n = m.w.length, buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), b = new Int8Array(buf), c = new Uint8Array(buf), u = new Int32Array(buf), ix = new Uint32Array(n), C = [1, 0, -1, 0][r], S = [0, 1, 0, -1][r]; let size = 64, k = 0; while (size < n * 2) size <<= 1; const tab = new Int32Array(size).fill(-1);
  for (let j = 0; j < n; j++) {
    const a = j * 3, x = m.p[a], z = m.p[a + 2], nx = m.n[a], nz = m.n[a + 2], w = k * 5, o = k * 20 + 12; f[w] = x * C + z * S; f[w + 1] = m.p[a + 1]; f[w + 2] = z * C - x * S; b[o] = (nx * C + nz * S) * 127; b[o + 1] = m.n[a + 1] * 127; b[o + 2] = (nz * C - nx * S) * 127; b[o + 3] = Math.min(127, m.w[j] * 508); c[o + 4] = m.c[a]; c[o + 5] = m.c[a + 1]; c[o + 6] = m.c[a + 2]; c[o + 7] = m.g[j] ? 255 : m.raw ? m.t[j] : m.t[j] * 17;
    let h = Math.imul(u[w], 0x9e3779b1) ^ Math.imul(u[w + 1], 0x85ebca77) ^ Math.imul(u[w + 2], 0xc2b2ae3d) ^ Math.imul(u[w + 3], 0x27d4eb2f) ^ u[w + 4]; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h = (h ^ h >>> 13) & size - 1;
    for (;;) { const e = tab[h]; if (e < 0) { tab[h] = k; ix[j] = k++; break; } const q = e * 5; if (u[q] === u[w] && u[q + 1] === u[w + 1] && u[q + 2] === u[w + 2] && u[q + 3] === u[w + 3] && u[q + 4] === u[w + 4]) { ix[j] = e; break; } h = h + 1 & size - 1; }
  }
  return { n: k, u: u.slice(0, k * 5), i: ix };
}
const packs = new Map();
/** Заготовка модели из запаса. q — доля деталей: 1 — вблизи, .5 — издалека. */
function packOf(k, o, key, r = 0, q = 1) { const id = key + '@' + r + (q < 1 ? '~' : ''); let p = packs.get(id); if (!p) { if (packs.size > 1600) packs.clear(); packs.set(id, p = pack(build(k, o, q), r)); } return p; }
/** Много заготовок → один кусок для видеокарты. list — [{ p, x, y, z, r, s }], r и s — любой поворот и размер. */
function join(list, old) {
  let nv = 0, ni = 0; for (const e of list) { nv += e.p.n; ni += e.p.i.length; } const buf = new ArrayBuffer(nv * 20), f = new Float32Array(buf), u = new Int32Array(buf), b = new Int8Array(buf), ix = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni); let v = 0, t = 0, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (const e of list) {
    const p = e.p, U = p.u, F = new Float32Array(U.buffer, U.byteOffset, U.length), X = e.x, Y = e.y || 0, Z = e.z, turn = e.r || (e.s && e.s !== 1), s = e.s || 1, C = Math.cos(e.r || 0), S = Math.sin(e.r || 0), N = turn && new Int8Array(U.buffer, U.byteOffset, U.byteLength);
    for (let j = 0, a = 0, w = v * 5; j < p.n; j++, a += 5, w += 5) {
      let x = F[a], z = F[a + 2]; const y = F[a + 1] * s + Y; u[w + 3] = U[a + 3]; u[w + 4] = U[a + 4]; if (turn) { const q = x * s, d = z * s; x = q * C + d * S; z = d * C - q * S; const o = w * 4 + 12, h = a * 4 + 12, nx = N[h], nz = N[h + 2]; b[o] = nx * C + nz * S; b[o + 2] = nz * C - nx * S; } x += X; z += Z; f[w] = x; f[w + 1] = y; f[w + 2] = z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const I = p.i; for (let j = 0; j < I.length; j++) ix[t++] = I[j] + v; v += p.n;
  }
  return send(buf, ix, [x0, y0, z0, x1, y1, z1], old);
}
function attribs() { for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16); }
function send(buf, ix, box, old) {
  const r = old || { b: gl.createBuffer(), e: gl.createBuffer(), v: G2 ? gl.createVertexArray() : null }; if (G2) gl.bindVertexArray(r.v); gl.bindBuffer(gl.ARRAY_BUFFER, r.b); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); if (G2) { attribs(); gl.bindVertexArray(null); }
  r.n = ix.length; r.t = ix.BYTES_PER_ELEMENT === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; r.box = box; return r;
}
function drop(r) { if (!r || !gl) return; gl.deleteBuffer(r.b); gl.deleteBuffer(r.e); if (r.v) gl.deleteVertexArray(r.v); }
const upMesh = m => join([{ p: pack(m), x: 0, z: 0 }]);
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), MM = new Float32Array(16);
/** part — какую долю куска рисовать: трава вдали реже. */
function draw(r, p, M, part = 1) {
  const n = r && (part < 1 ? Math.floor(r.n / 3 * part) * 3 : r.n); if (!n) return; if (G2) gl.bindVertexArray(r.v); else { gl.bindBuffer(gl.ARRAY_BUFFER, r.b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.e); attribs(); }
  if (p.u.uM) gl.uniformMatrix4fv(p.u.uM, false, M || IDENT); gl.drawElements(gl.TRIANGLES, n, r.t, 0); STAT.tris += n / 3; STAT.calls++;
}
const matY = (x, y, z, a, s = 1) => { const C = Math.cos(a) * s, Q = Math.sin(a) * s; MM.set([C, 0, -Q, 0, 0, s, 0, 0, Q, 0, C, 0, x, y, z, 1]); return MM; };

/* ── Что попало в кадр: шесть плоскостей из матрицы ── */
function planes(M) { const r = []; for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const p = [M[3] + s * M[i], M[7] + s * M[4 + i], M[11] + s * M[8 + i], M[15] + s * M[12 + i]], l = Math.hypot(p[0], p[1], p[2]); r.push(p.map(v => v / l)); } return r; }
const sees = (pl, b) => { for (const p of pl) if (p[0] * (p[0] > 0 ? b[3] : b[0]) + p[1] * (p[1] > 0 ? b[4] : b[1]) + p[2] * (p[2] > 0 ? b[5] : b[2]) + p[3] < 0) return false; return true; };
const seesAt = (pl, x, y, z, R) => { for (const p of pl) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -R) return false; return true; };
/** Удаление куска от глаза: до ближайшей точки его коробки. */
const nearTo = b => Math.hypot(Math.max(b[0] - eye[0], 0, eye[0] - b[3]), Math.max(b[1] - eye[1], 0, eye[1] - b[4]), Math.max(b[2] - eye[2], 0, eye[2] - b[5]));

function noiseTex() {                                     // 256×256, повторяется: R — мелкий шум, G — прожилки, B — крупные пятна, A — узоры (ornData)
  const n = 256, O = ornData(), d = new Uint8Array(n * n * 4), lay = (px, py, s) => { const t = new Float32Array(px * py); for (let i = 0; i < t.length; i++) t[i] = hash(i, s); return (x, y) => { const X = x / n * px, Y = y / n * py, i = X | 0, j = Y | 0, a = X - i, b = Y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), I = (i + 1) % px, J = (j + 1) % py; return (t[j * px + i] * (1 - u) + t[j * px + I] * u) * (1 - v) + (t[J * px + i] * (1 - u) + t[J * px + I] * u) * v; }; };
  const sum = (l, w) => (x, y) => { let s = 0; for (let i = 0; i < l.length; i++) s += l[i](x, y) * w[i]; return s; }, R = sum([lay(16, 16, 1), lay(37, 37, 2), lay(83, 83, 3), lay(181, 181, 4)], [.3, .27, .23, .2]), G = sum([lay(64, 6, 5), lay(128, 13, 6), lay(181, 90, 7)], [.45, .35, .2]), B = sum([lay(5, 5, 8), lay(11, 11, 9), lay(23, 23, 10), lay(61, 61, 11)], [.5, .27, .15, .08]), k = v => Math.max(0, Math.min(255, ((v - .5) * 1.7 + .5) * 255));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4; d[i] = k(R(x, y)); d[i + 1] = k(G(x, y)); d[i + 2] = k(B(x, y)); d[i + 3] = O[y * n + x]; } return d;
}
/** Карта теней: в WebGL 2 — настоящая глубина со сравнением и сглаживанием, в WebGL 1 — глубина, упакованная в цвет. */
function shadowMap(s) {
  const m = { s, t: gl.createTexture(), f: gl.createFramebuffer() }, par = l => { for (const [a, b] of l) gl.texParameteri(gl.TEXTURE_2D, a, b); }, F = G2 ? gl.LINEAR : gl.NEAREST; gl.bindTexture(gl.TEXTURE_2D, m.t);
  if (G2) gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, s, s, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, s, s, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  par([[gl.TEXTURE_MIN_FILTER, F], [gl.TEXTURE_MAG_FILTER, F], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]); if (G2) par([[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, m.f); if (G2) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, m.t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
  else { const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, s, s); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, m.t, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); }
  m.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); return m;
}
function initGL() {
  if (gl || glDead) return !!gl;
  try {
    const opt = { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' }; gl = cvG.getContext('webgl2', opt); G2 = !!gl; if (!gl) { gl = cvG.getContext('webgl', opt); if (gl && !gl.getExtension('OES_element_index_uint')) gl = null; } if (!gl) throw new Error('нет WebGL');
    if (!cvG.__b) { cvG.__b = 1; cvG.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; }); cvG.addEventListener('webglcontextrestored', () => { chunks = []; grass = []; outer = []; meadow = []; ground = null; mains = {}; dyn.clear(); warmFor = ''; shAt.x = 1e9; shadowDirty = occDirty = true; for (let i = 0; i < 16; i++) dirty.add(i); initGL(); }); }
    GOV.lv = Math.max(0, Math.min(GRADE.length - 1, cfg.lv | 0)); PD = prog(VSD, FSD); PS = prog(VSS, FSS, low() ? '#define LOW\n' : ''); PP = prog(VSP, FSP); mainProgs(); gl.enable(gl.DEPTH_TEST);
    const mx = gl.getParameter(gl.MAX_TEXTURE_SIZE); sm = shadowMap(Math.min(low() ? 1024 : 2048, mx)); sd = shadowMap(Math.min(1024, mx));
    NT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, NT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noiseTex()); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    OT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, OT); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const g = new Mesh(); g.quad([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], 0); quad = upMesh(g);
    const d = new Mesh(); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, b = (i + 1) / 24 * TAU; d.v(0, .09, 0, 0, 1, 0, 0xffffff); d.v(Math.cos(a), .09, Math.sin(a), 0, 1, 0, 0); d.v(Math.cos(b), .09, Math.sin(b), 0, 1, 0, 0); } disc = upMesh(d);
    far = buildFar(); river = upMesh(riverMesh()); ground = upMesh(groundMesh()); dots = { b: gl.createBuffer(), v: G2 ? gl.createVertexArray() : null }; buildOuter(); return true;
  } catch (e) { console.warn('3D недоступен:', e.message); gl = null; glDead = true; return false; }
}

/* ── Куски мира ── */
const dirty = new Set(); let landDirty = true;
function touch(o) { if (o) { const c = chunkOf(o.x, o.z); dirty.add(c); if (o.k === 'fence') for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inMap(o.x + a, o.z + b)) dirty.add(chunkOf(o.x + a, o.z + b)); } else { landDirty = true; for (let i = 0; i < 16; i++) dirty.add(i); } }
const wildAt = (o, q, y = 0) => ({ p: packOf(o.k, { id: o.id }, o.k + o.id, 0, q), x: o.x, y, z: o.z, r: o.r, s: o.s });
/** Участок 6×6: постройки, грядки, лес на некупленном — в двух видах, подробном и простом (вдали). */
function buildChunk(c) {
  const a = [], b = [], g = F.grid(), own = S.land[c], old = chunks[c] || {}; for (const o of S.objs) if (chunkOf(o.x, o.z) === c) { const s = KINDS[o.k].s / 2, x = o.x + s, z = o.z + s, id = o.id % 4 + 1; const put = (...e) => { a.push({ p: packOf(...e), x, z }); b.push({ p: packOf(...e, .55), x, z }); }; if (o.k === 'bed') { put('bed', { w: o.w, m: o.m, id }, `bed:${o.w || 0}${o.m || 0}${id}`, 0); if (o.c) { const st = F.stage(o); put('crop', { c: o.c, st, id }, `crop:${o.c}${st}${id}`, 0); } } else { const v = vis(o); put(v.k, v.q, v.key, o.r || 0); } }
  const w = (own ? TUFTS : WILD).filter(w => { const x = Math.floor(w.x), z = Math.floor(w.z); return (w.c === undefined ? chunkOf(x, z) : w.c) === c && !g[z * N + x]; });
  chunks[c] = { hi: join([...a, ...w.map(o => wildAt(o, 1))], old.hi), lo: join([...b, ...w.map(o => wildAt(o, .5))], old.lo) };
  const X = c % CN * CH, Z = (c / CN | 0) * CH, cells = []; for (let z = Z; z < Z + CH; z++) for (let x = X; x < X + CH; x++) if (!g[z * N + x]) cells.push(x, z); const key = own + ':' + cells.join(); if (grass[c] && grass[c].key === key) return; grass[c] = blades(cells, own ? 44 : 34, own ? 0 : 1, grass[c]); grass[c].key = key;
}
/** Окрестности — кусками 13×13, лес в двух видах, трава отдельно. */
function buildOuter() {
  const T = 13, cut = new Map(), at = (x, z) => { const k = Math.floor((x + 40) / T) + ',' + Math.floor((z + 40) / T); return cut.get(k) || cut.set(k, { hi: [], lo: [] }).get(k); };
  for (const o of OUTER) { const s = at(o.x, o.z), y = landY(o.x, o.z); s.hi.push(wildAt(o, 1, y)); s.lo.push(wildAt(o, .5, y)); }
  for (const o of PROPS) { if (o.who) continue; const s = at(o.x, o.z), y = o.y === undefined ? landY(o.x, o.z) : o.y, e = q => ({ p: packOf(o.k, o.q, o.k + JSON.stringify(o.q || 0), 0, q), x: o.x, y, z: o.z, r: o.r, s: o.s }); s.hi.push(e(1)); s.lo.push(e(.6)); }
  outer = [...cut.values()].map(s => ({ hi: join(s.hi), lo: join(s.lo) }));
  const G = new Map(); for (let z = -10; z < 40; z++) for (let x = -14; x < 46; x++) if (!inMap(x, z)) { const f = fieldAt(x + .5, z + .5), k = Math.floor((x + 40) / 10) + ',' + Math.floor((z + 40) / 10) + (f ? '*' : ''); (G.get(k) || G.set(k, { f, c: [] }).get(k)).c.push(x, z); } meadow = [...G.values()].map(q => blades(q.c, q.f ? 46 : 22, q.f ? 3 : 2));
}
/** Травинки: по треугольнику, цвет у корня — как у земли. Сначала по одной на каждую клетку, потом по второй…: первая половина куска — та же трава, только реже.
 *  kind: 0 — газон, 1 — дикая, 2 — луг вокруг фермы, 3 — пшеничное поле. */
function blades(cells, per, kind, old) {
  const n = cells.length / 2 * per, buf = new ArrayBuffer(n * 60), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf), wild = kind > 0, corn = kind === 3; let i = 0, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y1 = .5;
  for (let k = 0; k < per; k++) for (let c = 0; c < cells.length; c += 2) {
    const id = cells[c] * 977 + cells[c + 1] * 131 + k * 7919, x = cells[c] + hash(id, 91), z = cells[c + 1] + hash(id, 92), a = hash(id, 93) * TAU, tall = noise(x * .5 + 7, z * .5), h = corn ? .42 + hash(id, 94) * .16 : (wild ? .1 + tall * .1 : .07) + hash(id, 94) * (wild ? .19 : .09), w = (corn ? .014 : .015) + hash(id, 95) * .012, l = hash(id, 96), C = Math.cos(a), Q = Math.sin(a); if (kind >= 2 && (corn ? fieldAt(x, z) < .3 : dirtAt(x, z) > .3)) continue; const y = kind >= 2 ? landY(x, z) : 0, dry = wild && !corn && l > .8 ? 1 : 0;
    for (const [e, t] of [[-w, 0], [w, 0], [h * .38, 1]]) { f[i * 5] = x + (t ? -Q * e : C * e); f[i * 5 + 1] = y + t * h; f[i * 5 + 2] = z + (t ? C * e : Q * e); const o = i * 20 + 12; b[o] = C * 24; b[o + 1] = 118; b[o + 2] = Q * 24; b[o + 3] = t * (corn ? 60 : wild ? 70 : 45); const s = (t ? 1.16 : .7) * (.84 + l * .32); if (corn) { u[o + 4] = Math.min(255, (t ? 226 : 150) * (.86 + l * .2)); u[o + 5] = (t ? 176 : 128) * (.86 + l * .2); u[o + 6] = t ? 70 : 48; } else { u[o + 4] = Math.min(255, (wild ? 92 : 112) * s + (l * 26 + dry * 74) * t); u[o + 5] = Math.min(255, (wild ? 130 : 156) * s + dry * 14 * t); u[o + 6] = (dry ? 74 : 60) * s; } i++; }
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y + h > y1) y1 = y + h;
  }
  const ix = i < 65536 ? new Uint16Array(i) : new Uint32Array(i); for (let j = 0; j < i; j++) ix[j] = j; const r = send(buf.slice(0, i * 20), ix, [x0 - .2, -.5, z0 - .2, x1 + .2, y1, z1 + .2], old); r.corn = corn; return r;
}
const THIN = { arch: 1, garl: 1, sign: 1, lamp: 1, mama: 1, balbal: 1, tug: 1, tuur: 1, saba: 1, swing: 1, tunduk: 1 };
/** Что стоит на клетках — для пятен тени под постройками и цвета газона. */
function occupancy() { const d = new Uint8Array(32 * 32 * 4), g = F.grid(); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) { const i = ((z + 4) * 32 + x + 4) * 4, o = g[z * N + x] && F.at(x, z), D = o && KINDS[o.k]; d[i] = !o ? 0 : o.k === 'path' ? 0 : D.pen ? 70 : o.k === 'bed' || !TALL[o.k] && !D.tree ? 110 : THIN[o.k] ? 60 : 255; d[i + 1] = S.land[chunkOf(x, z)] ? 255 : 0; } 
  for (const o of PROPS) if (o.w > .28 && o.x > -3.5 && o.x < 27.5 && o.z > -3.5 && o.z < 27.5) { const R = Math.max(.3, o.w * .8); for (let z = Math.floor(o.z - R); z <= o.z + R; z++) for (let x = Math.floor(o.x - R); x <= o.x + R; x++) if (!inMap(x, z) && x >= -4 && z >= -4 && x < 28 && z < 28) { const i = ((z + 4) * 32 + x + 4) * 4; d[i] = Math.max(d[i], o.w > .7 ? 255 : 110); } }  // контактная тень у стоянок
  gl.bindTexture(gl.TEXTURE_2D, OT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 32, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); }
/** Перестроить тронутые участки: ближний — сразу, остальные — по чуть-чуть, чтобы кадр не вставал. */
function rebuild() {
  for (let i = 0; i < 16; i++) if (!chunks[i]) dirty.add(i); if (landDirty) { landDirty = false; occDirty = true; } if (!dirty.size) { if (occDirty) { occDirty = false; occupancy(); } return; }
  const x = cam.walk ? farmer.x : cam.x, z = cam.walk ? farmer.z : cam.z, d = c => Math.hypot(c % CN * CH + 3 - x, (c / CN | 0) * CH + 3 - z), t = performance.now(); let k = 0; for (const c of [...dirty].sort((a, b) => d(a) - d(b))) { if (k && chunks[c] && performance.now() - t > 5) continue; buildChunk(c); dirty.delete(c); k++; } shadowDirty = true; occDirty = false; occupancy();
}

/* ── Животные и люди: кадры движения готовятся заранее, по одному в свободное время (warm) ── */
function dynMesh(k, v, fr, n = 8, q = 1) { const key = k + v + ':' + fr + (q < 1 ? '~' : ''); let r = dyn.get(key); if (!r) dyn.set(key, r = upMesh(build(k, { v, f: fr / n }, q))); return r; }
/** Рамка вокруг того, с чем работает кнопка действия. */
function frameMesh(s) { let r = dyn.get('frame' + s); if (!r) { const m = new Mesh(), h = s / 2 - .03; for (const q of [-1, 1]) { m.box(0, 0, q * h, s, .035, .05, 0xffffff); m.box(q * h, 0, 0, .05, .035, s - .1, 0xffffff); } dyn.set('frame' + s, r = upMesh(m)); } return r; }
/** Фермер: шаг, бег, прыжок, дыхание, работа (farmer.act) и инструмент в руках. */
const HOLD = { seed: 'bag', water: 'can', fert: 'sack', build: 'hammer', move: 'hammer', grab: 'hammer' }, ACTT = { pick: 'basket', water: 'can', hit: 'hammer', use: '' };
const holding = () => farmer.act ? farmer.act.tool || ACTT[farmer.act.k] || '' : tool ? HOLD[tool.t] || '' : '', seedCol = () => { const c = tool && tool.c || cfg.seed; return { wheat: 0xe0bd55, corn: 0xffd447, carrot: 0xf08a3c, potato: 0xb5895a, tomato: 0xe8453c, sunfl: 0x3a3230, straw: 0xe0304a, cabb: 0x7cbd52, pump: 0xf0a040, grape: 0x7b3fa0 }[c]; };
function manFrame(s, fr, act, ph, t, air) {                // s — «w» шаг, «r» бег, «s» стоит
  const go = s !== 's', n = act ? 8 : 16, c = t === 'bag' ? seedCol() : 0, key = `man:${t}${c}:${air}:${s}${fr}:${act ? act + ph : ''}`; let r = dyn.get(key);
  if (!r) { if (dyn.size > 700) for (const [k, v] of dyn) if (k.startsWith('man:')) { drop(v); dyn.delete(k); } dyn.set(key, r = upMesh(build('man', { f: go ? (fr - 1) / n || .001 : 0, run: s === 'r', tool: t, c, air, act, a: act ? (ph + .5) / 8 : 0, br: go ? 0 : Math.sin(fr / 10 * TAU) }))); } return r;
}
function manMesh(a) { const A = a.act, air = a.air ? 1 : 0, go = a.move && !air, n = A ? 8 : 16; return manFrame(go ? a.run ? 'r' : 'w' : 's', go ? 1 + Math.floor(a.f * n) % n : !A && !air && !reduced ? Math.floor(tNow * 5) % 10 : 0, A && A.k, A ? Math.min(7, Math.floor(A.t / A.d * 8)) : 0, holding(), air); }
const FRAMES = { dog: 16, duck: 6, cat: 8, npc: 8 }, framesOf = k => FRAMES[k] || 10;
/** Животное: идёт, щиплет траву (a.eat) или стоит. */
const agentMesh = (a, q) => { if (a.k === 'man') return manMesh(a); const n = framesOf(a.k); if (a.k === 'npc') return dynMesh('npc', a.v, reduced ? 0 : Math.floor(tNow * (a.v > 3 ? 7 : 3.2) + a.v * 3) % n, n, q); if (a.eat && !a.move) return dynMesh(a.k, a.v + 2, reduced ? 0 : Math.floor(tNow * 2.5 + (a.ph || 0)) & 3, 4, q); return dynMesh(a.k, a.v, a.move ? Math.floor(a.f * n) % n : 0, n, q); };
const warmQ = []; let warmFor = '';
function warm() {
  const t = holding(), key = (cam.walk ? 1 : 0) + t + (t === 'bag' ? cfg.seed : '') + agents.length; if (key !== warmFor) { warmFor = key; warmQ.length = 0; for (const s of ['s', 'w', ...(cam.walk ? ['r'] : [])]) for (let i = 0; i < (s === 's' ? 10 : 16); i++) warmQ.push(() => manFrame(s, s === 's' ? i : i + 1, undefined, 0, t, 0)); const had = new Set(); for (const a of agents) if (a.k !== 'man') for (const q of [1, .5]) for (let i = 0; i < framesOf(a.k); i++) { const id = a.k + a.v + i + q; if (!had.has(id)) { had.add(id); warmQ.push(() => dynMesh(a.k, a.v, i, framesOf(a.k), q)); if (a.eat !== undefined && i < 4) warmQ.push(() => dynMesh(a.k, a.v + 2, i, 4, q)); } } }
  const t0 = performance.now(); while (warmQ.length && performance.now() - t0 < 1.5) warmQ.shift()();
}

/* ── Солнце и тени: карта теней идёт за взглядом и перерисовывается, только когда что-то сдвинулось ── */
let sunD = LIGHT, sunK = 1, SPL = null; const shAt = { x: 1e9, z: 0, r: 0, d: [0, 0, 0] };
function sunMove() {
  if (neon) { const l = Math.hypot(.45, 1, .35); sunD = [-.45 / l, 1 / l, .35 / l]; sunK = 1; return; } if (!cfg.night) { sunD = LIGHT; sunK = 1; return; } const h = (S.clock / MIN) % 24, k = (h - 4.6) / 15.6, day = k > 0 && k < 1, a = k * Math.PI, v = day ? [Math.cos(a) * .95, .3 + Math.sin(a) * .85, .5] : [-.45, 1, .35], l = Math.hypot(...v); sunD = v.map(q => q / l); sunK = day ? smooth(4.6, 5.8, h) * (1 - smooth(19, 20.2, h)) : h > 12 ? smooth(20.3, 21.4, h) : 1 - smooth(3.6, 4.5, h);
}
function aimShadow() {
  const w = cam.walk, r = w ? 13 : cam.mode === 'iso' ? 21 : Math.max(12, Math.min(26, 9 + cam.dist * .6)), g = r / 5, x = Math.round((w ? farmer.x - Math.sin(cam.yaw) * 5 : cam.x) / g) * g, z = Math.round((w ? farmer.z - Math.cos(cam.yaw) * 5 : cam.z) / g) * g, D = sunD, s = shAt; if (x === s.x && z === s.z && Math.abs(r - s.r) < 1.5 && D[0] * s.d[0] + D[1] * s.d[1] + D[2] * s.d[2] > .99985) return; Object.assign(s, { x, z, r, d: D }); shadowDirty = true;
  const f = D.map(v => -v), r0 = [f[2] * -1, 0, f[0]], l = Math.hypot(...r0), R = r0.map(v => -v / l), u = [R[1] * f[2] - R[2] * f[1], R[2] * f[0] - R[0] * f[2], R[0] * f[1] - R[1] * f[0]], V = new Float32Array(16), O = new Float32Array(16); lookAt(V, [x + D[0] * 45, D[1] * 45, z + D[2] * 45], R, u, f); O[0] = O[5] = 1 / r; O[10] = -2 / 100; O[14] = -1; O[15] = 1; mul(LVP, O, V); SPL = planes(LVP);
}

/* ── Частицы: положение считается от времени, хранить нечего; вспышки (сбор, шаги) — в sparks ── */
const DOT = new Float32Array(1200 * 9), sparks = []; let dotN = 0;
function dot3(x, y, z, s, r, g, b, a, add) { if (dotN >= 1200) return; const i = dotN++ * 9; DOT[i] = x; DOT[i + 1] = y; DOT[i + 2] = z; DOT[i + 3] = r * a; DOT[i + 4] = g * a; DOT[i + 5] = b * a; DOT[i + 6] = add ? 0 : a; DOT[i + 7] = s; }
function spark(x, y, z, n, c, v = 1.4) { if (cam.mode === '2d' || reduced) return; for (let i = 0; i < n && sparks.length < 160; i++) { const a = Math.random() * TAU, q = v * (.3 + Math.random() * .7); sparks.push({ x, y, z, u: Math.cos(a) * q, v: 1 + Math.random() * v, w: Math.sin(a) * q, t: 0, l: .5 + Math.random() * .5, c }); } }
