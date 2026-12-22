// Кошачье чутьё: химия запахов, волны звука, сердца сквозь стены. Всё в G.overlay поверх кадра.
import * as THREE from 'three';
import * as S from './sense_shaders.js';
import { T, typeOf, typeOfFood, describe, describeFood, describeSecret } from './sense_lore.js';
const N = 64, ROWS = 28, WAVES = 24, LIFE = 32, SPARK = 40, SEG = 110, clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function createSense(G) {
  const hi = G.quality >= 1, PUFF = hi ? 16 : 7, STR = hi ? 3 : 2, U = { t: { value: 0 }, K: { value: 0 }, warpK: { value: 0 }, inten: { value: 1 }, res: G.post?.U.res || { value: new THREE.Vector2(1, 1) }, nf: { value: new THREE.Vector2(.12, 600) }, dp: { value: G.post?.main.depthTexture || null } };
  const tex = () => { const x = new THREE.DataTexture(new Float32Array(N * ROWS * 4), N, ROWS, THREE.RGBAFormat, THREE.FloatType); x.minFilter = x.magFilter = THREE.NearestFilter; return x; }, tp = tex(), tq = tex();
  const c2 = { value: Array.from({ length: 9 }, () => new THREE.Vector3(1, 1, 1)) }; for (const k of ['foe', 'friend', 'dog', 'granny', 'janitor', 'boss', 'mouse', 'fish', 'trash']) c2.value[T[k].id].set(...T[k].col2);
  const root = new THREE.Group(); root.visible = false; G.overlay.add(root);
  const quad = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), mesh = (vs, fs, attrs, max, geo, un = {}, order = 0) => {
    const g = new THREE.InstancedBufferGeometry(); if (geo) { g.setAttribute('position', geo.p); g.setIndex(geo.i); } else { g.setAttribute('position', new THREE.BufferAttribute(quad, 3)); g.setIndex([0, 1, 2, 0, 2, 3]); }
    const A = {}; for (const k in attrs) { A[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * attrs[k]), attrs[k]); A[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, A[k]); } g.instanceCount = 0;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { ...U, ...un }, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation })); m.frustumCulled = false; m.renderOrder = order; root.add(m); m.A = A; return m;
  };
  const sp = new Float32Array((SEG + 1) * 6), si = []; for (let i = 0; i <= SEG; i++) { sp.set([i / SEG, -1, 0, i / SEG, 1, 0], i * 6); if (i < SEG) si.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  const strip = { p: new THREE.BufferAttribute(sp, 3), i: si }, TX = { tp: { value: tp }, tq: { value: tq }, c2 };
  const wA = Array.from({ length: 8 }, () => new THREE.Vector4()), wB = Array.from({ length: 8 }, () => new THREE.Vector4()), nW = { value: 0 }, ivp = { value: new THREE.Matrix4() }, gp = { value: new THREE.Vector3() };
  const sonar = mesh(S.sonarV, S.sonarF, {}, 1, null, { wA: { value: wA }, wB: { value: wB }, nW, ivp }, 0); sonar.geometry.instanceCount = 1;
  const ribbon = mesh(S.ribbonV, S.ribbonF, { iA: 4, iB: 4, iC: 3 }, ROWS * STR, strip, TX, 1), puff = mesh(S.puffV, S.puffF, { iA: 4, iB: 4, iC: 3 }, ROWS * PUFF, null, TX, 2);
  const life = mesh(S.lifeV, S.lifeF(hi ? 26 : 15), { iP: 4, iQ: 4, iR: 4, iC: 3 }, LIFE, null, {}, 3), waves = mesh(S.waveV, S.waveF, { iP: 4, iC: 4 }, WAVES, null, {}, 4), sparks = mesh(S.sparkV, S.sparkF, { iP: 4, iC: 4 }, SPARK, null, {}, 5);
  const goal = mesh(S.goalV, S.goalF, {}, 1, null, { gp }, 6); goal.geometry.instanceCount = 1;

  // ── химия ── у каждого существа память следа: где, когда, сколько тогда уже выпало дождя и надуло ветра
  const M = new Map(); let wash = 0, wx = 0, wz = 0, clock = 0, recT = 0, pickT = 0, readT = 0, gpuT = 0, sndT = 0; const wind = new THREE.Vector3(.6, 0, .25), v = new THREE.Vector3(), head = new THREE.Vector3();
  const heatAt = (p) => { let h = 0; const z = G.yard?.zones; if (z) for (const q of z) if (q.id === 'pipes') h = Math.max(h, 1 - Math.hypot(p.x - q.center.x, p.z - q.center.z) / (q.radius * 1.3)); const b = G.yard?.boss; if (b) h = Math.max(h, 1 - Math.hypot(p.x - b.center.x, p.z - b.center.z) / (b.radius * 1.4)); return clamp(h, 0, 1); };
  let uid = 0, rdt = .016; const memo = (a) => { let m = M.get(a); if (!m) M.set(a, m = { a, seed: (uid++ * 1.618) % 6.28, d: new Float32Array(N * 8), n: 0, h: 0, s: 0, type: typeOf(a, G), last: 0, dist: 0, phase: 0, near: null, seen: clock }); return m; };
  // d: x y z время | дождь ветерX ветерZ (путь+жар)
  function record(a) {
    if (a === G.player || a.alive === false) return; const m = memo(a), p = a.pos; m.seen = clock; m.type = typeOf(a, G); const k = ((m.h - 1 + N) % N) * 8; let dl = 9; if (m.n) { dl = Math.hypot(p.x - m.d[k], p.y - m.d[k + 1], p.z - m.d[k + 2]); if (dl > 9) { m.n = 0; dl = 9; } else if (dl < .75) return; }
    const j = m.h * 8, D = m.d; m.s = (m.s + Math.min(dl, 4)) % 1000; D[j] = p.x; D[j + 1] = p.y; D[j + 2] = p.z; D[j + 3] = clock; D[j + 4] = wash; D[j + 5] = wx; D[j + 6] = wz; D[j + 7] = Math.floor(m.s * 8) + heatAt(p) * .99; m.h = (m.h + 1) % N; m.n = Math.min(m.n + 1, N - 13);
  }
  const put = (o, x, y, z, st, w, age, s, heat) => { const A = tp.image.data, B = tq.image.data; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = st; B[o] = w; B[o + 1] = age; B[o + 2] = s; B[o + 3] = heat; };
  const NEAR = { d: 0, age: 0, wash: 0, x: 0, y: 0, z: 0 };
  function trailRow(row, m, P) { // диффузия, ветер, дождь, тепло → точки строки
    const ty = m.type, D = m.d, rain = G.rain || 0, lift = (ty.low ? .16 : .42) * (1 - .6 * rain); let o = row * N * 4, best = 1e9; const wetK = 1 + .45 * (G.wet || 0) * (ty === T.dog ? 1.6 : 1);
    for (let i = 0; i < m.n; i++, o += 4) {
      const j = ((m.h - m.n + i + N) % N) * 8, age = clock - D[j + 3], wd = wash - D[j + 4], pk = D[j + 7], heat = (pk % 1), s = Math.floor(pk) / 8; let dx = (wx - D[j + 5]) * .55, dz = (wz - D[j + 6]) * .55; const l = Math.hypot(dx, dz), cap = 2.6 / (2.6 + l) * (ty.low ? .3 : 1); dx *= cap; dz *= cap;
      const st = Math.exp(-age / ty.tau - wd) / (1 + age * .03) * wetK, x = D[j] + dx, y = D[j + 1] + lift + heat * Math.min(age * .22, 3.4) + (ty.low ? 0 : Math.min(age * .012, .5) * (1 - rain)), z = D[j + 2] + dz;
      put(o, x, y, z, st, (.2 + .17 * Math.sqrt(age)) * ty.w, age, s, heat); const e = (x - P.x) ** 2 + (y - P.y) ** 2 + (z - P.z) ** 2; if (st > .12 && e < best) { best = e; NEAR.age = age; NEAR.wash = 1 - Math.exp(-wd); NEAR.x = x; NEAR.y = y; NEAR.z = z; }
    }
    NEAR.d = Math.sqrt(best); const a = m.a.pos, j = ((m.h - 1 + N) % N) * 8, extra = Math.min(.75, Math.hypot(a.x - D[j], a.z - D[j + 2])); if (m.a.alive !== false && m.seen > clock - 1) { let n = m.n; if (extra < .35 && n) { o -= 4; n--; } put(o, a.x, a.y + lift, a.z, wetK, .2 * ty.w, 0, Math.floor(D[j + 7]) / 8 + extra, 0); o += 4; const sp = Math.hypot(m.a.vel?.x || 0, m.a.vel?.z || 0); m.rest = clamp((m.rest || 0) + (sp < .6 ? rdt * .7 : -rdt * 3), 0, 1); if (m.rest < .05) return n + 1; const up = m.a.kind === 'human' ? 1.1 : 0;
      const h = (ty.low ? .5 : 1.8 + up) * m.rest * (1 - .5 * rain) * Math.sqrt(ty.w), s0 = Math.floor(D[j + 7]) / 8 + extra; for (let i = 1; i <= 11; i++, o += 4) { const k = i / 11, r = .42 * ty.w * k, an = k * 5 + clock * .5 + m.seed; put(o, a.x + Math.sin(an) * r + wind.x * k * k * 1.4, a.y + lift + k * h + up * Math.min(1, k * 3) * .5, a.z + Math.cos(an) * r + wind.z * k * k * 1.4, wetK * (1 - k * k) * 1.05, (.2 + k * .34) * ty.w, k * 4, s0 + k * h * 1.6, 0); } return n + 12; } return m.n; // стоит на месте: запах вьётся столбиком
  }
  function plume(row, q, ty, P) { // струя от еды: вверх, дождь прижимает
    const h = (2.1 + heatAt(q.pos)) * (1 - .55 * (G.rain || 0)); let o = row * N * 4; for (let i = 0; i < 14; i++, o += 4) { const k = i / 13, b = k * k * 1.3; put(o, q.pos.x + wind.x * b, q.pos.y + .1 + k * h, q.pos.z + wind.z * b, (1 - k) * 1.35, (.2 + k * .5) * ty.w, k * 5, k * h - clock * .35 % 1000, 0); } return 14;
  }
  function thread(row, q, P) { // нить тайника тянется к носу
    const p = q.pos; let o = row * N * 4, s = 0, L = P.distanceTo(p); for (let i = 0; i < 24; i++, o += 4) { const k = i / 23, b = Math.sin(k * Math.PI); put(o, P.x + (p.x - P.x) * k + Math.sin(k * 9 + clock * .6) * b * .5, P.y + (p.y + .3 - P.y) * k + b * (.6 + L * .05), P.z + (p.z - P.z) * k + Math.cos(k * 8 - clock * .5) * b * .5, clamp(k * 1.6 - .12, 0, 1) * (1.25 - L / 45), .13 + .14 * k, 2, k * L, 0); } return 24;
  }

  // ── волны ── пул живёт всегда, чтобы чутьё включалось уже «посреди» звука
  const W = Array.from({ length: WAVES }, () => ({ on: false, p: new THREE.Vector3(), t: 0, d: 1, R: 1, k: 0, c: [1, 1, 1], src: null })); let wi = 0;
  const WC = { step: [.55, .85, 1], meow: [.6, 1, .8], crash: [1, .75, .35], hiss: [1, .35, .3], bark: [1, .6, .3], alarm: [1, .3, .25], voice: [.8, .6, 1], fight: [1, .3, .2] };
  G.events.on('noise', (e) => { if (!e?.pos) return; const loud = e.loud ?? .3; for (const w of W) if (w.on && w.src === e.source && w.src && w.t < .3 && w.k > loud * .8) return; const w = W[wi]; wi = (wi + 1) % WAVES; w.on = true; w.p.copy(e.pos).y += .25; w.t = 0; w.R = 1.2 + loud * 34; w.d = .75 + w.R / 21; w.k = .25 + loud * 1.1; w.c = WC[e.kind] || WC.step; w.src = e.source || null; });

  // ── выбор строк ── кого рисуем: ближайшие следы, еда, тайники
  const rows = Array.from({ length: ROWS }, () => ({ kind: 0, o: null, ty: null, fade: 0 })); let nRows = 0; const cand = [];
  const foodTy = new WeakMap(), fty = (f) => { let t = foodTy.get(f); if (!t) foodTy.set(f, t = typeOfFood(f)); return t; };
  function choose(P) {
    cand.length = 0; for (const [a, m] of M) { const j = ((m.h - 1 + N) % N) * 8; if (!m.n || clock - m.d[j + 3] > m.type.tau * 2.2 && clock - m.seen > 3) { if (clock - m.seen > 3) M.delete(a); continue; } const d = Math.min(a.pos.distanceTo(P), Math.hypot(m.d[j] - P.x, m.d[j + 2] - P.z)); if (d < 62 && m.n > 0) cand.push([d, 0, m, m.type]); }
    for (const f of G.yard?.food || []) { const d = f.pos.distanceTo(P); if (d < 40) cand.push([d + 6, 1, f, fty(f)]); } for (const s of G.yard?.secrets || []) { if (s.taken || s.found) continue; const d = s.pos.distanceTo(P); if (d < 35) cand.push([d - 10, 2, s, T.fish]); }
    cand.sort((a, b) => a[0] - b[0]); nRows = Math.min(ROWS, cand.length); let ir = 0, ip = 0; const A = ribbon.A, B = puff.A;
    for (let r = 0; r < nRows; r++) { const [, kind, o, ty] = cand[r], R = rows[r]; R.kind = kind; R.o = o; R.ty = ty; const sd = kind ? r * 1.7 : o.seed, cl = ty.col, k = kind === 2 ? .85 : 1; for (let s = 0; s < STR; s++, ir++) { A.iA.setXYZW(ir, r, s, ty.id, 2); A.iB.setXYZW(ir, k, sd, 0, 0); A.iC.setXYZ(ir, ...cl); } for (let s = 0; s < PUFF; s++, ip++) { B.iA.setXYZW(ip, r, s, ty.id, 2); B.iB.setXYZW(ip, k, sd, 0, 0); B.iC.setXYZ(ip, ...cl); } }
    ribbon.geometry.instanceCount = ir; puff.geometry.instanceCount = ip; for (const k of ['iB', 'iC']) A[k].needsUpdate = B[k].needsUpdate = true;
    let n = 0; const a = sparks.A; for (const p of G.yard?.perches || []) { if (n >= SPARK - 8) break; const d = p.distanceTo(P); if (d > 24 || d < 1) continue; a.iP.setXYZW(n, p.x, p.y, p.z, n * 1.3); a.iC.setXYZW(n, .55, .9, 1, .8); n++; }
    for (const s of G.yard?.secrets || []) { if (n >= SPARK) break; if (s.taken || s.found || s.pos.distanceTo(P) > 35) continue; a.iP.setXYZW(n, s.pos.x, s.pos.y + .2, s.pos.z, n); a.iC.setXYZW(n, .5, 1, 1, 2.2); n++; } a.iP.needsUpdate = a.iC.needsUpdate = true; sparks.geometry.instanceCount = n;
  }

  const chord = {}; const api = { reading: null, types: T, update };
  let quiet = true;
  function update(dt) {
    clock += dt; const rain = G.rain || 0; wash += rain * dt * .045; const gw = G.gpu?.U?.wind?.value; if (gw) wind.copy(gw); const gust = .7 + .5 * Math.sin(clock * .37) * Math.sin(clock * .11); wx += wind.x * gust * dt; wz += wind.z * gust * dt;
    if ((recT -= dt) < 0) { recT = .16; for (const a of G.actors) record(a); if (G.ai?.prey) for (const a of G.ai.prey) if (a?.pos) record(a); }
    for (const w of W) if (w.on && (w.t += dt) > w.d) w.on = false;
    const K = G.sense || 0; if (K < .01) { if (!quiet) { quiet = true; root.visible = false; api.reading = null; G.audio?.scent?.(null); } return; }
    if (quiet) { quiet = false; root.visible = true; pickT = 0; readT = 0; }
    const raw = rdt = G.time.raw || dt, cam = G.camera, P = head.copy(G.player.pos); P.y += .5; const F = G.post?.U; U.t.value = clock % 1000; U.K.value = K * K * (3 - 2 * K); U.warpK.value = F ? .05 + .16 * K + .1 * F.slow.value : 0; U.nf.value.set(cam.near, cam.far);
    if ((pickT -= raw) < 0) { pickT = .3; choose(P); }
    // запахи: химия строк, подпись, аккорд
    const best = { s: 0, d: 0, r: null, age: 0, wash: 0 }; for (const k in chord) chord[k] = 0; const A = ribbon.A, B = puff.A; let near = 0;
    for (let r = 0; r < nRows; r++) {
      const R = rows[r]; let n, d; if (R.kind === 0) { n = trailRow(r, R.o, P); const da = R.o.a.alive === false ? 99 : R.o.a.pos.distanceTo(P); d = Math.min(da, NEAR.d + 1.2); R.d = da; R.age = NEAR.age; R.w = NEAR.wash; if (n < 2) { n = 2; } } else { n = R.kind === 1 ? plume(r, R.o, R.ty, P) : thread(r, R.o, P); d = R.o.pos.distanceTo(P); }
      for (let s = 0; s < STR; s++) A.iA.setW(r * STR + s, n); for (let s = 0; s < PUFF; s++) B.iA.setW(r * PUFF + s, n);
      const sc = 1 / (1 + (d / 4) ** 2) * (R.kind === 0 ? 1.15 : .9) * (R.ty === T.ghost ? .15 : 1); if (R.ty.snd) chord[R.ty.snd] = Math.max(chord[R.ty.snd] || 0, sc); const lim = R.kind === 0 ? 11 : R.kind === 1 ? 7 : 9; if (d < lim && sc * (R === rows.cur ? 1.35 : 1) > best.s) { best.s = sc; best.r = R; }
      // сильный клуб отдаём видеокарте
      if (gpuT <= 0 && near < 3 && d < 14 && G.gpu?.emit) { near++; const b = R.ty === T.boss || R.ty === T.foe && R.o.a?.windup > 0; v.copy(R.kind === 0 ? R.o.a.pos : R.o.pos).y += .45; G.gpu.emit(b ? 'ember' : R.kind === 0 && R.ty !== T.mouse ? 'ghost' : 'mote', v, { n: b ? 260 : 130, r: .35 * R.ty.w, speed: b ? 1.4 : .5, vel: { x: wind.x * .4, y: rain > .4 ? .1 : .7, z: wind.z * .4 }, life: 1.5 }); }
    }
    if (gpuT <= 0) gpuT = .14; gpuT -= raw; A.iA.needsUpdate = B.iA.needsUpdate = tp.needsUpdate = tq.needsUpdate = nRows > 0; ribbon.visible = puff.visible = nRows > 0;
    if ((readT -= raw) < 0) { readT = .3; const R = best.r; rows.cur = R; if (!R || K < .3) api.reading = null; else { const q = R.kind === 0 ? describe(R.o.a, R.ty, R.age, R.w, R.d, G) : R.kind === 1 ? describeFood(R.o, R.ty) : describeSecret(R.o); if (!api.reading || api.reading.title !== q.title || api.reading.text !== q.text) api.reading = { ...q, pos: R.kind === 0 ? R.o.a.pos : R.o.pos }; } }
    if ((sndT -= raw) < 0) { sndT = .1; G.audio?.scent?.(chord, K); }
    // сердца
    let n = 0; const L = life.A; for (const a of G.actors) { if (n >= LIFE) break; if (a === G.player || !a.alive || a.kind === 'prey') continue; const d = a.pos.distanceTo(cam.position); if (d > 62) continue; const m = memo(a), ty = m.type, wu = a.windup > 0 ? 1 : 0, sp = Math.hypot(a.vel?.x || 0, a.vel?.z || 0), hum = a.kind === 'human' || (a.kind === 'boss' && a.radius > .9 && a.human); m.phase += dt * (hum ? 3 + sp * 1.4 : 5 + sp * 1.6) * Math.min(1, sp); const hz = wu ? 3.4 : 1.1 + sp * .12, x = (clock * hz + m.seed) % 1, beat = Math.max(Math.exp(-x * 9), x > .24 ? .7 * Math.exp(-(x - .24) * 9) : 0), c = wu ? T.foe.col : ty.col; L.iP.setXYZW(n, a.pos.x, a.pos.y, a.pos.z, a.yaw || 0); L.iQ.setXYZW(n, (hum ? 2 : a.kind === 'dog' ? 1 : 0) + (!hum && (a.state === 'sleep' || a.m?.sleep > .5) ? .25 : 0), hum ? 1 : clamp((a.radius || .36) / .36, .5, 4), beat, wu); L.iR.setXYZW(n, m.phase % 6.2832, Math.min(1, sp / 4), clamp(1.25 - d / 62, 0, 1) * (ty === T.ghost ? .5 : 1), m.seed); L.iC.setXYZ(n, c[0], c[1], c[2]); n++; }
    life.geometry.instanceCount = n; life.visible = n > 0; for (const k in L) L[k].needsUpdate = true;
    // звук
    n = 0; let q = 0; const Q = waves.A; for (const w of W) { if (!w.on) continue; const k = w.t / w.d, r = w.R * (1 - (1 - k) ** 1.9), a = w.k * (1 - k) ** 1.3; Q.iP.setXYZW(n, w.p.x, w.p.y, w.p.z, Math.max(.05, r)); Q.iC.setXYZW(n, w.c[0], w.c[1], w.c[2], a); n++; if (q < 8 && (a > .12 || q < 4)) { wA[q].set(w.p.x, w.p.y, w.p.z, r); wB[q].set(w.c[0], w.c[1], w.c[2], a); q++; } }
    waves.geometry.instanceCount = n; waves.visible = n > 0; Q.iP.needsUpdate = Q.iC.needsUpdate = true; nW.value = q; sonar.visible = q > 0; if (q) { cam.updateMatrixWorld(); ivp.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); }
    const g = G.story?.objective?.pos; goal.visible = !!g; if (g) gp.value.set(g.x, g.y, g.z);
  }
  return api;
}
