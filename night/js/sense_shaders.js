// Шейдеры чутья. Цвет уже в пространстве экрана, смешивание premultiplied: alpha 0 = чистое сияние.
export const COMMON = `precision highp float; precision highp int;
uniform float t,K,warpK,inten; uniform vec2 res,nf; uniform sampler2D dp;
float h1(float n){ return fract(sin(n*127.1)*43758.5453); } float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float no(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return no(p)*.5+no(p*2.03+7.1)*.27+no(p*4.1+3.7)*.15+no(p*8.3)*.08; }
vec4 warp(vec4 p){ vec2 c=p.xy/max(p.w,1e-3)*.5,q=c; for(int i=0;i<3;i++) q=c/(1.-warpK*min(dot(q,q),.8)); if(p.w>.05) p.xy=q*2.*p.w; return p; } // та же линза, что в post
float lin(float d){ float z=d*2.-1.; return 2.*nf.x*nf.y/(nf.y+nf.x-z*(nf.y-nf.x)); }`;
const FR = COMMON + `
vec4 ink(vec3 c,float a){ float m=max(c.r,max(c.g,c.b)); c/=1.+m*.45; m/=1.+m*.45; return vec4(c*inten,max(a,min(m*.7,.85))); } // густая краска: слои не выгорают в белое
vec2 suv(){ vec2 u=gl_FragCoord.xy/res,c=u-.5; return u-c*dot(c,c)*warpK; }
float vis(float z){ return smoothstep(-.6,.25,lin(texture2D(dp,suv()).r)-z); } // 1 — на виду, 0 — за стеной
float dsn(float z){ return smoothstep(.7,2.2,z)*(1.-smoothstep(45.,78.,z)); }`;

// ── лента запаха ── точки следа в текстуре: tp = xyz + сила, tq = ширина, возраст, длина пути, жар
export const ribbonV = COMMON + `
uniform sampler2D tp,tq; attribute vec4 iA; attribute vec4 iB; attribute vec3 iC; // iA: строка, нить, тип, число точек; iB: rgb2? сила, зерно
varying vec2 vS; varying vec4 vI; varying vec3 vC; varying float vZ,vT,vW,vSt; 
vec4 F(sampler2D s,int i){ return texelFetch(s,ivec2(clamp(i,0,int(iA.w)-1),int(iA.x)),0); }
vec3 cr(vec3 a,vec3 b,vec3 c,vec3 d,float f){ return .5*((2.*b)+(c-a)*f+(2.*a-5.*b+4.*c-d)*f*f+(3.*b-a-3.*c+d)*f*f*f); }
void main(){ float f=position.x*(iA.w-1.); int i=int(min(floor(f),iA.w-2.)); f-=float(i); vec4 p0=F(tp,i-1),p1=F(tp,i),p2=F(tp,i+1),p3=F(tp,i+2); vec4 q=mix(F(tq,i),F(tq,i+1),f);
 vec3 P=cr(p0.xyz,p1.xyz,p2.xyz,p3.xyz,f),D=cr(p0.xyz,p1.xyz,p2.xyz,p3.xyz,min(f+.05,1.05))-cr(p0.xyz,p1.xyz,p2.xyz,p3.xyz,f-.05); float str=mix(p1.w,p2.w,f); 
 float ty=iA.z,w=q.x,age=q.y,s=q.z,seed=iB.y; vec3 V=normalize(cameraPosition-P); D=length(D)<1e-4?vec3(0,1,0):normalize(D); 
 vec3 S=cross(D,V); float edge=smoothstep(.06,.5,length(S)); S=length(S)<.05?normalize(cross(D,vec3(.3,1,.2))):normalize(S); vec3 U=normalize(cross(S,D));
 if(ty>1.5&&ty<2.5) S=normalize(mix(S,normalize(cross(D,vec3(0,1,0))+vec3(1e-3)),.75)); // пёс: лежит на земле
 float grow=1.-exp(-age*.35); P+=(vec3(sin(s*.9+t*.7+seed),sin(s*.7-t*.5+seed*2.)*.6,cos(s*.8+t*.6+seed*3.)))*w*.55*grow*(ty>1.5&&ty<2.5?.3:1.); 
 float st=iA.y; float half_=w; if(st>.5){ float a=s*(ty<.5?2.1:1.15)-t*(ty<.5?2.6:1.1)+st*3.1416+seed; P+=(S*cos(a)+U*sin(a))*w*(.5+.12*sin(s*3.+t)); half_=.045+.05*w; if(ty>5.5||(ty>1.5&&ty<2.5)||(ty>3.5&&ty<4.5)) half_=0.; } else half_*=1.35;
 half_*=smoothstep(0.,.06,position.x)*(.35+.65*smoothstep(1.,.93,position.x)); P+=S*position.y*half_;
 vec4 mv=viewMatrix*vec4(P,1.); vZ=-mv.z; vS=vec2(s+seed*7.,position.y); vI=vec4(ty,st,str*iB.x*smoothstep(0.,.1,position.x)*(.25+.75*edge),seed); vC=iC; vT=age; vW=max(half_,.02); vSt=q.w; gl_Position=warp(projectionMatrix*mv); }`;
