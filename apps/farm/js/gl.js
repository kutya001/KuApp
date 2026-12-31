'use strict';
/* ═══ 3D и 2.5D: WebGL 2 (если его нет — WebGL 1) без библиотек ═══
 * Из чего складывается скорость:
 *  · одинаковые вершины модели хранятся один раз (pack) — видеокарта считает их втрое меньше;
 *  · мир порезан на куски с границами: рисуется только то, что попало в кадр, от ближнего к дальнему;
 *  · дальние деревья и животные — упрощённые (Mesh.q);
 *  · фактура предмета — одно чтение картинки шума, номер материала разбирается в вершинном шейдере; узоры (материал 12) лежат в той же картинке;
 *  · тень — сравнение глубины самой видеокартой: вместо тринадцати чтений — четыре;
 *  · большой мир в трёх видах: рядом — подробный, дальше — простой, вдали — десяток граней на дерево; строится порциями (outStep);
 *  · трава растёт квадратами вокруг взгляда и убирается, когда отошли (meadowStep);
 *  · кадр на верхних ступенях проходит через текстуру: свечение, лучи, тон-кривая (post) — на LOW и ниже ступени 1 этого нет;
 *  · не успеваем к кадру — GOV снижает чёткость и густоту травы ступенями, а не рывком. */
const LIGHT = (() => { const l = Math.hypot(.55, 1, .42); return [.55 / l, 1 / l, .42 / l]; })(), STAT = { tris: 0, calls: 0 };
let G2 = false, NT = null, OT = null, LT = null, PL = null, sm = null, sd = null, dots = null, PD = null, PS = null, PP = null, P = null, glDead = false;
let chunks = [], grass = [], outer = [], outGr = [], meadow = new Map(), ground = null, far = null, river = null, disc = null, quad = null, lake = null, shadowDirty = true, occDirty = true, dyn = new Map();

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
  [1.3, 1.3, .94, .12, 0, 0, 30, 0], [3.1, .35, .72, .5, 0, .04, 20, 0], [1.3, 1.3, .9, .2, .1, .05, 14, 0], [1.1, 1.1, .74, .5, .8, .05, 22, .1], [2.1, 2.1, .66, .66, .7, .05, 12, .55], [3.3, 3.3, .6, .75, .8, 0, 30, 0],
  [5, .9, .66, .6, 0, .04, 14, .35], [1, 1, 1, 0, 0, 1, 80, 0], [.6, .6, .93, .13, 0, 0, 30, 0], [1.3, 1.3, .93, .14, 0, .85, 40, 0], [2.6, 2.6, .84, .28, .12, .03, 10, .28], [1.7, 1.7, .9, .18, .12, 0, 30, .1], [0, 0, 1, 0, 0, .03, 14, .12]];
