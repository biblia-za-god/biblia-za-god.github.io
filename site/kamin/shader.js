// Вся картинка: запечённые слои света (комната и пейзаж) + живые небо, вода, осадки и огонь.
export const VERT = `#version 300 es
in vec2 p; out vec2 v; void main(){ v = p*.5+.5; gl_Position = vec4(p,0.,1.); }`;

export const FRAG = `#version 300 es
precision highp float; precision highp int;
in vec2 v; out vec4 o;
uniform sampler2D m1,m2,sa,sb,sc,mask,iSky,iSunL,iSunR,iFireL,iFireR,iLamp;
uniform vec4 crop;            // кадр: смещение, масштаб
uniform vec4 ext;             // где в кадре лежит пейзаж
uniform vec4 fireR;           // топка: x0,y0,x1,y1
uniform vec2 mug, par, tanv;  // кружка, параллакс, тангенсы углов обзора
uniform float hor, T, asp;    // горизонт, время, стороны кадра
uniform vec4 w01, w23;        // веса восьми положений солнца
uniform vec3 sunD, moonD, sunC, zen, hz, amb, glowC, roomC, moonC;
uniform vec4 sea;             // зима, весна, лето, осень
uniform float snowTh, cover, rain, stars, phase, mist, night, lamp, fire, sunLw, sunRw, expo, dim, lights;
uniform vec2 fl;              // мерцание левого и правого языков
uniform vec4 sclA; uniform vec2 sclB;

float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h2(vec2 p){ float n=h1(p); return vec2(n,h1(p+n+3.1)); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y); }
const mat2 M=mat2(1.6,1.2,-1.2,1.6);
float fbm(vec2 p){ float r=0.,a=.5; for(int i=0;i<5;i++){ r+=a*ns(p); p=M*p+7.1; a*=.5; } return r; }
float fb3(vec2 p){ float r=0.,a=.5; for(int i=0;i<3;i++){ r+=a*ns(p); p=M*p+7.1; a*=.5; } return r; }
#define tx(m,p) texture(m,vec2((p).x,1.-(p).y))
vec3 lin(vec3 c){ return c*c; }

vec3 sky(vec3 d, float refl){
  float e=max(d.z,0.);
  vec3 c=mix(hz,zen,pow(clamp(e*2.1,0.,1.),.6));
  float sd=dot(d,sunD), md=dot(d,moonD);
  float a=length(vec2((d.x-sunD.x)*.8,(d.z-max(sunD.z,-.02))*2.));
  c+=glowC*(exp(-a*3.2)*.75+exp(-a*9.)*.9);
  // облака на плоскости
  vec2 q=d.xy/(e+.13)*1.05+vec2(T*.006,T*.0016);
  float n=fbm(q*vec2(.8,1.25)+fb3(q*.6)*.7);
  float th=mix(.66,.20,cover), dn=smoothstep(th,th+.26,n);
  float n2=fb3(q*vec2(.8,1.25)+fb3(q*.6)*.7+(sunD.xy-d.xy)*.14);
  float lit=clamp(.55+(n-n2)*1.9,0.,1.);
  vec3 cl=mix(hz,zen,.35)*.72+amb*.16+sunC*(.05+.2*lit)*(1.-.75*cover)+glowC*(exp(-a*2.2)*1.5)*(.3+lit)+moonC*exp(-(1.-md)*30.)*.7;
  dn*=smoothstep(0.,.07,e)*.93;
  // звёзды и луна
  if(stars>.01 && refl<.5){
    vec2 g=vec2(atan(d.x,d.y),d.z)*95.,id=floor(g); vec2 r=h2(id);
    float s=step(.86,h1(id+9.7))*smoothstep(.10,.0,length(fract(g)-.2-.6*r));
    c+=vec3(.9,.95,1.1)*s*stars*(.25+1.1*r.x*r.x)*(.75+.25*sin(T*(1.+3.*r.y)+r.x*40.))*(1.-dn)*.55;
  }
  float mr=acos(clamp(md,-1.,1.))/.0125;
  if(mr<1. && night>.01){
    vec2 m=vec2(d.x-moonD.x,d.z-moonD.z)/.0125; float z=sqrt(max(0.,1.-dot(m,m)));
    vec3 L=vec3(sin(phase*6.2832),0.,-cos(phase*6.2832));
    float l=smoothstep(-.05,.18,dot(vec3(m,z),L));
    c=mix(c,moonC*9.*(.72+.35*fbm(m*2.3+4.))*l+c*.6,smoothstep(1.,.86,mr)*(1.-dn*.8)*night);
  }
  c+=moonC*(exp(-mr*.16)*.5+exp(-mr*.035)*.13)*(1.-.5*dn);
  c=mix(c,cl,dn);
  float s=acos(clamp(sd,-1.,1.));
  c+=sunC*(smoothstep(.0135,.0105,s)*14.+exp(-s*26.)*1.1+exp(-s*7.)*.16)*(1.-dn*.88)*step(-.05,sunD.z);
  return c;
}

vec3 land(vec2 u, vec4 b, out float skyA, vec3 d, float refl){
  vec3 a=tx(m1,u).rgb, A=tx(sa,u).rgb, B=tx(sb,u).rgb, C=tx(sc,u).rgb;
  float k=1./max(1.-b.g,.12); a*=k; A*=A*k; B*=B*k; C*=C*k; b.r=min(1.,b.r*k); skyA=b.g; // край гор: снимаем примесь неба
  float s=dot(w01,vec4(A,B.r))+dot(w23,vec4(B.gb,C.rg)), ao=C.b;
  float con=clamp(a.r*1.25,0.,1.), lar=clamp(a.g*1.25,0.,1.), v2=max(a.r,a.g);
  float gr=smoothstep(.76,.53,a.b);
  vec3 grass=vec3(.20,.155,.09)*sea.x+vec3(.15,.23,.055)*sea.y+vec3(.13,.21,.045)*sea.z+vec3(.27,.19,.075)*sea.w;
  vec3 g=mix(vec3(.25,.225,.205),grass,gr);
  vec3 cc=mix(vec3(.030,.055,.032),vec3(.05,.082,.036),v2);
  float t=smoothstep(.6,1.,a.g);
  vec3 lc=vec3(.15,.10,.065)*sea.x+mix(vec3(.13,.23,.045),vec3(.2,.3,.07),t)*sea.y+mix(vec3(.065,.125,.032),vec3(.1,.17,.045),t)*sea.z
         +mix(vec3(.50,.17,.028),vec3(.70,.40,.05),t)*sea.w;
  vec3 al=g*max(0.,1.-con-lar)+cc*con+lc*lar;
  float sn=smoothstep(snowTh,snowTh+.10,a.b);
  al=mix(al,vec3(.80,.83,.88),sn*mix(1.,.72,min(1.,con+lar)));
  vec3 c=al*(s*sunC*1.05+ao*amb+moonC*(A.b*1.6+ao*.35));
  float D=b.r*b.r;
  float f=1.-exp(-D*(.34+2.4*rain+.6*cover));
  vec3 fc=mix(hz,zen,.25)*.8+glowC*exp(-length(d.x-sunD.x)*2.5)*.35;
  c=mix(c,fc,f*.78);
  return c;
}

vec3 outside(vec2 s){
  vec2 u=(s-ext.xy)/ext.zw;
  vec3 d=normalize(vec3((s.x-.5)*tanv.x,1.,(s.y-hor)*tanv.y));
  vec4 b=tx(m2,u); float wat=smoothstep(.4,.6,b.b);
  float dist=b.r*b.r; vec3 c;
  if(wat>.01){
    float z=max(-d.z,.004); vec2 P=d.xy*13./z;             // точка на воде, метры
    float far=clamp(1.-P.y/900.,0.,1.);
    float w1=fb3(P*vec2(.10,.22)+vec2(T*.13,T*.28))-.44, w2=ns(P*vec2(.55,1.3)+vec2(-T*.35,T*.8))-.5;
    float calm=.45+.9*smoothstep(.35,.7,ns(P*vec2(.006,.018)+T*.01));
    vec2 n=vec2(w2*.35+w1*.4,w1+w2*.5)*calm*(1.+rain*.8);
    vec2 of=n*vec2(.006,.036)*mix(.22,1.,far);
    vec2 u2=u+of; vec4 b2=tx(m2,u2); if(b2.b<.5){ u2=u; b2=b; }
    vec3 r=normalize(vec3(d.x+n.x*.07,d.y,z+n.y*.10)); r.z=abs(r.z);
    float sA; vec3 L=land(u2,b2,sA,d,1.);
    vec3 R=mix(L,sky(r,1.),sA);
    float F=.05+.95*pow(1.-z,7.);
    vec3 deep=mix(vec3(.012,.035,.04),vec3(.015,.05,.052),sea.z)*(amb+sunC*.35);
    c=mix(deep,R*vec3(.92,.96,.97),clamp(F*1.05,0.,.94));
    // дорожка света
    float gl=pow(max(0.,1.-abs(d.x-sunD.x+n.x*.12)*4.),6.)*smoothstep(.62,.9,.5+n.y*1.4);
    c+=(sunC*.9+glowC*.5)*gl*smoothstep(.35,.0,abs(sunD.z))*step(-.02,sunD.z)*(1.-cover*.8);
    float gm=pow(max(0.,1.-abs(d.x-moonD.x+n.x*.10)*7.),4.)*smoothstep(.58,.9,.5+n.y*1.4);
    c+=moonC*gm*1.6*(1.-cover*.7);
  } else {
    float sA; vec3 L=land(u,b,sA,d,0.); c=L; if(sA>.004) c=mix(L,sky(d,0.),sA);
  }
  // огоньки на том берегу
  if(lights>.01 && dist>.06){
    for(int i=0;i<11;i++){ float k=float(i); vec2 r=h2(vec2(k,4.7));
      float x=mix(-.42,.30,fract(k*.137+r.x*.12)), y=.0035+.010*r.y;
      vec2 q=vec2(d.x-x,d.z); float on=.55+.45*step(.3,r.x);
      float g=exp(-length(q-vec2(0,y))*1100.)*2.6+exp(-length(q-vec2(0,y))*210.)*.10;
      if(wat>.5){ float rp=ns(vec2(x*90.,d.z*420.+T*1.3)); g=exp(-abs(q.x+(rp-.5)*.004)*700.)*exp(-abs(d.z+y)*30.)*rp*.42; }
      c+=vec3(1.,.55,.20)*g*on*lights; }
  }
  // туман над водой
  float my=(s.y-hor)*tanv.y;
  float mm=exp(-pow(abs(my-.004)/.026,1.6))*(.35+.9*fb3(vec2(d.x*9.+T*.012,my*46.)));
  c=mix(c,(mix(hz,amb,.35)+glowC*.3)*.85,clamp(mm*mist,0.,.85)*smoothstep(.02,.12,dist));
  return c;
}

float flakes(vec2 p,float sc,float sp,float sz,float k){
  p*=sc; p.y+=T*sp; p.x+=sin(T*.35+k*3.+p.y*.35)*.35+T*.12*sp*.4;
  vec2 i=floor(p),f=fract(p); vec2 r=h2(i+k*17.); vec2 c=.25+.5*r;
  return smoothstep(sz,sz*.25,length(f-c))*step(.35,h1(i+k*5.3));
}
vec3 fall(vec2 s, vec3 c){
  vec2 p=vec2(s.x*asp,s.y)*vec2(1.); vec3 lt=amb*.75+sunC*.25+moonC*.8+vec3(.018,.011,.005)*(lamp+fire);
  float day=1.-night;
  if(rain*sea.x>.01){ float a=0.; for(int i=0;i<6;i++){ float k=float(i); a+=flakes(p,7.+k*6.,.55+k*.22,.085+.012*k,k)*(1.-k*.11); }
    c=mix(c,lt*.95,clamp(a,0.,1.)*rain*sea.x*.9); }
  float wet=rain*(sea.y+sea.z+sea.w); if(wet>.01){ float a=0.; for(int i=0;i<3;i++){ float k=float(i);
      vec2 q=vec2(p.x*(46.+k*30.)+p.y*3.,p.y*(2.2+k*1.1)+T*(5.5+k*1.6)); vec2 id=floor(q),f=fract(q);
      a+=smoothstep(.10,.0,abs(f.x-.5))*smoothstep(0.,.5,f.y)*smoothstep(1.,.6,f.y)*step(.72,h1(id+k*7.)); }
    c+=lt*a*.13*wet; }
  // листья осенью, лепестки весной
  float lv=(sea.w+sea.y*.7)*(1.-rain); if(lv>.02){ for(int i=0;i<3;i++){ float k=float(i),S=3.2+k*2.6; vec2 q=p*S; q.y+=T*(.20+.05*k); q.x+=sin(T*.5+q.y*1.3+k)*.45-T*.10;
      vec2 id=floor(q),r=h2(id+k*31.); if(h1(id+k*3.7)>.80){ vec2 f=fract(q)-.3-.4*r; float a=T*(.8+r.x*1.6)+r.y*6.28; f=mat2(cos(a),-sin(a),sin(a),cos(a))*f; f.y/=.25+.75*abs(cos(T*(1.1+r.y)+r.x*9.));
        float m=smoothstep(.040,.030,length(f*vec2(1.,1.9))); vec3 lc=mix(mix(vec3(.62,.20,.03),vec3(.8,.48,.07),r.x),vec3(.95,.74,.76),step(sea.w,sea.y)); c=mix(c,lc*(amb*.8+sunC*.5+moonC+.01),m*lv); } } }
  // светлячки летней ночью
  float ff=sea.z*night*(1.-rain); if(ff>.02){ for(int i=0;i<9;i++){ float k=float(i); vec2 r=h2(vec2(k,1.3)); vec2 q=ext.xy+ext.zw*vec2(fract(r.x+.03*sin(T*.11+k*2.)),.03+.22*r.y+.02*sin(T*.23+k));
      float g=pow(max(0.,sin(T*(.5+.3*r.y)+k*2.4)),3.); c+=vec3(.75,1.,.25)*g*ff*exp(-length((s-q)*vec2(asp,1.))*420.)*1.3; } }
  return c;
}

// огонь: несколько языков, каждый на своём шуме
vec3 flames(vec2 q){
  vec3 c=vec3(0.); float all=0.;
  for(int i=0;i<7;i++){ float k=float(i); vec2 r=h2(vec2(k,2.9));
    float x0=(k-3.)*.185+.05*sin(T*.31+k*1.9), hgt=mix(.60,1.02,r.y)*(1.-.12*abs(k-3.))*(.80+.30*ns(vec2(T*1.1,k*9.)))*mix(fl.x,fl.y,k/6.);
    float sp=1.25+.55*r.x; vec2 p=vec2(q.x-x0,q.y/hgt);
    float n=fbm(vec2(p.x*4.2+k*7.,q.y*2.3-T*sp)); float n2=ns(vec2(p.x*9.+k,q.y*6.-T*sp*2.1));
    p.x+=(n-.47)*.62*p.y+(n2-.5)*.09*p.y+.05*sin(T*1.7+k*2.+p.y*4.)*p.y;
    float wd=.185*pow(max(0.,1.-p.y),.62)*smoothstep(-.34,.05,p.y)+.004;
    float a=1.-abs(p.x)/wd; a=clamp(a,0.,1.)*step(p.y,1.); a=pow(a,.75)*(1.-smoothstep(.45,1.,p.y+(n-.5)*.8)*.95);
    float core=smoothstep(.0,.95,a); all+=core;
    c+=mix(vec3(1.,.13,.008),mix(vec3(1.,.33,.045),vec3(1.,.60,.19),core),smoothstep(.1,.75,a))*core*(.75+.35*n2);
  }
  c*=smoothstep(-.06,.10,q.y);
  // голубоватый корень пламени
  c+=vec3(.05,.10,.30)*exp(-pow(q.y/.05,2.))*smoothstep(.7,.3,abs(q.x))*.10;
  return c;
}

vec3 tone(vec3 x){ x*=.82; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }

void main(){
  vec2 s=crop.xy+v*crop.zw; vec2 t=vec2(s.x,s.y);
  float a=tx(mask,t).r;                                  // 1 — предмет, 0 — стекло
  vec3 c=vec3(0.);
  vec3 L=lin(tx(iFireL,t).rgb)*sclA.y*fl.x+lin(tx(iFireR,t).rgb)*sclA.z*fl.y;
  vec3 fc=vec3(1.,.47,.18);
  // в самой топке свет сильнее всего — прижимаем, чтобы не выгорало
  vec2 fq=(s-fireR.xy)/(fireR.zw-fireR.xy); float inb=step(-.03,fq.x)*step(fq.x,1.03)*step(-.02,fq.y)*step(fq.y,1.02);
  c+=L/(1.+inb*L*1.3)*fc*fire*mix(3.3,.55,inb);
  c+=lin(tx(iLamp,t).rgb)*sclB.x*vec3(1.,.66,.36)*lamp*1.75;
  c+=lin(tx(iSky,t).rgb)*sclA.x*roomC;
  if(sunLw>.003) c+=lin(tx(iSunL,t).rgb)*sclA.w*sunC*sunLw;
  if(sunRw>.003) c+=lin(tx(iSunR,t).rgb)*sclB.y*sunC*sunRw;
  if(a<.996){ vec2 e=s+par; vec3 x=outside(e); x=fall(e,x); c+=x*expo*(1.-a); }
  // пламя
  vec2 q=vec2((fq.x-.5)*2.,(fq.y-.12)*1.18);
  if(fire>.01&&abs(q.x)<1.&&q.y>-.12&&q.y<1.1){
    vec3 f=flames(q)*(.55+.45*fire)*smoothstep(0.,.25,fire); f*=smoothstep(1.,.93,fq.y)*smoothstep(1.,.9,abs(q.x));
    c=c*(1.-.35*clamp(f.r,0.,1.))+f*1.45;
    for(int i=0;i<9;i++){ float k=float(i); vec2 r=h2(vec2(k,8.3)); float ph=fract(T*(.16+.16*r.x)+r.y); float cy=floor(T*(.16+.16*r.x)+r.y); vec2 r2=h2(vec2(cy,k));
      vec2 sp=vec2((r2.x-.5)*.8+.13*sin(ph*9.+k)*ph,ph*1.05); float g=exp(-length((q-sp)*vec2(1.,.72))*105.)*(1.-ph)*step(.42,r2.y); c+=vec3(1.,.42,.10)*g*5.*fire; }
  }
  // сияние вокруг очага
  vec2 gq=(s-vec2((fireR.x+fireR.z)*.5,mix(fireR.y,fireR.w,.35)))*vec2(asp,1.)/((fireR.z-fireR.x)*asp);
  c+=vec3(1.,.36,.09)*fire*(fl.x+fl.y)*.5*(exp(-dot(gq,gq)*4.5)*.055+exp(-length(gq)*2.)*.014);
  // пар над кружкой
  vec2 mq=(s-mug)*vec2(asp,1.)/((fireR.z-fireR.x)*asp); 
  if(mq.y>-.02&&mq.y<.42&&abs(mq.x)<.14){ float y=mq.y/.40; float wv=(fb3(vec2(mq.y*7.-T*.35,T*.12))-.45)*.16*y; float st=exp(-pow((mq.x-wv)/(.012+.03*y),2.))*smoothstep(0.,.12,y)*smoothstep(1.,.25,y)*(.35+fb3(vec2(mq.x*30.,mq.y*16.-T*.7)));
    c+=st*(roomC*.030+vec3(1.,.55,.28)*(.030*lamp+.022*fire)); }
  vec2 vg=v-.5; c*=1.-dot(vg,vg)*.42;
  c=tone(c*dim); c=pow(c,vec3(1./2.2));
  c+=(h1(gl_FragCoord.xy+fract(T)*61.)-.5)*.012;               // зерно убирает ступеньки в тенях
  o=vec4(c,1.);
}`;