export const ribbonF = FR + `
varying vec2 vS; varying vec4 vI; varying vec3 vC; varying float vZ,vT,vW,vSt; uniform vec3 c2[9];
void main(){ float ty=vI.x,s=vS.x,v=vS.y,a=vI.z,al=0.; if(a<.004||vZ<.4) discard; int k=int(ty+.5); vec3 A=vC,B=c2[k],c=vec3(0.); float x=s-t*.55, y=v*vW; // x,y в метрах двора: узор не тянется
 float core=exp(-v*v*3.2), hz=core*(1.-v*v);
 if(vI.y>.5){ float g=exp(-v*v*5.)*(1.-v*v); float d=.35+.65*no(vec2(x*1.6,vI.w)); float run=pow(.5+.5*sin(s*1.3-t*4.),8.); c=mix(A,B,.35+run*.6)*g*(d*.55+run*.9); }
 else if(k==0){ // чужой кот: едкие шипы, рвутся наружу
  float n=fbm(vec2(x*1.1,v*1.4+vI.w)),r=1.-abs(2.*no(vec2(x*2.6+n*1.4,floor(v*.5+1.)*9.+vI.w))-1.); float ed=.22+.78*pow(r,3.); float m=smoothstep(ed,ed-.28,abs(v)); float hot=pow(1.-abs(2.*fbm(vec2(x*2.2-t*.4,v*2.6))-1.),5.); c=A*m*(.16+n*.5)+B*hot*m*.85; }
 else if(k==1){ // друг: мягкий клубок, внутри нитка пряжи
  float L=max(vW*2.4,.8),ce=(x)/L,id=floor(ce); vec2 q=vec2(fract(ce)-.5,v*.5)*2.; q.x*=.9; q.y+=.22*sin(id*2.4+t*.7); float r=length(q),an=atan(q.y,q.x); float ball=smoothstep(1.,.1,r); float yarn=pow(.5+.5*sin(r*15.-an*(2.+mod(id,2.))+t*1.3+id),5.); c=A*(hz*.2+ball*.32)+B*yarn*ball*.42; }
 else if(k==2){ // пёс: тяжёлый бурый туман по земле
  float n=fbm(vec2(x*.55,y*.9+vI.w)+fbm(vec2(x*.4-t*.1,y*.7))*1.3); float m=smoothstep(.3,.75,n)*hz; c=mix(A,B,pow(n,2.)*1.6)*m*1.5; al=m*.55; }
 else if(k==3){ // сдоба и тепло: завитки
  float L=max(vW*1.5,.6); vec2 g=vec2(x*.7/L,0.); float id=floor(g.x); vec2 q=vec2(fract(g.x)-.5,v*.62+.16*sin(id*1.9+t*.6))*2.; float dir=mod(id,2.)*2.-1.,r=length(q),an=atan(q.y*dir,q.x); float sp=fract(r*2.1-an/6.2832-t*.16*dir); float ln=smoothstep(.17,.0,abs(sp-.5))*smoothstep(1.02,.55,r)*smoothstep(.02,.2,r); c=B*ln*.85+A*(hz*.26+smoothstep(1.,.0,r)*.2); }
 else if(k==4){ // хлорка: ровные холодные полосы
  float b=pow(.5+.5*cos(v*15.7),6.); float d=smoothstep(.3,.55,no(vec2(x*.9+floor(v*2.5+9.)*3.7,floor(v*2.5+9.)))); c=(A*b*(.25+.6*d)+B*b*d*pow(.5+.5*sin(x*5.+floor(v*2.5)*2.),12.)*.6)*(1.-v*v)*1.9+A*hz*.16; al=b*hz*.25; }
 else if(k==5){ // гарь: чёрные клубы, внутри жар
  vec2 p=vec2(x*.8,y*1.1+vI.w); float w1=fbm(p+t*.12),n=fbm(p*1.5+w1*2.2-vec2(t*.3,0.)); float m=smoothstep(.22,.6,n)*hz; float hot=pow(1.-abs(2.*fbm(p*2.1+w1*3.+t*.2)-1.),7.); c=mix(A,B,hot)*hot*m*2.1+A*m*.1; al=m*.9*(1.-hot*.7); }
 else if(k==6){ // мышь: суетливые точки
  for(int j=0;j<3;j++){ float J=float(j); vec2 g=vec2(x*(4.+J*1.7)-t*(1.6+J*1.1),(v+1.)*(2.5+J)); vec2 id=floor(g); vec2 o=vec2(h2(id+J),h2(id+9.+J))-.5; o+=.25*vec2(sin(t*(9.+o.x*8.)+id.x),cos(t*(11.+o.y*9.)+id.y)); vec2 q=(fract(g)-.5-o*.6)*vec2(1.,vW*(4.+J*1.7)/(2.5+J)*1.); float d=length(q); c+=mix(A,B,h2(id))*(smoothstep(.17,.03,d)*1.1+smoothstep(.45,.0,d)*.14)*step(.45,h2(id+3.3)); } c*=(1.-v*v); c+=A*hz*.05; }
 else if(k==7){ // рыба: чешуя, по ней бежит серебро
  vec2 g=vec2(x*3.4,y*4.2); g.y+=.35*sin(x*2.2+t*1.4); float row=floor(g.y); g.x+=mod(row,2.)*.5; float m=0.,e=0.,idv=0.; for(int j=0;j<2;j++){ float R=row+float(j); vec2 q=vec2(fract(x*3.4+mod(R,2.)*.5)-.5,g.y-R); float d=length(q*vec2(1.25,.8)); if(d<.72&&m<.5){ m=1.; e=smoothstep(.52,.7,d); idv=h2(vec2(floor(x*3.4+mod(R,2.)*.5),R)); } } float sh=pow(.5+.5*sin(x*1.7-t*2.6+g.y*.6+idv*1.4),5.); c=(A*(.1+e*.6)+B*sh*(.25+e*.9))*hz*(.5+.5*m); }
 else { // мусорка: болотные пузыри
  c=A*hz*fbm(vec2(x*.9,y*1.4))*.55; for(int j=0;j<3;j++){ float J=float(j),sc=2.2+J*1.5; vec2 g=vec2(x*sc*.8+J*3.1,y*sc); vec2 id=floor(g); float r0=h2(id+J*7.),lf=fract(t*(.25+r0*.3)+r0*9.); vec2 q=fract(g)-.5-(vec2(h2(id+1.),h2(id+2.))-.5)*.45; float R=.08+.25*lf*r0+.05; float d=length(q); float ring=smoothstep(.05,.0,abs(d-R))*(1.-smoothstep(.86,1.,lf)); float hl=smoothstep(.07,.0,length(q-vec2(-.35,.35)*R*1.2)); c+=(B*ring*.7+B*hl*.9*(1.-lf)+A*smoothstep(R,R*.2,d)*.16)*step(.35,r0); } c*=1.-v*v; }
 float o=vis(vZ); float k2=a*K*dsn(vZ)*mix(.42,1.,o); c*=k2*(1.+vSt*.5)*smoothstep(.8,4.5,vZ); gl_FragColor=ink(c*.82,clamp(al*k2,0.,.92)); }`;