const VS = `precision highp float;attribute vec3 aP;attribute vec4 aN;attribute vec4 aC;uniform mat4 uVP,uM,uL;uniform float uT;uniform vec3 uF,uD;varying vec3 vN,vS;varying vec4 vC,vW;
#ifdef OBJ
uniform vec4 uMa[16],uMb[16];uniform vec3 uPa[24],uPb[24];varying vec3 vL,vO;varying vec4 vA,vB;
#endif
#ifdef LEAF
uniform vec3 uCr,uCu;varying vec2 vU;
#endif
void main(){vec4 p=uM*vec4(aP,1.);float gu=sin(uT*.9+p.x*.31+p.z*.17)*.5+.5;float sw=aN.w;
#ifdef OBJ
int m=int(floor(aC.a*15.+.5));if(m==12)sw=0.;
#endif
#ifdef GRASS
float wv=smoothstep(.35,1.,sin(p.x*.27+p.z*.16-uT*1.15+sin(p.z*.21+uT*.2)*1.1)*(.65+.35*sin(p.x*.05-p.z*.09)));float s=sw*(.1+.12*gu+.42*wv);
#else
float s=sw*(.1+.12*gu);
#endif
#ifdef LEAF
if(floor(aC.a*255.+.5)<31.5)s=0.;
#endif
p.x+=sin(uT*1.7+p.x*1.1+p.z*.7)*s+s*.5*gu;p.z+=cos(uT*1.3+p.z*1.2)*s*.5;
#ifndef GROUND
vec2 q=p.xz-uF.xy;float k=max(sw,0.)*smoothstep(uF.z,0.,length(q));
#ifdef LEAF
if(s==0.)k=0.;
#endif
p.xz+=normalize(q+.001)*k*.3;p.y-=k*.12;
#endif
#ifdef GRASS
p.y-=max(sw,0.)*.45*smoothstep(1.9,.6,(uVP*p).w);  // у самого объектива трава ложится
#endif
vN=mat3(uM)*aN.xyz;vC=aC;
#ifdef LEAF
// карточки листвы: клетки 0…3 повёрнуты к глазу, 4…7 — деревья целиком, дальше — стоят на месте. Угол карточки — в четвёртом байте цвета
vec3 N0=vN,q0=p.xyz;{float b=floor(aC.a*255.+.5),ce=floor(b/4.),k=b-ce*4.;vec2 cr=vec2(k>.5&&k<2.5?1.:-1.,k>1.5?1.:-1.);vU=(vec2(mod(ce,4.),floor(ce/4.))+.5+vec2(cr.x,-cr.y)*.484)*.25;vec3 to=cross(uCr,uCu);
if(ce<3.5){float h=fract(sin(dot(p.xyz,vec3(12.99,45.16,78.23)))*43758.5),an=(h-.5)*1.5+sin(uT*1.6+h*40.)*.05,c=cos(an),s=sin(an);vec2 e=vec2(cr.x*c-cr.y*s,cr.x*s+cr.y*c)*aN.w*1.5;p.xyz+=uCr*e.x+uCu*e.y;p.x+=(gu-.5)*.05*p.y;vN=normalize(vN+(uCr*cr.x+uCu*cr.y)*.32);vC.rgb*=.93+.09*cr.y;}
else if(ce<7.5){float s=aN.w*8.,w=ce<4.5?.36:ce<5.5?.26:ce<6.5?.8:.6;vec3 u=normalize(vec3(0.,1.,0.)+uCu*.55);p.xyz+=uCr*cr.x*s*.5*w+u*(cr.y*.5+.5)*s;p.x+=(gu-.5)*.04*s*(cr.y+1.);vN=normalize(uCr*cr.x*.75+vec3(0.,.5+cr.y*.2,0.)+to*.45);}}
#endif
vW=vec4(p.xyz,smoothstep(.75,1.7,sin(p.x*.13+uT*.045)+sin(p.z*.11-uT*.03+sin(p.x*.07)*1.4)+sin((p.x+p.z)*.19+uT*.02)*.5));
#ifdef OBJ
vL=aP;vO=aN.xyz;vA=uMa[m];vB=uMb[m];if(m==12){float t=floor(aC.b*255.+.5),r=floor(t/4.);int k=int(floor(aN.w*127.+.5));vL=vec3((vec2(t-r*4.,r)+aC.rg*.976+.012)*.25,0.);vC.rgb=uPa[k];vA=vec4(uPb[k],t>11.5?1.:0.);}
#endif
#ifdef GRASS
vC.rgb*=.93+sw*(.3*gu+1.5*wv);
#endif

#ifdef LEAF
{float b=floor(aC.a*255.+.5);vec3 e=b<15.5?mix(p.xyz,q0,.6)+N0*.12+uD*.22:b<31.5?mix(p.xyz,q0,.3)+uD*aN.w*2.6:p.xyz+uD*.12;vS=(uL*vec4(e,1.)).xyz*.5+.5;}
#else
vS=(uL*vec4(p.xyz+normalize(vN)*.05,1.)).xyz*.5+.5;
#endif
gl_Position=uVP*p;}`;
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
vec3 skyAt(vec3 r){float h=max(r.y,0.);return mix(uFog,mix(uSky,uSky*vec3(.66,.78,.95),smoothstep(.3,.95,h)),smoothstep(0.,.42,h));}
// тон, воздух и дымка — последнее, что происходит с любым цветом; g — сколько света уйдёт в свечение (альфа кадра)
vec4 air(vec3 o,vec3 V,float g){
float bk=max(dot(-V,uD),0.),y=dot(o,vec3(.3,.59,.11));o=mix(vec3(y),o,1.07);o=o/(1.+max(o-.62,0.)*.62);o=mix(o,uTint,uP.z);float ds=distance(vW.xyz,uEye);
if(uP.w>0.){float e=max(ds-uP.w,0.);vec3 f=1.-exp(-e*vec3(.0040,.0051,.0068));o=mix(o,uFog*vec3(.93,.97,1.02)+uSun*(.1*bk*bk+.32*pow(bk,12.)),f);
float m=uW.y*exp(-max(vW.y+.3,0.)*.85)*(1.-exp(-ds*.03))*(.72+.4*vW.w);o=mix(o,uFog*1.04+uSun*.22*pow(bk,5.),min(m,.9));g*=1.-f.g;}
return vec4(o,g);}
// солнце тёплое, тень от неба холодная, снизу подсвечивает освещённая земля
vec4 done(vec3 c,vec3 n,vec3 V,float sh,float wrap,float sp,float pw,float refl,float gl,vec3 em){
sh*=1.-.42*vW.w*uP.x;float up=smoothstep(.55,.95,n.y);if(uW.w<0.)c=mix(c,vec3(max(c.r,c.g*1.12),c.g*.82,c.b*.62),-uW.w*smoothstep(.0,.12,c.g-max(c.r,c.b)*.96));else c=mix(c,vec3(.86,.91,.98),uW.w*.82*smoothstep(.62,.94,n.y));c*=1.-uW.x*.24*up;sp+=uW.x*.45*up;refl+=uW.x*.18*up;
float d=dot(n,uD),h=n.y*.5+.5;d=mix(max(d,0.),d*.5+.5,wrap);vec3 l=uAmb*mix(vec3(.6,.56,.46),vec3(.97,1.07,1.2),h)+uSun*(d*1.02*sh+(1.-h)*(1.-h)*vec3(.24,.22,.1)*(.35+.65*sh));
#ifdef LAMPS
if(uLn>.5)for(int i=0;i<6;i++){vec3 q=uLm[i].xyz-vW.xyz;float r=dot(q,q);l+=vec3(1.,.66,.32)*uLm[i].w*(max(dot(n,q)/sqrt(r+.01),0.)*.85+.2)/(1.+r*.95);}
#endif
vec3 o=c*l;float bk=max(dot(-V,uD),0.),nv=max(dot(n,V),0.),e=1.-nv;o+=c*uSun*(wrap*sh*(bk*bk*1.1+.1));vec3 H=normalize(V+uD);o+=uSun*sp*sh*pow(max(dot(n,H),0.),pw);
#ifndef LOW
o+=(uSky*.1+uSun*sh*bk*.3)*e*e*e*h*(1.-gl);
#endif
if(refl>0.){float f=refl*(.25+.75*e*e*e);o=mix(o,skyAt(reflect(-V,n)),f);}
o=mix(o,vec3(1.,.78,.4)*1.15,gl*uP.y);if(uNe>.5){
#ifdef OBJ
em+=mix(vec3(1.,.2,.8),vec3(.1,.85,1.),h)*e*e*e*.55;
#endif
o=o*vec3(.9,.85,1.15)+em;}
return air(o,V,gl*uP.y+dot(em,vec3(.3)));}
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
  // земля: трава двух видов, сухие пятна, цветы точками, тропа и песок (vC.a — их доля), камешки, мокрый берег, дно с бликами
  ground: `void main(){vec3 n=normalize(vN),V=normalize(uEye-vW.xyz),em=vec3(0.);vec2 p=vW.xz;float ds=distance(vW.xyz,uEye);vec4 a=texture2D(uNo,p*.043),b=texture2D(uNo,p*.31),oc=texture2D(uOc,(p+4.)/32.);
#ifdef LOW
vec4 d=b,e=a;
#else
vec4 d=texture2D(uNo,p*1.7),e=texture2D(uNo,p*.0113+.37);
#endif
float in_=step(max(abs(p.x-12.),abs(p.y-12.)),15.99);oc*=in_;
// луг: крупные переливы от сочного к выгоревшему, мелкая фактура — приглушённо, чтобы земля не рябила
vec3 g=mix(vec3(.27,.43,.14),vec3(.42,.555,.19),smoothstep(.25,.75,a.b*.55+b.b*.45));g=mix(g,vec3(.57,.56,.25),smoothstep(.52,.86,e.b*.65+a.b*.35)*.6);g=mix(g,vec3(.2,.42,.22),smoothstep(.52,.84,e.r*.6+a.g*.4)*.45);g=mix(g,mix(vec3(.35,.53,.165),vec3(.455,.62,.22),a.b*.55+b.b*.45),oc.g*.85);g*=.84+.32*(d.r*.6+b.r*.4);
float st=smoothstep(.93,.8,n.y);vec2 q=floor(p);g*=1.+(mod(q.x+q.y,2.)-.5)*.05*oc.g;g=mix(g,mix(vec3(.42,.4,.36),vec3(.6,.56,.48),b.r),st*smoothstep(.35,.65,b.g*.6+a.r*.5));
float kv=vC.a+(b.r-.5)*.4+(d.g-.5)*.34,k=smoothstep(.4,.6,kv);vec3 dr=vC.rgb*(.84+.32*(d.r*.5+b.b*.5));dr=mix(dr,dr*vec3(1.1,1.06,.98),smoothstep(.75,1.,vC.a));dr*=1.-.2*smoothstep(.72,.45,kv);g*=1.-.16*smoothstep(.16,.42,kv);c_
n=normalize(n+vec3(b.r-.5+(d.r-.5)*.6,0.,b.g-.5+(d.g-.5)*.6)*(.3+.22*k));
#ifndef LOW
if(ds<34.){float z=smoothstep(34.,12.,ds);{vec2 w=p*2.7,i=floor(w),f=fract(w)-.5;float h=fract(sin(dot(i,vec2(12.99,78.23)))*43758.5),m=smoothstep(.5,.66,a.g*.6+a.b*.5)*(1.-oc.g*.55);if(h<.6*m){vec2 o=(vec2(fract(h*173.3),fract(h*917.7))-.5)*.7;float r=length(f-o);vec3 fc=h<.17?vec3(1.,.97,.9):h<.32?vec3(1.,.82,.25):h<.5?vec3(.92,.17,.1):vec3(.62,.54,.95);c=mix(c,fc*(.8+.4*smoothstep(.1,.02,r)),smoothstep(.13,.085,r)*(1.-k)*(1.-oc.r)*z);}}
{vec2 w=p*4.3,i=floor(w),f=fract(w)-.5;float h=fract(sin(dot(i,vec2(39.35,11.13)))*24634.6);if(h<.02+.13*k){vec2 o=(vec2(fract(h*331.),fract(h*773.))-.5)*.5,v=f-o;v.x*=.8+fract(h*57.)*.4;float R=.07+.1*fract(h*121.),r=length(v)/R;if(r<1.25){float s=smoothstep(1.,.82,r)*z;c*=1.-.35*smoothstep(1.25,.9,r)*z;c=mix(c,mix(vec3(.5,.48,.45),vec3(.76,.72,.66),fract(h*911.))*(.8+.4*d.r),s);n=normalize(mix(n,normalize(vec3(v.x*1.6/R,1.,v.y*1.6/R)*vec3(.8,1.,.8)),s*.8));}}}}
#endif
float un=smoothstep(-.13,-.2,vW.y);c*=1.-.32*smoothstep(-.02,-.13,vW.y);
float sh=shade()*(1.-.34*oc.r);c*=1.-.24*oc.r;
#ifndef LOW
if(un>0.){float ca=texture2D(uNo,p*.45+vec2(.03,.05)*uT).r-texture2D(uNo,p*.4-vec2(.04,.02)*uT).r;c+=c*un*smoothstep(.1,.0,abs(ca))*.6*sh;}
#endif
if(uNe>.5){vec2 w=abs(fract(p)-.5),W=abs(fract(p/6.)-.5);float z=smoothstep(60.,8.,ds);em=(vec3(0.,.55,.8)*smoothstep(.465,.497,max(w.x,w.y))*.55*oc.g+vec3(1.,.15,.75)*smoothstep(.49,.499,max(W.x,W.y))*.7)*z;}
gl_FragColor=done(c,n,V,sh,.06,0.,30.,0.,0.,em);}`.replace('c_', 'vec3 c=mix(g,dr,k);'),
  // горы: скала и снег с рваной кромкой, осыпи, лес на склонах — фактурой, граней столько же
  far: `void main(){vec3 n=normalize(vN),V=normalize(uEye-vW.xyz),c=vC.rgb;vec2 p=vW.xz;float y=vW.y;
#ifndef LOW
vec4 a=texture2D(uNo,p*.0135+y*.004),b=texture2D(uNo,vec2(p.x+p.y*.62,y*1.5+p.y*.3)*.031);float rk=smoothstep(.45,.55,c.b);
n=normalize(n+vec3(a.r-.5+(b.g-.5)*.7,(b.r-.5)*.4,a.g-.5+(b.r-.5)*.7)*(.35+rk*1.05));float s=smoothstep(.6,.97,c.b);s=smoothstep(.36,.6,s+(a.b-.5)*.8+(b.r-.5)*.5+(n.y-.66)*1.)*rk;
vec3 q=mix(vec3(.33,.34,.41),vec3(.6,.57,.56),b.r*.65+a.g*.4);c=mix(c*(.66+.64*(a.r*.5+b.b*.5)),mix(q,vec3(.96,.98,1.03),s),rk);
#endif
gl_FragColor=done(c,n,V,1.,0.,0.,30.,0.,0.,vec3(0.));}`,
  // вода (vC.a — глубина): рябь, небо с облаками и тёмный берег в отражении, у берега видно дно, пена, блики, круги от дождя. uFw — течение
  river: `uniform vec3 uFw;
#ifndef LOW
vec2 ring(vec2 p){vec2 i=floor(p),f=fract(p)-.5;float h=fract(sin(dot(i,vec2(12.99,78.23)))*43758.5),t=fract(uT*.85+h);vec2 v=f-(vec2(fract(h*91.7),fract(h*317.3))-.5)*.4;float r=length(v),d=r-t*.3;return v/(r+.01)*sin(d*70.)*smoothstep(.05,0.,abs(d))*(1.-t);}
#endif
void main(){vec2 p=vW.xz;float g=vC.a,ds=distance(vW.xyz,uEye);vec3 V=normalize(uEye-vW.xyz);vec4 a=texture2D(uNo,p*vec2(.13,.075)+uFw.xy*uT),b=texture2D(uNo,p*.27+uFw.yx*vec2(.4,1.2)*uT),d=texture2D(uNo,p*.83+uFw.xy*vec2(-9.,1.9)*uT);
// волна: четыре гребня под разными углами, шум сбивает их ход — рябь мягкая и не повторяется
float wp=a.b*7.+b.b*3.;vec2 w=vec2(.8,.6)*cos(dot(p,vec2(2.4,1.8))+uT*1.1+wp)+vec2(-.5,.87)*cos(dot(p,vec2(-2.1,3.6))-uT*1.4+wp*1.3)*.8+vec2(.95,-.3)*cos(dot(p,vec2(6.1,-1.9))+uT*2.+wp*1.9)*.5+vec2(.2,.98)*cos(dot(p,vec2(1.6,7.9))-uT*2.3-wp*1.6)*.45;w=w*.075+(d.rg-.5)*.14;w*=mix(1.,.35,smoothstep(8.,70.,ds))*(.8+.6*uW.z);
#ifndef LOW
if(uW.z>.02&&ds<32.)w+=(ring(p*1.5)+ring(p*2.3+4.7)+ring(p*3.1+9.1))*.5*uW.z*smoothstep(32.,14.,ds);
#endif
vec3 n=normalize(vec3(w.x,1.,w.y));float sh=shade()*(1.-.42*vW.w*uP.x),nv=max(dot(n,V),0.),e=1.-nv,fr=.08+.84*e*e*e;
vec3 r=reflect(-V,n);r.y=abs(r.y);vec3 s=skyAt(r);float dk=1.-uP.y*.6;
#ifndef LOW
float cl=texture2D(uNo,r.xz/(r.y+.22)*.055+vec2(uT*.0011)).b;s=mix(s,(uFog*.6+uSun*.5),smoothstep(.52,.75,cl)*.55*smoothstep(.03,.2,r.y));
#endif
s=mix(uAmb*vec3(.22,.36,.34)+uSun*vec3(.05,.09,.05)+uFog*.16,s,smoothstep(.03,.15,r.y+(b.r-.5)*.12));
vec3 l=uAmb*.75+uSun*(.42*sh+.08),c=mix(vec3(.38,.74,.64),vec3(.05,.37,.46),smoothstep(.05,.9,g+(a.b-.5)*.25))*l*(.96+.18*a.b);c+=uSun*vec3(.02,.1,.08)*max(dot(-V,uD),0.)*sh;
float ln=sin(g*26.-uT*1.1+a.r*9.+b.b*5.),fm=smoothstep(.24,.02,g+(b.b-.5)*.3)*.75+smoothstep(.72,1.,ln)*smoothstep(.42,.05,g)*.45;fm*=.6+.6*d.r;
float al=mix(.12,.94,smoothstep(.02,.55,g));vec3 o=mix(c,s,fr);al=max(al,fr);
vec3 H=normalize(V+uD);float k=max(dot(n,H),0.),sp=pow(k,260.)*2.6+pow(k,40.)*.16,gt=step(.982,fract(sin(dot(floor(p*9.),vec2(12.99,78.23)))*43758.5+uT*.35))*max(n.x+n.z,0.)*1.7*smoothstep(26.,6.,ds);o+=uSun*sh*(sp+gt);al=max(al,min(1.,(sp+gt)*sh));
o=mix(o,vec3(.93,.98,1.)*(uAmb*.9+uSun*.55*sh),min(fm,.85));al=max(al,min(fm,.9));
#ifdef LAMPS
if(uLn>.5)for(int i=0;i<6;i++){vec3 q=uLm[i].xyz-vW.xyz;vec3 L=normalize(q);o+=vec3(1.,.62,.28)*uLm[i].w*pow(max(dot(r,L),0.),60.)*.9;}
#endif
if(uNe>.5)o=o*vec3(.9,.85,1.15)+vec3(0.,.5,.75)*(.25+.5*smoothstep(.35,0.,g));
al*=smoothstep(0.,.06,g+.02);vec4 z=air(o,V,0.);gl_FragColor=vec4(z.rgb,al);}`,
  // листва: контур из картинки. a — покрытие точки, видеокарта сглаживает край сама (alpha to coverage)
  leaf: `varying vec2 vU;uniform sampler2D uLf;
void main(){
if(uNr>0.){float q=distance(vW.xyz,uEye)/uNr;if(q<1.&&fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.99,78.23)))*43758.5)>q*q*q)discard;}
vec4 t=texture2D(uLf,vU);float a=t.a;
#ifdef HW
vec2 dx=dFdx(vU)*512.,dy=dFdy(vU)*512.;float mp=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));a*=1.+mp*.28;a=clamp((a-.5)/max(fwidth(a),.02)+.5,0.,1.);
#endif
if(a<LCUT)discard;vec3 V=normalize(uEye-vW.xyz),n=normalize(vN);float l=dot(t.rgb,vec3(.34));float ce=floor(vC.a*63.75+.05);vec2 cu=fract(vU*4.);float tr=step(4.5,ce)*step(ce,7.5)*step(abs(cu.x-.5),.075)*step(ce<5.5?.9:.72,cu.y);vec3 c=mix(vC.rgb,vec3(.66),tr)*t.rgb*(ce>8.5&&ce<11.5?1.2:1.42);c*=mix(vec3(.84,.94,1.1),vec3(1.1,1.04,.84),l);
vec4 o=done(c,n,V,shade(),.5,0.,30.,0.,0.,vec3(0.));gl_FragColor=vec4(o.rgb,a);}`,
  leafd: `varying vec2 vU;uniform sampler2D uLf;
void main(){if(texture2D(uLf,vU).a<.5)discard;
#ifdef HW
gl_FragColor=vec4(1.);
#else
vec4 e=fract(vec4(1.,255.,65025.,16581375.)*min(gl_FragCoord.z,.9999));gl_FragColor=e-e.yzww*vec4(1./255.,1./255.,1./255.,0.);
#endif
}`,
  // травинки: без фактур, свет проходит насквозь
  grass: `varying vec2 vU;uniform sampler2D uLf;
void main(){vec4 t=texture2D(uLf,vU);float a=t.a;
#ifdef HW
vec2 dx=dFdx(vU)*512.,dy=dFdy(vU)*512.;float mp=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));a*=1.+mp*.22;a=clamp((a-.5)/max(fwidth(a),.02)+.5,0.,1.);
#endif
if(a<.12)discard;vec4 o=done(vC.rgb*mix(vec3(.72),t.rgb,.75)*1.22,normalize(vN),normalize(uEye-vW.xyz),shade(),.58,0.,30.,0.,0.,vec3(0.));gl_FragColor=vec4(o.rgb,a);}`
};
const VSD = 'attribute vec3 aP;uniform mat4 uL,uM;varying float z;void main(){gl_Position=uL*uM*vec4(aP,1.);z=gl_Position.z*.5+.5;}', FSD = 'precision highp float;varying float z;void main(){\n#ifndef HW\nvec4 e=fract(vec4(1.,255.,65025.,16581375.)*min(z,.9999));gl_FragColor=e-e.yzww*vec4(1./255.,1./255.,1./255.,0.);\n#endif\n}';
// небо: три ступени синевы, полоса зари, солнце или луна с морями, облака с подсвеченной кромкой, перистые, звёзды и Млечный Путь, радуга. uZ: заря, рассвет ли; в альфе — откуда бьют лучи
const VSS = 'attribute vec3 aP;varying vec2 p;void main(){p=aP.xy;gl_Position=vec4(aP.xy,.9999,1.);}', FSS = `precision highp float;varying vec2 p;uniform vec3 uR,uU,uF,uD,uSun,a,b;uniform vec4 uQ,uZ;uniform sampler2D uNo;
void main(){vec3 d=normalize(uF+p.x*uR+p.y*uU);float h=max(d.y,0.),m=max(dot(d,uD),0.),nt=uQ.x,gm=uQ.y;vec3 c=mix(b,a,smoothstep(0.,.34,h));c=mix(c,a*mix(vec3(.55,.7,.92),vec3(.6,.62,.75),nt),smoothstep(.22,.95,h));vec3 s=normalize(uSun+.001);
float az=dot(normalize(d.xz+1e-4),normalize(uD.xz+1e-4))*.5+.5,dw=uZ.x*(1.-gm*.75);c=mix(c,mix(vec3(1.,.5,.2),vec3(1.,.66,.45),uZ.y),dw*exp(-h*6.5)*(.12+.88*az*az)*.85);c=mix(c,mix(vec3(.86,.42,.55),vec3(.93,.62,.72),uZ.y),dw*exp(-abs(h-.2)*8.)*.42);
c+=s*(pow(m,5.)*.13+pow(m,40.)*.24+pow(m,400.)*.4)*(1.-gm*.85)*(1.-nt*.72);float disc=smoothstep(.9986,.9991,m);
if(nt>.05){vec3 q=d*70.,g=floor(q);float r=fract(sin(dot(g,vec3(12.98,78.23,37.72)))*43758.5),l=length(fract(q)-.5),k=nt*smoothstep(.02,.25,h)*(1.-gm);c+=mix(vec3(1.,.86,.7),vec3(.75,.87,1.),fract(r*77.))*step(.968,r)*smoothstep(.34,.04,l)*(.55+.45*sin(uQ.z*2.+r*90.))*k*1.15;
#ifndef LOW
q=d*151.;g=floor(q);r=fract(sin(dot(g,vec3(39.35,11.13,83.15)))*24634.6);float w=dot(d,vec3(.5,-.42,.757)),M=exp(-w*w*16.);c+=step(.97-M*.05,r)*smoothstep(.42,.1,length(fract(q)-.5))*.5*k;vec4 z=texture2D(uNo,vec2(d.x-d.z*.6,w*1.4)*.42);c+=vec3(.2,.21,.36)*M*k*smoothstep(.25,.85,z.r*.5+z.b*.6)*.75;
#endif
}
if(uQ.w>0.){vec3 v=normalize(vec3(-uD.x,-.12,-uD.z));float t=(acos(clamp(dot(d,v),-1.,1.))-.66)/.058;vec3 r=clamp(1.15-abs(t-vec3(.86,.52,.16))*vec3(2.7,3.2,2.9),0.,1.);c=mix(c,c*.62+r*.62,uQ.w*.6*smoothstep(0.,.25,t)*smoothstep(1.,.8,t)*smoothstep(.0,.12,h));}
vec3 lu=vec3(.93,.95,1.);if(nt>.3){vec3 X=normalize(cross(uD,vec3(0.,1.,0.))),Y=cross(X,uD);vec2 u=vec2(dot(d,X),dot(d,Y));lu*=.74+.42*smoothstep(.3,.62,texture2D(uNo,u*2.6+.31).b);c+=vec3(.3,.36,.55)*(pow(m,900.)*.9+pow(m,90.)*.22)*nt*(1.-gm);}
c=mix(c,mix(mix(vec3(1.,.97,.86),vec3(1.,.8,.5),uZ.x),lu,nt)*1.06,disc*(1.-gm*.9));float gl=max(disc,pow(m,9.)*.5)*(1.-gm)*(1.-nt*.55);
if(h>.01){vec2 u=d.xz/(h+.22),g=vec2(uQ.z*.0011);vec4 x=texture2D(uNo,u*.055+g),y=texture2D(uNo,u*.17-uQ.z*.0007);float fd=smoothstep(.01,.17,h),k=x.b*.66+y.r*.3+y.b*.16+gm*.3,e=smoothstep(.56,.76,k)*fd;
#ifdef LOW
float l=.6,rm=0.;
#else
vec2 sd=uD.xz/(uD.y+.35);float o1=texture2D(uNo,(u+sd*.4)*.055+g).b,o2=texture2D(uNo,(u+sd*.22)*.17-uQ.z*.0007).r,z=texture2D(uNo,u*.41-uQ.z*.0012).r;e*=smoothstep(.18,.62,z+e*.55);float l=clamp((x.b-o1)*2.6+(y.r-o2)*.8+(z-.5)*.35+.55,0.,1.)*(1.-.28*smoothstep(.7,1.05,k)),rm=e*(1.-e)*4.;
c=mix(c,mix(b,vec3(1.),.45)*mix(vec3(1.),vec3(.2,.23,.36),nt),smoothstep(.5,.85,texture2D(uNo,vec2(u.x*.3+u.y,u.y*.3-u.x)*vec2(.016,.1)+g*.5).g)*.3*fd*(1.-e)*(1.-gm));
#endif
vec3 w=mix(vec3(.6,.67,.8),vec3(1.12,1.1,1.07),l)*mix(vec3(1.),vec3(.72,.75,.8),gm*.7);w=mix(w,mix(vec3(.55,.42,.52),vec3(1.2,.72,.46),l),dw*.8);w=w*mix(vec3(.78)+s*.25,vec3(.17,.2,.32),nt);w+=s*(rm*.5+.12)*(pow(m,6.)*.9+pow(m,60.))*(1.-gm)*(1.-nt*.6);c=mix(c,w,e*(.95-nt*.35));gl*=1.-e*.75;}
gl_FragColor=vec4(c,gl);}`;
// постобработка: яркое → мельче, размыть лесенкой вниз и вверх, лучи от солнца, сложить с кадром
const FPB = `precision highp float;varying vec2 p;uniform sampler2D uA;uniform vec2 uX;vec4 g(vec2 o){vec4 c=texture2D(uA,p*.5+.5+o*uX);float l=max(c.r,max(c.g,c.b));return vec4(c.rgb*max(c.a,smoothstep(.93,1.03,l)*.4),c.a);}
void main(){gl_FragColor=(g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(1.,1.))+g(vec2(-1.,1.)))*.25;}`, FPD = `precision highp float;varying vec2 p;uniform sampler2D uA;uniform vec2 uX;uniform float uK;vec4 g(vec2 o){return texture2D(uA,p*.5+.5+o*uX);}
void main(){gl_FragColor=(g(vec2(0.))*4.+g(vec2(-1.,-1.))+g(vec2(1.,-1.))+g(vec2(1.,1.))+g(vec2(-1.,1.)))*.125*uK;}`, FPR = `precision highp float;varying vec2 p;uniform sampler2D uA;uniform vec2 uX;
void main(){vec2 u=p*.5+.5,s=(uX-u)*.066;u+=s*fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5);float k=1.,r=0.;for(int i=0;i<13;i++){r+=texture2D(uA,u).a*k;k*=.9;u+=s;}gl_FragColor=vec4(r*.125);}`, FPC = `precision highp float;varying vec2 p;uniform sampler2D uA,uB,uC;uniform vec4 uK;uniform vec3 uS;
void main(){vec2 u=p*.5+.5;vec3 c=texture2D(uA,u).rgb,b=texture2D(uB,u).rgb;c+=b*uK.x*(1.-c*.55);c+=uS*texture2D(uC,u).r*uK.y*(1.-c*.6);c=clamp(c,0.,1.);
c=mix(c,c*c*(3.-2.*c),.2);float y=dot(c,vec3(.3,.59,.11));c*=mix(vec3(.96,.99,1.06),vec3(1.025,1.005,.97),smoothstep(.08,.75,y));c*=1.-uK.z*smoothstep(.5,2.,dot(p,p));gl_FragColor=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5)-.5)*.006,1.);}`;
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
  const k = low() ? 'l' : GRADE[GOV.lv].taps > 1 ? 's' : 'h'; if (mains[k]) return mains[k]; const d = (k === 'l' ? '#define LOW\n' : k === 's' ? '#define SOFT\n' : '') + '#define LAMPS\n', mk = (n, a = '') => prog(VS, FHEAD + FS[n], d + a);
  const r = { obj: mk('obj', '#define OBJ\n'), near: mk('obj', '#define OBJ\n#define NEAR\n'), ground: mk('ground', '#define GROUND\n'), river: mk('river', '#define GROUND\n'), far: prog(VS, FHEAD + FS.far, (k === 'l' ? '#define LOW\n' : '') + '#define GROUND\n'), grass: mk('grass', '#define GRASS\n#define LEAF\n'), leaf: mk('leaf', '#define LEAF\n#define LCUT ' + (k === 'l' ? '.5' : '.12') + '\n') };
  const A = new Float32Array(64), B = new Float32Array(64), pal = k => { const r = new Float32Array(72); PALV.forEach((v, i) => r.set([v[k] >> 16, v[k] >> 8 & 255, v[k] & 255].map(q => q / 255), i * 3)); return r; }; MTP.forEach((v, i) => { A.set(v.slice(0, 4), i * 4); B.set(v.slice(4), i * 4); }); for (const q of [r.obj, r.near]) { gl.useProgram(q.p); gl.uniform4fv(q.u.uMa, A); gl.uniform4fv(q.u.uMb, B); gl.uniform3fv(q.u.uPa, pal(0)); gl.uniform3fv(q.u.uPb, pal(1)); }
  for (const n in r) { gl.useProgram(r[n].p); const u = r[n].u; gl.uniform1i(u.uSh, 0); gl.uniform1i(u.uDs, 1); gl.uniform1i(u.uNo, 2); gl.uniform1i(u.uOc, 3); gl.uniform1i(u.uLf, 4); gl.uniform3f(u.uTint, 1, 1, 1); } return mains[k] = r;
}

