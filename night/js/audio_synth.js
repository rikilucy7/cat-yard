// Синтез всех звуков в чистом JS: рецепт → Float32Array. Работает в воркере, в игре и в node (тесты).
export const SR = 44100;
const TAU = Math.PI * 2, { sin, cos, exp, abs, min, max, floor, sqrt, tanh, pow } = Math;
const rngOf = (a) => { a >>>= 0; const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; r.x = (a, b) => a + (b - a) * r(); r.s = () => r() * 2 - 1; r.v = (x, k = .08) => x * (1 + (r() * 2 - 1) * k); return r; };
const buf = (d) => new Float32Array(Math.ceil(d * SR));
export const mtof = (m) => 440 * pow(2, (m - 69) / 12);

// фильтр переменного состояния: устойчив при быстрой смене частоты
class SVF {
  constructor(f = 1000, q = .7) { this.a = this.b = 0; this.set(f, q); }
  set(f, q) { const g = Math.tan(Math.PI * min(max(f, 15), SR * .46) / SR), k = 1 / q; this.k = k; this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  run(x) { const v3 = x - this.b, v1 = this.a1 * this.a + this.a2 * v3, v2 = this.b + this.a2 * this.a + this.a3 * v3; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.bp = v1 * this.k; this.lp = v2; this.hp = x - this.bp - v2; }
}
// ломаная со сглаживанием: [[t, a, b..]..]
const track = (p) => { let i = 0; const n = p[0].length, o = new Float64Array(n - 1); return (t) => { while (i < p.length - 2 && t > p[i + 1][0]) i++; const a = p[i], b = p[min(i + 1, p.length - 1)]; let k = b[0] > a[0] ? min(max((t - a[0]) / (b[0] - a[0]), 0), 1) : 1; k = k * k * (3 - 2 * k); for (let j = 1; j < n; j++) o[j - 1] = a[j] + (b[j] - a[j]) * k; return o; }; };

// шумовой мазок: фильтр едет f→f2, огибающая: атака a, спад d (exp) либо колокол
function nz(o, r, { t = 0, d = .1, f = 1000, f2 = f, q = .8, amp = 1, a = .002, type = 'bp', bell = false, len = bell ? d : a + d * 6 }) {
  const s = new SVF(f, q), i0 = floor(t * SR), n = min(o.length - i0, floor(len * SR));
  for (let i = 0; i < n; i++) { const x = i / SR; if (!(i & 15)) s.set(f * pow(f2 / f, min(1, x / (bell ? d : a + d * 2.5))), q); s.run(r() * 2 - 1); const e = bell ? pow(sin(Math.PI * i / n), 2) : x < a ? x / a : exp(-(x - a) / d); o[i0 + i] += s[type] * e * amp; }
  return o;
}
// модальный удар: [частота, спад, громкость]
function md(o, t, list, amp = 1) {
  const i0 = floor(t * SR);
  for (const [f, d, a] of list) { if (f > SR * .45) continue; const w = TAU * f / SR, R = exp(-1 / (d * SR)), c = 2 * R * cos(w), R2 = R * R, n = min(o.length - i0, floor(d * 6 * SR)); let y1 = 0, y2 = -a * amp / R * sin(w); for (let i = 0; i < n; i++) { const y = c * y1 - R2 * y2; y2 = y1; y1 = y; o[i0 + i] += y; } }
  return o;
}
// падающий тон (бочка, глухой удар)
function thump(o, t, f0, f1, d, amp, k = .03) { const i0 = floor(t * SR), n = min(o.length - i0, floor(d * 6 * SR)); let p = 0; for (let i = 0; i < n; i++) { const x = i / SR; p += (f1 + (f0 - f1) * exp(-x / k)) / SR; o[i0 + i] += sin(TAU * p) * exp(-x / d) * min(1, x / .0015) * amp; } return o; }
const blep = (p, d) => p < d ? (p /= d, p + p - p * p - 1) : p > 1 - d ? (p = (p - 1) / d, p * p + p + p + 1) : 0;
// голос: пила-связки → 4 форманты. f0:[[t,Гц]], fm:[[t,F1,F2,F3]], am:[[t,громк]]
function vc(o, r, { t = 0, d, f0, fm, am, br = .08, rough = 0, jit = .012, roll = 0, rollF = 25, q = 7, tilt = 3800, F4 = 0, vib = 0 }) {
  const F = track(f0), M = track(fm), A = track(am), B = [new SVF(), new SVF(), new SVF(), new SVF()], G = [1, .8, .42, .2], i0 = floor(t * SR), n = min(o.length - i0, floor(d * SR));
  let p = r(), p2 = r(), lp = 0, j = 0, f = 200, a = 0, nlp = 0, sh = 1; const kt = 1 - exp(-TAU * tilt / SR);
  for (let i = 0; i < n; i++) {
    const x = i / SR;
    if (!(i & 15)) { f = F(x)[0] * (1 + vib * sin(TAU * 5.5 * x)); a = A(x)[0]; const m = M(x); B[0].set(m[0], q * .7); B[1].set(m[1], q); B[2].set(m[2], q * 1.2); B[3].set(F4 || m[2] * 1.45, q * 1.2); j += (r.s() * jit * 3 - j) * .08; }
    const df = f * (1 + j) / SR; p += df; if (p >= 1) { p -= 1; sh = 1 + r.s() * jit * 6; } p2 += df * .5; if (p2 >= 1) p2 -= 1;
    let s = (2 * p - 1 - blep(p, df)) * sh; if (rough) s *= 1 - rough * (.5 + .5 * sin(TAU * p2)) * (.6 + .4 * sin(TAU * 37 * x + j * 60));
    if (roll) s *= 1 - roll * (.5 + .5 * sin(TAU * rollF * x)); lp += (s - lp) * kt;
    nlp = r.s() * br * (.4 + .6 * p); let y = lp * .12, e = lp + nlp; for (let k = 0; k < 4; k++) { B[k].run(e); y += B[k].bp * G[k]; }
    o[i0 + i] += y * a;
  }
  return o;
}
const sat = (o, k) => { const n = 1 / tanh(k); for (let i = 0; i < o.length; i++) o[i] = tanh(o[i] * k) * n; return o; };
const filt = (o, type, f, q = .7) => { const s = new SVF(f, q); for (let i = 0; i < o.length; i++) { s.run(o[i]); o[i] = s[type]; } return o; };
const norm = (o, k = 1) => { let m = 1e-9; for (const v of o) m = max(m, abs(v)); m = k / m; for (let i = 0; i < o.length; i++) o[i] *= m; return o; };
const mix = (o, b, t = 0, k = 1) => { const i0 = floor(t * SR), n = min(b.length, o.length - i0); for (let i = 0; i < n; i++) o[i0 + i] += b[i] * k; return o; };
const rev = (o) => o.reverse();
// бесшовная петля: лишний хвост x сек вплетается в начало
const loopify = (o, x) => { const X = floor(x * SR), N = o.length - X, z = o.slice(0, N); for (let i = 0; i < X; i++) { const k = i / X * Math.PI / 2; z[i] = o[i] * sin(k) + o[N + i] * cos(k); } return z; };
const brown = (o, r, amp = 1, leak = .995) => { let b = 0; for (let i = 0; i < o.length; i++) { b = b * leak + r.s() * .06; o[i] += b * amp; } return o; };
const scatter = (r, n, d, f) => { for (let i = 0; i < n; i++) f(pow(r(), 1.7) * d, i / n); };

// ── инструменты ──
function pluck(f, d, r, { damp = .5, bright = .35, body = 1 } = {}) { // контрабас: Карплус-Стронг + дека + щелчок пальца
  const o = buf(d), L = SR / f - .5, N = floor(L), fr = L - N, z = new Float32Array(N + 1), n0 = N + 1; let lp = 0; for (let i = 0; i < n0; i++) { lp += (r.s() - lp) * bright; z[i] = lp; }
  { const pk = floor(n0 * .17), c = z.slice(); for (let i = 0; i < n0; i++) z[i] = c[i] - c[(i + pk) % n0]; }
  let k = 0, prev = 0, y1 = 0; const g = exp(-3 / (d * f * .55));
  for (let i = 0; i < o.length; i++) { const k1 = (k + 1) % n0, x = z[k] * (1 - fr) + z[k1] * fr; y1 = x * (1 - damp * .5) + prev * damp * .5; prev = x; z[k] = y1 * g; k = k1; o[i] = x; }
  { const s = new SVF(1800, .6); for (let i = 0; i < o.length; i++) { if (!(i & 63)) s.set(260 + 1900 * bright * exp(-i / SR / .16) + 700 * bright, .6); s.run(o[i]); o[i] = s.lp; } }
  norm(o); md(o, 0, [[98, .12, .35 * body], [186, .07, .2 * body]]); nz(o, r, { f: 1900, d: .008, amp: .25, q: 1 }); const e = d * .82; for (let i = 0; i < o.length; i++) { const x = i / SR; o[i] *= min(1, x / .003) * (x > e ? max(0, 1 - (x - e) / (d - e)) : 1); } return o;
}
function piano(f, d, r, tune = 9) { // уставшее пианино: три струны врозь, войлок, скрип
  const o = buf(d), l = [], N = min(14, floor(9000 / f)); for (let n = 1; n <= N; n++) { const fn = n * f * sqrt(1 + .0007 * n * n), a = pow(n, -.95) * (n % 7 ? 1 : .2) * exp(-n * .05), dc = 1.5 * pow(220 / f, .35) / (1 + n * .33); for (const c of [-tune, tune * .4, tune * 1.3]) l.push([fn * pow(2, r.v(c, .3) / 1200), dc * r.v(1, .3), a * .4]); }
  md(o, .002, l); nz(o, r, { f: 700, d: .018, amp: .12, q: .7 }); md(o, 0, [[140, .04, .1]]); for (let i = 0, a = .004 * SR; i < a; i++) o[i] *= i / a; return fadeEnd(o, .5);
}
const fadeEnd = (o, s) => { const n = min(o.length, floor(s * SR)); for (let i = 0; i < n; i++) o[o.length - 1 - i] *= sin(i / n * Math.PI / 2); return o; };
function reed(f, d, r, swell = .5) { // аккордеон: два язычка с биением, меха
  const o = buf(d), s1 = new SVF(900, 1.2), s2 = new SVF(2300, 1.6); let p = 0, q = .3, u = .6; for (let i = 0; i < o.length; i++) { const x = i / SR, e = min(1, x / .12) * min(1, (d - x) / .35) * (1 - swell * .5 + swell * .5 * sin(Math.PI * x / d)) * (1 + .05 * sin(TAU * 4.3 * x)); const a = f / SR, b = f * 1.0065 / SR, c = f * .5 / SR; p = (p + a) % 1; q = (q + b) % 1; u = (u + c) % 1; const y = (2 * p - 1 - blep(p, a)) + (2 * q - 1 - blep(q, b)) + .3 * (2 * u - 1 - blep(u, c)); s1.run(y); s2.run(y); o[i] = (s1.lp * .35 + s1.bp * .5 + s2.bp * .28) * e + r.s() * .006 * e; } return o;
}
function pad(f, d, r, bright = 1200) { const o = buf(d), v = []; for (let i = 0; i < 5; i++) v.push([r(), f * pow(2, r.s() * 11 / 1200) / SR]); const s = new SVF(bright, .8); for (let i = 0; i < o.length; i++) { const x = i / SR; let y = 0; for (const a of v) { a[0] = (a[0] + a[1]) % 1; y += 2 * a[0] - 1 - blep(a[0], a[1]); } if (!(i & 31)) s.set(bright * (.6 + .4 * sin(Math.PI * x / d)), .8); s.run(y * .2); o[i] = s.lp * min(1, x / (d * .28)) * min(1, (d - x) / (d * .35)); } return o; }
function choir(f, d, r, vowel) { const o = buf(d); for (let i = 0; i < 5; i++) vc(o, r, { d, f0: [[0, f * r.x(.985, .995)], [.4, f * r.x(.995, 1.005)], [d, f * r.x(.99, 1.004)]], fm: [[0, vowel[0] * r.v(1, .05), vowel[1] * r.v(1, .05), 2500], [d, vowel[0] * 1.08, vowel[1], 2450]], am: [[0, 0], [r.x(.25, .45), 1], [d * .6, .85], [d, 0]], br: .12, q: 6, tilt: 1300, jit: .006, vib: .006 }); return o; }
const iron = (r, f, d, k = 9) => { const l = []; for (let i = 0; i < k; i++) l.push([f * pow(i + 1, 1.32) * r.v(1, .09), d * r.x(.5, 1) / (1 + i * .22), r.x(.4, 1) / (1 + i * .16)]); return l; };
// тарабарщина: слоги с человеческими гласными, мелодика вопрос/жалоба
const VOW = [[730, 1150, 2450], [420, 2000, 2700], [540, 900, 2400], [340, 700, 2300], [500, 1750, 2500], [660, 1500, 2450]];
function babble(r, f, n, { speed = 1, br = .16, rough = 0, scale = 1, drop = .8, wob = .16 }) {
  const syl = [], total = []; let t = .02; for (let i = 0; i < n; i++) { const d = r.x(.1, .19) / speed * (i === n - 1 ? 1.7 : 1), gap = r() < .22 && i < n - 1 ? r.x(.05, .13) : .012; syl.push([t, d]); t += d + gap; }
  const o = buf(t + .1); syl.forEach(([s, d], i) => { const v = VOW[floor(r() * 6)], w = VOW[floor(r() * 6)], k = i / n, p = f * (1.12 - (1 - drop) * k * 1.6) * r.v(1, wob), c = r(); if (c < .4) nz(o, r, { t: s, f: c < .2 ? 4200 : 2200, d: .018, amp: .22, q: 1 }); vc(o, r, { t: s, d, f0: [[0, p * .93], [d * .4, p * r.x(1.02, 1.18)], [d, p * .88]], fm: [[0, v[0] * .55 * scale, v[1] * .9 * scale, v[2] * scale], [d * .3, v[0] * scale, v[1] * scale, v[2] * scale], [d, (v[0] * .6 + w[0] * .3) * scale, w[1] * scale, w[2] * scale]], am: [[0, 0], [d * .22, r.x(.7, 1)], [d * .7, .7], [d, 0]], br, rough, q: 8, jit: .02, tilt: 2600 }); }); return o;
}
const motif = [0, 3, 2, -5, 0], motifM = [0, 4, 2, -5, 0]; // фирменный мотив кота: ре фа ми ля ре (в финале мажор)

// ── рецепты: v = вариантов, lv = громкость, f(r, i) ──
export const R = {};
const S = (name, v, lv, f, o = {}) => R[name] = { v, lv, f, ...o };

const pawS = { concrete: [900, .5, 170], asphalt: [1300, .7, 150], grass: [3400, 1.4, 110], metal: [700, .3, 210], wood: [420, .4, 190], glass: [2600, .25, 260], cloth: [380, .5, 95], water: [900, .8, 140], gravel: [2800, 1, 130] };
for (const k in pawS) S('step_' + k, 5, .3, (r) => {
  const [f, n, b] = pawS[k], o = buf(.34); thump(o, 0, b * r.v(1.7), b * .6, .022, .55, .012); nz(o, r, { f: r.v(f, .2), f2: f * .6, d: .02, amp: n * .5, q: .7, a: .006 }); nz(o, r, { t: r.x(.03, .05), f: r.v(f * 1.2, .2), d: .012, amp: n * .22, q: .8, a: .006 });
  if (k === 'grass') scatter(r, 9, .11, (t) => nz(o, r, { t, f: r.x(2500, 7000), d: .006, amp: .25, q: 2 }));
  if (k === 'gravel') scatter(r, 12, .1, (t) => md(o, t, [[r.x(1800, 5200), .004, .3]]));
  if (k === 'metal') { md(o, 0, iron(r, r.v(190), .12, 6), .16); nz(o, r, { t: .01, f: 3200, d: .01, amp: .1 }); }
  if (k === 'wood') md(o, 0, [[r.v(230), .035, .5], [r.v(410), .022, .3], [r.v(880), .01, .15]]);
  if (k === 'glass') md(o, 0, [[r.v(1900), .03, .2], [r.v(3300), .02, .1]]);
  if (k === 'water') { for (let j = 0; j < 4; j++) { const t = r.x(.01, .14), f0 = r.x(500, 1300); thump(o, t, f0, f0 * 1.8, .018, .3, .02); } nz(o, r, { f: 3500, f2: 1500, d: .05, amp: .35, a: .012 }); }
  if (k === 'asphalt' || k === 'concrete') md(o, .004, [[r.x(3000, 4600), .003, .1]]); // коготки
  return o;
});
S('step_human', 4, .5, (r) => { const o = buf(.42); thump(o, 0, 150, r.v(62), .05, .9, .02); nz(o, r, { f: r.v(1100), f2: 500, d: .025, amp: .5 }); nz(o, r, { t: r.x(.09, .12), f: 2100, f2: 1200, d: .045, amp: .28, a: .02 }); thump(o, .1, 110, 70, .03, .3); return o; });
S('jump', 4, .26, (r) => { const o = buf(.32); nz(o, r, { d: .22, f: 500, f2: r.v(1700), q: 1.1, amp: .9, bell: true }); nz(o, r, { f: 2600, d: .014, amp: .3 }); thump(o, 0, 180, 120, .03, .25); return o; });
S('land', 4, .4, (r) => { const o = buf(.4); thump(o, 0, 190, r.v(68), .05, 1, .02); thump(o, r.x(.018, .03), 150, 80, .03, .5); nz(o, r, { f: 900, f2: 350, d: .045, amp: .5, q: .6 }); return o; });
S('swipe', 5, .34, (r) => { const o = buf(.26); nz(o, r, { d: r.v(.16), f: 900, f2: r.v(3600, .15), q: 1.8, amp: 1, bell: true }); nz(o, r, { t: .03, d: .1, f: 5200, f2: 2800, q: 1, amp: .3, bell: true }); return o; });
S('hit', 5, .55, (r) => { const o = buf(.35); thump(o, 0, 260, r.v(95), .045, 1, .014); nz(o, r, { f: r.v(1500), f2: 600, d: .03, amp: 1, q: .7 }); nz(o, r, { t: .005, f: 4200, d: .012, amp: .35 }); nz(o, r, { t: .03, d: .14, f: 2600, f2: 1200, amp: .2, bell: true }); return sat(o, 1.8); });
S('hit_heavy', 4, .72, (r) => { const o = buf(.7); thump(o, 0, 230, r.v(46), .13, 1.3, .03); thump(o, .012, 420, 120, .04, .7, .01); nz(o, r, { f: 1100, f2: 300, d: .06, amp: 1.1, q: .6 }); nz(o, r, { t: .05, d: .4, f: 500, f2: 200, amp: .3, bell: true }); return sat(o, 2.4); });
S('dodge', 4, .4, (r) => { const o = buf(.45); nz(o, r, { d: .3, f: 400, f2: 2400, q: 2.2, amp: 1, bell: true }); nz(o, r, { t: .08, d: .3, f: 2900, f2: 700, q: 2, amp: .7, bell: true }); return o; });
S('dodge_perfect', 2, .5, (r) => { const o = buf(1.5); nz(o, r, { d: .35, f: 300, f2: 3200, q: 2, amp: .7, bell: true }); md(o, .06, [[1175, .5, .16], [1760, .42, .12], [2349, .3, .09], [3520, .2, .05]]); thump(o, .05, 130, 42, .35, .8, .05); return o; });
S('thud', 4, .42, (r) => { const o = buf(.4); thump(o, 0, 210, r.v(88, .2), .05, 1, .012); md(o, 0, [[r.x(260, 420), .04, .4], [r.x(600, 900), .02, .2]]); nz(o, r, { f: 1500, d: .012, amp: .4 }); return o; });
S('splash', 4, .4, (r) => { const o = buf(.7); nz(o, r, { f: 1300, f2: 3800, d: .09, amp: .9, a: .01, q: .5 }); for (let j = 0; j < 12; j++) { const f = r.x(500, 1900); thump(o, r.x(.03, .42), f, f * 1.7, .014, .22, .02); } return o; });
S('squeak', 4, .24, (r) => { const o = buf(.3), n = r() < .5 ? 1 : 2; for (let i = 0; i < n; i++) vc(o, r, { t: i * .13, d: .1, f0: [[0, 2300], [.04, r.v(3400)], [.1, 2500]], fm: [[0, 3000, 5200, 8000], [.1, 3200, 5600, 8000]], am: [[0, 0], [.02, 1], [.1, 0]], tilt: 9000, q: 3 }); return o; });
S('flap', 3, .35, (r) => { const o = buf(.8); for (let i = 0; i < 7; i++) nz(o, r, { t: i * r.v(.085), f: 700, f2: 1600, d: .02, a: .012, amp: 1 - i * .11, q: .8 }); return o; });

// мяу
const cat = (r, a) => vc(buf(a.d + .04), r, { q: 5.5, jit: .008, tilt: 5200, br: .05, ...a });
S('meow1', 4, .55, (r) => { const k = r.v(1, .09), d = r.x(.72, .95); return cat(r, { d, f0: [[0, 430 * k], [d * .22, 690 * k], [d * .5, 640 * k], [d, 400 * k]], fm: [[0, 420, 1700, 3500], [d * .2, 900, 2500, 4100], [d * .45, 1350, 2100, 4000], [d * .75, 950, 1450, 3700], [d, 520, 1000, 3500]], am: [[0, 0], [.05, .3], [d * .22, .9], [d * .5, 1], [d * .8, .5], [d, 0]], vib: .012 }); });
S('meow2', 4, .48, (r) => { const k = r.v(1, .09), d = r.x(.42, .56); return cat(r, { d, f0: [[0, 360 * k], [d * .45, 470 * k], [d, 780 * k]], fm: [[0, 430, 1500, 3400], [d * .5, 800, 2200, 3900], [d, 1050, 2500, 4200]], am: [[0, 0], [.04, .7], [d * .4, .75], [d * .75, 1], [d, 0]], roll: .55, rollF: 27 }); });
S('meow3', 4, .42, (r) => { const k = r.v(1, .1), d = r.x(.65, .9); return cat(r, { d, f0: [[0, 250 * k], [d * .4, 330 * k], [d, 270 * k]], fm: [[0, 380, 1200, 3000], [d * .5, 560, 1500, 3200], [d, 400, 1100, 3000]], am: [[0, 0], [.08, .9], [d * .6, 1], [d, 0]], roll: .85, rollF: 24, tilt: 2400, br: .1 }); });
S('meow4', 3, .42, (r) => { const n = 6 + floor(r() * 4), o = buf(n * .1 + .2); let t = .01; for (let i = 0; i < n; i++) { const p = r.v(740, .1); nz(o, r, { t, f: 3300, d: .006, amp: .5, q: 1.5 }); vc(o, r, { t: t + .006, d: .05, f0: [[0, p * 1.15], [.05, p * .85]], fm: [[0, 1100, 2700, 4500], [.05, 900, 2300, 4300]], am: [[0, 0], [.008, 1], [.05, 0]], br: .4, q: 4, tilt: 6000 }); t += r.x(.075, .105); } return o; });
S('hiss', 4, .5, (r) => { const d = r.x(.7, 1.05), o = buf(d + .1); nz(o, r, { f: 2600, d: .02, amp: .9, q: .6 }); nz(o, r, { t: .02, d, f: 3300, f2: 2700, q: 1.6, amp: 1, bell: true }); nz(o, r, { t: .02, d: d * .9, f: 6800, f2: 5600, q: 1.8, amp: .7, bell: true }); nz(o, r, { t: .02, d: d * .8, f: 1150, q: 2.5, amp: .4, bell: true }); return o; });
S('growl', 3, .5, (r) => { const d = r.x(1.3, 1.8), k = r.v(1, .1); return cat(r, { d, f0: [[0, 105 * k], [d * .4, 145 * k], [d * .8, 125 * k], [d, 95 * k]], fm: [[0, 380, 1000, 2500], [d * .5, 620, 1350, 2700], [d, 420, 1000, 2500]], am: [[0, 0], [.2, .8], [d * .6, 1], [d, 0]], rough: .8, jit: .03, br: .3, tilt: 2600 }); });
S('yowl', 4, .58, (r) => { const d = r.x(1.1, 1.7), o = buf(d + .1), k = r.v(1, .12); for (let j = 0; j < 2; j++) { const p = 360 * k * (j ? 1.31 : 1); vc(o, r, { t: j * .09, d: d - j * .1, f0: [[0, p], [d * .25, p * 1.6], [d * .45, p * 1.35], [d * .65, p * 2.05], [d * .9, p * 1.2]], fm: [[0, 700, 1700, 3500], [d * .4, 1300, 2200, 4000], [d * .7, 1500, 2500, 4300], [d, 800, 1500, 3500]], am: [[0, 0], [.08, .8], [d * .65, 1], [d * .9, 0]], rough: .55, jit: .03, br: .25, q: 4, tilt: 6000 }); } nz(o, r, { t: d * .5, d: d * .4, f: 3500, q: 1, amp: .3, bell: true }); return sat(o, 1.5); });
S('bark', 5, .7, (r) => { const n = r() < .4 ? 2 : 1, o = buf(.32 * n + .15), k = r.v(1, .08); for (let i = 0; i < n; i++) { const t = i * .27; nz(o, r, { t, f: 900, d: .03, amp: .6, a: .008, q: .8 }); vc(o, r, { t, d: .2, f0: [[0, 170 * k], [.05, 330 * k], [.2, 135 * k]], fm: [[0, 480, 1000, 2400], [.06, 850, 1450, 2700], [.2, 450, 950, 2300]], am: [[0, 0], [.018, 1], [.08, .85], [.2, 0]], rough: .55, br: .5, jit: .03, q: 4, tilt: 3600 }); thump(o, t, 200, 90, .04, .35); } return sat(o, 2.2); });
S('purr', 1, .42, (r) => { const o = buf(3), z = (t0, d, f, a) => { const n = Math.round(d * f); for (let i = 0; i < n; i++) { const t = t0 + i / f, e = a * (.45 + .55 * sin(Math.PI * (i + .5) / n)); if (t > 2.97) continue; md(o, t, [[r.v(58), .012, .9 * e], [r.v(125), .009, .8 * e], [r.v(260), .006, .5 * e], [r.v(520), .004, .25 * e]]); nz(o, r, { t, f: r.v(850), d: .005, amp: .28 * e, q: .8 }); } }; z(0, 1.6, 25, 1); z(1.62, 1.35, 27, .62); return o; }, { loop: true });

// вещи
S('crash_glass', 4, .7, (r) => { const o = buf(1.3); nz(o, r, { f: 5200, d: .035, amp: .9, q: .5, type: 'hp' }); thump(o, 0, 600, 240, .02, .5); const p = (t, a) => md(o, t, [[r.x(2100, 4200), r.x(.03, .11), a], [r.x(4300, 7800), r.x(.02, .08), a * .7], [r.x(8000, 12500), .025, a * .4]]); for (let i = 0; i < 7; i++) p(r.x(0, .02), .3); scatter(r, 34, .85, (t, k) => p(.03 + t, .2 * (1 - k * .5))); return o; });
S('crash_metal', 4, .68, (r) => { const o = buf(1.6), f = r.x(170, 290); md(o, 0, iron(r, f, .5, 12), .4); nz(o, r, { f: 2600, d: .03, amp: .8 }); let t = r.x(.13, .2), a = .6; for (let i = 0; i < 5; i++) { md(o, t, iron(r, f * r.v(1, .03), .22, 8), .3 * a); nz(o, r, { t, f: 3200, d: .01, amp: .4 * a }); t += r.x(.06, .16); a *= .72; } return sat(o, 1.4); });
S('crash_wood', 4, .62, (r) => { const o = buf(.9), w = (t, a) => { md(o, t, [[r.x(130, 220), .06, a], [r.x(330, 520), .035, a * .7], [r.x(800, 1500), .014, a * .4]]); nz(o, r, { t, f: r.x(1200, 2600), d: .012, amp: a * .7, q: .7 }); }; thump(o, 0, 170, 70, .07, .9); w(0, .9); scatter(r, 9, .5, (t, k) => w(.02 + t, .5 * (1 - k * .6))); return o; });
S('clay', 4, .66, (r) => { const o = buf(1), c = (t, a, f) => md(o, t, [[f, .028, a], [f * r.x(1.5, 1.8), .02, a * .7], [f * r.x(2.6, 3.2), .012, a * .5]]); thump(o, 0, 210, 85, .05, .9); nz(o, r, { f: 1700, f2: 700, d: .045, amp: 1, q: .5 }); for (let i = 0; i < 4; i++) c(r.x(0, .012), .5, r.x(480, 900)); scatter(r, 18, .55, (t, k) => c(.04 + t, .32 * (1 - k * .6), r.x(700, 2400))); nz(o, r, { t: .06, d: .5, f: 2400, f2: 900, amp: .16, bell: true }); return o; }); // земля сыплется
S('bag', 3, .35, (r) => { const o = buf(.6); scatter(r, 60, .45, (t) => nz(o, r, { t, f: r.x(1800, 6500), d: .004, amp: r.x(.2, .8), q: 1.4 })); thump(o, 0, 130, 60, .05, .6); return o; });
S('alarm', 1, .5, (r) => { // автосигнализация: четыре знаменитых перелива подряд
  const o = buf(9.6); let p = 0; const s1 = new SVF(1500, 1.5), s2 = new SVF(2900, 2.5);
  for (let i = 0; i < o.length; i++) { const x = i / SR, b = floor(x / 2.4), u = x % 2.4; let f, a = 1; if (b === 0) f = 700 + 900 * (1 - abs(((u * 2.5) % 1) * 2 - 1)); else if (b === 1) f = (u * 4) % 1 < .5 ? 1480 : 1050; else if (b === 2) f = 600 + 1100 * ((u * 5) % 1); else { f = 1750 - 1050 * ((u * 1.25) % 1); a = (u * 10) % 1 < .7 ? 1 : .15; } const e = min(1, u / .01) * min(1, (2.4 - u) / .06); const d = f / SR; p = (p + d) % 1; const q = (p + .5) % 1; s1.run((2 * p - 1 - blep(p, d)) - (2 * q - 1 - blep(q, d))); s2.run(s1.lp + s1.bp); o[i] = (s1.bp * .6 + s2.bp * .8) * a * e; } return o; }, { loop: true });
S('thunder', 3, .85, (r) => { const d = 5.5, o = buf(d), n = brown(buf(d), r, 1, .9985), s = new SVF(900, .6), cr = []; for (let i = 0; i < 9; i++) cr.push([r.x(0, 2.2) * (i ? 1 : 0), r.x(.15, .8), r.x(.3, 1)]); for (let i = 0; i < o.length; i++) { const x = i / SR; if (!(i & 31)) s.set(120 + 1500 * exp(-x * 1.4), .6); s.run(n[i] + r.s() * .05); let e = .12 * exp(-x / 2); for (const c of cr) if (x > c[0]) e += c[2] * min(1, (x - c[0]) / .015) * exp(-(x - c[0]) / c[1]) * .5; o[i] = s.lp * e; } return sat(fadeEnd(norm(o), 1.5), 2); });

// интерфейс и знаки
S('ui', 2, .2, (r) => md(nz(buf(.12), r, { f: 2600, d: .004, amp: .15 }), 0, [[587, .02, .6], [1180, .012, .2]]));
S('ui_ok', 1, .3, (r) => { const o = buf(1.1); mix(o, pluck(293.7, .8, r, { bright: .5, body: .2 }), 0, .7); mix(o, pluck(440, .8, r, { bright: .5, body: .2 }), .09, .7); return o; });
S('capture', 1, .62, (r) => { const o = buf(3.2); thump(o, 0, 160, 45, .22, 1); md(o, 0, iron(r, 196, .7, 8), .12); motif.forEach((m, i) => { const t = [0, .16, .32, .5, .78][i]; mix(o, piano(mtof(62 + m), 2.2, r), t, .5); mix(o, piano(mtof(50 + m), 2.2, r), t, .32); }); mix(o, reed(mtof(57), 1.6, r), .78, .12); mix(o, reed(mtof(62), 1.6, r), .78, .12); return fadeEnd(o, .8); });
S('sense_on', 1, .5, (r) => { const o = buf(1.8); thump(o, .1, 190, 38, .5, 1, .16); nz(o, r, { d: .9, f: 4200, f2: 240, q: 1.6, amp: .7, bell: true }); md(o, .12, [[293, .5, .12], [440, .6, .1], [587, .5, .07], [622, .5, .05]]); return fadeEnd(o, .4); });
S('sense_off', 1, .36, (r) => { const o = buf(.9); nz(o, r, { d: .6, f: 300, f2: 3000, q: 1.4, amp: .8, bell: true }); mix(o, rev(md(buf(.5), 0, [[293, .12, .3], [440, .12, .2]])), 0, .6); return o; });
S('echo', 2, .45, (r) => { const o = buf(3), w = [0, 3, 7][floor(r() * 3)]; mix(o, rev(piano(mtof(62 + w), 1.4, r)), 0, .6); mix(o, piano(mtof(69 + w), 1.7, r), 1.38, .25); vc(o, r, { t: .5, d: 2.1, f0: [[0, 330], [1, 420], [2.1, 300]], fm: [[0, 500, 1300, 3200], [1, 900, 1900, 3600], [2.1, 450, 1000, 3200]], am: [[0, 0], [1, .12], [2.1, 0]], br: 1.6, tilt: 1500 }); return fadeEnd(o, .8); });
S('victory', 1, .7, (r) => { const o = buf(6); motifM.forEach((m, i) => { const t = [0, .36, .73, 1.1, 1.83][i]; mix(o, piano(mtof(62 + m), 3, r, 6), t, .45); mix(o, reed(mtof(62 + m), i === 4 ? 3 : .55, r), t, .22); }); [[0, [38, 57, 62, 66]], [1.1, [33, 57, 61, 64]], [1.83, [38, 57, 62, 66, 69]]].forEach(([t, c]) => c.forEach((m, i) => mix(o, i ? piano(mtof(m), 3, r, 6) : pluck(mtof(m), 2, r), t + i * .012, i ? .2 : .6))); nz(o, r, { t: 1.83, f: 6500, d: .5, amp: .05, type: 'hp' }); return fadeEnd(o, 1.2); });
S('defeat', 1, .62, (r) => { const o = buf(5.5); [0, -2, -4, -5].forEach((m, i) => { mix(o, piano(mtof(62 + m), 3, r, 14), i * .73, .5); mix(o, piano(mtof(50 + m), 3, r, 14), i * .73, .3); }); mix(o, pluck(mtof(33), 3, r), 2.19, .9); mix(o, reed(mtof(57), 2.6, r), 2.3, .1); thump(o, 2.19, 90, 36, .5, .6); return fadeEnd(o, 1.2); });
S('sting', 2, .55, (r) => { const o = buf(2.6); mix(o, rev(md(buf(.7), 0, iron(r, 150, .2, 8), .4)), 0); thump(o, .7, 150, 41, .4, 1.1); md(o, .7, iron(r, 98, .9, 10), .2); mix(o, piano(mtof(38), 1.9, r, 14), .7, .5); mix(o, piano(mtof(44), 1.9, r, 14), .7, .35); return fadeEnd(o, .8); });
S('heart', 1, .6, () => { const o = buf(.6); thump(o, 0, 90, 46, .055, 1, .02); thump(o, .2, 105, 54, .04, .65, .02); return o; });

// быт
S('eat', 3, .4, (r) => { const o = buf(1.1); for (let i = 0; i < 4; i++) { const t = i * r.v(.24); scatter(r, 9, .09, (u) => nz(o, r, { t: t + u, f: r.x(1200, 4200), d: .005, amp: r.x(.3, .9), q: 1.2 })); thump(o, t, 260, 140, .02, .3); } return o; });
S('drink', 3, .36, (r) => { const o = buf(1.2); for (let i = 0; i < 5; i++) { const t = i * .22 + r() * .02, f = r.v(620); thump(o, t, f, f * 2.1, .02, .7, .025); thump(o, t + .05, f * 1.4, f * 2.4, .012, .35, .02); nz(o, r, { t, f: 2400, d: .012, amp: .3 }); } return o; });
S('scoop', 3, .5, (r) => { const o = buf(1.1); nz(o, r, { d: .6, f: 2300, f2: 3800, q: 1.2, amp: .8, bell: true }); scatter(r, 70, .6, (t) => md(o, t, [[r.x(1500, 6000), .004, r.x(.1, .4)]])); md(o, .62, iron(r, 620, .16, 7), .25); return o; });
S('broom', 4, .4, (r) => { const o = buf(.8), d = r.x(.4, .6); nz(o, r, { d, f: 2200, f2: r.x(3500, 4500), q: .8, amp: .8, bell: true }); scatter(r, 40, d, (t) => nz(o, r, { t, f: r.x(2500, 7000), d: .003, amp: .35, q: 2 })); return o; });
S('granny', 5, .5, (r) => babble(r, r.x(215, 250), 7 + floor(r() * 6), { speed: 1.05, br: .28, rough: .12, scale: 1.08, drop: .82, wob: .17 }));
S('janitor', 5, .5, (r) => babble(r, r.x(98, 118), 5 + floor(r() * 6), { speed: .92, br: .22, rough: .35, scale: .96, drop: .72 }));
// дальний город
S('city_train', 1, .3, (r) => { const o = buf(6); for (const f of [277, 330, 415]) mix(o, reed(f, 1.7, r, .2), .1, .3), mix(o, reed(f, 2.4, r, .2), 2.1, .3); for (let i = 0; i < 9; i++) { nz(o, r, { t: 3.2 + i * .3, f: 300, d: .04, amp: .3 }); nz(o, r, { t: 3.3 + i * .3, f: 260, d: .04, amp: .22 }); } return fadeEnd(filt(o, 'lp', 900), 1); });
S('city_door', 2, .3, (r) => { const o = buf(1.4); thump(o, 0, 120, 55, .14, 1); md(o, 0, iron(r, 110, .4, 6), .3); md(o, .12, iron(r, 130, .2, 5), .15); return filt(o, 'lp', 1100); });
S('city_car', 2, .3, (r) => { const d = 6, o = brown(buf(d), r, 1, .99), s = new SVF(300, .7); for (let i = 0; i < o.length; i++) { const x = i / o.length, e = pow(sin(Math.PI * x), 3); if (!(i & 63)) s.set(180 + 900 * e, .7); s.run(o[i] + r.s() * .06); o[i] = s.lp * e; } return o; });

// петли среды (стерео — два прохода)
const st = (f) => (r) => [f(r), f(r)];
S('rain', 1, .4, st((r) => { const o = buf(6.5), a = new SVF(1100, .5), b = new SVF(5200, .5); for (let i = 0; i < o.length; i++) { const x = r.s(); a.run(x); b.run(x); o[i] = a.bp * .35 + b.bp * .3; } for (let i = 0; i < 700; i++) { const t = r() * 6.4; if (r() < .4) { const f = r.x(700, 2600); thump(o, t, f, f * 1.5, .006, r.x(.05, .3), .01); } else nz(o, r, { t, f: r.x(1500, 7000), d: .003, amp: r.x(.1, .5), q: 1.5 }); } return loopify(o, .5); }), { loop: true });
S('wind', 1, .35, st((r) => { const o = brown(buf(13), r, .7, .992), a = new SVF(400, 2), b = new SVF(900, 6), h = [r() * 9, r() * 9, r() * 9]; for (let i = 0; i < o.length; i++) { const x = i / SR, g = .5 + .25 * sin(x * .7 + h[0]) + .25 * sin(x * 1.63 + h[1]); if (!(i & 63)) { a.set(180 + 420 * g, 1.2); b.set(500 + 700 * g + 60 * sin(x * 3 + h[2]), 9); } const n = o[i] + r.s() * .06; a.run(n); b.run(n); o[i] = a.bp * (.4 + g) + b.bp * g * g * .5; } return loopify(o, 1); }), { loop: true });
S('hum', 1, .3, (r) => { const o = buf(2); for (let i = 0; i < o.length; i++) { const x = i / SR, w = TAU * 50 * x; o[i] = .3 * sin(w) + .8 * sin(2 * w) + .35 * sin(4 * w + 1) + .3 * sin(6 * w) + .16 * sin(8 * w + 2) + .1 * sin(12 * w) + .07 * sin(18 * w) * (1 + .3 * sin(TAU * x)); } return o; }, { loop: true });
S('highway', 1, .3, st((r) => { const o = brown(buf(13), r, 1, .985), a = new SVF(420, .6), h = r() * 6; for (let i = 0; i < o.length; i++) { const x = i / SR; a.run(o[i]); o[i] = a.lp * (.7 + .3 * sin(x * 1.1 + h) * sin(x * .43 + h)); } return loopify(o, 1); }), { loop: true });
S('inside', 1, .3, st((r) => { const o = brown(buf(6.5), r, .5, .997); filt(o, 'lp', 260); for (const f of [50, 100, 147]) { const p = r() * 6; for (let i = 0; i < o.length; i++) o[i] += .07 * sin(TAU * f * i / SR + p); } for (let i = 0; i < 6; i++) { const f = r.x(900, 1700); thump(o, r() * 6, f, f * 1.4, .02, .12, .02); } return loopify(o, .5); }), { loop: true });

// ── аккорды запахов ── петли для чутья: у каждого запаха свой тембр (всё в ре миноре, складываются без грязи)
const chordL = (d, f) => (r) => [0, 1].map(() => { const o = buf(d + .8); f(o, r, d + .8); return loopify(o, .8); });
const swellPad = (o, r, d, notes, br, k = .5) => { for (const m of notes) mix(o, pad(mtof(m), d, r, br).map((v, i) => v / max(.12, min(1, i / SR / (d * .28)) * min(1, (d - i / SR) / (d * .35)))), 0, k); };
S('sc_fish', 1, .16, chordL(6, (o, r, d) => { swellPad(o, r, d, [74, 81], 2600, .12); for (let i = 0; i < 26; i++) { const f = mtof([86, 88, 93, 98, 81][floor(r() * 5)]); md(o, r() * (d - .3), [[f, .35, .1], [f * 2.76, .12, .04]]); } }), { loop: true }); // стеклянная чешуя
S('sc_mouse', 1, .15, chordL(4, (o, r, d) => { for (let i = 0; i < 46; i++) { const f = mtof([86, 89, 93, 96][floor(r() * 4)]); md(o, r() * (d - .15), [[f, .03, .3], [f * 2, .015, .15]]); } }), { loop: true });
S('sc_foe', 1, .2, chordL(5, (o, r, d) => { swellPad(o, r, d, [62, 63, 68], 2400, .4); for (let i = 0; i < o.length; i++) o[i] *= .6 + .4 * sin(TAU * 7.5 * i / SR); sat(o, 2.5); }), { loop: true }); // малая секунда жжёт
S('sc_stray', 1, .15, chordL(5, (o, r, d) => { swellPad(o, r, d, [62, 67, 69], 1500, .4); for (let i = 0; i < o.length; i++) o[i] *= .75 + .25 * sin(TAU * 4 * i / SR); }), { loop: true });
S('sc_friend', 1, .2, chordL(6, (o, r, d) => { swellPad(o, r, d, [50, 57, 65, 69], 900, .4); for (let i = 0; i < o.length; i++) o[i] *= .8 + .2 * sin(TAU * 1.5 * i / SR); }), { loop: true });
S('sc_dog', 1, .24, chordL(6, (o, r, d) => { swellPad(o, r, d, [33, 38, 45], 420, .6); }), { loop: true });
S('sc_granny', 1, .17, chordL(8, (o, r, d) => { swellPad(o, r, d, [65, 69, 72], 1300, .16); [77, 81, 84, 88, 84, 81, 86, 84, 77, 79, 81, 84, 81, 79, 77, 72].forEach((m, i) => md(o, .05 + i * .5, [[mtof(m), .5, .22], [mtof(m) * 2.98, .16, .07], [mtof(m) * 5.9, .05, .03]])); }), { loop: true }); // шкатулка с вальсом
S('sc_janitor', 1, .15, chordL(5, (o, r, d) => { swellPad(o, r, d, [62, 69, 76], 3200, .25); nz(o, r, { d: d, f: 5200, q: 3, amp: .1, bell: false, a: .01, len: d }); filt(o, 'hp', 420); }), { loop: true });
S('sc_boss', 1, .28, chordL(6, (o, r, d) => { swellPad(o, r, d, [26, 32, 38], 700, .7); const n = brown(buf(d), r, .5, .98); for (let i = 0; i < o.length; i++) o[i] = o[i] * (.6 + .4 * sin(TAU * 3 * i / SR)) + n[i] * .4; sat(o, 3); }), { loop: true });
S('sc_trash', 1, .18, chordL(5, (o, r, d) => { swellPad(o, r, d, [44, 50.4], 500, .3); for (let i = 0; i < 40; i++) { const f = r.x(140, 520); thump(o, r() * (d - .2), f, f * 2.2, .03, .4, .04); } }), { loop: true });
S('sc_warm', 1, .18, chordL(6, (o, r, d) => { swellPad(o, r, d, [53, 60, 69], 1000, .4); }), { loop: true });

// ── музыка ── root = нота образца по вариантам
S('m_kick', 1, .8, (r) => sat(nz(thump(buf(.5), 0, 150, 47, .13, 1, .025), r, { f: 1800, d: .004, amp: .3 }), 1.8));
S('m_snare', 3, .5, (r) => { const o = buf(.5); nz(o, r, { f: 2100, f2: 1500, d: .06, amp: .8, q: .5 }); nz(o, r, { t: .012, f: 4800, d: .045, amp: .5, a: .01 }); md(o, 0, [[186, .05, .5], [288, .035, .3]]); return sat(o, 1.5); });
S('m_snare2', 2, .62, (r) => { const o = buf(.5); nz(o, r, { f: 1900, d: .085, amp: 1, q: .4 }); md(o, 0, [[172, .08, .9], [262, .05, .6], [410, .03, .3]]); return sat(o, 3); });
S('m_brush', 3, .24, (r) => { const o = buf(.75); nz(o, r, { d: .62, f: 2600, f2: 4200, q: .7, amp: .7, bell: true }); scatter(r, 30, .5, (t) => nz(o, r, { t, f: 5500, d: .003, amp: .25 })); return o; });
S('m_hat', 4, .2, (r) => { const o = buf(.12); nz(o, r, { f: r.v(8200), d: .014, amp: 1, type: 'hp' }); md(o, 0, [[r.v(6200), .01, .2], [r.v(9100), .008, .2]]); return o; });
S('m_hatO', 2, .2, (r) => { const o = buf(.5); nz(o, r, { f: 7200, d: .1, amp: 1, type: 'hp' }); return o; });
S('m_rim', 2, .3, (r) => { const o = buf(.14); md(o, 0, [[r.v(820), .012, .7], [1650, .008, .5], [2700, .005, .3]]); return o; });
S('m_shaker', 3, .16, (r) => { const o = buf(.16); nz(o, r, { d: r.x(.07, .11), f: 6200, q: 1, amp: 1, bell: true }); return o; });
S('m_bass', 3, .75, (r, i) => sat(pluck(mtof([29, 34, 40][i]), 2.4, r, { damp: .55, bright: .3 }), 1.7), { root: [29, 34, 40] });
S('m_bassd', 3, .6, (r, i) => { const f = mtof([29, 34, 40][i]), o = pluck(f, 1.3, r, { damp: .35, bright: .6, body: .3 }); let p = 0; for (let k = 0; k < o.length; k++) { p = (p + f / SR) % 1; o[k] = o[k] * .8 + (2 * p - 1 - blep(p, f / SR)) * .4 * exp(-k / SR / .5); } return fadeEnd(filt(sat(o, 6), 'lp', 1500, .9), .3); }, { root: [29, 34, 40] });
S('m_piano', 4, .5, (r, i) => piano(mtof([50, 57, 64, 71][i]), 3.6, r, 12), { root: [50, 57, 64, 71] });
S('m_acc', 3, .32, (r, i) => reed(mtof([57, 64, 71][i]), 2.6, r), { root: [57, 64, 71] });
S('m_accS', 2, .32, (r, i) => reed(mtof([60, 69][i]), .75, r, .2), { root: [60, 69] });
S('m_stab', 2, .38, (r, i) => { const o = buf(.5), c = i ? [50, 57, 62, 66] : [50, 57, 60, 65, 69]; for (const m of c) mix(o, pad(mtof(m), .5, r, 1500), 0, .4); const n = o.length; for (let k = 0; k < n; k++) o[k] = 0; for (const m of c) { let p = r(), a = mtof(m) / SR, s = new SVF(900, 1.6); for (let k = 0; k < n; k++) { p = (p + a) % 1; if (!(k & 31)) s.set(500 + 1700 * exp(-k / SR / .05), 1.6); s.run(p < .5 ? 1 : -1); o[k] += s.lp * exp(-k / SR / .11) * min(1, k / 90); } } return o; }, { root: [62, 62] });
S('m_pad', 3, .3, (r, i) => [0, 1].map(() => pad(mtof([50, 57, 64][i]), 6.4, r, 1100)), { root: [50, 57, 64] });
S('m_trem', 2, .34, (r, i) => { const o = pad(mtof([38, 50][i]), 3, r, 900); for (let k = 0; k < o.length; k++) o[k] *= .45 + .55 * abs(sin(TAU * 5.467 / 2 * k / SR)); return o; }, { root: [38, 50] }); // дрожь струн в шестнадцатые
S('m_choir', 2, .5, (r, i) => [0, 1].map(() => choir(mtof([38, 45][i]), 3.6, r, i ? [560, 900] : [430, 760])), { root: [38, 45] });
S('m_anvil', 3, .5, (r) => { const o = buf(1.3); md(o, 0, iron(r, r.v(310, .04), .45, 12), .35); nz(o, r, { f: 3000, d: .02, amp: .6 }); thump(o, 0, 170, 70, .07, .8); return sat(o, 2); });
S('m_tom', 2, .75, (r, i) => { const o = buf(1); thump(o, 0, i ? 190 : 140, i ? 78 : 56, .2, 1.1, .03); nz(o, r, { f: 700, d: .03, amp: .6, q: .6 }); return sat(o, 1.8); });
S('m_vinyl', 1, .14, st((r) => { const o = brown(buf(7.5), r, .12, .97); for (let i = 0; i < o.length; i++) o[i] += r.s() * .012; for (let i = 0; i < 90; i++) nz(o, r, { t: r() * 7.4, f: r.x(1500, 6500), d: r.x(.0006, .002), amp: pow(r(), 4) * 1.6 + .1, q: 1, a: .0003 }); return loopify(o, .2); }), { loop: true });

// ── импульсы помещений ── (стерео, без нормализации по громкости: энергия = 1)
const ir = (d, dec, lp0, lp1, taps, modes = []) => (r) => [0, 1].map(() => { const o = buf(d), s = new SVF(lp0, .5); for (let i = 0; i < o.length; i++) { const x = i / SR; if (!(i & 63)) s.set(lp1 + (lp0 - lp1) * exp(-x * 2.5), .5); s.run(r.s()); o[i] = s.lp * exp(-x / dec) * min(1, x / .012) * .5; } for (const [t, a, w] of taps) nz(o, r, { t: r.v(t, .03), f: 1500, d: w, amp: a * r.x(.6, 1.2), q: .4, a: .003 }); for (const [f, dd, a] of modes) md(o, .004, [[f * r.v(1, .004), dd, a]]); return fadeEnd(o, .3); });
S('ir_yard', 1, 1, ir(2.4, .42, 3800, 700, [[.085, 2.2, .006], [.14, 1.6, .008], [.235, 1.8, .01], [.33, .9, .015], [.47, .8, .02], [.71, .4, .03], [.95, .25, .04]]), { ir: true }); // шлепки от панелек
S('ir_boiler', 1, 1, ir(3.2, .85, 6500, 900, [[.017, 1.5, .004], [.031, 1.3, .004], [.052, 1, .006]], [[118, .9, .08], [187, .8, .07], [263, .7, .05], [441, .5, .04], [702, .4, .03]]), { ir: true });

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h; };
// → {ch:[Float32Array], loop, root}
export function render(name, i = 0) {
  const rc = R[name], r = rngOf(hash(name) + i * 7919); let ch = rc.f(r, i); if (!Array.isArray(ch)) ch = [ch];
  let e = 0, pk = 1e-9; const W = floor(SR * .05);
  for (const o of ch) { let x1 = 0, y1 = 0; if (!rc.ir && !rc.loop) for (let k = 0; k < o.length; k++) { const y = o[k] - x1 + .9975 * y1; x1 = o[k]; y1 = y; o[k] = y; } for (let k = 0; k < o.length; k += W) { let s = 0, m = min(o.length, k + W); for (let j = k; j < m; j++) { s += o[j] * o[j]; pk = max(pk, abs(o[j])); } e = max(e, s / W); } }
  if (rc.ir) { let s = 0; for (const o of ch) for (const v of o) s += v * v; const g = 1 / sqrt(s / ch.length); for (const o of ch) for (let k = 0; k < o.length; k++) o[k] *= g; }
  else { const g = min(.26 / sqrt(e + 1e-12), .97 / pk); for (const o of ch) { for (let k = 0; k < o.length; k++) o[k] *= g; if (!rc.loop) { const a = 90, z = min(600, o.length >> 2); for (let k = 0; k < a; k++) o[k] *= k / a; for (let k = 0; k < z; k++) o[o.length - 1 - k] *= k / z; } } }
  return { ch, loop: !!rc.loop, root: rc.root?.[i] };
}