// ── сгустки ── бегут по следу от старого к новому: показывают, куда ушли
export const puffV = COMMON + `
uniform sampler2D tp,tq; attribute vec4 iA; attribute vec4 iB; attribute vec3 iC; varying vec2 vU; varying vec4 vI; varying vec3 vC; varying float vZ,vR;
vec4 F(sampler2D s,int i){ return texelFetch(s,ivec2(clamp(i,0,int(iA.w)-1),int(iA.x)),0); }
void main(){ float ty=iA.z,sd=iA.y*13.7+iB.y,sp=ty>5.5&&ty<6.5?.16:ty>1.5&&ty<2.5?.045:.08; float ph=fract(h1(sd)+t*sp*(.7+.6*h1(sd+2.))); float f=ph*(iA.w-1.); int i=int(min(floor(f),iA.w-2.)); f-=float(i); vec4 a=F(tp,i),b=F(tp,i+1),q=mix(F(tq,i),F(tq,i+1),f); vec3 P=mix(a.xyz,b.xyz,f);
 float j=ty>5.5&&ty<6.5?7.:1.3; vec3 o=vec3(sin(t*j+sd),sin(t*j*1.3+sd*2.),cos(t*j*.9+sd*3.)); P+=o*q.x*.62*vec3(1.,.6,1.); if(ty>7.5) P.y+=.25*sin(ph*30.);
 float z=(ty>5.5&&ty<6.5?.07:ty>4.5&&ty<5.5?.13:ty>1.5&&ty<2.5?.2:.12)*(.6+.9*h1(sd+5.)); vec4 mv=viewMatrix*vec4(P,1.); vZ=-mv.z; z*=1.+vZ*.022; mv.xy+=position.xy*z; vU=position.xy; vR=h1(sd+8.)*6.28+t*(h1(sd)-.5)*3.; float str=mix(a.w,b.w,f); vI=vec4(ty,h1(sd+4.),str*iB.x*sin(ph*3.1416),sd); vC=iC; gl_Position=warp(projectionMatrix*mv); }`;