/* ── Вершины: 20 байт — место 3×f32, нормаль и качание 4×i8, цвет и материал 4×u8 (15 — светится ночью) ── */
/** Модель → сжатая заготовка: повторы вершин убраны, остались номера. r — четверти оборота. */
function pack(m, r = 0) {
  const n = m.w.length, buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), b = new Int8Array(buf), c = new Uint8Array(buf), u = new Int32Array(buf), ix = new Uint32Array(n), C = [1, 0, -1, 0][r], S = [0, 1, 0, -1][r]; let size = 64, k = 0, na = 0, nk = 0, v0 = 0; while (size < n * 2) size <<= 1; const tab = new Int32Array(size).fill(-1);
  for (const leaf of [0, 1]) { for (let j = 0; j < n; j++) {
    if (!m.raw && (m.t[j] >= 100 ? 1 : 0) !== leaf) continue; if (m.raw && leaf) break; const a = j * 3, x = m.p[a], z = m.p[a + 2], nx = m.n[a], nz = m.n[a + 2], w = k * 5, o = k * 20 + 12; f[w] = x * C + z * S; f[w + 1] = m.p[a + 1]; f[w + 2] = z * C - x * S; b[o] = (nx * C + nz * S) * 127; b[o + 1] = m.n[a + 1] * 127; b[o + 2] = (nz * C - nx * S) * 127; b[o + 3] = Math.min(127, m.w[j] * 508); c[o + 4] = m.c[a]; c[o + 5] = m.c[a + 1]; c[o + 6] = m.c[a + 2]; c[o + 7] = m.g[j] ? 255 : m.raw ? m.t[j] : leaf ? m.t[j] - 100 : m.t[j] * 17;
    let h = Math.imul(u[w], 0x9e3779b1) ^ Math.imul(u[w + 1], 0x85ebca77) ^ Math.imul(u[w + 2], 0xc2b2ae3d) ^ Math.imul(u[w + 3], 0x27d4eb2f) ^ u[w + 4]; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h = (h ^ h >>> 13) & size - 1;
    for (;;) { const e = tab[h]; if (e < 0) { tab[h] = k; ix[na++] = k++; break; } const q = e * 5; if (u[q] === u[w] && u[q + 1] === u[w + 1] && u[q + 2] === u[w + 2] && u[q + 3] === u[w + 3] && u[q + 4] === u[w + 4]) { ix[na++] = e; break; } h = h + 1 & size - 1; }
  } if (!leaf) { nk = na; v0 = k; } }
  return { n: k, u: u.slice(0, k * 5), i: ix, k: nk, v0 };     // k — сколько номеров у плотных граней, v0 — с какой вершины начинается листва
}
const packs = new Map();
/** Заготовка модели из запаса. q — доля деталей: 1 — вблизи, .5 — издалека. */
function packOf(k, o, key, r = 0, q = 1) { const id = key + '@' + r + (q < .4 ? '~~' : q < 1 ? '~' : ''); let p = packs.get(id); if (!p) { if (packs.size > 1900) packs.clear(); packs.set(id, p = pack(build(k, o, q), r)); } return p; }
/** Много заготовок → один кусок для видеокарты. list — [{ p, x, y, z, r, s }], r и s — любой поворот и размер. */
function join(list, old) {
  let nv = 0, ni = 0, nk = 0; for (const e of list) { nv += e.p.n; ni += e.p.i.length; nk += e.p.k; } const buf = new ArrayBuffer(nv * 20), f = new Float32Array(buf), u = new Int32Array(buf), b = new Int8Array(buf), ix = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni); const C8 = new Uint8Array(buf); let v = 0, t = 0, tl = nk, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  for (const e of list) {
    const p = e.p, U = p.u, F = new Float32Array(U.buffer, U.byteOffset, U.length), X = e.x, Y = e.y || 0, Z = e.z, turn = e.r || (e.s && e.s !== 1), s = e.s || 1, C = Math.cos(e.r || 0), S = Math.sin(e.r || 0), N = turn && new Int8Array(U.buffer, U.byteOffset, U.byteLength);
    for (let j = 0, a = 0, w = v * 5; j < p.n; j++, a += 5, w += 5) {
      let x = F[a], z = F[a + 2]; const y = F[a + 1] * s + Y; u[w + 3] = U[a + 3]; u[w + 4] = U[a + 4]; if (turn) { const q = x * s, d = z * s; x = q * C + d * S; z = d * C - q * S; const o = w * 4 + 12, h = a * 4 + 12, nx = N[h], nz = N[h + 2]; b[o] = nx * C + nz * S; b[o + 2] = nz * C - nx * S; } x += X; z += Z; f[w] = x; f[w + 1] = y; f[w + 2] = z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      if (j >= p.v0) { const o = w * 4 + 15, c = C8[o + 4] >> 2; if (c < 8) { if (s !== 1) b[o] = Math.min(127, b[o] * s); const R = b[o] / 127 * (c < 4 ? 1.5 : 8); if (c > 3) { if (y + R > y1) y1 = y + R; } else { if (y + R > y1) y1 = y + R; if (y - R < y0) y0 = y - R; if (x - R < x0) x0 = x - R; if (x + R > x1) x1 = x + R; if (z - R < z0) z0 = z - R; if (z + R > z1) z1 = z + R; } } }     // размер карточки растёт вместе с деревом
    }
    const I = p.i; for (let j = 0; j < p.k; j++) ix[t++] = I[j] + v; for (let j = p.k; j < I.length; j++) ix[tl++] = I[j] + v; v += p.n;
  }
  return send(buf, ix, [x0, y0, z0, x1, y1, z1], old, nk);
}
function attribs() { for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 20, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16); }
function send(buf, ix, box, old, nk = ix.length) {
  const r = old || { b: gl.createBuffer(), e: gl.createBuffer(), v: G2 ? gl.createVertexArray() : null }; if (G2) gl.bindVertexArray(r.v); gl.bindBuffer(gl.ARRAY_BUFFER, r.b); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); if (G2) { attribs(); gl.bindVertexArray(null); }
  r.n = nk; r.l = ix.length - nk; r.t = ix.BYTES_PER_ELEMENT === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT; r.box = box; return r;
}
function drop(r) { if (!r || !gl) return; gl.deleteBuffer(r.b); gl.deleteBuffer(r.e); if (r.v) gl.deleteVertexArray(r.v); }
const upMesh = m => join([{ p: pack(m), x: 0, z: 0 }]);
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), MM = new Float32Array(16);
/** part — какую долю куска рисовать: трава вдали реже. */
const LEAFQ = [];      // отдельные предметы с листвой (находки, живые мелочи): листва рисуется вторым проходом
function draw(r, p, M, part = 1) { if (M && r && r.l && p !== PD) LEAFQ.push([r, Float32Array.from(M)]);
  const n = r && (part < 1 ? Math.floor(r.n / 3 * part) * 3 : r.n); if (!n) return; if (G2) gl.bindVertexArray(r.v); else { gl.bindBuffer(gl.ARRAY_BUFFER, r.b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.e); attribs(); }
  if (p.u.uM) gl.uniformMatrix4fv(p.u.uM, false, M || IDENT); gl.drawElements(gl.TRIANGLES, n, r.t, 0); STAT.tris += n / 3; STAT.calls++;
}
/** Листва куска: вторая часть того же буфера. */
function drawLeaf(r, p, M) { if (!r || !r.l) return; if (G2) gl.bindVertexArray(r.v); else { gl.bindBuffer(gl.ARRAY_BUFFER, r.b); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.e); attribs(); } gl.uniformMatrix4fv(p.u.uM, false, M || IDENT); gl.drawElements(gl.TRIANGLES, r.l, r.t, r.n * (r.t === gl.UNSIGNED_SHORT ? 2 : 4)); STAT.tris += r.l / 3; STAT.calls++; }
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
/* ── Постобработка: кадр рисуется в сглаженный буфер, оттуда — на экран ── */
let PB = null, PO = null;
function postReady() { PO = null; if (!G2) return; try { PO = { b: prog(VSS, FPB), d: prog(VSS, FPD), r: prog(VSS, FPR), c: prog(VSS, FPC) }; } catch (e) { console.warn('без свечения:', e.message); } }
const postOn = () => !!PO && !low() && GOV.lv < 2 && cfg.post !== false && !(PB && PB.bad);
/** Буферы под размер кадра: сглаженный цвет и глубина, картинка и четыре уменьшенных. */
function postBufs(w, h) {
  if (PB && PB.w === w && PB.h === h) return PB; if (PB) { gl.deleteRenderbuffer(PB.rc); gl.deleteRenderbuffer(PB.rd); gl.deleteFramebuffer(PB.f); for (const t of [PB.s, PB.y, ...PB.l]) { gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); } }
  const tex = (w, h) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
  const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), rb = F => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, F, w, h); return r; }; gl.activeTexture(gl.TEXTURE0); PB = { w, h, rc: rb(gl.RGBA8), rd: rb(gl.DEPTH_COMPONENT24), f: gl.createFramebuffer(), s: tex(w, h), l: [4, 8, 16, 32].map(k => tex(Math.max(2, Math.ceil(w / k)), Math.max(2, Math.ceil(h / k)))), y: tex(Math.max(2, Math.ceil(w / 8)), Math.max(2, Math.ceil(h / 8))) };
  gl.bindFramebuffer(gl.FRAMEBUFFER, PB.f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, PB.rc); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, PB.rd); PB.bad = gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); return PB;
}
/** Готовый кадр → экран: sun — место солнца на экране (0…1) и сила лучей, col — их цвет, k — [свечение, виньетка]. */
function postDraw(sun, col, k) {
  const B = PB; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, B.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, B.s.f); gl.blitFramebuffer(0, 0, B.w, B.h, 0, 0, B.w, B.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
  gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.activeTexture(gl.TEXTURE0); const go = (P, to, from, x, y) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : B.w, to ? to.h : B.h); gl.useProgram(P.p); gl.bindTexture(gl.TEXTURE_2D, from.t); gl.uniform1i(P.u.uA, 0); if (P.u.uX) gl.uniform2f(P.u.uX, x, y); };
  const l = B.l; go(PO.b, l[0], B.s, 1.2 / B.w, 1.2 / B.h); draw(quad, PO.b); for (let i = 1; i < 4; i++) { go(PO.d, l[i], l[i - 1], 1 / l[i - 1].w, 1 / l[i - 1].h); gl.uniform1f(PO.d.u.uK, 1); draw(quad, PO.d); }
  if (sun[2] > .01) { go(PO.r, B.y, l[1], sun[0], sun[1]); draw(quad, PO.r); }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = 3; i; i--) { go(PO.d, l[i - 1], l[i], 1.1 / l[i].w, 1.1 / l[i].h); gl.uniform1f(PO.d.u.uK, .85); draw(quad, PO.d); } gl.disable(gl.BLEND);
  go(PO.c, null, B.s); const u = PO.c.u; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, l[0].t); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, B.y.t); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uB, 1); gl.uniform1i(u.uC, 2); gl.uniform4f(u.uK, k[0], sun[2], k[1], 0); gl.uniform3fv(u.uS, col); draw(quad, PO.c); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
}
function initGL() {
  if (gl || glDead) return !!gl;
  try {
    const opt = { antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' }; gl = cvG.getContext('webgl2', opt); G2 = !!gl; if (!gl) { gl = cvG.getContext('webgl', opt); if (gl && !gl.getExtension('OES_element_index_uint')) gl = null; } if (!gl) throw new Error('нет WebGL');
    if (!cvG.__b) { cvG.__b = 1; cvG.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; }); cvG.addEventListener('webglcontextrestored', () => { chunks = []; grass = []; outer = []; outGr = []; meadow.clear(); ground = lake = null; PB = null; mains = {}; dyn.clear(); warmFor = ''; shAt.x = 1e9; shadowDirty = occDirty = true; for (let i = 0; i < 16; i++) dirty.add(i); initGL(); }); }
    GOV.lv = Math.max(0, Math.min(GRADE.length - 1, cfg.lv | 0)); PD = prog(VSD, FSD); PS = prog(VSS, FSS, low() ? '#define LOW\n' : ''); PP = prog(VSP, FSP); PL = prog(VS, 'precision highp float;' + FS.leafd, '#define LEAF\n#define GROUND\n'); gl.useProgram(PL.p); gl.uniform1i(PL.u.uLf, 4); postReady(); mainProgs(); gl.enable(gl.DEPTH_TEST);
    const mx = gl.getParameter(gl.MAX_TEXTURE_SIZE); sm = shadowMap(Math.min(low() ? 1024 : 2048, mx)); sd = shadowMap(Math.min(1024, mx));
    NT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, NT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noiseTex()); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    LT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, LT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, LEAFN, LEAFN, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(leafData().buffer)); gl.generateMipmap(gl.TEXTURE_2D); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    OT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, OT); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const g = new Mesh(); g.quad([-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0], 0); quad = upMesh(g);
    const d = new Mesh(); for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, b = (i + 1) / 24 * TAU; d.v(0, .09, 0, 0, 1, 0, 0xffffff); d.v(Math.cos(a), .09, Math.sin(a), 0, 1, 0, 0); d.v(Math.cos(b), .09, Math.sin(b), 0, 1, 0, 0); } disc = upMesh(d);
    far = buildFar(); river = upMesh(riverMesh()); ground = upMesh(groundMesh()); lake = typeof lakeMesh === 'function' ? upMesh(lakeMesh()) : null; dots = { b: gl.createBuffer(), v: G2 ? gl.createVertexArray() : null }; buildOuter(); return true;
  } catch (e) { console.warn('3D недоступен:', e.message); gl = null; glDead = true; return false; }
}

