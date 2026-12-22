// Набор «строителя»: сливает статику по материалам, ставит коллайдеры, общие шейдеры двора (шум, мокрота, лампы, туман).
import * as THREE from 'three';

export const HALF = 85, NL = 20; // половина двора; число «дешёвых» ламп в шейдере
const V3 = THREE.Vector3;

// Туман: экспонента с высотой, один на весь мир (и для чужих материалов тоже)
export function installFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogW;\n#endif\n';
  C.fog_vertex = '#ifdef USE_FOG\n vFogW = cameraPosition + mvPosition.xyz * mat3(viewMatrix);\n#endif\n';
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying vec3 vFogW;
    #ifdef FOG_EXP2
    uniform float fogDensity;
    #else
    uniform float fogNear, fogFar;
    #endif
    float yardFog(vec3 w){ vec3 d=w-cameraPosition; float l=length(d);
    #ifdef FOG_EXP2
      const float b=.032; float dy=d.y*b; float k=abs(dy)>1e-3?(1.-exp(-dy))/dy:1.; return 1.-exp(-l*fogDensity*(.22+min(k*exp(-b*max(cameraPosition.y,0.)),2.)));
    #else
      return smoothstep(fogNear,fogFar,l);
    #endif
    }
  #endif\n`;
  C.fog_fragment = `#ifdef USE_FOG
    { float ff=yardFog(vFogW); vec3 fd=normalize(vFogW-cameraPosition); gl_FragColor.rgb=mix(gl_FragColor.rgb, fogColor*(1.+1.3*pow(max(dot(fd,vec3(.53,.5,.68)),0.),5.)), ff); }
  #endif\n`;
}

// тайловый шум: R,G — два поля fbm, B,A — градиент R
export function noiseTexture(rng) {
  const N = 256, f = [new Float32Array(N * N), new Float32Array(N * N)];
  for (const F of f) for (let o = 0, c = 4, a = .5; o < 6; o++, c *= 2, a *= .5) {
    const g = new Float32Array(c * c); for (let i = 0; i < g.length; i++) g[i] = rng();
    for (let y = 0; y < N; y++) { const v = y / N * c, y0 = v | 0, y1 = (y0 + 1) % c; let t = v - y0; t = t * t * (3 - 2 * t);
      for (let x = 0; x < N; x++) { const u = x / N * c, x0 = u | 0, x1 = (x0 + 1) % c; let s = u - x0; s = s * s * (3 - 2 * s);
        F[y * N + x] += a * ((g[y0 * c + x0] * (1 - s) + g[y0 * c + x1] * s) * (1 - t) + (g[y1 * c + x0] * (1 - s) + g[y1 * c + x1] * s) * t); } }
  }
  const d = new Uint8Array(N * N * 4), at = (x, y) => f[0][((y + N) % N) * N + (x + N) % N];
  const b = (v) => Math.max(0, Math.min(255, v * 255));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; d[i * 4] = b((f[0][i] - .5) * 1.7 + .5); d[i * 4 + 1] = b((f[1][i] - .5) * 1.7 + .5); d[i * 4 + 2] = b(.5 + (at(x + 1, y) - at(x - 1, y)) * 5); d[i * 4 + 3] = b(.5 + (at(x, y + 1) - at(x, y - 1)) * 5); }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  t.sample = (u, v) => f[0][((Math.floor(v * N) % N + N) % N) * N + (Math.floor(u * N) % N + N) % N]; return t;
}

export function createShared(G) {
  return {
    uN: { value: noiseTexture(G.rng) }, uTime: { value: 0 }, uWet: { value: .5 }, uRain: { value: 0 }, uLit: { value: .45 }, uDay: { value: 0 }, uFlash: { value: 0 },
    uLP: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -99, 0, 1)) }, uLC: { value: Array.from({ length: NL }, () => new V3()) }, uArena: { value: new THREE.Vector4(60, 59, 19, 17) }, uRoof: { value: null },
  };
}
export const LAMP_PARS = `uniform vec4 uLP[${NL}]; uniform vec3 uLC[${NL}]; uniform vec4 uArena;
  float lampAtt(float d,float r){ float q=d/r; q*=q; q=clamp(1.-q*q,0.,1.); return q*q/max(d*d,.01); }
  bool inArena(vec3 w){ return abs(w.x-uArena.x)<uArena.z-.4 && abs(w.z-uArena.y)<uArena.w-.4 && w.y<14.7; }`;
