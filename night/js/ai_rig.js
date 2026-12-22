// Процедурные скелетные модели одним draw call: лофты + жёсткие/плавные веса. Собака, босс, запасной кот, люди.
import * as THREE from 'three';
import { mergeGeometries } from 'three/bgu';
import { clamp, damp } from './core.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), C = new THREE.Color(), PI = Math.PI;
const lerp = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t);

export class Skin {
  constructor() { this.bones = []; this.map = {}; this.geos = []; }
  bone(name, parent, x, y, z) {
    const b = new THREE.Bone(), p = parent ? this.map[parent] : null; b.name = name; b.abs = V(x, y, z); b.position.copy(b.abs); if (p) { b.position.sub(p.abs); p.add(b); }
    b.rest = b.position.clone(); b.i = this.bones.length; this.bones.push(b); this.map[name] = b; return b;
  }
  // геометрия в абсолютных координатах позы покоя; bind(x,y,z) -> имя кости | [имя, имя, вес второй]; color: число | (x,y,z)=>Color
  put(geo, bind, color) {
    const g = geo.index ? geo : geo, p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), col = new Float32Array(n * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.index) g.setIndex([...Array(n).keys()]);
    if (typeof color !== 'function') C.set(color);
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), b = typeof bind === 'function' ? bind(x, y, z) : bind;
      if (typeof b === 'string') { si[i * 4] = this.map[b].i; sw[i * 4] = 1; } else { const w = clamp(b[2], 0, 1); si[i * 4] = this.map[b[0]].i; si[i * 4 + 1] = this.map[b[1]].i; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; }
      const c = typeof color === 'function' ? color(x, y, z) : C; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geos.push(g); return this;
  }
  ball(bind, color, x, y, z, rx, ry = rx, rz = rx, rot = null, seg = 14) {
    const g = new THREE.SphereGeometry(1, seg, Math.max(6, seg * .7 | 0)); g.scale(rx, ry, rz); if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot))); g.translate(x, y, z); return this.put(g, bind, color);
  }
  geo(g, bind, color, pos, rot) { if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot))); g.translate(...pos); return this.put(g, bind, color); }
  // st: [[x,y,z,rx,ry]…]; сглаживается Катмулл-Ромом
  loft(st, bind, color, { seg = 14, sub = 3, ref = null } = {}) {
    const pos = [], idx = [], P = [], R = [];
    const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let i = 0; i < st.length - 1; i++) for (let s = 0; s < sub; s++) { const A = st[Math.max(0, i - 1)], B = st[i], D = st[i + 1], E = st[Math.min(st.length - 1, i + 2)], t = s / sub; P.push(V(cr(A[0], B[0], D[0], E[0], t), cr(A[1], B[1], D[1], E[1], t), cr(A[2], B[2], D[2], E[2], t))); R.push([Math.max(.002, cr(A[3], B[3], D[3], E[3], t)), Math.max(.002, cr(A[4], B[4], D[4], E[4], t))]); }
    const L = st[st.length - 1]; P.push(V(L[0], L[1], L[2])); R.push([L[3], L[4]]);
    const T = V(0, 0, 0), S = V(0, 0, 0), U = V(0, 0, 0), all = V(0, 0, 0).subVectors(P[P.length - 1], P[0]).normalize(), rf = ref || (Math.abs(all.y) > .7 ? V(0, 0, 1) : V(0, 1, 0));
    const ring = (p, r, k) => { for (let j = 0; j < seg; j++) { const a = j / seg * PI * 2, c = Math.cos(a) * r[0] * k, s = Math.sin(a) * r[1] * k; pos.push(p.x + S.x * c + U.x * s, p.y + S.y * c + U.y * s, p.z + S.z * c + U.z * s); } };
    const n = P.length, rows = [];
    for (let i = 0; i < n; i++) {
      T.subVectors(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(); S.crossVectors(rf, T).normalize(); U.crossVectors(T, S);
      const r = Math.min(R[i][0], R[i][1]);
      if (i === 0) for (const [k, o] of [[.03, .8], [.6, .62], [.88, .3]]) { rows.push(1); ring(P[0].clone().addScaledVector(T, -r * o), R[0], k); }
      rows.push(1); ring(P[i], R[i], 1);
      if (i === n - 1) for (const [k, o] of [[.88, .3], [.6, .62], [.03, .8]]) { rows.push(1); ring(P[i].clone().addScaledVector(T, r * o), R[i], k); }
    }
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return this.put(g, bind, color);
  }
  build(mat, r = 3) {
    const g = mergeGeometries(this.geos), m = new THREE.SkinnedMesh(g, mat); m.add(this.bones[0]); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(this.bones));
    m.boundingSphere = new THREE.Sphere(V(0, r * .5, 0), r); m.castShadow = true; m.receiveShadow = true; this.geos = null; return m;
  }
}