export const puffF = FR + `
varying vec2 vU; varying vec4 vI; varying vec3 vC; varying float vZ,vR; uniform vec3 c2[9];
void main(){ int k=int(vI.x+.5); vec2 p=vU; float r=length(p); if(r>1.) discard; float g=exp(-r*r*7.)*(1.-r); vec2 q=mat2(cos(vR),-sin(vR),sin(vR),cos(vR))*p; float an=atan(q.y,q.x),m=0.; vec3 B=c2[k];
 if(k==0) m=smoothstep(.12,.0,r*pow(abs(sin(an*2.)),.7)-.04)*(1.-r); else if(k==1) m=smoothstep(.55,.1,r)*.4+smoothstep(.12,.0,abs(fract(r*3.-an/6.283)-.5)-.1)*smoothstep(.6,.4,r)*.5; else if(k==2) m=g*.5; else if(k==3) m=smoothstep(.16,.02,abs(fract(r*2.4-an/6.283)-.5))*smoothstep(.95,.6,r)*.9;
 else if(k==4) m=smoothstep(.1,.0,abs(q.y))*smoothstep(.9,.5,abs(q.x)); else if(k==5) m=exp(-r*r*30.)*1.6*(.5+.5*sin(t*17.+vI.w)); else if(k==6) m=exp(-r*r*22.)*1.8; else if(k==7){ float d=length(q-vec2(.18,0.)); m=smoothstep(.62,.5,r)*smoothstep(.36,.5,d)*(.4+.9*pow(.5+.5*sin(t*3.+vI.w*5.),4.)); } else m=smoothstep(.1,.0,abs(r-.55))*.8+smoothstep(.16,.0,length(p-vec2(-.24,.26)))*.9;
 vec3 c=(mix(vC,B,.35+.5*vI.y)*m+vC*g*.55)*vI.z*K*dsn(vZ)*mix(.5,1.,vis(vZ))*1.25; gl_FragColor=ink(c*.85,0.); }`;