// освещение лампами для вершинных эффектов (дождь, пар)
export const LAMP_VERT = `vec3 lampSum(vec3 w){ vec3 s=vec3(0.); bool a=inArena(w); for(int i=0;i<${NL};i++){ if((i<3)!=a) continue; float d=distance(w,uLP[i].xyz); if(d<uLP[i].w) s+=uLC[i]*lampAtt(d,uLP[i].w); } return s; }`;

const KIND = {
  matte: `float dr=texture2D(uN,vec2(dUV.x*.21,dUV.y*.013)).g; diffuseColor.rgb*=mix(.55,1.3,n1.r*.45+n2.r*.55); diffuseColor.rgb*=1.-.38*(1.-up)*smoothstep(.5,.78,dr);`,
  brick: `vec2 bq=vec2(dUV.x/.82,dUV.y/.34); bq.x+=.5*mod(floor(bq.y),2.); vec2 bi=floor(bq),bf=fract(bq); float bw=fwidth(bq.y)*1.2; float mo=max(1.-smoothstep(.0,.08+bw,min(bf.y,1.-bf.y)),1.-smoothstep(.0,.035+bw*.5,min(bf.x,1.-bf.x)))*(1.-smoothstep(.25,.9,bw))*(1.-up); float bh=fract(sin(dot(bi,vec2(12.98,78.2)))*43758.5); diffuseColor.rgb*=mix(1.,.72+.55*bh,1.-smoothstep(.3,1.,bw)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.115,.11),mo*.75); diffuseColor.rgb*=mix(.5,1.3,n1.r*.4+n2.r*.6);`,
  metal: `float ru=smoothstep(.52,.75,n1.r*.6+n2.g*.55); diffuseColor.rgb=mix(diffuseColor.rgb*mix(.75,1.15,n1.g),vec3(.15,.055,.022)*(.6+n1.r),ru*.8); rk=ru*.4;`,
  corr: `float cr=sin((abs(gN.x)>.7&&abs(gN.y)<.3?vFogW.z:(abs(gN.z)>.7?vFogW.x:vFogW.z))*9.); float ru=smoothstep(.5,.72,n1.r*.55+n2.g*.6); diffuseColor.rgb*=.8+.25*cr; diffuseColor.rgb=mix(diffuseColor.rgb*mix(.75,1.15,n1.g),vec3(.16,.06,.025)*(.6+n1.r),ru*.75); rk=ru*.4;`,
  wood: `float wg=texture2D(uN,vec2(dUV.x*.9,dUV.y*.05)).r; diffuseColor.rgb*=mix(.45,1.35,wg)*mix(.75,1.15,n2.r);`,
  bark: `float wg=texture2D(uN,vec2((vFogW.x+vFogW.z)*.6,vFogW.y*.09)).r; diffuseColor.rgb*=mix(.4,1.5,wg);`,
  cloth: `diffuseColor.rgb*=mix(.8,1.1,n1.r);`, plain: ``,
};
// Общий «улучшатель» стандартного материала
export function patch(S, mat, kind, o = {}) {
  mat.customProgramCacheKey = () => 'yard_' + kind + (o.key || '');
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, S, o.uniforms || {});
    if (o.vert) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;' + (o.vertPars || ''));
    if (o.vert) sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + o.vert);
    let f = sh.fragmentShader;
    f = f.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\nuniform sampler2D uN; uniform float uTime,uWet,uRain,uLit,uDay,uFlash; ${LAMP_PARS} ${o.pars || ''}`);
    f = f.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 gN=normalize((vec4(vNormal,0.)*viewMatrix).xyz); vec2 dUV=abs(gN.y)>.6?vFogW.xz:(abs(gN.x)>abs(gN.z)?vFogW.zy:vFogW.xy);
      vec4 n1=texture2D(uN,dUV*.13), n2=texture2D(uN,dUV*.021+.37); float up=smoothstep(.45,.9,gN.y), rk=0.; vec3 bump=vec3(0.);
      ${KIND[kind] || ''} ${o.color || ''}
      ${o.noWet ? (o.key === 'ground' ? '' : 'float wt=0.;') : `diffuseColor.rgb*=mix(.5,1.,smoothstep(-.2,1.3,vFogW.y)); float wt=inArena(vFogW)?.12:uWet*(.3+.7*up); diffuseColor.rgb*=1.-.32*wt;`}`);
    f = f.replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness+rk; roughnessFactor=mix(roughnessFactor,.16+.3*n1.g,wt*.75); ${o.rough || ''}`);
    f = f.replace('#include <normal_fragment_maps>', `{ vec2 gr=(n1.ba-.5)*${(o.bump ?? .55).toFixed(2)}*(1.-.6*wt*up); vec3 wb=abs(gN.y)>.6?vec3(-gr.x,0.,-gr.y):(abs(gN.x)>abs(gN.z)?vec3(0.,-gr.y,-gr.x):vec3(-gr.x,-gr.y,0.)); normal=normalize(normal+(viewMatrix*vec4(wb+bump,0.)).xyz); } ${o.normal || ''}`);
    f = f.replace('#include <lights_fragment_end>', `{ bool ia=inArena(vFogW+gN*.6); IncidentLight dl; dl.visible=true;
      for(int i=0;i<${NL};i++){ if((i<3)!=ia) continue; vec3 L=uLP[i].xyz-vFogW; float d2=dot(L,L), r=uLP[i].w; if(d2>r*r) continue; float d=sqrt(d2); L/=d; dl.direction=(viewMatrix*vec4(L,0.)).xyz; dl.color=uLC[i]*lampAtt(d,r); if(dl.color.r+dl.color.g+dl.color.b<.002) continue;
        RE_Direct(dl,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); } if(ia) reflectedLight.indirectDiffuse*=.55; }
      #include <lights_fragment_end>`);
    if (o.emit) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + o.emit);
    if (o.out) f = f.replace('#include <opaque_fragment>', o.out + '\n#include <opaque_fragment>');
    sh.fragmentShader = f;
  };
  return mat;
}