/* ── Куски мира ── */
const dirty = new Set(); let landDirty = true;
function touch(o) { if (o) { const c = chunkOf(o.x, o.z); dirty.add(c); if (o.k === 'fence' || o.k === 'stake' || o.k === 'tower') for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inMap(o.x + a, o.z + b)) dirty.add(chunkOf(o.x + a, o.z + b)); } else { landDirty = true; for (let i = 0; i < 16; i++) dirty.add(i); } }
const wildAt = (o, q, y = 0) => ({ p: packOf(o.k, { id: o.id }, o.k + o.id, 0, q), x: o.x, y, z: o.z, r: o.r, s: o.s });
/** Участок 6×6: постройки, грядки, лес на некупленном — в двух видах, подробном и простом (вдали). */
function buildChunk(c) {
  const a = [], b = [], fr = [], g = F.grid(), own = S.land[c], old = chunks[c] || {}; for (const o of S.objs) if (chunkOf(o.x, o.z) === c) { const s = KINDS[o.k].s / 2, x = o.x + s, z = o.z + s, id = o.id % 4 + 1; const put = (...e) => { a.push({ p: packOf(...e), x, z }); b.push({ p: packOf(...e, .55), x, z }); fr.push({ p: packOf(...e, .3), x, z }); }; if (o.k === 'bed') { put('bed', { w: o.w, m: o.m, id }, `bed:${o.w || 0}${o.m || 0}${id}`, 0); if (o.c) { const st = F.stage(o); put('crop', { c: o.c, st, id }, `crop:${o.c}${st}${id}`, 0); } } else { const v = vis(o); put(v.k, v.q, v.key, o.r || 0); } }
  const w = (own ? TUFTS : WILD).filter(w => { const x = Math.floor(w.x), z = Math.floor(w.z); return (w.c === undefined ? chunkOf(x, z) : w.c) === c && !g[z * N + x]; });
  chunks[c] = { hi: join([...a, ...w.map(o => wildAt(o, 1))], old.hi), lo: join([...b, ...w.map(o => wildAt(o, .5))], old.lo), fr: join([...fr, ...w.filter(o => o.k !== 'tuft').map(o => wildAt(o, .3))], old.fr) };
  const X = c % CN * CH, Z = (c / CN | 0) * CH, cells = []; for (let z = Z; z < Z + CH; z++) for (let x = X; x < X + CH; x++) if (!g[z * N + x]) cells.push(x, z); const key = own + ':' + cells.join(); if (grass[c] && grass[c].key === key) return; grass[c] = blades(cells, own ? 44 : 34, own ? 0 : 1, grass[c]); grass[c].key = key;
}
/* ── Большой мир: куски 13×13 в подробном и простом виде, четвёрки кусков — в самом дешёвом. Дешёвый готов сразу, остальное дорисовывается порциями ── */
const CELL = 13, packIf = (e, q) => packs.get(e.key + '@0' + (q < .4 ? '~~' : q < 1 ? '~' : ''));
function buildOuter() {
  const cut = new Map(), gr = new Map(), at = (m, x, z, T) => { const k = Math.floor((x + 260) / T) + ',' + Math.floor((z + 260) / T); let c = m.get(k); if (!c) m.set(k, c = { L: [], hi: null, lo: null, cells: [] }); return c; };
  const put = e => { const c = at(cut, e.x, e.z, CELL), g = at(gr, e.x, e.z, CELL * 2); c.L.push(e); if (!c.g) { c.g = g; g.cells.push(c); } if (e.k !== 'tuft' && !(e.w >= 0 && e.w < .3 && !TALL[e.k])) g.L.push(e); };
  for (const o of OUTER) put({ k: o.k, q: { id: o.id }, key: o.k + o.id, x: o.x, y: landY(o.x, o.z), z: o.z, r: o.r, s: o.s }); for (const o of PROPS) if (!o.who) put({ k: o.k, q: o.q, key: o.k + JSON.stringify(o.q || 0), x: o.x, y: o.y === undefined ? landY(o.x, o.z) : o.y, z: o.z, r: o.r, s: o.s, w: o.w || 0 });
  const box = L => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const e of L) { const R = e.w === undefined ? 1 : Math.max(1.4, e.w * 1.8), h = e.k === 'tuft' ? .5 : 4; b[0] = Math.min(b[0], e.x - R); b[1] = Math.min(b[1], e.y - .5); b[2] = Math.min(b[2], e.z - R); b[3] = Math.max(b[3], e.x + R); b[4] = Math.max(b[4], e.y + h); b[5] = Math.max(b[5], e.z + R); } return b; };
  outer = [...cut.values()]; for (const c of outer) c.box = box(c.L); outGr = [...gr.values()]; for (const g of outGr) { g.box = box(g.cells.flatMap(c => c.L)); g.far = g.L.length ? join(g.L.map(e => outAt(e, .3))) : null; }
}
const outAt = (e, q) => ({ p: packOf(e.k, e.q, e.key, 0, q), x: e.x, y: e.y, z: e.z, r: e.r, s: e.s });
/** Докуда простой вид: вблизи земли деревья заслоняют друг друга — хватает меньшего. */
const midR = () => low() ? 16 : cam.walk ? 30 : 36, fineR = () => low() ? 6 : cam.walk ? 9.5 : 17;
/** Достроить то, что скоро понадобится: ms — сколько времени можно занять. Дальнее подробное убирается. */
function outStep(ms) {
  const t0 = performance.now(), F = fineR() + 5, M = midR() + 9; let best = null, bd = 1e9, bq = 0; const iso = cam.mode === 'iso', dist = b => iso ? Math.max(0, Math.hypot(Math.max(b[0] - cam.x, 0, cam.x - b[3]), Math.max(b[2] - cam.z, 0, cam.z - b[5])) - 14) : nearTo(b);
  for (const g of outGr) { const D = dist(g.box); if (D > M + 30) { for (const c of g.cells) if (c.lo) { drop(c.lo); c.lo = null; } } for (const c of g.cells) { const d = dist(c.box); if (c.hi && d > F + 22) { drop(c.hi); c.hi = null; } if (!c.lo && D < M && d < bd) { best = c; bd = d; bq = .5; } if (!c.hi && d < F && !(iso && cam.zoom < 1.3) && d + 3 < bd) { best = c; bd = d + 3; bq = 1; } } }
  if (!best) return false; const q = bq; for (const e of best.L) if (!packIf(e, q)) { outAt(e, q); if (performance.now() - t0 > ms) return true; }     // сначала заготовки: по одной, чтобы кадр не вставал
  const r = join(best.L.map(e => outAt(e, q))); best[q < 1 ? 'lo' : 'hi'] = r; if (q < 1 && SPL && sees(SPL, best.box)) shadowDirty = true; return true;
}
/** Что рисовать из окрестностей: готовый кусок по расстоянию. f(кусок, удаление). */
function outDraw(pl, f) { const F = fineR(), M = midR(), iso = cam.mode === 'iso'; for (const g of outGr) { if (!sees(pl, g.box)) continue; const D = iso ? 0 : nearTo(g.box); if (D > M || g.cells.some(c => !c.lo)) { if (g.far) f(g.far, D); continue; } for (const c of g.cells) if (sees(pl, c.box)) { const d = iso ? 20 : nearTo(c.box); f(c.hi && (iso ? cam.zoom > 1.5 : d < F) ? c.hi : c.lo, d); } } }
/* ── Луг: квадраты 8×8 вокруг взгляда. Уходим — старые убираются, впереди вырастают новые, по одному за кадр ── */
const MT = 8; let meadAt = '', meadQ = [];
const inWorld = (x, z) => typeof inValley === 'function' ? inValley(x, z) || Math.hypot(x - 16, z - 12) < 68 : x > -14 && x < 46 && z > -10 && z < 40;
function meadowStep() {
  if (!cfg.grass || cfg.low || !GRADE[GOV.lv].grass) return false; const w = cam.walk, fx = w ? farmer.x - Math.sin(cam.yaw) * 7 : cam.x, fz = w ? farmer.z - Math.cos(cam.yaw) * 7 : cam.z, I = Math.floor(fx / MT), J = Math.floor(fz / MT), R = w ? 26 : Math.max(18, Math.min(38, 12 + (cam.mode === 'iso' ? 26 / cam.zoom : cam.dist))), key = I + ',' + J + ',' + Math.round(R / 8) + (w ? 1 : 0);
  if (key !== meadAt) { meadAt = key; const want = new Map(), n = Math.ceil(R / MT) + 3; for (let j = J - n; j <= J + n; j++) for (let i = I - n; i <= I + n; i++) { const x = (i + .5) * MT, z = (j + .5) * MT, d = Math.hypot(x - fx, z - fz); if (d < R + 26) want.set(i + ',' + j, { i, j, d }); } for (const [k, t] of meadow) { const c = want.get(k); if (!c || c.d > R + 20) { drop(t.g); drop(t.c); meadow.delete(k); } } meadQ = [...want.values()].filter(c => !meadow.has(c.i + ',' + c.j) && c.d < R + 14).sort((a, b) => b.d - a.d); }
  const c = meadQ.pop(); if (!c) return false; const g = [], corn = []; for (let z = c.j * MT; z < (c.j + 1) * MT; z++) for (let x = c.i * MT; x < (c.i + 1) * MT; x++) if (!inMap(x, z) && inWorld(x, z) && landY(x + .5, z + .5) > -.12) (fieldAt(x + .5, z + .5) ? corn : g).push(x, z);
  meadow.set(c.i + ',' + c.j, { g: g.length ? blades(g, c.d < R - 4 ? 20 : 14, 2) : null, c: corn.length ? blades(corn, 46, 3) : null }); return true;
}
/** Травинки: по треугольнику, цвет у корня — как у земли. Сначала по одной на каждую клетку, потом по второй…: первая половина куска — та же трава, только реже.
 *  kind: 0 — газон, 1 — дикая, 2 — луг вокруг фермы, 3 — пшеничное поле. */
