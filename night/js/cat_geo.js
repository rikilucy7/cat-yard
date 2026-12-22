// Геометрия кота: SDF (сглаженное объединение капсул/эллипсоидов) → surface nets один раз при загрузке, веса по костям.
import * as THREE from 'three';

// Поза привязки. Начало координат: земля под серединой корпуса, +Z вперёд. Все кости без поворота.
export const BIND = {
  hips: [0, .475, -.27], sp1: [0, .50, -.13], sp2: [0, .505, .03], chest: [0, .485, .17], neck: [0, .53, .29], head: [0, .655, .42], jaw: [0, .645, .475],
  earL: [.070, .762, .45], earR: [-.070, .762, .45],
  t0: [0, .525, -.385], t1: [0, .525, -.475], t2: [0, .525, -.565], t3: [0, .525, -.655], t4: [0, .525, -.745], t5: [0, .525, -.835], t6: [0, .525, -.925], t7: [0, .525, -1.015],
  fuL: [.072, .43, .19], flL: [.084, .275, .14], fpL: [.078, .10, .195], fuR: [-.072, .43, .19], flR: [-.084, .275, .14], fpR: [-.078, .10, .195],
  huL: [.078, .45, -.265], hlL: [.098, .29, -.175], hmL: [.088, .155, -.375], hpL: [.088, .042, -.325], huR: [-.078, .45, -.265], hlR: [-.098, .29, -.175], hmR: [-.088, .155, -.375], hpR: [-.088, .042, -.325],
};
export const BONES = Object.keys(BIND), BI = Object.fromEntries(BONES.map((n, i) => [n, i]));
export const EYE = { r: .037, dir: new THREE.Vector3(.40, .07, .91).normalize(), pos: new THREE.Vector3() };

const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const cone = (x, y, z, a, b, ra, rb) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2]; let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t; return len(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t); };
const ell = (x, y, z, c, r) => { const px = x - c[0], py = y - c[1], pz = z - c[2], k0 = len(px / r[0], py / r[1], pz / r[2]), k1 = len(px / (r[0] * r[0]), py / (r[1] * r[1]), pz / (r[2] * r[2])); return k1 < 1e-6 ? -Math.min(r[0], r[1], r[2]) : k0 * (k0 - 1) / k1; };

