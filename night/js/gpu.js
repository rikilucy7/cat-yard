// Симуляция до 262 144 частиц целиком на видеокарте: вихревой шум, притяжение, столкновения с кадром глубины.
import * as THREE from 'three';
const NE = 10, V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
export const KIND = { ember: 0, ghost: 1, mote: 2, spark: 3, drop: 4, ash: 5 };
export function createGPU(G) {
  const S = [96, 256, 512][G.quality], r = G.renderer, total = S * S, o = { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, count: 2 };
  if (!r.extensions.has('EXT_color_buffer_float')) return { emit() { }, update() { }, attract() { }, total: 0 };
  let a = new THREE.WebGLRenderTarget(S, S, o), b = new THREE.WebGLRenderTarget(S, S, o);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene();
  const em = { a: Array.from({ length: NE }, () => new THREE.Vector4()), b: Array.from({ length: NE }, () => new THREE.Vector4()), c: Array.from({ length: NE }, () => new THREE.Vector4()) };
  const U = { p0: { value: null }, p1: { value: null }, dp: { value: null }, dt: { value: 0 }, t: { value: 0 }, eA: { value: em.a }, eB: { value: em.b }, eC: { value: em.c }, n: { value: 0 }, vp: { value: new THREE.Matrix4() }, ivp: { value: new THREE.Matrix4() }, att: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -999, 0, 0)) }, wind: { value: new THREE.Vector3(.6, 0, .25) }, has: { value: 0 } };
  const sim = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: U, vertexShader: V, fragmentShader: `precision highp float; precision highp int; in vec2 vUv; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
   uniform sampler2D p0,p1,dp; uniform float dt,t,has; uniform vec4 eA[${NE}],eB[${NE}],eC[${NE}],att[4]; uniform int n; uniform mat4 vp,ivp; uniform vec3 wind;
   vec3 h3(float n){ vec3 p=fract(vec3(n)*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yzz)*p.zyx); }
   vec3 pot(vec3 p){ return vec3(sin(p.y*1.7+t*.7)+cos(p.z*1.1-t*.4),sin(p.z*1.5+t*.5)+cos(p.x*1.3+t*.3),sin(p.x*1.9-t*.6)+cos(p.y*1.2+t*.2)); }
   vec3 curl(vec3 p){ float e=.12; vec3 x=pot(p+vec3(e,0,0))-pot(p-vec3(e,0,0)),y=pot(p+vec3(0,e,0))-pot(p-vec3(0,e,0)),z=pot(p+vec3(0,0,e))-pot(p-vec3(0,0,e)); return vec3(y.z-z.y,z.x-x.z,x.y-y.x)/(2.*e); }
   vec3 wp(vec2 uv){ vec4 q=ivp*vec4(uv*2.-1.,texture(dp,uv).r*2.-1.,1.); return q.xyz/q.w; }
   void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 P=texelFetch(p0,c,0),W=texelFetch(p1,c,0); float id=float(c.y*${S}+c.x);
    for(int i=0;i<n;i++){ if(id>=eA[i].w&&id<eA[i].w+eC[i].x){ vec3 r=h3(id*1.37+t*61.),q=h3(id*2.11+t*37.+9.); float z=r.x*2.-1.,a=r.y*6.2831; vec3 d=vec3(sqrt(1.-z*z)*cos(a),z,sqrt(1.-z*z)*sin(a));
      P=vec4(eA[i].xyz+d*eC[i].y*pow(r.z,.4),eC[i].z*(.55+.45*q.x)); W=vec4(eB[i].xyz+d*eC[i].w*(.3+.7*q.y),eB[i].w+min(q.z,.98)); o0=P; o1=W; return; } }
    if(P.w<=0.){ o0=vec4(0,-99,0,0); o1=W; return; }
    int k=int(W.w); vec3 v=W.xyz; vec3 f=curl(P.xyz*.42)*1.; float drag=1.2;
    if(k==0){ v+=(f*2.6+vec3(0,2.6,0)+wind*.6)*dt; drag=1.1; } else if(k==1){ v+=(f*3.4+vec3(0,.7,0))*dt; drag=2.2; } else if(k==2){ v+=(f*.5+wind*.15)*dt; drag=1.6; } else if(k==3){ v.y-=17.*dt; drag=.35; } else if(k==4){ v.y-=24.*dt; drag=.2; } else { v+=(f*1.1+wind+vec3(0,-.9,0))*dt; drag=1.8; }
    if(k==1||k==0) for(int i=0;i<4;i++){ vec3 d=att[i].xyz-P.xyz; float l=length(d); if(att[i].w!=0.&&l<16.){ vec3 u=d/max(l,.2); v+=(u*att[i].w+cross(u,vec3(0,1,0))*att[i].w*.8)*dt/(1.+l*.12); } }
    v*=exp(-drag*dt); vec3 np=P.xyz+v*dt;
    if(has>.5&&(k>=3||k==0)){ vec4 q=vp*vec4(np,1.); if(q.w>0.){ vec2 uv=q.xy/q.w*.5+.5; if(uv.x>.002&&uv.y>.002&&uv.x<.998&&uv.y<.998){ vec3 s=wp(uv); vec4 sv=vp*vec4(s,1.); float d=q.w-sv.w; if(d>.0&&d<.9){ vec2 e=vec2(.0015,0.); vec3 nn=normalize(cross(wp(uv+e.xy)-s,wp(uv+e.yx)-s)); float vn=dot(v,nn); if(vn<0.){ v=(v-nn*vn*(k==4?1.12:1.5))*(k==4?.35:.66); np=P.xyz+v*dt; if(k==4) P.w*=.6; } } } } }
    if(np.y<.03&&v.y<0.){ v.y*=-.4; v.xz*=.6; np.y=.03; }
    o0=vec4(np,P.w-dt); o1=vec4(v,W.w); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sim); quad.frustumCulled = false; sc.add(quad);
  const g = new THREE.BufferGeometry(), idx = new Float32Array(total * 3); for (let i = 0; i < total; i++) { idx[i * 3] = (i % S + .5) / S; idx[i * 3 + 1] = (Math.floor(i / S) + .5) / S; } g.setAttribute('position', new THREE.BufferAttribute(idx, 3));
  const R = { p0: { value: null }, p1: { value: null }, px: { value: 700 }, t: U.t, sense: { value: 0 } };
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: R, vertexShader: `uniform sampler2D p0,p1; uniform float px,t; out vec4 col; out float ash;
    void main(){ vec4 P=texture(p0,position.xy),W=texture(p1,position.xy); int k=int(W.w); float s=fract(W.w); vec4 mv=viewMatrix*vec4(P.xyz,1.); gl_Position=projectionMatrix*mv; float L=clamp(P.w*1.6,0.,1.); float z=.035; ash=0.;
     if(k==0){ col=vec4(mix(vec3(1.1,.1,.008),vec3(2.6,.8,.12),clamp(P.w*.6*s*2.,0.,1.))*(.5+.5*sin(t*13.*s+s*99.)),0.); z=.026; } else if(k==1){ col=vec4(mix(vec3(.08,.65,1.),vec3(.7,1.5,1.7),s)*.2,0.); z=.024; } else if(k==2){ col=vec4(vec3(.55,.62,.75)*.07*max(0.,.3+.7*sin(t*.9+s*50.)),0.); z=.014; } else if(k==3){ col=vec4(vec3(6.,3.4,1.2),0.); z=.035; } else if(k==4){ col=vec4(vec3(.32,.42,.55),.15); z=.03; } else { col=vec4(vec3(.05),.75); z=.05; ash=1.; }
     col*=L; float d=max(-mv.z,.05); col*=smoothstep(.7,2.6,d); gl_PointSize=P.w<=0.?0.:clamp(z*(.6+s)*px/d,1.1,26.); if(P.w<=0.) gl_Position=vec4(9.,9.,9.,1.); }`, fragmentShader: `in vec4 col; out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.15,d); if(a<=0.) discard; o=col*a; }` }));
  pts.frustumCulled = false; pts.renderOrder = 20; G.scene.add(pts);
  let cur = 0; const queue = []; let hasDepth = 0;
  const api = {
    total, U,
    // emit('ember', pos, {n, r, speed, vel, life})
    emit(kind, pos, { n = 200, r: rad = .2, speed = 2, vel = null, life = 1.6 } = {}) { n = Math.min(Math.ceil(n * (S / 512) ** 1.2), total >> 2); if (queue.length < 40) queue.push([pos.x, pos.y, pos.z, vel?.x || 0, vel?.y || 0, vel?.z || 0, KIND[kind] ?? 2, n, rad, life, speed]); },
    attract(i, pos, k) { U.att.value[i].set(pos.x, pos.y, pos.z, k); },
    update(dt) {
      if (dt <= 0) return; const n = Math.min(queue.length, NE);
      for (let i = 0; i < n; i++) { const q = queue.shift(); if (cur + q[7] > total) cur = 0; em.a[i].set(q[0], q[1], q[2], cur); em.b[i].set(q[3], q[4], q[5], q[6]); em.c[i].set(q[7], q[8], q[9], q[10]); cur += q[7]; }
      U.n.value = n; U.dt.value = Math.min(dt, .04); U.t.value = G.time.t % 3600; U.p0.value = a.textures[0]; U.p1.value = a.textures[1]; U.dp.value = hasDepth ? G.post.main.depthTexture : null; U.has.value = hasDepth; const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(b); r.render(sc, cam); r.setRenderTarget(null); r.autoClear = ac; [a, b] = [b, a]; R.p0.value = a.textures[0]; R.p1.value = a.textures[1]; R.px.value = G.post.main.height * G.camera.projectionMatrix.elements[5] * .5 * 2;
    },
    // вызвать после кадра: запоминает матрицы, которым соответствует глубина
    after() { U.vp.value.multiplyMatrices(G.camera.projectionMatrix, G.camera.matrixWorldInverse); U.ivp.value.copy(U.vp.value).invert(); hasDepth = 1; },
  };
  // что где клубится
  const E = G.events, v = new THREE.Vector3(); let t = 0;
  E.on('player:death', () => { v.copy(G.player.pos).y += .4; api.emit('ghost', v, { n: 26000, r: .55, speed: 3.4, life: 4 }); });
  E.on('player:respawn', () => { v.copy(G.player.pos).y += .5; api.emit('ghost', v, { n: 14000, r: 2.4, speed: .4, life: 1.8 }); });
  E.on('hit', h => { if (h.res === 'hit' || h.res === 'killed') api.emit('spark', h.pos, { n: h.type === 'pounce' ? 900 : 380, r: .12, speed: 7, life: .7 }); });
  E.on('player:dodge', e => e.perfect && api.emit('ghost', v.copy(G.player.pos).setY(G.player.pos.y + .4), { n: 5000, r: .4, speed: 6, life: 1 }));
  E.on('zone:capture', e => { const z = G.yard.zones.find(q => q.id === e.id); if (z) api.emit(e.by === 'player' ? 'ghost' : 'ember', z.mark, { n: 24000, r: 1.2, speed: 9, vel: { x: 0, y: 7, z: 0 }, life: 3.6 }); });
  E.on('prop:break', e => api.emit(e.type === 'bottle' ? 'drop' : 'spark', e.pos, { n: e.type === 'coal' ? 3000 : 260, r: .15, speed: 5, life: .9 }));
  E.on('player:land', e => { if (G.wet > .5 && e.speed > 5 && e.pos.y < .5) api.emit('drop', e.pos, { n: 500, r: .3, speed: 4, vel: { x: 0, y: 3, z: 0 }, life: .7 }); });
  E.on('boss:phase', () => G.ai.boss && api.emit('ember', G.ai.boss.pos, { n: 11000, r: 2, speed: 12, life: 2.6 })); E.on('boss:dead', () => G.ai.boss && api.emit('ash', G.ai.boss.pos, { n: 50000, r: 2.4, speed: 5, life: 7 }));
  api.ambient = (dt) => {
    if ((t -= dt) > 0) return; t = .05; const c = G.camera.position; api.emit('mote', v.set(c.x, Math.max(2.5, c.y), c.z), { n: 130, r: 13, speed: .15, life: 5 });
    const p = G.player; if (p.alive && G.wet > .55 && p.grounded && p.pos.y < .4 && p.vel.lengthSq() > 60) api.emit('drop', p.pos, { n: 70, r: .2, speed: 1.6, vel: { x: p.vel.x * .3, y: 2.4, z: p.vel.z * .3 }, life: .45 });
    let i = 0; for (const g of G.echo?.ghosts || []) { if (i > 3) break; v.copy(g.pos).y += .45; api.emit('ghost', v, { n: 420, r: .38, speed: .5, life: .8 }); api.attract(i++, v, 5); } const b = G.ai?.boss; if (b?.alive && G.story?.bossOn) { v.copy(b.pos).y += 1.1; api.emit('ember', v, { n: 1100, r: 1.1, speed: 1.6, life: 1.8 }); if (i < 4) api.attract(i++, v, 3); } while (i < 4) api.attract(i++, v.set(0, -999, 0), 0);
  };
  return api;
}