// ── живые сквозь стены ── трёхмерный силуэт полями расстояний, внутри бьётся сердце
export const lifeV = COMMON + `
attribute vec4 iP; attribute vec4 iQ; attribute vec4 iR; attribute vec3 iC; // iP: pos,yaw  iQ: вид, размер, удар сердца, замах  iR: фаза шага, ход, сила, зерно
varying vec3 vO,vD,vC; varying vec4 vQ,vR; varying float vZ; varying vec2 vU;
void main(){ float s=iQ.y,H=iQ.x>1.5?1.75:.48,R=(iQ.x>1.5?2.3:1.15)*s; vec3 C=iP.xyz+vec3(0,H*s,0); vec4 mv=viewMatrix*vec4(C,1.); vZ=-mv.z; vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
 vec3 W=C+(rt*position.x+up*position.y)*R*1.25; float c=cos(iP.w),sn=sin(iP.w); vec3 o=cameraPosition-iP.xyz,d=W-cameraPosition; vO=vec3(o.x*c-o.z*sn,o.y,o.x*sn+o.z*c)/s; vD=vec3(d.x*c-d.z*sn,d.y,d.x*sn+d.z*c)/s; vC=iC; vQ=iQ; vR=iR; vU=position.xy; gl_Position=warp(projectionMatrix*viewMatrix*vec4(W,1.)); if(vZ<1.) gl_Position=vec4(9.); }`;