// Части: [тип, кость ('spine' = веса вдоль позвоночника), k сглаживания, ...параметры]. x всегда |x| (симметрия).
const P = [
  ['e', 'spine', .05, [0, .458, .13], [.121, .158, .21]],            // грудная клетка
  ['c', 'spine', .09, [0, .485, .08], [0, .495, -.20], .126, .110],     // живот и поясница
  ['e', 'spine', .08, [0, .475, -.285], [.108, .128, .148]],            // таз
  ['c', 'spine', .09, [0, .50, .22], [0, .635, .385], .116, .090],      // шея
  ['e', 'spine', .06, [0, .42, .27], [.082, .11, .082]],             // грудка
  ['c', 'spine', .05, [0, .525, -.36], [0, .525, -.475], .046, .036],   // корень хвоста
  ['e', 'head', .05, [0, .692, .46], [.122, .100, .112]],            // череп
  ['e', 'head', .035, [.062, .655, .487], [.062, .056, .064]],          // щёки
  ['c', 'head', .04, [0, .715, .515], [0, .672, .592], .044, .025],     // переносица
  ['e', 'head', .022, [.021, .645, .577], [.032, .025, .034]],          // подушечки усов
  ['e', 'head', .008, [0, .667, .606], [.015, .0105, .0115]],         // нос
  ['e', 'jaw', .018, [0, .621, .558], [.027, .02, .036]],             // подбородок
  ['c', 'fu', .07, [.066, .455, .185], [.082, .285, .145], .088, .049],
  ['c', 'fl', .03, [.083, .28, .142], [.078, .105, .193], .041, .029],
  ['c', 'fp', .025, [.078, .095, .195], [.078, .042, .215], .03, .033],
  ['e', 'fp', .02, [.078, .031, .235], [.041, .032, .052]],
  ['e', 'fp', .009, [.060, .026, .274], [.016, .021, .021]], ['e', 'fp', .009, [.096, .026, .274], [.016, .021, .021]], ['e', 'fp', .009, [.078, .028, .283], [.015, .021, .021]],
  ['c', 'hu', .075, [.066, .45, -.285], [.092, .305, -.20], .112, .064],
  ['c', 'hl', .04, [.095, .30, -.185], [.088, .16, -.368], .05, .025],
  ['c', 'hm', .02, [.088, .155, -.372], [.088, .055, -.335], .026, .027],
  ['e', 'hp', .02, [.088, .031, -.295], [.039, .031, .055]],
  ['e', 'hp', .009, [.071, .026, -.252], [.015, .02, .02]], ['e', 'hp', .009, [.105, .026, -.252], [.015, .02, .02]], ['e', 'hp', .009, [.088, .028, -.243], [.015, .021, .02]],
];
const prim = (p, x, y, z) => p[0] === 'c' ? cone(x, y, z, p[3], p[4], p[5], p[6]) : ell(x, y, z, p[3], p[4]);
let sockets = false;
export function sdf(x, y, z) {
  x = Math.abs(x); let d = 1e3;
  for (const p of P) { const q = prim(p, x, y, z); if (q < d + p[2]) d = smin(d, q, p[2]); }
  if (sockets) { const e = EYE.pos, s = len(x - e.x, (y - e.y) * 1.15, z - e.z) - EYE.r * .93, h = Math.max(.016 - Math.abs(d + s), 0) / .016; d = Math.max(d, -s) + h * h * .004; }
  return d;
}
{ // глаз садится ровно на поверхность головы
  const o = [.050, .698, .47]; let t = 0; for (let i = 0; i < 40; i++) t += sdf(o[0] + EYE.dir.x * t * .35, o[1] + EYE.dir.y * t, o[2] + EYE.dir.z * t) * -.7;
  EYE.pos.set(o[0] + EYE.dir.x * t * .35, o[1] + EYE.dir.y * t, o[2] + EYE.dir.z * t).addScaledVector(EYE.dir, -EYE.r * .70); sockets = true;
}
const grad = (x, y, z, o) => { const e = .0025; const a = sdf(x + e, y - e, z - e), b = sdf(x - e, y - e, z + e), c = sdf(x - e, y + e, z - e), d = sdf(x + e, y + e, z + e); let nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d; const l = len(nx, ny, nz) || 1; o[0] = nx / l; o[1] = ny / l; o[2] = nz / l; };