const NOISE = `float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
// материал с мелкой фактурой (ткань/шерсть), координаты позы покоя, чтобы узор не плавал
export function furMat({ scale = [30, 9, 9], amp = .5, rough = .95, extra = null, rim = .25 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 }); m.uniforms2 = { uFlash: { value: 0 }, uTime: { value: 0 }, uHeat: { value: 1 }, uFade: { value: 1 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, m.uniforms2);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;uniform float uFlash,uTime,uHeat,uFade;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat fn=n3(vRest*vec3(${scale.map(v => v.toFixed(1)).join(',')}))*.65+n3(vRest*vec3(${scale.map(v => (v * 2.7).toFixed(1)).join(',')}))*.35;diffuseColor.rgb*=mix(1.,.45+fn*1.1,${amp.toFixed(2)});`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nfloat rimv=pow(1.-saturate(dot(normalize(vNormal),normalize(vViewPosition))),3.);totalEmissiveRadiance+=diffuseColor.rgb*rimv*${rim.toFixed(2)}+vec3(uFlash);\n${extra || ''}`);
  };
  m.customProgramCacheKey = () => 'fur' + scale + amp + rim + (extra || ''); return m;
}
export const LAVA = `float lw=n3(vRest*2.2)*2.;float a1=abs(n3(vRest*3.4+lw)-.5),a2=abs(n3(vRest*7.5+lw*1.4+4.)-.5);
float pulse=.65+.35*sin(uTime*2.3+vRest.z*3.+vRest.y*2.);float ck=smoothstep(.026,.0,a1)+.5*smoothstep(.026,.0,a2)*smoothstep(.2,.02,a1);float deep=smoothstep(.13,.0,a1);
totalEmissiveRadiance=(mix(vec3(1.,.07,.008),vec3(1.,.36,.06),ck)*(ck*4.6+deep*.30)*pulse*uHeat+vec3(1.,.25,.05)*rimv*.10*uHeat+vec3(uFlash)*vec3(1.,.5,.2))*uFade;`;

// угол поворота вокруг X, чтобы -Y смотрел по (dy,dz)
const aim = (dy, dz) => Math.atan2(-dz, -dy);
// 2-костная ИК в плоскости YZ; bend=+1 колено вперёд (+z)
function ik(hy, hz, ty, tz, l1, l2, bend, out) {
  let dy = ty - hy, dz = tz - hz, d = Math.hypot(dy, dz); const mx = (l1 + l2) * .995; if (d > mx) { dy *= mx / d; dz *= mx / d; d = mx; } d = Math.max(d, Math.abs(l1 - l2) + .01);
  const base = aim(dy, dz), k = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)); const a1 = base - k * bend;
  const ky = hy - Math.cos(a1) * l1, kz = hz - Math.sin(a1) * l1; out[0] = a1; out[1] = aim(hy + dy - ky, hz + dz - kz); return out;
}

// ---------- ЧЕТВЕРОНОГИЙ ----------
// p: размеры в мировых единицах; type: 'cat'|'dog'|'boss'
export function createQuad(p, mat) {
  const o = { sh: .55, L: .62, chest: .15, hip: .13, neck: .16, head: .13, muzzle: .07, leg: .045, tail: .6, tailR: .035, ear: 'cat', color: () => C.set(0x888888), eye: 0xaaff66, eyeI: 2, ...p };
  const s = new Skin(), hy = o.sh, zF = o.L * .42, zB = -o.L * .45, nk = o.neck, hx = 0, HZ = zF + nk * 1.15, HY = hy + nk * .95, r = o.head;
  s.bone('body', null, 0, hy, 0); s.bone('pelvis', 'body', 0, hy, -o.L * .12); s.bone('chest', 'body', 0, hy, o.L * .1); s.bone('neck', 'chest', 0, hy + .02, zF); s.bone('head', 'neck', 0, HY, HZ); s.bone('jaw', 'head', 0, HY - r * .35, HZ + r * .3);
  for (const [n, x] of [['L', 1], ['R', -1]]) s.bone('ear' + n, 'head', x * r * .6, HY + r * .7, HZ - r * .1);
  const tn = 5; for (let i = 0; i < tn; i++) s.bone('t' + i, i ? 't' + (i - 1) : 'pelvis', 0, hy + o.hip * .5, zB - o.hip * .6 - i * o.tail / tn);
  const wF = o.chest * .58, wB = o.hip * .62, lf = [hy * .42, hy * .40, hy * .18], lb = [hy * .37, hy * .36, hy * .27], legs = [];
  for (const [n, x, z, par, l, fr] of [['FL', wF, zF, 'chest', lf, 1], ['FR', -wF, zF, 'chest', lf, 1], ['BL', wB, zB, 'pelvis', lb, 0], ['BR', -wB, zB, 'pelvis', lb, 0]]) {
    s.bone(n + 0, par, x, hy, z); s.bone(n + 1, n + 0, x, hy - l[0], z); s.bone(n + 2, n + 1, x, hy - l[0] - l[1], z); s.bone(n + 3, n + 2, x, 0.02, z);
    const R = o.leg, y1 = hy - l[0], y2 = y1 - l[1], jw = R * 1.4, k = fr ? 1.75 : 2.35;
    const bind = (_, y) => y > y1 + jw ? n + 0 : y > y1 - jw ? [n + 0, n + 1, (y1 + jw - y) / (2 * jw)] : y > y2 + jw ? n + 1 : y > y2 - jw ? [n + 1, n + 2, (y2 + jw - y) / (2 * jw)] : n + 2;
    s.loft([[x * .75, hy + R * .8, z, R * k * .8, R * k * 1.2], [x, hy - l[0] * .45, z, R * k * .72, R * k], [x, y1, z, R * 1.15, R * 1.35], [x, y1 - l[1] * .5, z, R * .95, R * 1.08], [x, y2, z, R * .82, R * .9], [x, .05, z, R * .85, R * .85]], bind, o.color, { seg: 10 });
    s.ball(n + 3, o.color, x, R * .75, z + R * .55, R * 1.18, R * .8, R * 1.6, null, 10);
    if (o.claw) for (const q of [-.6, 0, .6]) s.geo(new THREE.ConeGeometry(R * .22, R * 1.1, 5), n + 3, o.claw, [x + q * R, R * .4, z + R * 2.2], [PI / 2 + .3, 0, 0]);
  }
  const zp = -o.L * .12, zc = o.L * .1; // туловище
  s.loft([[0, hy + o.hip * .15, zB - o.hip * .65, o.hip * .55, o.hip * .6], [0, hy + o.hip * .1, zB, o.hip, o.hip * 1.08], [0, hy + (o.belly ?? 0) * -.3, zp, o.hip * .98 + (o.belly || 0) * .4, o.hip * 1 + (o.belly || 0) * .5], [0, hy - o.chest * .1, zc, o.chest * .98, o.chest * 1.08], [0, hy - o.chest * .1, zF * .85, o.chest, o.chest * 1.18], [0, hy + o.chest * .1, zF + o.chest * .55, o.chest * .68, o.chest * .8]],
    (x, y, z) => ['pelvis', 'chest', smooth(clamp((z - zp + .06 * o.L) / (zc - zp + .12 * o.L), 0, 1))], o.color, { seg: 20, sub: 4 });
  const nr = o.neckR || r * .78; s.loft([[0, hy - o.chest * .05, zF * .8, nr * 1.35, nr * 1.5], [0, hy + nk * .35, zF + nk * .45, nr * 1.1, nr * 1.25], [0, HY - r * .1, HZ - r * .25, nr * .95, nr]], (x, y, z) => z < zF + nk * .3 ? ['chest', 'neck', smooth(clamp((z - zF * .8) / (nk * .3 + zF * .2), 0, 1))] : ['neck', 'head', smooth(clamp((z - zF - nk * .55) / (nk * .6), 0, 1))], o.color, { seg: 16 });
  const mz = o.muzzle; // голова
  s.loft([[0, HY + r * .02, HZ - r * .72, r * .62, r * .6], [0, HY + r * .08, HZ - r * .15, r * 1.02, r * .92], [0, HY + r * .02, HZ + r * .42, r * .86, r * .74], [0, HY - r * .2, HZ + r * .72, r * .5, r * .42], [0, HY - r * .26, HZ + r * .72 + mz, r * .4, r * .32]], 'head', o.color, { seg: 18, sub: 4 });
  for (const x of [1, -1]) s.ball('head', o.lip || o.color, x * r * .2, HY - r * .36, HZ + r * .72 + mz * .85, r * .26, r * .22, r * .3, null, 10);
  s.loft([[0, HY - r * .5, HZ + r * .25, r * .38, r * .16], [0, HY - r * .56, HZ + r * .6, r * .32, r * .13], [0, HY - r * .54, HZ + r * .7 + mz * .85, r * .2, r * .1]], 'jaw', o.color, { seg: 10 });
  s.ball('head', o.nose ?? 0x1a1010, 0, HY - r * .08, HZ + r * .98 + mz, r * .17, r * .12, r * .12, null, 8);
  for (const x of [1, -1]) {
    const n = 'ear' + (x > 0 ? 'L' : 'R');
    if (o.ear === 'cat') { s.geo(new THREE.ConeGeometry(r * .42, r * .85, 8).scale(1, 1, .45), n, o.color, [x * r * .56, HY + r * 1.05, HZ - r * .08], [.05, 0, -x * .28]); s.geo(new THREE.ConeGeometry(r * .26, r * .6, 6).scale(1, 1, .3), n, o.earIn || 0x7a4a48, [x * r * .56, HY + r * 1.02, HZ + r * .06], [.05, 0, -x * .28]); }
    else { s.loft([[x * r * .5, HY + r * .8, HZ - r * .15, r * .3, r * .12], [x * r * .78, HY + r * 1.15, HZ - r * .1, r * .32, r * .1], [x * r * 1.05, HY + r * 1.0, HZ + r * .12, r * .26, r * .07], [x * r * 1.2, HY + r * .62, HZ + r * .28, r * .1, r * .04]], n, o.earC || o.color, { seg: 8 }); }
    s.ball('head', 0x0a0808, x * r * .47, HY + r * .22, HZ + r * .56, r * .2, r * .17, r * .15, null, 10); // оправа глаза
    s.ball('head', o.color, x * r * .5, HY + r * .43, HZ + r * .48, r * .3, r * .12, r * .24, [0, 0, x * .25], 8); // бровь
    if (o.fangs) s.geo(new THREE.ConeGeometry(r * .07, r * .34, 6), 'head', 0xe8dcc0, [x * r * .24, HY - r * .52, HZ + r * .75 + mz * .8], [PI, 0, 0]);
  }
  s.loft(Array.from({ length: tn + 1 }, (_, i) => { const k = i / tn, R = o.tailR * (o.bushy ? .8 + Math.sin(k * PI) * 1.1 : 1.15 - k * .35); return [0, hy + o.hip * .5, zB - o.hip * .5 - k * o.tail, R, R]; }), (x, y, z) => { const k = clamp((zB - o.hip * .6 - z) / (o.tail / tn), 0, tn - .01), i = Math.floor(k); return i ? ['t' + (i - 1), 't' + i, clamp((k - i) * 2 + .5, 0, 1)] : ['pelvis', 't0', clamp(k * 2 + .3, 0, 1)]; }, o.color, { seg: 9 });
  if (o.extra) o.extra(s, { HY, HZ, r, hy, zF, zB });
  const mesh = s.build(mat, hy * 3.4), g = new THREE.Group(); g.add(mesh); const B = s.map;
  // глаза отдельным светящимся мешем (HDR)
  const eg = [1, -1].map(x => new THREE.SphereGeometry(r * .13, 10, 8).scale(1, o.ear === 'cat' ? 1 : .9, .6).translate(x * r * .48, r * .22, r * .66)), eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(o.eye).multiplyScalar(o.eyeI) });
  const eyes = new THREE.Mesh(mergeGeometries(eg), eyeMat); B.head.add(eyes);
  const pup = new THREE.Mesh(mergeGeometries([1, -1].map(x => new THREE.SphereGeometry(r * .07, 6, 6).scale(o.ear === 'cat' ? .4 : .9, 1, .5).translate(x * r * .48, r * .22, r * .725))), new THREE.MeshBasicMaterial({ color: 0x050303 })); B.head.add(pup);
  const mouth = new THREE.Object3D(); mouth.position.set(0, -r * .5, r * .9 + mz); B.head.add(mouth);
  let ph = Math.random(), t = Math.random() * 9, flash = 0; const S = { low: 0, lie: 0, pitch: 0, run: 0, rear: 0, air: 0, jaw: 0, hy: 0, hx: 0, turn: 0, droop: 0, y: 0, atk: 0 }, out = [0, 0], q = V(0, 0, 0);
  const NAMES = [['FL', lf, zF, wF, 1, .25, .5], ['FR', lf, zF, -wF, 1, .75, .62], ['BL', lb, zB, wB, 0, 0, 0], ['BR', lb, zB, -wB, 0, .5, .12]];
  return {
    group: g, mesh, mat, bones: B, eyes, eyeMat, mouth, opts: o,
    headPos: (v) => B.head.getWorldPosition(v), flash() { flash = 1; }, setGhost(a) { mat.transparent = a < 1; mat.opacity = a; },
    dispose() { g.removeFromParent(); mesh.geometry.dispose(); mat.dispose(); mesh.skeleton.dispose(); eyes.geometry.dispose(); eyeMat.dispose(); },
    // m: контракт рига + rear (подъём на задние 0..1), jaw 0..1
    update(dt, m) {
      t += dt; flash = Math.max(0, flash - dt * 5); mat.uniforms2 && (mat.uniforms2.uFlash.value = flash * .8, mat.uniforms2.uTime.value = t);
      const st = m.state || 'idle', v = m.vel ? Math.hypot(m.vel.x, m.vel.z) : 0, k = (a, b, c = 10) => S[a] = damp(S[a], b, c, dt), air = st === 'jump' || st === 'fall' || st === 'pounce';
      g.position.copy(m.pos); g.rotation.y = m.yaw;
      const sleep = st === 'sleep' || m.sleep, hurt = st === 'hurt' || st === 'dead'; k('lie', sleep || st === 'dead' ? 1 : 0, 3); k('low', Math.max(m.crouch || 0, st === 'crouch' ? 1 : 0, hurt ? .6 : 0, (m.fear || 0) * .5), 12); k('run', clamp((v / hy - 6) / 7, 0, 1), 6); k('air', air ? 1 : 0, 14); k('rear', m.rear || 0, 9); k('jaw', m.jaw ?? (st === 'hiss' ? 1 : 0), 14); k('atk', st === 'swipe' || st === 'bite' ? Math.sin(clamp(m.attack || 0, 0, 1) * PI) : 0, 30);
      k('droop', sleep ? 1 : hurt ? .6 : 0, 5); let ly = 0, lp = 0;
      if (m.look && !sleep) { q.copy(m.look).sub(g.position); const a = Math.atan2(q.x, q.z) - m.yaw; ly = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.1, 1.1); lp = clamp(-Math.atan2(q.y - HY, Math.hypot(q.x, q.z)), -.6, .6); }
      k('hy', ly, 8); k('hx', lp, 8); k('turn', clamp((m.yawRate || 0) * .12, -.35, .35), 8);
      const duty = lerp(.64, .38, S.run), T = lerp(.52, .34, S.run) * Math.sqrt(hy / .55), stp = clamp(v * duty * T, 0, hy * 1.5); ph = (ph + (v > .15 ? dt * v * duty / Math.max(.05, stp) : 0)) % 1;
      const mv = clamp(v / (hy * 2), 0, 1), gal = Math.sin(ph * PI * 2), bob = mv * lerp(Math.sin(ph * PI * 4) * .02, gal * .09, S.run) * hy, br = Math.sin(t * (sleep ? 1.5 : 2.6)) * .008 * hy;
      const drop = S.lie * (hy - o.chest * .95) + S.low * hy * .34, bodyY = hy - drop + bob + br, pitch = S.rear * -.85 + S.run * gal * .16 * mv + (air ? clamp(-(m.vel?.y || 0) * .035, -.5, .5) : 0) + S.atk * .1;
      B.body.position.y = bodyY + S.rear * hy * .12; B.body.rotation.x = pitch; B.body.rotation.z = S.lie * .12 + S.turn * -.3;
      B.pelvis.rotation.x = S.run * Math.cos(ph * PI * 2) * .22 * mv + S.rear * .25; B.chest.rotation.x = -S.run * Math.cos(ph * PI * 2) * .18 * mv; B.chest.rotation.y = S.turn; B.pelvis.rotation.y = -S.turn * .7 + mv * (1 - S.run) * gal * .06; B.pelvis.rotation.z = mv * (1 - S.run) * gal * .06;
      B.neck.rotation.x = -pitch * .5 + S.low * .35 + S.lie * .75 + S.droop * .3 - S.atk * .25 + S.run * .25 + S.hx * .3; B.neck.rotation.y = S.hy * .5; B.head.rotation.x = -pitch * .4 - S.low * .3 + S.lie * -.35 + S.hx * .6 + S.jaw * -.12 + Math.sin(t * .9) * .03; B.head.rotation.y = S.hy * .5; B.head.rotation.z = Math.sin(t * .6) * .04;
      B.jaw.rotation.x = S.jaw * .55 + (m.pant ? .22 + Math.sin(t * 14) * .08 : 0);
      const fearEar = Math.max(m.fear || 0, S.jaw * .8, S.low * .4); for (const [n, x] of [['earL', 1], ['earR', -1]]) { B[n].rotation.x = -fearEar * .7 + Math.sin(t * 3.1 + x) * .03; B[n].rotation.z = -x * fearEar * .6; }
      const wag = m.wag || 0; for (let i = 0; i < tn; i++) { const b = B['t' + i], up = o.tailUp ?? .35; b.rotation.x = (i ? .18 : -.1) * (o.tailUp != null ? up * 3 : 1) * (1 - S.lie) + S.lie * (i ? 0 : -.45) - S.run * .1 + (S.jaw * .25) - S.low * (i ? .1 : .3); b.rotation.y = Math.sin(t * (wag ? 13 : 1.7) - i * .7) * (.12 + wag * .35) + S.lie * .42 - S.turn * .3; }
      B.body.updateMatrix(); B.chest.updateMatrix(); B.pelvis.updateMatrix();
      for (const [n, l, z, x, fr, oW, oR] of NAMES) {
        const par = fr ? B.chest : B.pelvis, b0 = B[n + 0]; q.copy(b0.position).applyMatrix4(par.matrix).applyMatrix4(B.body.matrix); const px = B.body.rotation.x + par.rotation.x;
        const f = (ph + lerp(oW, oR, S.run)) % 1; let fz = z, fy = 0;
        if (f < duty) fz += stp * (.5 - f / duty); else { const u = (f - duty) / (1 - duty); fz += stp * (-.5 + smooth(u)); fy = Math.sin(u * PI) * hy * lerp(.16, .3, S.run) * mv; }
        if (S.air > .02) { fz = lerp(fz, z + (fr ? 1 : -1) * hy * ((m.vel?.y || 0) > 0 ? .25 : .55), S.air); fy = lerp(fy, bodyY - hy * .72, S.air); }
        if (S.lie > .02) { fz = lerp(fz, z + (fr ? hy * .5 : hy * .35), S.lie); fy = lerp(fy, .02, S.lie); }
        if (S.rear > .02 && fr) { fz = lerp(fz, q.z + hy * .55, S.rear); fy = lerp(fy, q.y + hy * (x > 0 ? .15 : -.1), S.rear); }
        if (S.atk > .02 && fr && x > 0 === (m.side !== -1) && st === 'swipe') { fz = lerp(fz, z + hy * 1.05, S.atk); fy = lerp(fy, hy * .75, S.atk); }
        const tilt = fr ? .05 + S.lie * -1.2 : .38 + S.lie * 1.1 + S.low * .35, foot = l[2], ay = fy + .02 + Math.cos(tilt) * foot, az = fz - Math.sin(tilt) * foot;
        ik(q.y, q.z, ay, az, l[0], l[1], fr ? -1 : 1, out); b0.rotation.x = out[0] - px; B[n + 1].rotation.x = out[1] - out[0]; const la = -tilt * 1; B[n + 2].rotation.x = la - out[1]; B[n + 3].rotation.x = -la + (fy > .03 ? .5 : 0); b0.rotation.z = -x * S.lie * 1.2 * (fr ? .3 : 1);
      }
    },
  };
}

// ---------- ЧЕЛОВЕК ---------- рост 3.4; вперёд +Z
export function createHuman(o) {
  o = { coat: 0x445566, coat2: null, pants: 0x222630, skin: 0xd9a184, hair: 0x888888, belly: 0, shoulders: .42, coatLen: 1.25, boots: 0x15130f, hat: 'cap', hatC: 0x333333, tool: null, stoop: 0, female: false, ...o };
  const s = new Skin(), hp = 1.62, l1 = .74, l2 = .7, sy = 2.62, w = .17, hy = 3.02, c2 = o.coat2 ?? o.coat;
  s.bone('root', null, 0, hp, 0); s.bone('spine', 'root', 0, hp + .28, 0); s.bone('chest', 'spine', 0, hp + .62, 0); s.bone('head', 'chest', 0, 2.78, .02);
  for (const [n, x] of [['L', 1], ['R', -1]]) {
    const sx = x * o.shoulders; s.bone('hip' + n, 'root', x * w, hp, 0); s.bone('knee' + n, 'hip' + n, x * w, hp - l1, 0); s.bone('foot' + n, 'knee' + n, x * w, hp - l1 - l2, 0);
    s.bone('arm' + n, 'chest', sx, sy, 0); s.bone('fore' + n, 'arm' + n, sx, sy - .6, 0); s.bone('hand' + n, 'fore' + n, sx, sy - 1.14, 0);
    const kY = hp - l1, eY = sy - .6, aR = o.female ? .105 : .12;
    s.loft([[x * w, hp + .02, 0, .19, .2], [x * w, kY + .3, 0, .16, .17], [x * w, kY, .01, .13, .14], [x * w, kY - .35, -.015, .125, .14], [x * w, .2, 0, .1, .11]], (_, y) => y > kY + .12 ? 'hip' + n : y > kY - .12 ? ['hip' + n, 'knee' + n, (kY + .12 - y) / .24] : 'knee' + n, o.pants, { seg: 12 });
    s.loft([[x * w, .3, -.02, .125, .14], [x * w, .16, 0, .13, .16], [x * w, .1, .14, .13, .1], [x * w, .085, .3, .11, .075]], (_, y, z) => 'foot' + n, o.boots, { seg: 12, ref: V(1, 0, 0) });
    s.loft([[sx * .8, sy + .1, 0, aR * 1.15, aR * 1.35], [sx, sy - .08, 0, aR * 1.2, aR * 1.35], [sx, eY + .15, 0, aR, aR * 1.05], [sx, eY, 0, aR * .95, aR], [sx, sy - .98, 0, aR * .92, aR * .95], [sx, sy - 1.06, 0, aR * 1.02, aR * 1.05]], (_, y) => y > sy - .05 ? ['arm' + n, 'chest', clamp((y - sy + .05) / .3, 0, .6)] : y > eY + .1 ? 'arm' + n : y > eY - .1 ? ['arm' + n, 'fore' + n, (eY + .1 - y) / .2] : 'fore' + n, c2, { seg: 12 });
    s.ball('hand' + n, o.glove ?? o.skin, sx, sy - 1.2, .01, .075, .11, .095, null, 10); s.ball('hand' + n, o.glove ?? o.skin, sx - x * .03, sy - 1.16, .09, .03, .065, .035, [.5, 0, 0], 6); for (let i = 0; i < 4; i++) s.ball('hand' + n, o.glove ?? o.skin, sx - x * .005, sy - 1.29 + (i === 3 ? .015 : 0), -.045 + i * .032, .028, .06, .02, null, 6);
  }
  const B0 = o.belly, sh = o.shoulders, hem = o.coatLen;
  s.loft([[0, hem, 0, .34 + B0 * .4 + (o.flare || 0), .27 + B0 * .4 + (o.flare || 0) * .8], [0, 1.6, .01, .32 + B0 * .7, .25 + B0 * .8], [0, 1.95, .02 + B0 * .35, .31 + B0 * .8, .24 + B0], [0, 2.3, .02 + B0 * .1, .33 + B0 * .3, .26 + B0 * .4 + (o.female ? .05 : 0)], [0, 2.58, -.01, sh * .82, .22], [0, 2.72, 0, .16, .15]],
    (x, y, z) => { if (y < hp) { const u = clamp((hp - y) / .6, 0, 1) * .62 * smooth(clamp(Math.abs(x) / .16, 0, 1)); return ['root', x > 0 ? 'hipL' : 'hipR', u]; } return y < hp + .4 ? ['root', 'spine', clamp((y - hp) / .4, 0, 1)] : ['spine', 'chest', clamp((y - hp - .4) / .3, 0, 1)]; },
    (x, y, z) => { if (o.apron && z > .12 && Math.abs(x) < .3 && y < 2.45) return C.set(o.apron); if (o.vest && y > 1.55 && y < 2.62) return C.set(Math.abs(y - 1.9) < .06 || Math.abs(Math.abs(x) - .2) < .05 && y > 1.9 ? 0xe8ecd0 : o.vest); if (o.dots && Math.sin(x * 26) * Math.sin(y * 26 + 1) * Math.sin(z * 26) > .33) return C.set(o.dots); if (z > .1 && Math.abs(x) < .018) return C.set(o.coat).multiplyScalar(.5); return C.set(o.coat); }, { seg: 30, sub: 8 });
  s.loft([[0, 2.6, 0, .125, .125], [0, 2.86, .02, .115, .115]], (x, y) => ['chest', 'head', clamp((y - 2.66) / .14, 0, 1)], o.collar ?? o.skin, { seg: 12, sub: 2 });
  // голова: чуть крупнее реальной, мягкая карикатура
  const sk = o.skin, R = .235; s.loft([[0, hy + .2, -.01, .13, .15], [0, hy + .1, -.01, .205, .235], [0, hy - .04, .01, .2, .225], [0, hy - .17, .03, .165, .17], [0, hy - .25, .06, .09, .09]], 'head', (x, y, z) => { C.set(sk); if (z > .1 && y < hy - .02 && y > hy - .13 && Math.abs(x) > .07) C.lerp(new THREE.Color(0xc2503c), .4); if (o.stubble && y < hy - .12) C.lerp(new THREE.Color(0x55504c), .5); return C; }, { seg: 20, sub: 4, ref: V(0, 0, 1) });
  s.ball('head', (x, y) => C.set(sk).lerp(new THREE.Color(0xc04a3a), o.redNose || .25), 0, hy - .045, .25, .045 * (o.nose || 1), .055 * (o.nose || 1), .06 * (o.nose || 1), null, 10);
  for (const x of [1, -1]) {
    s.ball('head', sk, x * .215, hy - .01, -.01, .03, .06, .045, null, 8); s.ball('head', 0xf4efe6, x * .08, hy + .035, .2, .036, .03, .025, null, 10); s.ball('head', 0x1c1a22, x * .078, hy + .035, .222, .015, .017, .01, null, 8); s.ball('head', sk, x * .08, hy + .062, .2, .044, .02, .032, null, 8);
    s.ball('head', o.hair, x * .085, hy + .1, .212, .055, .016 * (o.brow || 1), .02, [0, 0, -x * (o.angry ? -.35 : .18)], 8); if (o.female) s.ball('head', 0xd9705c, x * .1, hy - .07, .185, .045, .035, .02, null, 8);
    if (o.glasses) s.geo(new THREE.TorusGeometry(.055, .007, 5, 16), 'head', 0x2a2420, [x * .08, hy + .03, .235]);
    if (o.mustache) s.loft([[x * .012, hy - .1, .245, .02, .024], [x * .08, hy - .115, .225, .022, .032], [x * .15, hy - .15, .175, .006, .01]], 'head', o.hair, { seg: 8, ref: V(0, 1, 0) });
  }
  s.ball('head', 0x8c3a34, 0, hy - .152, .205, .055, .012, .02, null, 8);
  if (o.hat === 'scarf') { const kc = (x, y, z) => { const d = Math.sin(x * 32) * Math.sin(y * 32) * Math.sin(z * 32 + 1); return C.set(d > .3 ? 0xf0e2c0 : o.hatC); };
    const g = new THREE.SphereGeometry(.262, 24, 18, 0, PI * 2, 0, PI * .97); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (z > .06 && y < .15) { const e = clamp((z - .06) / .12, 0, 1); z = lerp(z, .06, e); x *= 1 + e * .5; } p.setXYZ(i, x * .98, y * 1.12 - .01, z * 1.05); } g.computeVertexNormals(); s.geo(g, 'head', kc, [0, hy, -.02]);
    s.loft([[-.24, hy + .06, .06, .02, .03], [-.17, hy + .2, .12, .02, .03], [0, hy + .255, .13, .02, .03], [.17, hy + .2, .12, .02, .03], [.24, hy + .06, .06, .02, .03]], 'head', kc, { seg: 7 }); s.ball('head', kc, 0, hy - .28, .15, .06, .045, .045); for (const x of [1, -1]) s.loft([[x * .02, hy - .29, .16, .03, .02], [x * .09, hy - .4, .18, .045, .014]], 'head', kc, { seg: 7 }); }
  else if (o.hat === 'ushanka') { s.loft([[0, hy + .13, -.02, .25, .27], [0, hy + .22, -.025, .255, .265], [0, hy + .3, -.03, .2, .2]], 'head', o.hatC, { seg: 20 }); s.ball('head', o.hatC2 ?? 0x6a5a48, 0, hy + .235, .225, .17, .07, .05, [-.2, 0, 0]); for (const x of [1, -1]) s.loft([[x * .25, hy + .16, -.02, .035, .11], [x * .27, hy, -.01, .04, .1], [x * .245, hy - .15, .02, .02, .05]], 'head', o.hatC2 ?? 0x6a5a48, { seg: 10 }); }
  else if (o.hat === 'cook') { s.loft([[0, hy + .12, -.02, .235, .255], [0, hy + .2, -.02, .235, .255], [0, hy + .24, -.03, .27, .29], [0, hy + .32, -.05, .2, .22]], 'head', o.hatC, { seg: 20 }); }
  if (o.hat !== 'scarf') s.loft([[0, hy + .13, -.05, .2, .19], [0, hy, -.09, .2, .16], [0, hy - .12, -.08, .16, .12]], 'head', o.hair, { seg: 14 });
  if (o.bag) { s.loft([[.3, 2.6, .1, .02, .03], [.1, 2.3, .28 + B0, .02, .03], [-.25, 1.75, .2, .02, .03]], 'chest', 0x4a3524, { seg: 6 }); s.ball('spine', 0x4a3524, -.42, 1.65, .05, .1, .18, .2); }
  const hx = -sh, hY = sy - 1.2; s.bone('tool', 'handR', hx, hY, .03); s.bone('tool2', 'handL', sh, hY, .03);
  if (o.tool === 'broom') { s.geo(new THREE.CylinderGeometry(.028, .032, 2.5, 8), 'tool', 0x9a7447, [hx, hY - .1, .03]); s.loft([[hx, hY - 1.2, .03, .05, .05], [hx, hY - 1.38, .03, .1, .08], [hx, hY - 1.95, .03, .22, .12]], 'tool', (x, y, z) => C.set(Math.sin(x * 160) * Math.sin(z * 150) > 0 ? 0x7d6233 : 0x5a4522), { seg: 22, sub: 3 }); s.geo(new THREE.TorusGeometry(.085, .015, 5, 14), 'tool', 0xb03a2a, [hx, hY - 1.34, .03], [PI / 2, 0, 0]); }
  if (o.tool === 'towel') s.loft([[hx, hY, .03, .05, .03], [hx, hY - .3, .03, .1, .025], [hx, hY - .75, .03, .13, .02]], 'tool', (x, y) => C.set(Math.sin(y * 42) > .4 ? 0xb8332c : 0xe6dfcf), { seg: 12 });
  if (o.light) { s.geo(new THREE.CylinderGeometry(.045, .04, .34, 10), 'tool2', 0x22252a, [sh, hY, .12], [PI / 2, 0, 0]); s.geo(new THREE.CylinderGeometry(.075, .05, .1, 12), 'tool2', 0x30343a, [sh, hY, .32], [PI / 2, 0, 0]); }
  const mat = furMat({ scale: [22, 22, 22], amp: .28, rough: .88, rim: .3 }), mesh = s.build(mat, 3.2), g = new THREE.Group(); g.add(mesh); const B = s.map; g.scale.setScalar(o.scale || 1);
  let ph = 0, t = Math.random() * 9; const S = { mv: 0, sweep: 0, light: 0, wind: 0, sit: 0, bend: 0, hy: 0, hx: 0, hit: 0, talk: 0 }, out = [0, 0], q = V(0, 0, 0);
  return {
    group: g, mesh, bones: B, headPos: (v) => { B.head.getWorldPosition(v); v.y += .3; return v; }, get phase() { return ph; }, handL: B.tool2,
    dispose() { g.removeFromParent(); mesh.geometry.dispose(); mat.dispose(); mesh.skeleton.dispose(); },
    // m: {pos,yaw,speed,state:'idle'|'walk'|'sweep'|'sit'|'bend'|'talk', light, windup 0..1 (замах), hit 0..1, look}
    update(dt, m) {
      t += dt; const k = (a, b, c = 8) => S[a] = damp(S[a], b, c, dt), v = m.speed; g.position.copy(m.pos); g.rotation.y = m.yaw;
      k('mv', clamp(v / 1.6, 0, 1)); k('sweep', m.state === 'sweep' ? 1 : 0, 5); k('light', m.light ? 1 : 0, 6); k('wind', m.windup || 0, 18); k('hit', m.hit || 0, 26); k('sit', m.state === 'sit' ? 1 : 0, 4); k('bend', m.state === 'bend' ? 1 : 0, 4); k('talk', m.state === 'talk' ? 1 : 0, 6);
      let ly = 0, lp = 0; if (m.look) { q.copy(m.look).sub(g.position); const a = Math.atan2(q.x, q.z) - m.yaw; ly = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.15, 1.15); lp = clamp(Math.atan2(3 - q.y, Math.hypot(q.x, q.z)), -.4, .8); } k('hy', ly, 5); k('hx', lp, 5);
      const run = clamp((v - 3.4) / 3, 0, 1), step = lerp(.5, 1, clamp(v / 3, 0, 1)) + run * .5, duty = lerp(.6, .42, run), T = v > .1 ? step / duty / v * .86 : 1; ph = (ph + (v > .1 ? dt / T : 0)) % 1; const mv = S.mv, a = ph * PI * 2;
      const st = o.stoop + S.bend * .75 + S.sweep * .22 + run * .2 - S.wind * .22 + S.hit * .5, bob = mv * Math.cos(a * 2) * (.025 + run * .04);
      B.root.position.y = hp - .045 - bob - S.sit * .72 - S.bend * .4; B.root.position.z = -S.bend * .25 - S.sit * .1; B.root.position.x = mv * Math.sin(a) * .035; B.root.rotation.y = mv * Math.sin(a) * .12 + S.sweep * Math.sin(t * 2.6) * .16; B.root.rotation.z = mv * Math.sin(a) * .035; B.root.rotation.x = st * .25;
      B.spine.rotation.x = st * .5 + Math.sin(t * 1.6) * .008; B.chest.rotation.x = st * .35; B.chest.rotation.y = -mv * Math.sin(a) * .2 + S.wind * -.5 + S.hit * .6; B.head.rotation.x = -st * .7 + S.hx * .7 + S.talk * Math.sin(t * 9) * .05; B.head.rotation.y = S.hy * .85 + mv * Math.sin(a) * .06; B.head.rotation.z = Math.sin(t * .7) * .03;
      for (const [n, x, off] of [['L', 1, 0], ['R', -1, .5]]) {
        const f = (ph + off) % 1; let fz = x * .02, fy = 0, pt = 0; const sl = step * mv;
        if (f < duty) { const u = f / duty; fz += sl * (.52 - u); pt = u < .15 ? -(1 - u / .15) * .32 * mv : u > .62 ? (u - .62) / .38 * .62 * mv : 0; fy = u > .62 ? (u - .62) / .38 * .09 * mv : 0; } else { const u = (f - duty) / (1 - duty); fz += sl * (-.48 + smooth(u)); fy = Math.sin(u * PI) * (.13 + run * .25) * mv + (1 - u) * .09 * mv; pt = lerp(.62, -.32, u) * mv; }
        fz += S.sit * .72; const rx = B.root.rotation.x;
        ik(B.root.position.y, B.root.position.z, fy + .18, fz, l1, l2, 1, out); B['hip' + n].rotation.x = out[0] - rx; B['knee' + n].rotation.x = out[1] - out[0]; B['foot' + n].rotation.x = -out[1] + pt; B['hip' + n].rotation.z = x * (.03 + (o.female ? 0 : .02)) - B.root.rotation.z;
        const sw = Math.sin(a) * x * (.42 + run * .5) * mv, A = B['arm' + n], F = B['fore' + n]; let ax = sw * 1, az = x * (.12 + B0 * .5), ay = 0, fx = -.25 - mv * .15 - run * .9;
        if (n === 'L' && S.light > .01) { ax = lerp(ax, -.75 + Math.sin(t * 1.3) * .03, S.light); fx = lerp(fx, -.8, S.light); }
        if (n === 'R' && o.tool === 'broom') { ax = lerp(ax, -.35, .7); fx = lerp(fx, -.9, .8); }
        if (S.sweep > .01) { const q2 = Math.sin(t * 2.6); ax = lerp(ax, -.75, S.sweep); ay = -x * (.35) * S.sweep + q2 * .25 * S.sweep; fx = lerp(fx, n === 'R' ? -.55 : -1.0, S.sweep); az = lerp(az, -x * .15, S.sweep); }
        if (S.sit > .01) { ax = lerp(ax, -.45, S.sit); fx = lerp(fx, -1.0, S.sit); az = lerp(az, -x * .1, S.sit); }
        if (S.bend > .01) { ax = lerp(ax, -1.25, S.bend); fx = lerp(fx, -.25, S.bend); }
        if (S.talk > .01 && n === 'R') { ax = lerp(ax, -.8 + Math.sin(t * 6) * .2, S.talk); fx = lerp(fx, -1.3 + Math.sin(t * 7) * .25, S.talk); }
        if (n === 'R') { ax = lerp(ax, -2.9, S.wind); fx = lerp(fx, -.7, S.wind); ax = lerp(ax, -1.0, S.hit); fx = lerp(fx, -.15, S.hit); }
        A.rotation.set(ax - st * .5, ay, az); F.rotation.x = fx;
        if (n === 'R') { const tot = ax - st * .5 + fx + st; B.tool.rotation.x = o.tool === 'broom' ? lerp(-tot + .12 + S.sweep * .35, -.9, Math.max(S.wind, S.hit)) + mv * .1 : -tot * .7; B.tool.rotation.z = S.sweep * Math.sin(t * 2.6) * .4 - az; B.tool.position.y = B.tool.rest.y + (o.tool === 'broom' ? .55 * (1 - S.sweep * .6) * (1 - S.wind) : 0); }
        else B.tool2.rotation.x = -(ax + fx + st) + .12 + (m.lightPitch || 0);
      }
    },
  };
}
// запасной кот, если cat.js не загрузился
export function fallbackCat(G, o = {}) {
  const a = new THREE.Color(o.color ?? 0x808080), b = new THREE.Color(o.color2 ?? 0xdddddd), r = createQuad({ sh: .5, eye: o.eye ?? 0xb8ff5a, bushy: o.fluff > .5, color: (x, y, z) => C.copy(a).lerp(b, y < .34 || o.pattern && Math.sin(z * 34) > .55 ? .8 : 0) }, furMat({ scale: [60, 60, 20], amp: .5 }));
  r.group.scale.setScalar(o.size || 1); return r;
}