function blades(cells, per, kind, old) {
  // куст — две карточки крест-накрест с рисунком травы: треугольников столько же, сколько в четырёх травинках, а стеблей — десятки
  const K = Math.max(1, Math.round(per / 4 * (kind === 3 ? .8 : 1))), n = cells.length / 2 * K * 2, buf = new ArrayBuffer(n * 80), f = new Float32Array(buf), b = new Int8Array(buf), u = new Uint8Array(buf), wild = kind > 0, corn = kind === 3; let i = 0, q = 0, x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y1 = -1e9, y0 = 1e9;
  const card = (cell, x, y, z, C, Q, w, h, c, sw) => { for (let k = 0; k < 4; k++) { const e = (k === 1 || k === 2 ? w : -w) / 2, t = k > 1 ? 1 : 0, o = i * 20 + 12; f[i * 5] = x + C * e - Q * h * .16 * t; f[i * 5 + 1] = y + h * t; f[i * 5 + 2] = z + Q * e + C * h * .16 * t; b[o] = Q * 26; b[o + 1] = 120; b[o + 2] = -C * 26; b[o + 3] = t * sw; u[o + 4] = Math.min(255, c[0]); u[o + 5] = Math.min(255, c[1]); u[o + 6] = Math.min(255, c[2]); u[o + 7] = cell * 4 + k; i++; } q++; };
  for (let k = 0; k < K; k++) for (let c = 0; c < cells.length; c += 2) {
    const id = cells[c] * 977 + cells[c + 1] * 131 + k * 7919, x = cells[c] + hash(id, 91), z = cells[c + 1] + hash(id, 92); if (kind >= 2 && (corn ? fieldAt(x, z) < .3 : dirtAt(x, z) > .3)) continue;
    const a = hash(id, 93) * TAU, C = Math.cos(a), Q = Math.sin(a), l = hash(id, 96), tall = noise(x * .5 + 7, z * .5), y = (kind >= 2 ? landY(x, z) : 0) - .015, s = .88 + l * .24, dry = wild && l > .86 - tall * .1, cool = noise(x * .13 + 31, z * .13);
    const h = corn ? .5 + hash(id, 94) * .16 : (wild ? .15 + tall * .19 : .12) + hash(id, 94) * (wild ? .13 : .06), w = corn ? .5 : h * .55 + .2, col = corn ? [212 * s, 168 * s, 72 * s] : dry ? [186 * s, 176 * s, 88 * s] : [(wild ? 104 + cool * 18 : 118) * s, (wild ? 152 : 164) * s, (wild ? 62 - cool * 10 : 58) * s], sw = corn ? 60 : wild ? 60 : 40;
    card(corn ? 11 : 9, x, y, z, C, Q, w, h, col, sw);
    // луговые цветы: полянами, где маки, где ромашки с колокольчиками
    const m = noise(x * .21 + 50, z * .21 + 9); if (wild && !corn && hash(id, 97) < (m - .44) * 1.15) card(noise(x * .11 + 80, z * .11 + 3) > .6 ? 12 : 13, x, y, z, -Q, C, .34, h * .5 + .17, [225, 225, 225], sw); else card(corn ? 11 : 9, x, y, z, -Q, C, w * .92, h * .9, col, sw);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; if (y + h > y1) y1 = y + h; if (y < y0) y0 = y;
  }
  const ix = i < 65536 ? new Uint16Array(q * 6) : new Uint32Array(q * 6); for (let j = 0; j < q; j++) { const v = j * 4, o = j * 6; ix[o] = v; ix[o + 1] = v + 1; ix[o + 2] = v + 2; ix[o + 3] = v; ix[o + 4] = v + 2; ix[o + 5] = v + 3; } const r = send(buf.slice(0, i * 20), ix, [x0 - .3, y0, z0 - .3, x1 + .3, y1 + .1, z1 + .3], old); r.corn = corn; return r;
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
const holding = () => farmer.act ? farmer.act.tool || ACTT[farmer.act.k] || '' : tool ? HOLD[tool.t] || '' : '', seedCol = () => { const c = tool && tool.c || cfg.seed; return { wheat: 0xe0bd55, corn: 0xffd447, carrot: 0xf08a3c, potato: 0xb5895a, tomato: 0xe8453c, sunfl: 0x3a3230, straw: 0xe0304a, cabb: 0x7cbd52, pump: 0xf0a040, grape: 0x7b3fa0, arpa: 0xe2c878, taruu: 0xdd9a3a }[c]; };
function manFrame(s, fr, act, ph, t, air) {                // s — «w» шаг, «r» бег, «s» стоит
  const go = s !== 's', n = act ? 8 : 16, c = t === 'bag' ? seedCol() : 0, key = `man:${t}${c}:${air}:${s}${fr}:${act ? act + ph : ''}`; let r = dyn.get(key);
  if (!r) { if (dyn.size > 700) for (const [k, v] of dyn) if (k.startsWith('man:')) { drop(v); dyn.delete(k); } dyn.set(key, r = upMesh(build('man', { f: go ? (fr - 1) / n || .001 : 0, run: s === 'r', tool: t, c, air, act, a: act ? (ph + .5) / 8 : 0, br: go ? 0 : Math.sin(fr / 10 * TAU) }))); } return r;
}
function manMesh(a) { const A = a.act, air = a.air ? 1 : 0, go = a.move && !air, n = A ? 8 : 16; return manFrame(go ? a.run ? 'r' : 'w' : 's', go ? 1 + Math.floor(a.f * n) % n : !A && !air && !reduced ? Math.floor(tNow * 5) % 10 : 0, A && A.k, A ? Math.min(7, Math.floor(A.t / A.d * 8)) : 0, holding(), air); }
const FRAMES = { dog: 16, duck: 6, cat: 8, npc: 8 }, framesOf = k => FRAMES[k] || 10;
/** Животное: идёт, щиплет траву (a.eat) или стоит. */
const agentMesh = (a, q) => { if (a.k === 'man') return manMesh(a); if (BEAST[a.k]) return beastMesh(a, q); const n = framesOf(a.k); if (a.k === 'npc') return dynMesh('npc', a.v, reduced ? 0 : Math.floor(tNow * (a.v === 4 || a.v === 5 ? 7 : 3.2) + a.v * 3) % n, n, q); if (a.eat && !a.move) return dynMesh(a.k, a.v + 2, reduced ? 0 : Math.floor(tNow * 2.5 + (a.ph || 0)) & 3, 4, q); return dynMesh(a.k, a.v, a.move ? Math.floor(a.f * n) % n : 0, n, q); };
const warmQ = []; let warmFor = '';
function warm() {
  const t = holding(), key = (cam.walk ? 1 : 0) + t + (t === 'bag' ? cfg.seed : '') + agents.length; if (key !== warmFor) { warmFor = key; warmQ.length = 0; for (const s of ['s', 'w', ...(cam.walk ? ['r'] : [])]) for (let i = 0; i < (s === 's' ? 10 : 16); i++) warmQ.push(() => manFrame(s, s === 's' ? i : i + 1, undefined, 0, t, 0)); const had = new Set(); for (const a of agents) if (a.k !== 'man' && !BEAST[a.k]) for (const q of [1, .5]) for (let i = 0; i < framesOf(a.k); i++) { const id = a.k + a.v + i + q; if (!had.has(id)) { had.add(id); warmQ.push(() => dynMesh(a.k, a.v, i, framesOf(a.k), q)); if (a.eat !== undefined && i < 4) warmQ.push(() => dynMesh(a.k, a.v + 2, i, 4, q)); } } }
  const t0 = performance.now(); while (warmQ.length && performance.now() - t0 < 1.5) warmQ.shift()();
}

/* ── Солнце и тени: карта теней идёт за взглядом и перерисовывается, только когда что-то сдвинулось ── */
let sunD = LIGHT, sunK = 1, SPL = null; const shAt = { x: 1e9, z: 0, r: 0, d: [0, 0, 0] };
function sunMove() {
  if (neon) { const l = Math.hypot(.45, 1, .35); sunD = [-.45 / l, 1 / l, .35 / l]; sunK = 1; return; } if (!cfg.night) { sunD = LIGHT; sunK = 1; return; } const h = (S.clock / MIN) % 24, k = (h - 4.6) / 15.6, day = k > 0 && k < 1, a = k * Math.PI, v = day ? [Math.cos(a) * .95, .3 + Math.sin(a) * .85, .5] : [-.8, .7, .42], l = Math.hypot(...v); sunD = v.map(q => q / l); sunK = day ? smooth(4.6, 5.8, h) * (1 - smooth(19, 20.2, h)) : h > 12 ? smooth(20.3, 21.4, h) : 1 - smooth(3.6, 4.5, h);
}
function aimShadow() {
  const w = cam.walk, r = w ? 13 : cam.mode === 'iso' ? 21 : Math.max(12, Math.min(38, 9 + cam.dist * .6)), g = r / 5, x = Math.round((w ? farmer.x - Math.sin(cam.yaw) * 5 : cam.x) / g) * g, z = Math.round((w ? farmer.z - Math.cos(cam.yaw) * 5 : cam.z) / g) * g, D = sunD, s = shAt, y = Math.round(w ? (farmer.y || 0) - (farmer.h || 0) : cam.y || 0); if (x === s.x && z === s.z && y === s.y && Math.abs(r - s.r) < 1.5 && D[0] * s.d[0] + D[1] * s.d[1] + D[2] * s.d[2] > .99985) return; Object.assign(s, { x, y, z, r, d: D }); shadowDirty = true;
  const f = D.map(v => -v), r0 = [f[2] * -1, 0, f[0]], l = Math.hypot(...r0), R = r0.map(v => -v / l), u = [R[1] * f[2] - R[2] * f[1], R[2] * f[0] - R[0] * f[2], R[0] * f[1] - R[1] * f[0]], V = new Float32Array(16), O = new Float32Array(16); lookAt(V, [x + D[0] * 45, y + D[1] * 45, z + D[2] * 45], R, u, f); O[0] = O[5] = 1 / r; O[10] = -2 / 100; O[14] = -1; O[15] = 1; mul(LVP, O, V); SPL = planes(LVP);
}

/* ── Частицы: положение считается от времени, хранить нечего; вспышки (сбор, шаги) — в sparks ── */
const DOT = new Float32Array(1200 * 9), sparks = []; let dotN = 0;
function dot3(x, y, z, s, r, g, b, a, add) { if (dotN >= 1200) return; const i = dotN++ * 9; DOT[i] = x; DOT[i + 1] = y; DOT[i + 2] = z; DOT[i + 3] = r * a; DOT[i + 4] = g * a; DOT[i + 5] = b * a; DOT[i + 6] = add ? 0 : a; DOT[i + 7] = s; }
function spark(x, y, z, n, c, v = 1.4) { if (cam.mode === '2d' || reduced) return; for (let i = 0; i < n && sparks.length < 160; i++) { const a = Math.random() * TAU, q = v * (.3 + Math.random() * .7); sparks.push({ x, y, z, u: Math.cos(a) * q, v: 1 + Math.random() * v, w: Math.sin(a) * q, t: 0, l: .5 + Math.random() * .5, c }); } }