const ss = (a, b, v) => { v = (v - a) / (b - a); v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };
const SPINE = [['t0', -.43], ['hips', -.29], ['sp1', -.12], ['sp2', .03], ['chest', .165], ['neck', .29], ['head', .43]];
function spineW(x, y, z, k, W) { // координата вдоль хребта: шея поднимается, поэтому учитываем и y
  const s = z + Math.max(0, y - .52) * .35 * ss(.18, .34, z); let i = 0; while (i < SPINE.length - 2 && s > SPINE[i + 1][1]) i++;
  const t = ss(SPINE[i][1], SPINE[i + 1][1], s); W[BI[SPINE[i][0]]] += k * (1 - t); W[BI[SPINE[i + 1][0]]] += k * t;
}
const W = new Float32Array(BONES.length);
function weights(x, y, z, si, sw) {
  W.fill(0); const ax = Math.abs(x), S = x >= 0 ? 'L' : 'R'; let m = 1e3; const ds = P.map(p => { const d = prim(p, ax, y, z); m = Math.min(m, d); return d; });
  P.forEach((p, i) => { const k = Math.exp(-(ds[i] - m) / .016); if (k < .004) return; const b = p[1]; if (b === 'spine') spineW(x, y, z, k, W); else if (b === 'head' || b === 'jaw') W[BI[b]] += k; else W[BI[b + S]] += k; });
  const o = [...W.keys()].sort((a, b) => W[b] - W[a]).slice(0, 4), t = o.reduce((s, b) => s + W[b], 0); for (const b of o) { si.push(b); sw.push(W[b] / t); }
}
// длина шерсти по телу (0..1)
function furLen(x, y, z) {
  const ax = Math.abs(x); let f = .82; f = Math.max(f, 1.25 * ss(.44, .36, y) * ss(-.22, 0, z) * ss(.3, .2, z)); // живот
  f = Math.max(f, 1.2 * ss(.2, .3, z) * ss(.36, .30, z)); f = f + .5 * ss(.05, .085, ax) * ss(.40, .46, z) * ss(.53, .47, z) * ss(.72, .66, y); // манишка, бакенбарды
  const leg = ss(.33, .2, y); f = f * (1 - leg) + .38 * leg; const paw = ss(.09, .05, y); f = f * (1 - paw) + .22 * paw;
  const face = ss(.47, .56, z) * ss(.55, .6, y); f = f * (1 - face) + .16 * face; const top = ss(.72, .78, y) * ss(.38, .42, z); f = f * (1 - top) + .4 * top;
  if (z < -.36 && z > -.5) f *= .12 + .88 * ss(.018, .05, len(x, y - .463, 0)); return f * ss(.013, .026, len(x, (y - .669) * 1.2, z - .618));
}

