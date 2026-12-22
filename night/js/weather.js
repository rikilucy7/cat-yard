// Небо, луна, свет, туман, дождь, брызги, пар, лучи фонарей.
import * as THREE from 'three';
import { HALF, NL, LAMP_PARS, LAMP_VERT } from './yard_kit.js';
const C = (r, g, b) => new THREE.Color(r, g, b), sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const MOON = new THREE.Vector3(.5, .92, .62).normalize();
export function createWeather(G, S, env) { // env: {lamps, steam:[{p,s,k}], roof:DataTexture}
  const Q = G.quality, scene = G.scene, base = { uTime: S.uTime, uN: S.uN, uLP: S.uLP, uLC: S.uLC, uArena: S.uArena, uRain: S.uRain, uDay: S.uDay, uFlash: S.uFlash, uRoof: S.uRoof };
  scene.fog = new THREE.FogExp2(0x0a1020, .0062); const fogN = C(.021, .031, .056), fogD = C(.30, .235, .27), fogE = C(.05, .045, .075);
  // небо
  const skyU = { ...base, uFog: { value: scene.fog.color }, uMoon: { value: new THREE.Vector3(.5, .58, .62).normalize() }, uDusk: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=vec4(p.xy,p.w*.99999,p.w); }',
    fragmentShader: `varying vec3 vD; uniform sampler2D uN; uniform float uTime,uDay,uFlash,uRain,uDusk; uniform vec3 uFog,uMoon;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.98,78.23,37.7)))*43758.5); }
      void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); 
        vec3 c=mix(vec3(.030,.042,.082),vec3(.006,.011,.028),pow(y,.55)); 
        float az=dot(normalize(d.xz+1e-4),normalize(vec2(1.,.35)));
        vec3 day=mix(mix(vec3(.62,.36,.26),vec3(1.5,.62,.25),pow(max(az,0.),3.)),vec3(.16,.27,.5),pow(y,.45)); c=mix(c,day,uDay); c+=uDusk*mix(vec3(.16,.06,.09),vec3(.01,.015,.05),pow(y,.4));
        vec3 sp=floor(d*190.); vec3 sf=fract(d*190.)-.5; float st=step(.9965,h(sp))*smoothstep(.45,.05,length(sf))*smoothstep(.08,.4,y); 
        vec2 q=d.xz/(d.y+.18); float t=uTime*.0035; float a=texture2D(uN,q*.075+t).r, b=texture2D(uN,q*.19-t*1.6+a*.12).g, e=texture2D(uN,q*.6+t*2.).r; float cl=a*.55+b*.33+e*.14; cl=smoothstep(.47-.2*uRain,.80-.12*uRain,cl);
        float m=dot(d,uMoon); float disk=smoothstep(.99905,.99925,m); vec2 mu=(d-uMoon).xy*34.; float cr=texture2D(uN,mu*.16+.2).r;
        c+=vec3(.75,.85,1.)*st*(1.-cl)*(1.-uDay)*.9; c+=vec3(1.9,1.95,2.)*disk*(.45+.8*cr)*(1.-cl*.72)*(1.-uDay*.85);
        float halo=pow(max(m,0.),260.)*.45+pow(max(m,0.),28.)*.13; vec3 cc=vec3(.038,.042,.062)*(.55+.9*a)+vec3(.085,.05,.032)*pow(1.-y,4.)+vec3(.55,.62,.78)*halo*(1.-cl*.45); cc=mix(cc,vec3(.75,.46,.4)*(.5+.6*b)+vec3(.8,.3,.1)*pow(max(az,0.),4.)*(1.-y),uDay);
        c=mix(c,cc,cl*.9); c+=vec3(.45,.55,.75)*halo*(1.-uDay); c+=uFlash*uFlash*vec3(.45,.55,.95)*(.15+cl*1.1);
        c=mix(c,uFog,exp(-max(d.y+.03,0.)*7.5)); if(d.y<0.) c=uFog; gl_FragColor=vec4(c,1.); }` }));
  sky.frustumCulled = false; sky.renderOrder = -10; sky.name = 'yard_sky'; scene.add(sky);
  // свет
  const moon = new THREE.DirectionalLight(0x9db8ff, 1.9), sz = Q >= 1 ? 2048 : 1024, R = 44; moon.castShadow = true; moon.shadow.mapSize.set(sz, sz); Object.assign(moon.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 240 }); moon.shadow.bias = -.0006; moon.shadow.normalBias = .06; moon.shadow.camera.updateProjectionMatrix();
  const hemi = new THREE.HemisphereLight(0x6f8fd0, 0x4a3b33, .75); scene.add(moon, moon.target, hemi);
  const zA = MOON.clone(), xA = new THREE.Vector3(0, 1, 0).cross(zA).normalize(), yA = zA.clone().cross(xA), tmp = new THREE.Vector3(), mN = C(.55, .7, 1), mD = C(1, .66, .45);
  // пул настоящих ламп (для персонажей); доля лампы делится между пулом и шейдером двора
  const pool = Array.from({ length: 5 }, () => { const l = new THREE.PointLight(0xffffff, 0, 30, 2); l.position.set(0, -50, 0); l.userData = { i: -1, w: 0 }; scene.add(l); return l; }), W = new Float32Array(NL);
  // ---- эффекты
  const add = (geo, uniforms, vs, fs, o = {}) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...base, ...uniforms }, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...o })); m.frustumCulled = false; m.name = o.name || 'yard_fx'; scene.add(m); return m; };
  const quads = (n, attrs) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const k in attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(attrs[k], attrs[k].length / n)); g.instanceCount = n; return g; };
  const rnd = (n) => Float32Array.from({ length: n * 4 }, () => G.rng()), roofFn = `uniform sampler2D uRoof; float roofH(vec2 p){ return texture2D(uRoof,(p+${HALF}.)/${HALF * 2}.).r; }`;
  const nR = [700, 2200, 3600][Q], nS = [120, 420, 700][Q];
  const rain = add(quads(nR, { aR: rnd(nR) }), {}, `attribute vec4 aR; uniform float uTime,uRain,uFlash; varying float vA; varying vec2 vU; varying vec3 vC; ${LAMP_PARS} ${roofFn} ${LAMP_VERT}
    void main(){ vec2 S=vec2(46.); vec3 cp=cameraPosition; vec3 p; p.xz=mod(aR.xz*S-cp.xz,S)-S*.5+cp.xz; float sp=34.+aR.w*10.; p.y=mod(aR.y*30.-uTime*sp-cp.y,30.)+cp.y-12.; vec3 ax=normalize(vec3(.10,-1.,.05)); p.xz+=ax.xz*(cp.y-p.y);
      float ok=step(roofH(p.xz),p.y)*step(aR.w,uRain*1.15); vec3 v=p-cp; float d=length(v); vec3 sd=normalize(cross(ax,v)); p+=sd*position.x*(.008+d*.0007)+ax*position.y*(.55+.3*aR.w);
      vA=ok*smoothstep(1.2,4.,d)*smoothstep(26.,12.,d); vU=position.xy; vC=vec3(.10,.13,.19)+min(lampSum(p)*.055,vec3(1.6))+uFlash*vec3(.5,.6,.9); gl_Position=ok>.5?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`,
    'varying float vA; varying vec2 vU; varying vec3 vC; void main(){ gl_FragColor=vec4(vC,vA*(1.-abs(vU.x))*(1.-vU.y*vU.y)*.55); }');
  const spl = add(quads(nS, { aR: rnd(nS) }), {}, `attribute vec4 aR; uniform float uTime,uRain; varying float vL; varying vec2 vU; varying vec3 vC; ${LAMP_PARS} ${roofFn} ${LAMP_VERT}
    void main(){ float q=uTime*(2.2+aR.z)+aR.w*9., k=floor(q); vL=fract(q); vec2 r=fract(sin(vec2(k*12.9+aR.x*78.,k*7.3+aR.y*41.))*43758.5); vec2 S=vec2(30.); vec2 c=cameraPosition.xz; vec2 w=mod(r*S-c,S)-S*.5+c; float y=max(roofH(w),0.)+.04; vec3 p=vec3(w.x,y,w.y);
      float s=.05+.17*vL; p+=vec3(position.x*s,0.,position.y*s); vU=position.xy; vC=vec3(.12,.15,.2)+min(lampSum(p)*.05,vec3(1.)); gl_Position=(aR.w<uRain&&y<cameraPosition.y)?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`,
    'varying float vL; varying vec2 vU; varying vec3 vC; void main(){ float r=length(vU); gl_FragColor=vec4(vC,(smoothstep(.55,.85,r)*smoothstep(1.,.85,r)+smoothstep(.3,0.,r)*(1.-vL))*(1.-vL)*.6); }');
  // пар: 10 клубов на источник
  const K = Q ? 10 : 6, nP = env.steam.length * K, sA = new Float32Array(nP * 4), sB = new Float32Array(nP * 4); env.steam.forEach((e, i) => { for (let k = 0; k < K; k++) { sA.set([e.p.x, e.p.y, e.p.z, e.s], (i * K + k) * 4); sB.set([k / K, G.rng(), G.rng(), e.k || 1], (i * K + k) * 4); } });
  const steam = add(quads(nP, { aA: sA, aB: sB }), {}, `attribute vec4 aA,aB; uniform float uTime,uFlash,uDay; varying vec2 vU; varying float vL,vS; varying vec3 vC; ${LAMP_PARS} ${LAMP_VERT}
    void main(){ float l=fract(uTime*(.10+.05*aB.y)/max(.6,aA.w*.4)+aB.x); vL=l; vS=aB.y*7.+aB.x; float s=aA.w; vec3 p=aA.xyz+vec3(sin(l*5.+aB.y*6.)*.35+l*l*1.6,l*5.2,cos(l*4.+aB.z*6.)*.3+l*.6)*s; float z=s*(.3+1.7*l); vec4 m=viewMatrix*vec4(p,1.); float a=aB.z*6.28+l*(aB.y-.5)*2.; vec2 o=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*z; m.xy+=o; vU=position.xy;
      vC=(vec3(.055,.07,.105)+min(lampSum(p)*.03,vec3(.9))+uDay*.3+uFlash*vec3(.3,.35,.5))*aB.w; gl_Position=projectionMatrix*m; }`,
    `varying vec2 vU; varying float vL,vS; varying vec3 vC; uniform sampler2D uN; uniform float uTime; void main(){ float r=length(vU); float n=texture2D(uN,vU*.16+vS+vec2(0.,-uTime*.02)).r; float a=smoothstep(1.,.15,r+(.55-n)*1.1)*smoothstep(0.,.12,vL)*pow(1.-vL,1.4); gl_FragColor=vec4(vC*a*.62,a*.34); }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  // ореолы ламп и конусы света
  const hl = env.halos, nH = hl.length, hA = new Float32Array(nH * 4), hB = new Float32Array(nH * 4); hl.forEach((h, i) => { hA.set([h.p.x, h.p.y, h.p.z, h.s], i * 4); hB.set([h.c.r, h.c.g, h.c.b, h.f || 0], i * 4); });
  const halo = add(quads(nH, { aA: hA, aB: hB }), {}, `attribute vec4 aA,aB; uniform float uTime,uRain,uDay; varying vec2 vU; varying vec3 vC; void main(){ vec4 m=viewMatrix*vec4(aA.xyz,1.); float d=-m.z; m.xyz*=1.-min(.6/max(d,1.),.4); m.xy+=position.xy*aA.w*(1.-min(.6/max(d,1.),.4)); vU=position.xy; float b=aB.w>0.?step(.0,sin(uTime*aB.w)):1.; vC=aB.rgb*b*(1.+uRain*.7)*(1.-uDay*.7)*exp(-d*.004); gl_Position=projectionMatrix*m; }`,
    'varying vec2 vU; varying vec3 vC; void main(){ float r=length(vU); float a=pow(max(1.-r,0.),2.6)*.24+exp(-r*26.)*.9; gl_FragColor=vec4(vC*a*step(r,1.),1.); }');
  const cg = new THREE.CylinderGeometry(.12, 1, 1, 24, 1, true); cg.translate(0, -.5, 0); const ci = new THREE.InstancedBufferGeometry(); ci.index = cg.index; ci.setAttribute('position', cg.attributes.position); ci.setAttribute('normal', cg.attributes.normal); const cn = env.cones.length, cA = new Float32Array(cn * 4), cB = new Float32Array(cn * 4); env.cones.forEach((c, i) => { cA.set([c.p.x, c.p.y, c.p.z, c.h], i * 4); cB.set([c.c.r, c.c.g, c.c.b, c.r], i * 4); }); ci.setAttribute('aA', new THREE.InstancedBufferAttribute(cA, 4)); ci.setAttribute('aB', new THREE.InstancedBufferAttribute(cB, 4)); ci.instanceCount = cn;
  const cone = add(ci, {}, `attribute vec4 aA,aB; varying vec3 vC,vN,vP; varying float vH; void main(){ vec3 p=position; vH=-p.y; p.xz*=aB.w; p.y*=aA.w; vec3 w=p+aA.xyz; vP=w; vN=normalize(vec3(normal.x,.25,normal.z)); vC=aB.rgb; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    `varying vec3 vC,vN,vP; varying float vH; uniform sampler2D uN; uniform float uTime,uRain,uDay; void main(){ vec3 v=normalize(cameraPosition-vP); float f=abs(dot(normalize(vec3(vN.x,0.,vN.z)),normalize(vec3(v.x,0.,v.z)))); float n=texture2D(uN,vec2(vP.x+vP.z,vP.y)*.05+vec2(uTime*.01,uTime*.02)).r; float ch=clamp(1.-vH,.0,1.); float a=pow(max(f,.001),2.2)*ch*sqrt(ch+.0001)*(.5+.9*n)*(.6+.9*uRain)*(1.-uDay); gl_FragColor=vec4(vC*a*smoothstep(1.,6.,distance(cameraPosition,vP)),1.); }`);
  const w = {
    sky, moon, hemi, pool, hideInMirror: [rain, spl], day: 0,
    update(dt) {
      const c = G.clock, day = w.day = c < 12 ? sm(4.7, 6.3, c) : 0, dusk = c > 12 ? sm(21.9, 20.8, c) : 0, cam = G.camera.position, L = G.lightning * G.lightning;
      S.uTime.value = G.time.t % 3600; S.uWet.value = G.wet; S.uRain.value = G.rain; S.uDay.value = day; S.uFlash.value = L; skyU.uDusk.value = dusk; S.uLit.value = c > 12 ? .52 - (c - 21) * .06 : .34 - Math.min(c, 4) * .06 + sm(4.8, 6, c) * .18;
      scene.fog.color.copy(fogN).lerp(fogE, dusk * .5).lerp(fogD, day); scene.fog.color.r += L * .12; scene.fog.color.g += L * .15; scene.fog.color.b += L * .24; scene.fog.density = .0052 + G.rain * .003 - day * .0014;
      moon.color.copy(mN).lerp(mD, day); moon.intensity = (2.3 - G.rain * .55) * (1 - day * .1) + L * 7; hemi.intensity = 1.05 + day * 1.9 + L * 2.2 + dusk * .15; scene.environmentIntensity = .5 + day * 1.2 + L;
      rain.visible = spl.visible = G.rain > .02;
      // тень следует за игроком со снапом к текселям
      const p = G.player?.pos || cam; const tx = R * 2 / sz * 2; tmp.set(p.x, Math.max(0, p.y - 2), p.z); const a = Math.round(tmp.dot(xA) / tx) * tx, b = Math.round(tmp.dot(yA) / tx) * tx, d = tmp.dot(zA); moon.target.position.set(0, 0, 0).addScaledVector(xA, a).addScaledVector(yA, b).addScaledVector(zA, d); moon.position.copy(moon.target.position).addScaledVector(MOON, 130);
      // ближайшие к игроку лампы — настоящие
      const ins = env.inArena(p), lamps = env.lamps, order = []; for (let i = 0; i < lamps.length; i++) { if ((i < 3) !== ins) continue; const l = lamps[i], dd = Math.hypot(l.p.x - p.x, l.p.y - p.y, l.p.z - p.z); if (dd < l.r) order.push([dd / l.r - l.I * .00005, i]); } order.sort((x, y) => x[0] - y[0]); const want = order.slice(0, 5).map(x => x[1]);
      for (const l of pool) { const u = l.userData; if (u.i >= 0) { const keep = want.includes(u.i); u.w = Math.max(0, Math.min(1, u.w + (keep ? dt * 2.5 : -dt * 3.5))); if (!keep && u.w <= 0) u.i = -1; } }
      for (const i of want) if (!pool.some(l => l.userData.i === i)) { const f = pool.find(l => l.userData.i < 0); if (f) { f.userData.i = i; f.userData.w = 0; f.position.copy(lamps[i].p); f.distance = lamps[i].r; } }
      W.fill(0); for (const l of pool) if (l.userData.i >= 0) W[l.userData.i] = l.userData.w;
      for (let i = 0; i < lamps.length; i++) { const l = lamps[i]; let k = l.I * (l.on ?? 1) * (1 - day * .75); if (l.flick === 1) k *= .72 + .2 * Math.sin(G.time.t * 9 + i * 3) + .16 * Math.sin(G.time.t * 23.7 + i); else if (l.flick === 2) { const q = Math.sin(G.time.t * 1.3) + Math.sin(G.time.t * 13.1) * .5; k *= q > 1.15 ? .15 : 1; } l.now = k; S.uLP.value[i].set(l.p.x, l.p.y, l.p.z, l.r); S.uLC.value[i].set(l.c.r, l.c.g, l.c.b).multiplyScalar(k * (1 - W[i])); }
      for (const l of pool) { const i = l.userData.i; if (i >= 0) { l.color.copy(lamps[i].c); l.intensity = lamps[i].now * l.userData.w; } else { l.intensity = 0; } }
    },
  };
  return w;
}