export const lifeF = (steps) => FR + `
varying vec3 vO,vD,vC; varying vec4 vQ,vR; varying float vZ; varying vec2 vU;
float cp(vec3 p,vec3 a,vec3 b,float r){ vec3 q=p-a,e=b-a; return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.))-r; } float sm(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float sdf(vec3 p){ float w=sin(vR.x)*vR.y,w2=cos(vR.x)*vR.y;
 if(vQ.x>1.5){ vec3 m=vec3(abs(p.x),p.yz); float sg=sign(p.x); float d=cp(p,vec3(0,1.75,0),vec3(0,2.55,.05),.36); d=sm(d,length(p-vec3(0,3.13,.06))-.27,.14); d=sm(d,cp(m,vec3(.2,1.6,0),vec3(.22,.12,sg*w*.55),.17),.16); return sm(d,cp(m,vec3(.42,2.5,0),vec3(.56,1.5,-sg*w*.4+.1),.12),.12); }
 float ly=step(.2,fract(vQ.x)); p.y=mix(p.y,p.y*1.75+.02,ly); float dg=step(.5,vQ.x); vec3 m=vec3(abs(p.x),p.yz); float d=cp(p,vec3(0,.42,-.27),vec3(0,.44,.2),.145); d=sm(d,length(p-vec3(0,.64+.02*w2,.44))-.125,.13); d=sm(d,cp(p,vec3(0,.61,.5),vec3(0,.59,.56+dg*.1),.055),.06); d=sm(d,cp(m,vec3(.07,.72,.42),vec3(.1,.82-dg*.05,.41),.028),.05);
 float sg=sign(p.x)*w*.17; d=sm(d,cp(m,vec3(.08,.36,.2),vec3(.08,.05,.22+sg),.042),.07); d=sm(d,cp(m,vec3(.08,.36,-.26),vec3(.08,.05,-.27-sg),.045),.08); vec3 tb=vec3(.05*w2,.66,-.62); return sm(sm(d,cp(p,vec3(0,.47,-.36),tb,.036),.06),cp(p,tb,vec3(.09*sin(t*2.+vR.w),.9,-.6),.032),.04)*mix(1.,.62,ly); }
void main(){ vec3 d=normalize(vD),p=vO; float big=vQ.x>1.5?2.6:1.3; float L=length(vD); p+=d*max(0.,L-big*1.5); float mn=9.,tt=0.; vec3 at=p; bool in_=false; for(int i=0;i<${steps};i++){ float e=sdf(p); if(e<mn){ mn=e; at=p; } if(e<.012){ in_=true; break; } p+=d*e; tt+=e; if(tt>big*3.) break; }
 float beat=vQ.z,wu=vQ.w; vec3 hc=vQ.x>1.5?vec3(.08,2.35,.1):vec3(0,.43,.14); vec3 oc=hc-vO; float hd=length(oc-d*dot(oc,d)); float sc=vQ.x>1.5?2.:1.; vec3 c=vec3(0.); float al=0.;
 if(in_){ vec2 e=vec2(.02,0.); float b=sdf(at); vec3 n=normalize(vec3(sdf(at+e.xyy)-b,sdf(at+e.yxy)-b,sdf(at+e.yyx)-b)+1e-5); float rim=pow(1.-abs(dot(n,d)),1.8); float scan=.88+.12*sin(at.y*70./sc-t*5.); c=vC*(.22+rim*1.9)*scan+vec3(1.)*pow(rim,4.)*.7; al=.32; }
 else { float g=exp(-mn*(9.-wu*3.)/sc); c=vC*g*(.6+.7*beat+1.1*wu); float rg=fract(vR.w+t*(.95+wu*2.)); c+=vC*smoothstep(.05,.0,abs(mn-rg*.5*sc))*(1.-rg)*(.35+wu*1.2); }
 c+=mix(vC,vec3(1.,.85,.75),.55)*(exp(-hd*hd*260./(sc*sc))*(.5+1.3*beat)+exp(-hd*hd*38./(sc*sc))*(.1+.5*beat)); c+=wu*vec3(1.,.25,.1)*exp(-max(mn,0.)*5.)*(.4+.6*sin(t*30.))*.5;
 float ed=smoothstep(1.,.75,max(abs(vU.x),abs(vU.y))); float o=vis(vZ-.5); float k=vR.z*K*ed*mix(1.,.62,o)*smoothstep(1.2,3.,vZ); gl_FragColor=ink(c*k*1.1,al*k*(1.-o*.6)); }`;