export function createKit(G, S) {
  const T = THREE, phys = G.phys, std = (kind, p, o) => patch(S, new T.MeshStandardMaterial({ vertexColors: true, ...p }), kind, o);
  const grid = document.createElement('canvas'); grid.width = grid.height = 64; { const c = grid.getContext('2d'); c.strokeStyle = '#fff'; c.lineWidth = 7; c.beginPath(); c.moveTo(0, 0); c.lineTo(64, 64); c.moveTo(64, 0); c.lineTo(0, 64); c.moveTo(-4, 60); c.lineTo(4, 68); c.moveTo(60, 68); c.lineTo(68, 60); c.stroke(); }
  const gt = new T.CanvasTexture(grid); gt.wrapS = gt.wrapT = T.RepeatWrapping; gt.anisotropy = 4;
  const mats = {
    matte: std('matte', { roughness: .92 }), brick: std('brick', { roughness: .9 }), metal: std('metal', { roughness: .5, metalness: .45 }), corr: std('corr', { roughness: .5, metalness: .4 }), wood: std('wood', { roughness: .85 }), bark: std('bark', { roughness: .95 }),
    cloth: std('cloth', { roughness: .95, side: T.DoubleSide }, { key: 'w', vertPars: '', vert: 'float cw=1.-uv.y; transformed.z+=sin(uTime*1.7+position.x*.9+position.y*.6)*.22*cw; transformed.x+=sin(uTime*1.3+position.z)*.12*cw;' }),
    grid: std('plain', { roughness: .5, metalness: .5, map: gt, transparent: true, depthWrite: false, side: T.DoubleSide }, { key: 'g' }),
    car: std('plain', { roughness: .28, metalness: .35 }, { key: 'car', bump: .12 }),
    glow: new T.MeshBasicMaterial({ vertexColors: true }),
    glass: std('plain', { roughness: .08, metalness: .2 }, { key: 'gl', noWet: true, bump: .05 }),
  };
  const SURF = { matte: 'concrete', brick: 'concrete', metal: 'metal', corr: 'metal', wood: 'wood', bark: 'wood', cloth: 'cloth', grid: 'metal', glow: 'glass', glass: 'glass' };
  const buckets = new Map(), cols = [], plats = [], covers = [], insts = new Map(), props = [], cc = new Map();
  let B = new T.Matrix4(), yaw = 0; const stack = [];
  const M = new T.Matrix4(), W = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new V3(), SC = new V3(), NM = new T.Matrix3(), v = new V3();
  const color = (c) => { if (c && c.isColor) return c; let k = cc.get(c); if (!k) cc.set(c, k = new T.Color(c)); return k; };
  const gBox = new T.BoxGeometry(1, 1, 1), cyls = new Map();
  const kit = {
    mats, cols, plats, covers, props, insts, S,
    at(x, y, z, ry, fn) { stack.push([B, yaw]); B = B.clone().multiply(new T.Matrix4().makeRotationY(ry).setPosition(x, y, z)); yaw += ry; const r = fn(); [B, yaw] = stack.pop(); return r; },
    world(x, y, z) { return new V3(x, y, z).applyMatrix4(B); }, get yaw() { return yaw; },
    push(mat, geo, m, col, k = 1) {
      const key = mat + '|' + (mat === 'matte' || mat === 'metal' ? (m.elements[12] > 0 ? 1 : 0) + (m.elements[14] > 0 ? 2 : 0) : 0); let b = buckets.get(key); if (!b) buckets.set(key, b = { mat, p: [], n: [], c: [], u: [], i: [] });
      const p = geo.attributes.position, n = geo.attributes.normal, u = geo.attributes.uv, o = b.p.length / 3, c = color(col), vc = geo.attributes.color, e = m.elements; NM.getNormalMatrix(m);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i); b.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
        v.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(NM).normalize(); b.n.push(v.x, v.y, v.z); b.u.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
        vc ? b.c.push(c.r * k * vc.getX(i), c.g * k * vc.getY(i), c.b * k * vc.getZ(i)) : b.c.push(c.r * k, c.g * k, c.b * k);
      }
      if (geo.index) for (let i = 0; i < geo.index.count; i++) b.i.push(o + geo.index.getX(i)); else for (let i = 0; i < p.count; i++) b.i.push(o + i);
    },
    mat(x, y, z, sx, sy, sz, o) { return M.compose(P.set(x, y, z), Q.setFromEuler(E.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), SC.set(sx, sy, sz)).premultiply(B); },
    _col(type, w, h, d, o, mat) { // учёт для навы и дождя
      W.copy(M).decompose(P, Q, SC); const pos = P.clone(), quat = Q.clone(), tilt = Math.abs(o.rx || 0) + Math.abs(o.rz || 0) > .01, p = { pos, quat, surface: o.surface || SURF[mat], kind: o.kind, climb: o.climb, ref: o.ref };
      const c = type === 'box' ? phys.addBox({ ...p, size: { x: w, y: h, z: d } }) : phys.addCylinder({ ...p, radius: w / 2, height: h });
      let r = { x: pos.x, z: pos.z, hw: w / 2, hd: d / 2, y0: pos.y - h / 2, y1: pos.y + h / 2, a: yaw + (o.ry || 0) };
      if (tilt) { const e = new T.Matrix4().makeRotationFromQuaternion(quat).elements, f = (i) => (Math.abs(e[i]) * w + Math.abs(e[i + 4]) * h + Math.abs(e[i + 8]) * d) / 2; const hy = f(1); r = { x: pos.x, z: pos.z, hw: f(0), hd: f(2), y0: pos.y - hy, y1: pos.y + hy, a: 0 }; }
      r.cos = Math.cos(r.a); r.sin = Math.sin(r.a); r.col = c; if (o.block !== false) cols.push(r); if (o.nav) plats.push({ ...r, y: r.y1 }); return c;
    },
    // y — НИЗ коробки. o: c:false без коллайдера, v:false невидимый, nav — по верху ходят ИИ
    box(mat, x, y, z, w, h, d, col, o = {}) { kit.mat(x, y + h / 2, z, w, h, d, o); if (o.v !== false) kit.push(mat, gBox, M, col, o.k); if (o.c !== false) return kit._col('box', w, h, d, o, mat); },
    cyl(mat, x, y, z, r0, r1, h, seg, col, o = {}) { // r0 верх, r1 низ; y — центр при наклоне, низ без наклона
      const tilt = o.rx || o.rz, key = [r0, r1, h, seg, o.open ? 1 : 0].join(); let g = cyls.get(key); if (!g) cyls.set(key, g = new T.CylinderGeometry(r0, r1, h, seg, 1, !!o.open));
      kit.mat(x, tilt ? y : y + h / 2, z, 1, 1, 1, o); if (o.v !== false) kit.push(mat, g, M, col, o.k); if (o.c !== false) { const r = Math.max(r0, r1) * 2; return kit._col('cyl', r, h, r, o, mat); }
    },
    // цилиндр между двумя точками (локальные координаты)
    rod(mat, a, b, r, seg, col, o = {}) { const d = new V3().subVectors(b, a), l = d.length(), g = new T.CylinderGeometry(o.r2 ?? r, r, l, seg, 1, true); Q.setFromUnitVectors(v.set(0, 1, 0), d.divideScalar(l)); M.compose(P.addVectors(a, b).multiplyScalar(.5), Q, SC.set(1, 1, 1)).premultiply(B); kit.push(mat, g, M, col, o.k); if (o.c) kit._col('cyl', r * 2, l, r * 2, { ...o, rx: 1 }, mat); },
    geo(mat, g, x, y, z, col, o = {}) {
      kit.mat(x, y, z, o.s || 1, o.sy || o.s || 1, o.s || 1, o); if (o.v !== false) kit.push(mat, g, M, col, o.k);
      if (o.mesh) { const q = g.clone().applyMatrix4(M); phys.addMesh(q, { surface: o.surface || SURF[mat], kind: o.kind, climb: o.climb }); q.computeBoundingBox(); const b = q.boundingBox; if (o.block !== false) cols.push({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2, hw: (b.max.x - b.min.x) / 2, hd: (b.max.z - b.min.z) / 2, y0: b.min.y, y1: b.max.y, a: 0, cos: 1, sin: 0 }); }
    },
    plane(mat, x, y, z, w, h, col, o = {}) { const g = new T.PlaneGeometry(w, h, o.sx || 1, 1); if (o.uv) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / o.uv, u.getY(i) * h / o.uv); } kit.mat(x, y, z, 1, 1, 1, o); kit.push(mat, g, M, col, o.k); },
    plat(x, y, z, w, d) { kit.mat(x, y, z, 1, 1, 1, {}); const p = new V3().setFromMatrixPosition(M); plats.push({ x: p.x, z: p.z, y: p.y, hw: w / 2, hd: d / 2, a: yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) }); },
    cover(x, y, z, w, h, d) { const p = kit.world(x, y, z); covers.push({ x: p.x, y0: p.y, y1: p.y + h, z: p.z, hw: w / 2, hd: d / 2, cos: Math.cos(yaw), sin: Math.sin(yaw) }); },
    defInst(name, geo, mat, o = {}) { insts.set(name, { geo, mat, o, m: [], c: [] }); },
    inst(name, x, y, z, col = 0xffffff, o = {}) { const I = insts.get(name); I.m.push(kit.mat(x, y, z, o.sx || o.s || 1, o.sy || o.s || 1, o.sz || o.s || 1, o).clone()); I.c.push(color(col).clone().multiplyScalar(o.k || 1)); return I.m.length - 1; },
    prop(type, x, y, z, ry = G.rng() * 6.28) { props.push({ type, pos: kit.world(x, y, z), rotY: ry + yaw }); },
    build() {
      const out = { inst: {} };
      for (const [key, b] of buckets) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3)); if (b.mat === 'grid' || b.mat === 'cloth') g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2)); g.setIndex(b.i);
        const m = new T.Mesh(g, mats[b.mat]); const nos = b.mat === 'glow' || b.mat === 'glass' || b.mat === 'grid'; m.castShadow = !nos; m.receiveShadow = b.mat !== 'glow'; m.matrixAutoUpdate = false; m.name = 'yard_' + key; G.scene.add(m); (out[b.mat] ||= []).push(m); }
      for (const [name, I] of insts) { if (!I.m.length) continue; const m = new T.InstancedMesh(I.geo, I.mat, I.m.length); I.m.forEach((q, i) => { m.setMatrixAt(i, q); m.setColorAt(i, I.c[i]); }); m.castShadow = I.o.shadow !== false; m.receiveShadow = I.o.shadow !== false; m.computeBoundingSphere(); m.name = 'yardi_' + name; m.matrixAutoUpdate = false; G.scene.add(m); out.inst[name] = m; }
      buckets.clear(); return out;
    },
  };
  // точка внутри прямоугольника коллайдера (с запасом)
  kit.hit = (c, x, z, m) => { const dx = x - c.x, dz = z - c.z; return Math.abs(dx * c.cos - dz * c.sin) < c.hw + m && Math.abs(dx * c.sin + dz * c.cos) < c.hd + m; };
  // пройти по клеткам карты (n×n на двор), которые накрывает коллайдер
  kit.raster = (n, margin, filter, fn) => { const s = HALF * 2 / n; for (const c of cols) { if (!filter(c)) continue; const r = Math.hypot(c.hw, c.hd) + margin, rx = Math.abs(c.sin) < .01 ? c.hw + margin : r, rz = Math.abs(c.sin) < .01 ? c.hd + margin : r; const x0 = Math.max(0, Math.ceil((c.x - rx + HALF) / s - .5)), x1 = Math.min(n - 1, Math.floor((c.x + rx + HALF) / s - .5)), z0 = Math.max(0, Math.ceil((c.z - rz + HALF) / s - .5)), z1 = Math.min(n - 1, Math.floor((c.z + rz + HALF) / s - .5)); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (kit.hit(c, (x + .5) * s - HALF, (z + .5) * s - HALF, margin)) fn(z * n + x, c); } };
  return kit;
}