function axis(a, b, f) { const r = [a]; while (r[r.length - 1] < b) r.push(r[r.length - 1] + f(r[r.length - 1])); return Float32Array.from(r); }
// s = масштаб ячейки (1 подробный, 1.7 средний, 3 грубый)
function build(s) {
  const c = .0135 * s, half = axis(c * .4, .235, v => v < .11 ? c * .78 : c), X = Float32Array.from([...[...half].reverse().map(v => -v), ...half]);
  const Y = axis(-.02, .83, v => v < .07 ? c * .75 : v < .58 ? c * 1.05 : c * .72), Z = axis(-.52, .64, v => v < .4 ? c * 1.08 : c * .66), nx = X.length, ny = Y.length, nz = Z.length, h = half.length;
  const V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < h; i++) { const d = sdf(half[i], Y[j], Z[k]); V[id(h + i, j, k)] = d; V[id(h - 1 - i, j, k)] = d; }
  const pos = [], nor = [], si = [], sw = [], fur = [], part = [], idx = [], vid = new Int32Array(nx * ny * nz).fill(-1), n = [0, 0, 0];
  const E = [[0, 0, 0, 1, 0, 0], [0, 1, 0, 1, 1, 0], [0, 0, 1, 1, 0, 1], [0, 1, 1, 1, 1, 1], [0, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0], [0, 0, 1, 0, 1, 1], [1, 0, 1, 1, 1, 1], [0, 0, 0, 0, 0, 1], [1, 0, 0, 1, 0, 1], [0, 1, 0, 0, 1, 1], [1, 1, 0, 1, 1, 1]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let cnt = 0, x = 0, y = 0, z = 0;
    for (const e of E) { const a = V[id(i + e[0], j + e[1], k + e[2])], b = V[id(i + e[3], j + e[4], k + e[5])]; if ((a < 0) === (b < 0)) continue; const t = a / (a - b); x += X[i + e[0]] + (X[i + e[3]] - X[i + e[0]]) * t; y += Y[j + e[1]] + (Y[j + e[4]] - Y[j + e[1]]) * t; z += Z[k + e[2]] + (Z[k + e[5]] - Z[k + e[2]]) * t; cnt++; }
    if (!cnt) continue; x /= cnt; y /= cnt; z /= cnt;
    for (let q = 0; q < 2; q++) { grad(x, y, z, n); const d = sdf(x, y, z); x -= n[0] * d; y -= n[1] * d; z -= n[2] * d; } grad(x, y, z, n);
    vid[id(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(n[0], n[1], n[2]); weights(x, y, z, si, sw); fur.push(furLen(x, y, z)); part.push(0);
  }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; f ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = V[id(i, j, k)] < 0;
    if (v !== V[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], v);
    if (v !== V[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], v);
    if (v !== V[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], v);
  }
  // хвост: трубка, корень спрятан в теле
  const ring = s > 2 ? 6 : s > 1.4 ? 9 : 14, seg = s > 2 ? 10 : 24, b0 = pos.length / 3, z0 = -.445, z1 = -1.03;
  for (let a = 0; a <= seg; a++) for (let r = 0; r < ring; r++) {
    const t = a / seg, z = z0 + (z1 - z0) * t, end = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, t - .9) / .1, 2))), rad = (.034 - .008 * t + .006 * Math.sin(t * Math.PI)) * Math.max(.05, end), g = r / ring * Math.PI * 2, x = Math.cos(g), y = Math.sin(g);
    pos.push(x * rad, .525 + y * rad, z); nor.push(x * (t > .96 ? .5 : 1), y * (t > .96 ? .5 : 1), t > .96 ? -.8 : 0); fur.push(.75 + .75 * Math.sin(Math.min(1, t * 1.05) * Math.PI * .75)); part.push(0);
    const f = (-.385 - z) / .09 - .5, i = Math.max(0, Math.min(6, Math.floor(f))), k = ss(0, 1, Math.max(0, Math.min(1, f - i))); si.push(BI.t0 + i, BI.t0 + i + 1, 0, 0); sw.push(1 - k, k, 0, 0);
    if (a < seg) { const r2 = (r + 1) % ring, A = b0 + a * ring + r, B = b0 + a * ring + r2; idx.push(A, B, A + ring, B, B + ring, A + ring); }
  }
  // уши: вогнутая «чаша» из двух слоёв (снаружи шерсть, внутри розовое)
  const U = s > 2 ? 4 : s > 1.4 ? 6 : 10, Q = s > 2 ? 4 : s > 1.4 ? 6 : 10, eu = new THREE.Euler(-.12, .46, -.44, 'YXZ'), qt = new THREE.Quaternion(), p3 = new THREE.Vector3();
  for (const sd of [1, -1]) for (const inner of [0, 1]) {
    const b = pos.length / 3, B = BIND[sd > 0 ? 'earL' : 'earR']; qt.setFromEuler(eu);
    const at = (u, v) => { const w = .080 * Math.pow(1 - v, .78) * (1 + .22 * v * (1 - v) * 4 * .6) + .0016, bow = (1 - u * u) * .046 * (1 - v * .75); p3.set(u * w, v * .118 - .024, -bow + v * v * .008 + (inner ? .0055 * (1 - Math.abs(u) ** 6) : 0)).applyQuaternion(qt); return [(p3.x + B[0] * sd) * sd, p3.y + B[1], p3.z + B[2]]; };
    for (let a = 0; a <= Q; a++) for (let q = 0; q <= U; q++) {
      const u = q / U * 2 - 1, v = a / Q, o = at(u, v), e = .02, p1 = at(u + e, v), p0 = at(u - e, v), v1 = at(u, Math.min(1, v + e)), v0 = at(u, v - e);
      const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = v1[0] - v0[0], by = v1[1] - v0[1], bz = v1[2] - v0[2]; let k = (inner ? 1 : -1) * sd, x = (ay * bz - az * by) * k, y = (az * bx - ax * bz) * k, z = (ax * by - ay * bx) * k; const l = len(x, y, z) || 1;
      pos.push(...o); nor.push(x / l, y / l, z / l); fur.push(inner ? .10 + .55 * ss(.45, 1, Math.abs(u)) * ss(.75, .2, v) : .22 + .2 * (1 - v)); part.push(inner ? 1 + .5 * (1 - Math.abs(u)) : 0);
      const k2 = ss(0, .3, v); si.push(BI[sd > 0 ? 'earL' : 'earR'], BI.head, 0, 0); sw.push(k2, 1 - k2, 0, 0);
      if (a < Q && q < U) { const A = b + a * (U + 1) + q, C = A + U + 1; (inner ? 1 : -1) * sd > 0 ? idx.push(A, A + 1, C, A + 1, C + 1, C) : idx.push(A, C, A + 1, A + 1, C, C + 1); }
    }
  }
  const g = new THREE.BufferGeometry(); const f = (a, k) => new THREE.Float32BufferAttribute(a, k);
  g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', f(sw, 4)); g.setAttribute('aFur', f(fur, 1)); g.setAttribute('aPart', f(part, 1)); g.setIndex(idx);
  return g;
}
const cache = {};
export function catGeometry(l) { return cache[l] || (cache[l] = build([1.45, 2.3, 3.4][l])); }
export function shellGeometry(l, n) { // та же поверхность, n слоёв одним вызовом (номер слоя = gl_InstanceID)
  const k = 's' + l + '_' + n; if (cache[k]) return cache[k]; const b = catGeometry(l), g = new THREE.InstancedBufferGeometry(); g.index = b.index; for (const a in b.attributes) g.setAttribute(a, b.attributes[a]); g.instanceCount = n; return cache[k] = g;
}
// глаза + усы одним мешем (в системе кости головы). aK: 0 глаз, 1 ус; aE: координаты на глазу
export function faceGeometry(whiskers) {
  const key = 'f' + whiskers; if (cache[key]) return cache[key];
  const pos = [], nor = [], ae = [], idx = [], H = BIND.head, v = new THREE.Vector3(), q = new THREE.Quaternion();
  for (const s of [1, -1]) {
    const b = pos.length / 3, d = v.set(EYE.dir.x * s, EYE.dir.y, EYE.dir.z).clone(); q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d); const n = whiskers ? 18 : 9, m = whiskers ? 9 : 4;
    for (let a = 0; a <= m; a++) for (let r = 0; r <= n; r++) { const t = a / m * 1.45, g = r / n * Math.PI * 2, x = Math.sin(t) * Math.cos(g), y = Math.sin(t) * Math.sin(g), z = Math.cos(t); v.set(x, y, z).applyQuaternion(q); nor.push(v.x, v.y, v.z); pos.push(EYE.pos.x * s + v.x * EYE.r - H[0], EYE.pos.y + v.y * EYE.r - H[1], EYE.pos.z + v.z * EYE.r - H[2]); ae.push(x * s, y, 0); if (a < m && r < n) { const A = b + a * (n + 1) + r, C = A + n + 1; idx.push(A, C, A + 1, A + 1, C, C + 1); } }
  }
  if (whiskers) for (const s of [1, -1]) for (let w = 0; w < 9; w++) {
    const brow = w > 6, r = brow ? w - 7 : w % 4, row = brow ? 0 : Math.floor(w / 4), p = brow ? [.045 + r * .012, .757, .535] : [.034 + r * .006, .652 - row * .011 + (r % 2) * .004, .592 - r * .012], L = brow ? .075 : .15 + .035 * ((w * 7) % 3), dir = brow ? [.35, 1, .15] : [1, .16 - row * .20 + r * .05, -.12 - r * .16]; const dl = len(...dir), b = pos.length / 3;
    for (let a = 0; a <= 6; a++) { const t = a / 6, y = p[1] + dir[1] / dl * L * t - t * t * (brow ? -.004 : .03), wd = .0011 * (1 - t * .85); for (const e of [-1, 1]) { pos.push((p[0] + dir[0] / dl * L * t) * s - H[0], y + e * wd - H[1], p[2] + dir[2] / dl * L * t - t * t * .02 - H[2]); nor.push(0, .6, .8); ae.push(t, w, 1); } if (a < 6) { const A = b + a * 2; idx.push(A, A + 1, A + 2, A + 1, A + 3, A + 2); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(ae, 3)); g.setIndex(idx); return cache[key] = g;
}