// ── сонар ── звук обтекает настоящую геометрию: кадр глубины → точка мира → фронт волны
export const sonarV = 'varying vec2 vU; void main(){ vU=position.xy; gl_Position=vec4(position.xy,0.,1.); }';
export const sonarF = FR + `
uniform mat4 ivp; uniform vec4 wA[8]; uniform vec4 wB[8]; uniform int nW;
void main(){ vec2 u=suv(); float d=texture2D(dp,u).r; vec3 c=vec3(0.); if(d<.99999){ vec4 q=ivp*vec4(u*2.-1.,d*2.-1.,1.); vec3 p=q.xyz/q.w; float wob=no(p.xz*.7+t*.5)*.5+no(p.zy*1.3)*.3; for(int i=0;i<8;i++){ if(i>=nW) break; float D=length(p-wA[i].xyz)+wob*.55,r=wA[i].w-D; if(r<-.7||r>7.) continue; float fr=smoothstep(-.35,0.,r)*exp(-max(r,0.)*2.6); float rip=r>0.?pow(.5+.5*cos(r*5.2),4.)*exp(-r*.62):0.; c+=wB[i].rgb*(fr*.75+rip*.3)*wB[i].w; } } if(c.r+c.g+c.b<.003) discard; gl_FragColor=ink(c*K,0.); }`;
export const waveV = COMMON + `
attribute vec4 iP; attribute vec4 iC; varying vec2 vU; varying vec4 vC; varying float vZ,vR; void main(){ vec4 mv=viewMatrix*vec4(iP.xyz,1.); vZ=-mv.z; mv.xy+=position.xy*iP.w*1.15; vU=position.xy*1.15; vC=iC; vR=iP.w; gl_Position=warp(projectionMatrix*mv); if(vZ<.3) gl_Position=vec4(9.); }`;
export const waveF = FR + `
varying vec2 vU; varying vec4 vC; varying float vZ,vR; void main(){ float a=atan(vU.y,vU.x),r=length(vU); if(r>1.13) discard; r+=(no(vec2(a*3.,t*2.+vR))-.5)*.05+(no(vec2(a*9.+4.,t*3.))-.5)*.02; float w=.025+.05/max(vR,.6); float c=exp(-pow((r-1.)/w,2.))+.45*exp(-pow((r-.86)/w,2.))+.22*exp(-pow((r-.73)/w,2.)); c*=.6+.4*sin(a*24.+t*6.); float dot_=exp(-r*r*vR*vR*9.)*.8; gl_FragColor=vec4(vC.rgb*(c*.4+dot_)*vC.a*K*(1.-smoothstep(60.,90.,vZ)),0.); }`;

// ── искры: места для лап, тайники ──
export const sparkV = COMMON + `
attribute vec4 iP; attribute vec4 iC; varying vec2 vU; varying vec4 vC; varying float vZ; void main(){ vec3 P=iP.xyz; P.y+=.12+.08*sin(t*1.6+iP.w); vec4 mv=viewMatrix*vec4(P,1.); vZ=-mv.z; mv.xy+=position.xy*(.16+vZ*.011)*iC.a; vU=position.xy; vC=vec4(iC.rgb,.35+.65*pow(.5+.5*sin(t*2.2+iP.w*5.),3.)); gl_Position=warp(projectionMatrix*mv); }`;
export const sparkF = FR + `
varying vec2 vU; varying vec4 vC; varying float vZ; void main(){ vec2 p=abs(vU); float s=max(0.,1.-length(vU)); float c=exp(-dot(vU,vU)*40.)+.5*smoothstep(.06,.0,p.x*p.y*6.)*s*s*.8; gl_FragColor=vec4(vC.rgb*c*vC.a*K*mix(.45,1.,vis(vZ))*(1.-smoothstep(20.,32.,vZ)),0.); }`;

// ── цель ── рыжая нить до неба
export const goalV = COMMON + `
uniform vec3 gp; varying vec2 vU; varying float vZ; void main(){ vec3 P=gp; vec3 d=cameraPosition-gp; d.y=0.; float D=length(d); vec3 s=normalize(vec3(d.z,0,-d.x)+1e-4); P+=s*position.x*(.35+D*.012); P.y+=(position.y*.5+.5)*34.; vec4 mv=viewMatrix*vec4(P,1.); vZ=-mv.z; vU=vec2(position.x,position.y*.5+.5); gl_Position=warp(projectionMatrix*mv); }`;
export const goalF = FR + `
varying vec2 vU; varying float vZ; void main(){ float x=vU.x+.12*sin(vU.y*22.-t*1.6)*(1.-vU.y*.5),y=vU.y; float b=exp(-x*x*260.)+.28*exp(-x*x*22.); b*=pow(1.-y,1.6)*smoothstep(0.,.004,y); float r=pow(.5+.5*sin(y*70.-t*5.),10.)*exp(-x*x*70.); gl_FragColor=vec4(vec3(1.,.48,.12)*(b*(.75+.25*sin(t*2.6))+r*.55*(1.-y))*K*mix(.75,1.,vis(vZ)),0.); }`;
