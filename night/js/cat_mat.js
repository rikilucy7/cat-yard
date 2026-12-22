// Материалы кота: шерсть (база + оболочки) поверх MeshStandardMaterial, глаза с усами, призрак. Программы общие, юниформы свои у каждого кота.
import * as THREE from 'three';
let furT = null;
function furTexture() { // R высота волоска, G тон волоска, B мелкий шум, A крупный шум. Всё тайлится.
  if (furT) return furT; const S = 256, N = 56, d = new Uint8Array(S * S * 4); let a = 77; const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  const px = [], py = [], hh = [], tt = []; for (let i = 0; i < N * N; i++) { px.push(.15 + rnd() * .7); py.push(.15 + rnd() * .7); hh.push(.45 + .55 * rnd()); tt.push(rnd()); }
  const lat = (n) => { const g = Array.from({ length: n * n }, rnd); return (u, v) => { u *= n; v *= n; const i = Math.floor(u), j = Math.floor(v), s = (t) => t * t * (3 - 2 * t), f = s(u - i), h = s(v - j), q = (x, y) => g[(x % n) + (y % n) * n]; return (q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - h) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * h; }; };
  const n1 = lat(8), n2 = lat(16), n3 = lat(32), n4 = lat(4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, cx = u * N, cy = v * N, i = Math.floor(cx), j = Math.floor(cy); let b = 9, bi = 0;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const k = ((i + p + N) % N) + ((j + q + N) % N) * N, dx = i + p + px[k] - cx, dy = j + q + py[k] - cy, r = dx * dx + dy * dy; if (r < b) { b = r; bi = k; } }
    const o = (x + y * S) * 4; d[o] = 255 * Math.max(0, hh[bi] * (1 - Math.pow(Math.sqrt(b) / .85, 1.4))); d[o + 1] = 255 * tt[bi]; d[o + 2] = 255 * (.5 * n2(u, v) + .5 * n3(u, v)); d[o + 3] = 255 * (.6 * n4(u, v) + .4 * n1(u, v));
  }
  furT = new THREE.DataTexture(d, S, S); furT.wrapS = furT.wrapT = THREE.RepeatWrapping; furT.magFilter = THREE.LinearFilter; furT.minFilter = THREE.LinearMipmapLinearFilter; furT.generateMipmaps = true; furT.anisotropy = 4; furT.needsUpdate = true; return furT;
}
const PAT = { solid: 0, plain: 0, tabby: 1, stripes: 1, striped: 1, tiger: 1, tux: 2, tuxedo: 2, bicolor: 2, white: 0, calico: 3, tortie: 3, patches: 3, patch: 3, siamese: 4, points: 4, siam: 4, point: 4, spots: 5, spotted: 5 };
export function catUniforms(o) {
  const pat = typeof o.pattern === 'number' ? o.pattern : PAT[o.pattern] ?? 0, c1 = new THREE.Color(o.color ?? 0x8a7a68), c2 = new THREE.Color(o.color2 ?? 0x2b221c), wc = new THREE.Color(o.whiteColor ?? 0xe9e4da), lum = (c) => c.r * .3 + c.g * .6 + c.b * .1;
  // второй цвет светлее основного = это «белое»; полосы тогда темнее основного
  if (pat === 3 && lum(c1) > .35) { wc.copy(c1); c1.copy(c2); c2.setHex(0x1b1614); } else if (lum(c2) > lum(c1) * 1.3 && pat !== 4) { wc.copy(c2).lerp(new THREE.Color(0xffffff), .25); c2.copy(c1).multiplyScalar(lum(c1) < .03 ? .4 : .22); }
  return {
    uFurT: { value: furTexture() }, uC1: { value: c1 }, uC2: { value: c2 }, uPat: { value: pat }, uWhite: { value: o.white ?? (pat === 1 ? .6 : pat === 2 ? 1 : pat === 3 ? .75 : 0) }, uWhiteC: { value: wc },
    uLen: { value: .034 * (o.fluff ?? 1) }, uPuff: { value: 0 }, uMane: { value: o.breed === 'mainecoon' ? 1 : 0 }, uBald: { value: o.breed === 'sphynx' ? 1 : 0 }, uWet: { value: 0 }, uScar: { value: o.scar ? 1 : 0 }, uSeed: { value: (o.seed ?? Math.random()) * 10 }, uLayers: { value: 1 }, uFade: { value: 1 }, uFlash: { value: 0 }, uRim: { value: new THREE.Color(.42, .56, .85) }, uF: { value: [0, 0, 0, 0].map(() => new THREE.Vector3()) }, uGust: { value: new THREE.Vector4() }, uDrops: { value: 0 }, uPurr: { value: 0 }, uTwitch: { value: new THREE.Vector4(0, 0, 0, 0) }, uTime: { value: 0 }, uShell: { value: 0 },
    uEye: { value: new THREE.Color(o.eye ?? 0xffb52e) }, uPupil: { value: .3 }, uLid: { value: 0 }, uGlow: { value: 1 }, uLidC: { value: c1.clone().multiplyScalar(.75) },
  };
}
const COAT = /* glsl */`
uniform sampler2D uFurT; uniform vec3 uC1,uC2,uWhiteC,uRim; uniform float uPat,uWhite,uWet,uScar,uSeed,uLayers,uFade,uFlash,uShell,uBald;
varying vec3 vB; varying vec3 vBN; varying vec3 vT; varying float vH; varying float vPart; varying float vFurL;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float seg(vec3 p, vec3 a, vec3 b){ vec3 d=b-a; return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.)); }
// окрас по точке в позе привязки; w = голая кожа (нос, шрам)
vec4 coat(vec3 p, vec3 n){
  float ax=abs(p.x); vec4 t1=texture2D(uFurT,p.zy*.9+uSeed*.37), t2=texture2D(uFurT,p.zy*2.3+p.x*.8+uSeed), t3=texture2D(uFurT,p.xy*1.1+uSeed*.7);
  float big=t1.a, fine=t2.b, xb=t3.a, tail=smoothstep(-.42,-.47,p.z), headM=smoothstep(.40,.46,p.z)*smoothstep(.56,.62,p.y), leg=(1.-smoothstep(.27,.37,p.y))*(1.-tail);
  float body=(1.-tail)*(1.-headM)*(1.-leg);
  vec3 c=uC1; float dk=0.;
  if(uPat<.5){ c*=mix(1.1,.86,smoothstep(.36,.6,p.y)); }
  else if(uPat<1.5||uPat>4.5){
    c=mix(uC1*1.22,uC1*.88,smoothstep(.36,.58,p.y)); c=mix(c,uC1*vec3(1.38,1.3,1.2),smoothstep(-.1,-.75,n.y)*(1.-tail)*(1.-headM));
    float warp=(big-.5)*.10+(fine-.5)*.018+.018*sin(p.y*17.+p.z*6.), s=sin((p.z+warp)*70.), gaps=smoothstep(.30,.42,t1.b+.12);
    if(uPat>4.5) s=mix(s,sin((p.z+warp)*92.)*sin((p.y-warp)*88.)*1.7,.9);
    float st=smoothstep(.05,.62,s)*smoothstep(.365,.46,p.y+(fine-.5)*.05)*gaps;
    st=max(st,smoothstep(.030,.012,ax+(fine-.5)*.012)*smoothstep(.53,.57,p.y)*.9);
    float lr=smoothstep(.25,.8,sin((p.y+(big-.5)*.05+p.z*.18)*88.))*smoothstep(.06,.12,p.y)*smoothstep(.42,.3,p.y)*(.55+.45*smoothstep(-.2,.6,n.x*sign(p.x)));
    float tr=max(smoothstep(-.05,.55,sin(p.z*64.+(fine-.5)*1.5)),smoothstep(-.93,-.965,p.z));
    float m=smoothstep(.735,.752,p.y)*smoothstep(.2,.85,sin(ax*205.-1.1+(p.z-.45)*20.*step(.02,ax)))*smoothstep(.40,.44,p.z);
    float ck=smoothstep(.076,.092,ax)*smoothstep(.35,.85,sin((p.y-(p.z-.5)*-.45)*150.+.6))*smoothstep(.62,.64,p.y)*smoothstep(.74,.72,p.y);
    dk=st*body+lr*leg+tr*tail+headM*max(m,ck); dk=clamp(dk,0.,1.); c=mix(c,uC2,dk*.92);
    c=mix(c,uC1*1.45,headM*smoothstep(.028,.012,abs(length(vec2(ax-.062,(p.y-.700)*1.2))-.044))*step(.5,p.z)*.6);
  } else if(uPat<2.5){ c*=mix(1.05,.9,p.y); }
  else if(uPat<3.5){ float a=smoothstep(.49,.52,mix(big,xb,.45)+(fine-.5)*.08), b=smoothstep(.55,.58,mix(xb,t1.b,.4)+(fine-.5)*.06); c=mix(uC1,uC2,a); c=mix(c,uWhiteC,b*.0); }
  else if(uPat<4.5){ float k=max(max(tail,smoothstep(.30,.10,p.y)*(1.-tail)),smoothstep(.50,.57,p.z)*smoothstep(.79,.70,p.y)); k=max(k,smoothstep(.775,.80,p.y)); c=mix(uC1,uC2,clamp(k+(fine-.5)*.2,0.,1.)); }
  if(uWhite>.01){ float e=(fine-.5)*.03+(big-.5)*.05; float w=smoothstep(.012,-.012,length((p-vec3(0.,.628,.597))*vec3(1.,.85,1.))-.052*sqrt(uWhite)+e*.3);
    w=max(w,smoothstep(.02,-.02,p.y-(.075+.075*uWhite*(.6+big))+e)*(1.-tail)); w=max(w,smoothstep(.02,-.02,length((p-vec3(0.,.44,.33))*vec3(1.25,.62,.8))-.05-.055*uWhite+e));
    if(uWhite>.8){ w=max(w,smoothstep(-.3,-.62,n.y+e*4.)*(1.-tail)*(1.-headM)); w=max(w,smoothstep(.01,-.004,ax-.012-.5*(.70-p.y)+e*.3)*headM*smoothstep(.79,.76,p.y)*smoothstep(.47,.5,p.z)); }
    if(uPat>2.5&&uPat<3.5) w=max(w,smoothstep(.50,.54,mix(xb,t1.b,.35)+(fine-.5)*.05));
    c=mix(c,uWhiteC,clamp(w,0.,1.)); }
  float bare=0.; if(uBald>.5){ float wr=smoothstep(.3,.95,sin((p.z*1.+p.y*.35+(big-.5)*.10)*150.))*(smoothstep(.2,.3,p.z)*smoothstep(.6,.5,p.z)+.35*(1.-leg))*(1.-tail); c=mix(c,vec3(.55,.33,.28),.38)*(1.-.30*wr); bare=.3; }
  // веки, нос, рот, розовое ухо, шрам
  float er=length(vec2((ax-.0665)*.92+(p.y-.700)*.12,(p.y-.700)*1.12)); if(p.z>.48&&p.y>.6) c=mix(c,uC2*.12,smoothstep(.0345,.0305,er)*.95);
  c=mix(c,uC2*.18,smoothstep(.006,.002,abs(ax*.9+(p.y-.688)*1.1-.034))*step(.545,p.z)*smoothstep(.672,.68,p.y)*smoothstep(.70,.69,p.y)*.55);
  float ns=length((p-vec3(0.,.669,.616))*vec3(.86,1.25+step(p.y,.667)*ax*26.,.8)); float nm=smoothstep(.0168,.0145,ns); c=mix(c,vec3(.42,.135,.12),nm); bare=max(bare,nm);
  float mo=min(max(ax-.0013,0.)+max(p.y-.660,0.)+max(.643-p.y,0.),abs(p.y-.6435+ax*.10-sin(min(ax,.05)*62.)*.0055)+max(ax-.038,0.)); if(p.z>.555) c=mix(c,vec3(.035,.02,.02),smoothstep(.0026,.0010,mo)*.85);
  if(p.z<-.36&&ax<.05&&p.y<.50){ vec2 b=vec2(p.x,(p.y-.463)*.85); float br=length(b), ba=atan(b.y,b.x), st=abs(sin(ba*2.5+.785))*br; c=mix(c,mix(c,uWhiteC,.45),smoothstep(.034,.02,br)); float k=smoothstep(.0034,.0018,st)*smoothstep(.0145,.0125,br); c=mix(c,vec3(.34,.13,.12),k); bare=max(bare,smoothstep(.017,.012,br)); }
  if(vPart>.5){ c=mix(mix(c,uWhiteC*.8,.35),vec3(.50,.23,.20),smoothstep(.98,1.32,vPart)); }
  if(uScar>.5){ float s=min(seg(p,vec3(.040,.748,.545),vec3(.088,.668,.545)),min(seg(p,vec3(.062,.655,.55),vec3(.088,.638,.52)),seg(p,vec3(-.10,.52,.12),vec3(-.115,.44,.05)))); float k=smoothstep(.0062,.0035,s); c=mix(c,vec3(.50,.22,.20),k); bare=max(bare,k); }
  return vec4(c,bare);
}`;
export function furMaterial(u, shell) {
  const m = new THREE.MeshStandardMaterial({ roughness: .82, metalness: 0, side: THREE.FrontSide }); m.alphaToCoverage = true;
  const uni = shell ? { ...u, uShell: { value: 1 } } : u;
  m.customProgramCacheKey = () => 'catfur' + (shell ? 1 : 0);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float aFur,aPart; uniform float uLen,uPuff,uWet,uLayers,uMane; uniform vec3 uF[4]; uniform vec4 uGust,uTwitch; uniform float uDrops,uPurr,uTime; varying vec3 vB,vBN,vT; varying float vH,vPart,vFurL;
      float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }`)
      .replace('#include <begin_vertex>', `vec3 transformed=position; vB=position; vBN=normal; vPart=aPart;
      float fl=uLen*aFur*(1.+uPuff*.75*smoothstep(.2,.6,aFur))*(1.-.5*uWet); vFurL=aFur; float tuft=uMane*smoothstep(.845,.868,position.y)*step(aPart,.5);
      fl*=1.+uMane*(.75*smoothstep(-.42,-.6,position.z)+.8*smoothstep(.18,.3,position.z)*smoothstep(.62,.5,position.y)*smoothstep(.3,.36,position.y)); fl+=tuft*.05;
      ${shell ? 'vH=(float(gl_InstanceID)+1.)/uLayers;' : 'vH=0.;'}
      // сумма сил на волосок: пружины по 4 точкам тела (хвост, таз, грудь, голова), ветер с порывами, капли, тяжесть
      float fz=clamp((position.z+.85)/.45,0.,2.9999); int fi=int(fz); vec3 F=mix(uF[fi],uF[min(fi+1,3)],fract(fz));
      float gw=sin(position.z*8.-uTime*7.+position.y*5.)*.5+.5; F+=uGust.xyz*(.35+.65*gw*gw)+vec3(0.,-.22-.25*uWet,0.);
      if(uDrops>.01){ vec3 cell=floor(position*vec3(16.,14.,16.)); float ph=uTime*4.+h31(cell)*9., k=h31(cell+floor(ph)); F+=step(.86,k)*uDrops*exp(-fract(ph)*7.)*vec3(sin(k*900.),-1.8,cos(k*700.))*1.1; }
      vec3 comb=mix(vec3(0.,-.30,-1.),vec3(0.,-.9,-.25),smoothstep(.34,.2,position.y)*step(-.42,position.z)); comb=mix(comb,vec3(sign(position.x)*.5,-.25,-.8),smoothstep(.42,.5,position.z)*step(.58,position.y));
      comb=normalize(comb-normal*dot(comb,normal)+vec3(1e-4)); F-=normal*min(0.,dot(F,normal))*.7; F/=1.+length(F)*.45;
      vec3 bend=comb*(.92-.85*uPuff)+F*1.05; bend=mix(bend,vec3(0.,1.6,-.2),tuft);
      transformed+=normal*uPurr*.0014*sin(uTime*170.+position.z*70.+position.y*40.);
      { vec3 tq=(position-uTwitch.xyz)*vec3(1.,1.,1.6); transformed+=normal*uTwitch.w*.013*exp(-dot(tq,tq)*70.)*sin(uTime*62.+position.z*55.); }
      vec3 hair=normalize(normal+vec3(0.,1e-4,0.))*(1.-.38*vH*min(length(bend),1.2))+bend*vH; transformed+=hair*fl*vH;
      vT=normalMatrix*(skinMatrix*vec4(normal*.45+bend*(.4+vH),0.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COAT)
      .replace('#include <map_fragment>', `
      if(uFade<.995 && ign(gl_FragCoord.xy)>uFade) discard;
      vec3 an=abs(vBN); vec2 fu=an.x>an.y&&an.x>an.z?vB.zy:an.y>an.z?vB.zx:vB.xy; 
      if(an.z>max(an.x,an.y)) fu=fu.yx*vec2(.72,1.45); else fu*=vec2(.66,1.5);
      fu*=vFurL+.12*fract(fu.x*37.)<.46?1.45:1.; vec4 fx=texture2D(uFurT,fu*3.9); vec4 co=coat(vB+vec3((fx.g-.5)*.004,(fx.b-.5)*.006,(fx.g-.5)*.008),vBN);
      float clump=texture2D(uFurT,fu*1.3).r; float ht=mix(fx.r,fx.r*.45+clump*.75,uWet*.9);
      ${shell ? 'if(co.a>.4||vFurL<.05) discard; float a=(ht*1.25-vH)/max(fwidth(ht)*1.1,.02)+.5; if(a<=.02) discard; diffuseColor.a=clamp(a,0.,1.);' : 'diffuseColor.a=1.;'}
      float ao=${shell ? 'mix(.50,1.18,vH)' : 'mix(1.,.50,uLayers>1.5?clamp(vFurL*1.6,0.,1.):0.)'};
      diffuseColor.rgb=co.rgb*ao*(.80+.42*fx.g)*mix(1.,.42,uWet*(1.-co.a));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.95,.52,uWet*.85); roughnessFactor=mix(roughnessFactor,.32,co.a);')
      .replace('#include <emissivemap_fragment>', `
      { vec3 V=normalize(vViewPosition); float nv=clamp(dot(normal,V),0.,1.), fr=pow(1.-nv,2.6); vec3 up=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
        totalEmissiveRadiance+=uRim*fr*(.35+.65*clamp(dot(normal,up)*.6+.55,0.,1.))*(diffuseColor.rgb*1.5+.035)*(${shell ? '.35+.9*vH' : '.7'});
        
        #if NUM_DIR_LIGHTS > 0
        { vec3 L=directionalLights[0].direction, T=normalize(vT+(fx.g-.5)*.35*normal), Hv=normalize(L+V); float th=dot(T,Hv), sp=sqrt(max(0.,1.-th*th)), nl=clamp(dot(normal,L)*.7+.3,0.,1.); vec3 lc=directionalLights[0].color;
          totalEmissiveRadiance+=lc*nl*(1.-co.a)*${shell ? 'vH*vH' : '.25'}*(pow(sp,mix(38.,90.,uWet))*mix(.035,.055,uWet)+pow(sp,9.)*.05*diffuseColor.rgb*3.);
          totalEmissiveRadiance+=lc*(diffuseColor.rgb*.8+.03)*pow(clamp(dot(-L,V)*.6+.5,0.,1.),2.)*pow(1.-nv,2.)*.55*${shell ? 'vH' : '.3'}; }
        #endif
        totalEmissiveRadiance+=diffuseColor.rgb*.035+uFlash*vec3(1.4,.55,.35)*(.25+fr); }`);
  };
  return m;
}
export function faceMaterial(u) {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...u, uAmb: { value: .5 } }, fog: true, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aE; varying vec3 vE,vN,vV;\n#include <fog_pars_vertex>\nvoid main(){ vE=aE; vec4 mvPosition=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=-mvPosition.xyz; gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `varying vec3 vE,vN,vV; uniform vec3 uEye,uLidC; uniform float uPupil,uLid,uGlow,uFade,uFlash;\n#include <fog_pars_fragment>
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      void main(){ if(uFade<.995&&ign(gl_FragCoord.xy)>uFade) discard; vec3 c;
        if(vE.z>.5){ if(vE.x>.98) discard; c=vec3(.62,.62,.66)*.55; }
        else { vec2 e=vE.xy; vec3 N=normalize(vN),V=normalize(vV); vec3 r=reflect(-V,N);
          float R=length(e*vec2(1.,1.04)), a=atan(e.y,e.x); float fib=.72+.28*sin(a*38.+sin(a*13.)*2.)*smoothstep(.1,.6,R);
          c=mix(uEye*1.15,uEye*vec3(.55,.62,.45),smoothstep(.25,.85,R))*fib*.55;
          float w=mix(.045,.56,uPupil), hgt=mix(.70,.64,uPupil), y=e.y/hgt; float pu=abs(e.x)-w*sqrt(max(0.,1.-y*y)); float pm=smoothstep(.035,-.02,pu)*step(abs(y),1.);
          float face=pow(clamp(dot(N,V),0.,1.),1.5);
          c+=c*uGlow*face*(.9+.9*smoothstep(.7,.2,R)); c=mix(c,vec3(.004,.006,.008)+uEye*vec3(.5,1.,.6)*uGlow*.10*face,pm);
          c*=1.-smoothstep(.80,.93,R)*.93;
          float up=(viewMatrix*vec4(0.,1.,0.,0.)).y; c+=vec3(1.7,1.9,2.2)*smoothstep(.965,.985,dot(r,normalize(vec3(.35,.75,.55))))*(1.-uLid); c+=vec3(.05,.07,.10)*pow(1.-clamp(dot(N,V),0.,1.),3.);
          float top=mix(.58,-.40,uLid)-e.x*e.x*.42+e.x*.20, bot=mix(-.66,-.44,uLid)+e.x*e.x*.40+e.x*.20; float lid=max(smoothstep(-.03,.03,e.y-top),smoothstep(.03,-.03,e.y-bot));
          float edge=smoothstep(.13,.0,abs(e.y-top))+smoothstep(.1,.0,abs(e.y-bot)); c=mix(c,uLidC*(.35+.5*clamp(e.y-top,0.,1.))*(1.-.85*min(edge,1.))*(1.-smoothstep(.80,.95,R)*.8),lid); }
        c+=uFlash*vec3(.8,.3,.2); gl_FragColor=vec4(c,1.);\n#include <fog_fragment>\n}`,
  });
  return m;
}
export function ghostMaterial(u) {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...u, uA: { value: .5 }, uGC: { value: new THREE.Color(.35, .85, 1.5) }, uT: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `#include <common>\n#include <skinning_pars_vertex>\nvarying vec3 vN,vV,vB; void main(){\n#include <beginnormal_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\nvec3 transformed=position+normal*.012; vB=position;\n#include <skinning_vertex>\nvec4 mv=modelViewMatrix*vec4(transformed,1.); vN=normalize(normalMatrix*objectNormal); vV=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN,vV,vB; uniform vec3 uGC; uniform float uA,uT; void main(){ float f=pow(1.-clamp(dot(normalize(vN),normalize(vV)),0.,1.),2.); float s=.6+.4*sin(vB.y*60.-uT*5.+vB.z*20.); gl_FragColor=vec4(uGC*(f*1.5+.08)*(.7+.3*s)*uA,1.); }`,
  });
  return m;
}
