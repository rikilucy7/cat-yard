// Риг кота: кости считаются в системе группы, лапы ставятся в мир и держатся (IK), хвост — цепочка Верле. Используют игрок, NPC и призраки.
import * as THREE from 'three';
import { damp, clamp, angDiff } from './core.js';
import { BIND, BONES, BI, EYE, catGeometry, shellGeometry, faceGeometry } from './cat_geo.js';
import { catUniforms, furMaterial, faceMaterial, ghostMaterial } from './cat_mat.js';

const V = (a, b, c) => new THREE.Vector3(a, b, c), Q = () => new THREE.Quaternion(), BV = {}; for (const n of BONES) BV[n] = V(...BIND[n]);
const ss = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); }, fr = (x) => x - Math.floor(x), lerp = (a, b, t) => a + (b - a) * t;
const X = V(1, 0, 0), UP = V(0, 1, 0), t1 = V(), t2 = V(), t3 = V(), t4 = V(), t5 = V(), q1 = Q(), q2 = Q(), q3 = Q(), eu = new THREE.Euler(0, 0, 0, 'YXZ'), m1 = new THREE.Matrix4(), SPN = ['hips', 'sp1', 'sp2', 'chest'];
// рамка из направления кости и полюса сгиба
function frameQ(dir, pole, out) { t3.crossVectors(dir, pole).normalize(); t4.crossVectors(t3, dir).normalize(); m1.makeBasis(t3, dir, t4); return out.setFromRotationMatrix(m1); }
const LEG = (s, front) => {
  const S = s > 0 ? 'L' : 'R', n = front ? ['fu', 'fl', 'fp'] : ['hu', 'hl', 'hm', 'hp'], b = n.map(k => BV[k + S]), sole = V(b[b.length - 1].x, 0, front ? .235 : -.295), pole = V(0, 0, front ? -1 : 1);
  const d1 = V().subVectors(b[1], b[0]), d2 = V().subVectors(b[2], b[1]);
  return { s, front, S, bones: n.map(k => BI[k + S]), root: BV[front ? 'chest' : 'hips'], b, sole, la: d1.length(), lb: d2.length(), i1: frameQ(d1.clone().normalize(), pole, Q()).invert(), i2: frameQ(d2.clone().normalize(), pole, Q()).invert(), w: sole.clone(), l: sole.clone(), from: sole.clone(), tgt: sole.clone(), planted: false, step: 0, swing: 0, pitch: 0 };
};
// фазы лап: [зад Л, перед Л, зад П, перед П]
const GAIT = { walk: [0, .25, .5, .75], trot: [0, .5, .5, 0], gallop: [0, .44, .10, .56] };
const DEF = { h: 0, z: 0, pitch: 0, roll: 0, flex: 0, bend: 0, neck: 0, headP: 0, headY: 0, headR: 0, ear: 0, earY: 0, tailE: -.65, tailC: .20, tailW: 0, puff: 0, lid: 0, jaw: 0, wide: 0, fz: 0, hz: 0, sit: 0, tuck: 0, stance: 1 };
const KEYS = Object.keys(DEF);

export function createCatRig(G, o = {}) {
  const u = catUniforms({ ...o, fluff: o.breed === 'sphynx' ? .10 : o.fluff }), size = o.size ?? 1, group = new THREE.Group(), HS = o.head ?? 1.13; group.name = 'cat'; group.matrixAutoUpdate = false;
  const bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.copy(BV[n]); group.add(b); return b; });
  const sk = new THREE.Skeleton(bones, BONES.map(n => new THREE.Matrix4().makeTranslation(-BV[n].x, -BV[n].y, -BV[n].z)));
  const bs = new THREE.Sphere(V(0, .4, -.1), 1.5), ident = new THREE.Matrix4();
  const mk = (g, m) => { const x = new THREE.SkinnedMesh(g, m); x.bind(sk, ident); x.boundingSphere = bs.clone(); x.boundingBox = new THREE.Box3(V(-1.5, -1, -1.6), V(1.5, 1.6, 1.4)); group.add(x); return x; };
  const matB = furMaterial(u, false), base = mk(catGeometry(1), matB); base.castShadow = true; base.receiveShadow = true;
  let shell = null, matS = null, ghostM = null, layers = 0, lod = -1, nearN = 0;
  const matF = faceMaterial(u), face = new THREE.Mesh(faceGeometry(!!o.hero), matF); face.frustumCulled = false; bones[BI.head].add(face);
  for (const n of ['head', 'jaw', 'earL', 'earR']) bones[BI[n]].scale.setScalar(HS);
  const mouth = new THREE.Object3D(); mouth.position.set(0, -.022, .155); bones[BI.head].add(mouth);
  const legs = [LEG(1, false), LEG(1, true), LEG(-1, false), LEG(-1, true)];
  const P = { ...DEF }, T = { ...DEF }, up = V(0, 1, 0), fwd = V(0, 0, 1), inv = new THREE.Matrix4(), lastPos = V(), velL = V(), pts = {}, qs = {}; for (const n of BONES) { pts[n] = bones[n in BI ? BI[n] : 0].position; qs[n] = bones[BI[n]].quaternion; }
  const tail = Array.from({ length: 9 }, (_, i) => ({ p: V(0, .5, -.4 - i * .09), o: V(0, .5, -.4 - i * .09) }));
  let first = true, phase = Math.random(), sq = 0, sqV = 0, yOff = 0, wasG = true, idleT = 0, breath = Math.random() * 6, blink = 2, blinkT = 0, flash = 0, earT = 0, earJ = 0, tw = Math.random() * 9, skip = 0, accDt = 0, fade = 1, gl = 0, lickT = 0, prevVy = 0, lookY = 0, lookP = 0, pup = .3, accL = 0, lastSp = 0, shk = 0;

  function setLod(dist) { // 0 герой, 1 рядом, 2 средний, 3 далеко
    const q = G.quality ?? 2; if (o.ghost || ghostM) { if (lod !== 9) { lod = 9; base.geometry = catGeometry(1); if (shell) shell.visible = false; } return; }
    let L = o.hero ? 0 : dist < (q === 2 ? 10 : q === 1 ? 7 : 0) ? 1 : dist < 34 ? 2 : 3; if (L > lod && lod >= 0 && !o.hero && dist < [0, 11.5, 37, 1e9][L - 0] && L === lod + 1 && dist < [0, 0, 11.5, 37][L]) return;
    const near = L === 0 ? (dist < 2.4 ? 22 : dist < 5 ? 14 : 9) : 0; if (L === lod && (near === nearN || (nearN && Math.abs(dist - 2.4) < .15 || Math.abs(dist - 5) < .2))) return; nearN = near; lod = L; const n = L === 0 ? [6, 10, dist < 2.4 ? 22 : dist < 5 ? 14 : 9][q] : L === 1 ? [0, 4, 6][q] : 0, g = L === 0 ? (q === 0 ? 1 : 0) : L < 3 ? 1 : 2;
    base.geometry = catGeometry(g); base.castShadow = L < 3; face.visible = L < 3;
    if (n && o.breed !== 'sphynx') { const G2 = shellGeometry(g, n); if (!shell) { matS = furMaterial(u, true); shell = mk(G2, matS); shell.renderOrder = 1; } shell.geometry = G2; shell.visible = true; u.uLayers.value = layers = n; } else { if (shell) shell.visible = false; u.uLayers.value = layers = 1; }
  }

  function pose(m, st, sp, dt) { // целевые параметры позы по состоянию
    Object.assign(T, DEF); const t = tw, run = ss(5.5, 8, sp), spr = ss(9.5, 13, sp), c = clamp(m.crouch ?? (st === 'crouch' ? 1 : 0), 0, 1), ph = phase * Math.PI * 2;
    T.neck = .05 - run * .25; T.headP = .03;
    if (st === 'idle' || st === 'sit') { T.tailE = -.55; T.tailC = .2; T.tailW = Math.sin(t * 1.1) * .22; if ((idleT > 5 && o.hero !== 2 && !c) || st === 'sit') T.sit = 1; T.headR = Math.sin(t * .37) * .06; }
    if (sp > .4 && m.grounded !== false) {
      const w = 1 - run; T.tailE = lerp(lerp(1.28, .6, ss(3.5, 6.5, sp)), .12, run) - spr * .1; T.tailC = lerp(lerp(.02, .06, w), -.02, run); T.tailW = Math.sin(ph) * .10 * w;
      T.h = -.012 * w + Math.sin(ph * 2) * .009 * w; T.roll = Math.sin(ph) * .035 * w; T.bend = Math.sin(ph) * .10 * w;
      if (run > 0) { const k = Math.cos(ph - 5.4), a = run * (1 + spr * .35); T.flex = (k * .52 + .06) * a; T.h = lerp(T.h, -.035 + Math.sin(ph - .4) * .05 * (1 + spr * .4) - spr * .03, run); T.pitch = Math.sin(ph + .55) * -.17 * a; T.z = Math.sin(ph) * .03 * run; T.headP = .06; T.neck = .10 * run - T.flex * .35; T.ear = .30 * run + .25 * spr; }
    }
    if (c > 0) { T.h = lerp(T.h, -.155, c); T.neck = lerp(T.neck, .62, c); T.headP = lerp(T.headP, .02, c); T.flex = lerp(T.flex, .22 + T.flex * .3, c); T.tailE = lerp(T.tailE, -.28, c); T.tailC = lerp(T.tailC, .05, c); T.wide = .02 * c; T.z += .03 * c; const wig = m.wiggle ?? (m.attackType === 'pounce' && st === 'crouch' ? 1 : 0); if (wig > 0) { T.roll = Math.sin(t * 17) * .13 * wig; T.bend = Math.sin(t * 17) * .16 * wig; T.pitch = .16 * wig; T.tailW = Math.sin(t * 9) * .35; T.ear = -.1; } T.earY = 0; }
    const air = m.grounded === false && !['climb', 'wallrun', 'dead', 'sleep', 'ledge', 'hang'].includes(st), vy = m.vel?.y || 0;
    if (air) { const r = clamp(vy / 13, -1, 1); T.pitch = r > 0 ? -.62 * r : -.42 * r; T.flex = r > 0 ? -.10 - .35 * r : .30 + .1 * r; T.tailE = r > 0 ? -.05 : .75; T.tailC = r > 0 ? -.03 : .07; T.tailW = Math.sin(t * 7) * .2; T.neck = r > 0 ? -.1 : .25; T.headP = r > 0 ? -.12 : .32; T.ear = .3; T.tuck = 1; T.h = 0; T.sit = 0; }
    if (st === 'pounce') { T.pitch = -.12 - clamp(vy / 16, -.6, .5) * .6; T.flex = -.42; T.neck = -.2; T.headP = .1; T.ear = .75; T.jaw = .4; T.tuck = 2; T.tailE = .1; T.tailC = 0; }
    if (st === 'climb') { T.neck = -.55; T.headP = -.5; T.h = -.10; T.wide = .05; T.tailE = -.35; T.tailC = .02; T.bend = Math.sin(ph) * .2 * clamp(sp / 2, 0, 1); T.flex = Math.sin(ph * 2) * .12; T.sit = 0; }
    if (st === 'wallrun') { T.neck -= .1; T.tailE = .5; }
    if (st === 'ledge') { T.pitch = -.75 * (1 - (m.ledge ?? 0)); T.tuck = 3; T.neck = -.2; T.headP = -.1; T.flex = .1; T.tailE = -.7; T.sit = 0; }
    if (st === 'slide') { T.h = -.20; T.pitch = -.10; T.flex = -.2; T.neck = .55; T.headP = .02; T.ear = .8; T.tailE = .2; T.tuck = 4; T.roll = .22; }
    const fe = clamp(m.fear || 0, 0, 1), hs = st === 'hiss' ? 1 : 0;
    if (hs || fe > .55) { const k = Math.max(hs, ss(.55, .9, fe)); T.flex = lerp(T.flex, 1.95, k); T.h = lerp(T.h, .10, k); T.neck = lerp(T.neck, .30, k); T.headP = lerp(T.headP, .10, k); T.ear = lerp(T.ear, 1, k); T.puff = k; T.tailE = lerp(T.tailE, 1.25, k); T.tailC = lerp(T.tailC, -.05, k); T.stance = 1 - .32 * k; T.sit = 0; T.jaw = hs * (.75 + .25 * Math.sin(t * 23)); T.bend = lerp(T.bend, .30, k); T.headY = -.25 * k; T.tailW = Math.sin(t * 5) * .12; T.lid = .12 * hs; }
    else if (fe > .1) { T.ear = Math.max(T.ear, fe); T.h -= .06 * fe; T.tailE = lerp(T.tailE, -1.1, fe); T.puff = fe * .3; }
    if (st === 'groom') { T.sit = 1; T.neck = .55; T.headP = .62 + Math.sin(lickT * 7) * .16; T.headY = .34; T.headR = -.3; T.lid = .75; T.jaw = .22 + .2 * Math.sin(lickT * 7 + 1); }
    if (T.sit) { T.pitch = -.80; T.h = -.125; T.z = -.02; T.fz = -.115; T.hz = .165; T.flex = .42; T.neck = st === 'groom' ? T.neck : .28; T.tailE = -.35; T.tailC = .06; T.tailW = .55 + Math.sin(t * .8) * .14; }
    if (st === 'sleep' || m.sleep) { T.h = -.345; T.bend = 2.55; T.flex = .15; T.roll = .30; T.neck = .55; T.headP = .55; T.headY = 1.95; T.headR = .35; T.lid = 1; T.tailE = -.12; T.tailC = 0; T.tailW = -1.5; T.tuck = 5; T.ear = .15; T.sit = 0; T.z = 0; T.puff = .12; }
    if (st === 'hurt' || m.hurt > 0) { const k = st === 'hurt' ? 1 : clamp(m.hurt, 0, 1); T.flex += .45 * k; T.headP += .35 * k; T.ear = 1; T.lid = .7 * k; T.puff = .5 * k; T.jaw = .5 * k; T.h -= .05 * k; }
    if (st === 'dead') { T.h = -.365; T.roll = 1.42; T.flex = .15; T.neck = .2; T.headP = .1; T.lid = .92; T.tuck = 6; T.tailE = -.03; T.tailC = 0; T.jaw = .15; T.sit = 0; T.ear = .5; }
    if (st === 'shake') { T.h = -.03; T.ear = .5; T.lid = .8; T.tailE = .1; T.wide = .03; T.headP = .25; }
    if (st === 'carry') { T.neck -= .12; T.headP -= .05; T.jaw = .35; }
    const at = m.attackType, a = clamp(m.attack || 0, 0, 1);
    if (a > 0 && at && at !== 'pounce') { const w = ss(0, .3, a) * (1 - ss(.32, .5, a)), hit = ss(.3, .48, a) * (1 - ss(.62, 1, a)); T.ear = .8; T.sit = 0;
      if (at === 'heavy' || at === 'slam') { T.pitch = -.95 * w + .22 * hit; T.h = .06 * w - .09 * hit; T.z = -.05 * w + .16 * hit; T.neck = .45 * w; T.jaw = .8 * (w + hit); T.puff = .5 * w; T.flex = -.2 * w + .3 * hit; }
      else if (at === 'bite') { T.z = -.05 * w + .2 * hit; T.neck = .2 * w + .1 * hit; T.jaw = w * 1.1; T.headP = -.2 * w + .2 * hit; T.h = -.06 * hit; }
      else { const s = at === 'swipe2' || at === 'swipeL' ? -1 : 1; T.pitch = -.26 * w - .10 * hit; T.bend = s * (.26 * w - .45 * hit); T.roll = s * (-.14 * w + .18 * hit); T.z = -.04 * w + .13 * hit; T.jaw = .35 * hit; T.neck = .1; T.headR = -s * .2 * hit; if (at === 'swipe3') { T.pitch -= .3 * w; T.z += .08 * hit; } } }
  }

  function footTarget(L, m, st, out) { // цель лапы в системе группы, если она не на земле
    const s = L.s, f = L.front, vy = m.vel?.y || 0, t = P.tuck;
    out.set(L.sole.x + s * P.wide, 0, L.sole.z + (f ? P.fz : P.hz)); if (P.sit > .1 && f) out.x = lerp(out.x, s * .05, P.sit); if (P.sit > .1 && !f) out.x += s * .035 * P.sit; if (T.stance < 1) out.z *= P.stance;
    if (t > .02) { const r = clamp(vy / 13, -1, 1), k = Math.min(t, 1); let x = s * .07, y = .1, z = 0; const mode = T.tuck;
      if (mode === 1) { if (f) { y = r > 0 ? .30 + r * .12 : .10 + .1 * (1 + r); z = r > 0 ? .34 : .36 + .06 * -r; } else { y = r > 0 ? .16 - .08 * r : .13; z = r > 0 ? -.36 - .22 * r : -.16; } }
      else if (mode === 2) { if (f) { y = .42 + s * .02; z = .60; x = s * .09; } else { y = .20; z = -.66; } }
      else if (mode === 3) { const g = m.ledge ?? 0; if (f) { y = .62 * (1 - g) + .02; z = .40; } else { y = lerp(-.02, .05, g); z = lerp(-.12, -.22, g) + s * .06; } }
      else if (mode === 4) { if (f) { y = .03; z = .44; } else { y = .04; z = -.02 + s * .04; x = s * .13; } }
      else if (mode === 5) { if (f) { x = .10 + s * .03; y = .03; z = .02 + s * .03; } else { x = .13 + s * .03; y = .03; z = -.02 + s * .03; } }
      else if (mode === 6) { x = -.30 + s * .05; y = .02 + (s > 0 ? .10 : 0); z = f ? .28 + s * .04 : -.34 - s * .04; }
      out.lerp(t5.set(x, y, z), k); }
    const a = m.attack || 0, at = m.attackType;
    if (f && a > 0 && at && at !== 'pounce' && at !== 'bite') { const both = at === 'heavy' || at === 'slam', right = !(at === 'swipe2' || at === 'swipeL'); if (both || (s < 0) === right) {
      const w = ss(0, .3, a), h = ss(.3, .47, a), e = ss(.6, 1, a), sx = both ? s * .10 : s * lerp(lerp(.09, .24, w), -.16, h), y = both ? lerp(lerp(0, .72, w), .02, h) : lerp(lerp(0, .52, w), at === 'swipe3' ? .16 : .34, h), z = both ? lerp(lerp(.23, .34, w), .52, h) : lerp(lerp(.23, .34, w), .66, h); out.lerp(t5.set(sx, y, z), 1 - e); return 2; } }
    if (f && st === 'groom' && s > 0) { out.set(.045, .40 + Math.sin(lickT * 7) * .02, .23); return 2; }
    return t > .3 ? 1 : 0;
  }

  const api = {
    group, mouth, uniforms: u, bones, size, params: P,
    headPos(out) { return out.copy(EYE.pos).setX(0).setZ(.47).sub(BV.head).multiplyScalar(HS).applyQuaternion(qs.head).add(pts.head).applyMatrix4(group.matrix); },
    flash() { flash = 1; }, setFade(a) { fade = a; },
    setGhost(a) { if (!ghostM) { ghostM = ghostMaterial(u); base.material = ghostM; base.castShadow = false; face.visible = false; setLod(0); } ghostM.uniforms.uA.value = a; group.visible = a > .01; },
    dispose() { group.removeFromParent(); matB.dispose(); matS?.dispose(); matF.dispose(); ghostM?.dispose(); sk.dispose(); },
    update(dt, m) {
      const cam = G.camera, dist = cam ? cam.position.distanceTo(m.pos) : 0; setLod(dist);
      if (!o.hero && dist > 30) { accDt += dt; if (++skip % (dist > 70 ? 5 : 2)) { return; } dt = accDt; accDt = 0; } dt = clamp(dt, 0, .1); if (dt <= 0) dt = 1e-5;
      tw += dt; breath += dt * (m.sleep ? 1.5 : 2.6); if (flash > 0) flash = Math.max(0, flash - dt * 6);
      const vx = m.vel?.x || 0, vyy = m.vel?.y || 0, vz = m.vel?.z || 0, st = m.state || 'idle', climb = st === 'climb', wall = st === 'wallrun', sp = climb ? Math.hypot(vx, vyy, vz) : Math.hypot(vx, wall ? vyy : 0, vz), grounded = m.grounded !== false, plant = (grounded || climb || wall) && st !== 'slide' && st !== 'dead' && st !== 'ledge' && !m.sleep && st !== 'sleep' && st !== 'pounce';
      idleT = st === 'idle' && sp < .2 && !m.crouch && !(m.attack > 0) ? idleT + dt : 0; if (st === 'groom') lickT += dt;
      const jumped = first || lastPos.distanceToSquared(m.pos) > 9;
      // приземление: пружина приседа
      if (grounded && !wasG) sqV -= clamp(-prevVy * .12, .4, 2.6); wasG = grounded; prevVy = vyy; sqV += (-sq * 300 - sqV * 21) * dt; sq = clamp(sq + sqV * dt, -.17, .08);
      const dy = m.pos.y - lastPos.y; if (!jumped && grounded && !climb && Math.abs(dy) > .035 + Math.abs(vyy * dt) * 1.3 && Math.abs(dy) < .6) yOff -= dy; yOff = damp(yOff, 0, 13, dt); if (jumped) yOff = 0; lastPos.copy(m.pos);
      const acc = (sp - lastSp) / dt; lastSp = sp; accL = damp(accL, clamp(acc * .006, -.22, .16), 7, dt);
      pose(m, st, sp, dt);
      const kP = st === 'hurt' || (m.attack > 0) ? 26 : st === 'sleep' || st === 'dead' ? 6 : st === 'jump' || st === 'pounce' ? 16 : 13; for (const k of KEYS) P[k] = jumped ? T[k] : damp(P[k], T[k], k === 'flex' || k === 'pitch' || k === 'h' ? kP * 1.5 : k === 'jaw' ? 30 : kP, dt); if (T.tuck === 0 || P.tuck > 1) P.tuck = T.tuck ? Math.max(.2, Math.min(P.tuck, 1)) : P.tuck;
      // ориентация группы
      if (climb && m.normal) { t1.copy(m.normal); t2.set(0, 1, 0); if (m.climbDir) t2.copy(m.climbDir); }
      else if (wall && m.normal) { t1.copy(UP).multiplyScalar(m.wallUp ? .05 : .42).add(m.normal).normalize(); t2.set(vx, vyy, vz); if (t2.lengthSq() < 1) t2.set(Math.sin(m.yaw), 0, Math.cos(m.yaw)); }
      else { t1.copy(grounded && m.normal && m.normal.y > .5 ? m.normal : UP); const lean = clamp((m.yawRate || 0) * sp * -.0042, -.38, .38); t2.set(Math.sin(m.yaw || 0), 0, Math.cos(m.yaw || 0)); if (Math.abs(lean) > .005) { t3.crossVectors(UP, t2); t1.addScaledVector(t3, -lean).normalize(); } }
      const kU = jumped ? 1 : 1 - Math.exp(-(climb || wall ? 14 : 11) * dt); up.lerp(t1, kU); if (up.lengthSq() < .05) up.copy(t1); up.normalize(); if (climb || wall) fwd.lerp(t2.normalize(), kU).normalize(); else { fwd.lerp(t2, jumped ? 1 : 1 - Math.exp(-30 * dt)); if (fwd.lengthSq() < .05) fwd.copy(t2); fwd.normalize(); }
      t3.crossVectors(up, fwd); if (t3.lengthSq() < 1e-4) t3.set(1, 0, 0); t3.normalize(); t4.crossVectors(t3, up).normalize(); m1.makeBasis(t3, up, t4); group.quaternion.setFromRotationMatrix(m1);
      const tilt = 1 - clamp(up.y, 0, 1); group.position.copy(m.pos); group.position.y += yOff; if (tilt > .02) { const r = (m.radius ?? .28); group.position.y += r * ss(.02, .5, tilt); group.position.addScaledVector(up, -r * ss(.02, .5, tilt)); }
      group.scale.setScalar(size); group.updateMatrix(); group.matrixWorld.copy(group.matrix); inv.copy(group.matrix).invert(); group.matrixWorldNeedsUpdate = true;
      t1.set(vx, vyy, vz).applyQuaternion(q1.copy(group.quaternion).invert()); velL.copy(t1).divideScalar(size); if (!climb && !wall) velL.y = 0;

      // позвоночник
      const br = Math.sin(breath) * (m.sleep || st === 'sleep' ? .035 : .012), roll = P.roll, turn = clamp((m.yawRate || 0) * .075, -.42, .42) * (sp > .3 ? 1 : .5), bend = P.bend + turn, bp = P.pitch - P.flex * .5 - accL;
      shk = damp(shk, st === 'shake' ? 1 : 0, 12, dt); let px = 0, py = 0, pz = 0; for (let i = 0; i < 4; i++) { const n = SPN[i]; qs[n].setFromEuler(eu.set(bp + P.flex / 3 * i, -bend * .5 + bend / 3 * i, roll + shk * Math.sin(tw * 46 - i * .8) * .34)); pts[n].set(px, py, pz); if (i < 3) { t1.subVectors(BV[SPN[i + 1]], BV[n]).applyQuaternion(qs[n]); px += t1.x; py += t1.y; pz += t1.z; } }
      const oy = .48 + P.h + sq - (pts.hips.y + pts.chest.y) / 2, oz = -.05 + P.z - (pts.hips.z + pts.chest.z) / 2, ox = -(pts.hips.x + pts.chest.x) / 2; for (const n of SPN) { pts[n].x += ox; pts[n].y += oy; pts[n].z += oz; }
      bones[BI.sp2].scale.set(1 + br, 1 + br, 1); bones[BI.chest].scale.set(1 + br * .7, 1 + br * .7, 1);
      // голова следит за целью
      let ly = P.headY, lp = P.headP; if (m.look && !m.sleep && st !== 'dead' && st !== 'groom') { t1.copy(m.look).applyMatrix4(inv).sub(pts.head); const d = Math.hypot(t1.x, t1.z); const wy = Math.atan2(t1.x, t1.z), k = Math.abs(wy) > 2.2 ? .0 : 1; ly += clamp(wy, -1.15, 1.15) * k; lp += clamp(-Math.atan2(t1.y - .04, d), -.8, .6) * k * .9; } else if (st === 'idle' && !m.look) { ly += Math.sin(tw * .31) * Math.sin(tw * .83) * .7; lp += Math.sin(tw * .53) * .08; }
      lookY = jumped ? ly : damp(lookY, ly, 9, dt); lookP = jumped ? lp : damp(lookP, lp, 10, dt);
      pts.neck.subVectors(BV.neck, BV.chest).applyQuaternion(qs.chest).add(pts.chest); q1.setFromEuler(eu.set(lookP, lookY + bend * .5 * (P.lid > .9 && P.bend > 1 ? 1 : .35) + turn * .6, P.headR + roll * .3 + shk * Math.sin(tw * 46 - 3) * .55)); q2.setFromEuler(eu.set(P.neck, 0, 0)); q3.copy(qs.chest).slerp(q1, .45); qs.neck.copy(q3).multiply(q2);
      pts.head.subVectors(BV.head, BV.neck).applyQuaternion(qs.neck).add(pts.neck); qs.head.copy(q1); if (P.pitch < -1.2 || st === 'dead') qs.head.slerp(qs.chest, .8);
      const child = (n, p, q) => { pts[n].subVectors(BV[n], BV[p]).multiplyScalar(HS).applyQuaternion(qs[p]).add(pts[p]); qs[n].copy(qs[p]).multiply(q); };
      child('jaw', 'head', q2.setFromAxisAngle(X, clamp(P.jaw, 0, 1.2) * .42));
      if ((earT -= dt) < 0) { earT = .8 + Math.random() * 3.5; earJ = (Math.random() - .5) * .9; } const ej = earJ * Math.max(0, Math.sin(Math.min(1, (earT % 1) * 3) * Math.PI)) * .5, eb = clamp(P.ear, -.2, 1);
      child('earL', 'head', q2.setFromEuler(eu.set(-eb * .75, eb * .75 + ej, -eb * .75))); child('earR', 'head', q2.setFromEuler(eu.set(-eb * .75, -eb * .75 + ej * .5, eb * .75)));

      // лапы
      const gait = sp < 4.2 || climb ? GAIT.walk : sp < 6.2 ? GAIT.trot : GAIT.gallop, stride = climb ? .62 : clamp(.62 + sp * .235, .7, 3.7), duty = clamp((climb ? .42 : .52 + .05 * ss(6, 12, sp)) / stride, .12, .62), moving = sp > .35 && plant, freq = sp / size / stride; if (moving) phase = fr(phase + freq * dt); else if (sp < .35) phase = damp(phase, Math.round(phase * 2) / 2, 3, dt);
      let steps = 0; for (const L of legs) if (L.step > 0) steps++; const lodG = lod < 3 && m.ground && up.y > .8;
      const hgt = (w) => { if (!lodG) return; const y = m.ground(w.x, w.y + .45, w.z); if (y != null && Math.abs(y - w.y) < .5) w.y = y; };
      legs.forEach((L, i) => {
        const mode = footTarget(L, m, st, t1); L.tgt.copy(t1); let lift = 0; L.swing = 0;
        if (jumped) { L.l.copy(L.tgt); L.w.copy(L.l).applyMatrix4(group.matrix); L.planted = plant; }
        if (!plant || mode === 2) { L.planted = false; L.step = 0; L.l.lerp(L.tgt, 1 - Math.exp(-(mode === 2 ? 55 : st === 'sleep' || st === 'dead' ? 8 : 20) * dt)); }
        else if (moving) {
          L.step = 0; const p = fr(phase - gait[i]), stT = duty / Math.max(freq, .01); t2.copy(L.tgt).addScaledVector(velL, stT * .5); 
          if (p < duty) { if (!L.planted) { L.planted = true; L.w.copy(L.l.lengthSq() ? t2 : t2).applyMatrix4(group.matrix); hgt(L.w); if (L.contact) L.contact(); if (m.onStep) m.onStep(i, L.w); } L.l.copy(L.w).applyMatrix4(inv); if (Math.abs(L.l.z - L.tgt.z) > .5 || Math.abs(L.l.x - L.tgt.x) > .4) L.l.lerp(t2, .3); L.from.copy(L.l); }
          else { L.planted = false; const s = (p - duty) / (1 - duty), e = ss(0, .92, s), run = ss(5.5, 8, sp); L.swing = s; lift = Math.sin(Math.min(1, s * 1.05) * Math.PI); t3.lerpVectors(L.from, t2, e); t3.y += lift * lerp(.075, L.front ? .17 : .13, run); if (run > 0 && !L.front) t3.z -= Math.sin(s * Math.PI) * .10 * run * (1 - s); L.l.lerp(t3, 1 - Math.exp(-45 * dt)); }
        } else { // стоя: переступаем, если лапа далеко от своего места
          if (!L.planted && L.step <= 0) { L.step = .13; L.from.copy(L.l); }
          if (L.planted) { L.l.copy(L.w).applyMatrix4(inv); if (steps < 2 && L.step <= 0 && Math.hypot(L.l.x - L.tgt.x, L.l.z - L.tgt.z) > (P.sit > .5 || T.sit ? .03 : .075)) { L.step = .17; L.from.copy(L.l); L.planted = false; steps++; } }
          if (L.step > 0) { L.step -= dt; const s = 1 - Math.max(0, L.step) / .17; t2.copy(L.tgt); if (L.step <= 0) { L.w.copy(t2).applyMatrix4(group.matrix); hgt(L.w); L.planted = true; } L.l.lerpVectors(L.from, t2, ss(0, 1, s)); L.l.y += Math.sin(s * Math.PI) * .045; L.swing = s * .5; }
        }
        solve(L, st, sp);
      });

      // хвост
      const rt = tail[0], tp = pts.hips; t1.subVectors(BV.t0, BV.hips).applyQuaternion(qs.hips).add(tp); pts.t0.copy(t1); rt.p.copy(t1).applyMatrix4(group.matrix); const sg = .09 * size, floor = grounded && up.y > .8 ? m.pos.y + .035 : -1e9, sub = dt > .02 ? 2 : 1, h = dt / sub; eu.setFromQuaternion(q1.copy(qs.hips)); const by = eu.y, bx = eu.x; 
      for (let k = 0; k < sub; k++) { let e = P.tailE + bx * -.35, yw = by; for (let i = 1; i < 9; i++) { const n = tail[i], a = tail[i - 1]; const wv = P.tailW * (i / 8) * (P.sit > .5 || P.tailW > .5 ? 1.0 : 1.4) + Math.sin(tw * 2.1 - i * .7) * .05; yw += wv * .5; t2.set(-Math.sin(yw) * Math.cos(e), Math.sin(e), -Math.cos(yw) * Math.cos(e)).applyQuaternion(group.quaternion); t2.multiplyScalar(sg).add(a.p); e += P.tailC;
        if (jumped) { n.p.copy(t2); n.o.copy(t2); continue; } t3.subVectors(n.p, n.o).multiplyScalar(Math.exp(-7 * h)); n.o.copy(n.p); if (t3.lengthSq() < .5) n.p.add(t3); n.p.lerp(t2, 1 - Math.exp(-(26 - i * 2.2) * h)); if (n.p.y < floor + .01) n.p.y = floor + .01; t3.subVectors(n.p, a.p); const l = t3.length() || 1; n.p.copy(a.p).addScaledVector(t3, sg / l); } }
      q2.copy(group.quaternion).invert(); for (let i = 0; i < 8; i++) { const n = 't' + i, a = tail[i], b = tail[i + 1]; if (i) pts[n].copy(a.p).applyMatrix4(inv); t2.subVectors(b.p, a.p).applyQuaternion(q2).normalize(); qs[n].setFromUnitVectors(t3.set(0, 0, -1), t2); }

      // мимика и материалы
      if ((blink -= dt) < 0) { blink = 1.6 + Math.random() * 4.5; blinkT = .17; } blinkT = Math.max(0, blinkT - dt); const bl = Math.sin(blinkT / .17 * Math.PI);
      pup = damp(pup, clamp(o.hero ? .22 + (G.sense || 0) * .75 + (m.crouch ? .35 : 0) + (m.attack > 0 ? .3 : 0) : .28 + (m.fear || 0) * .6 + (st === 'hiss' ? .4 : 0), .1, 1), 5, dt);
      u.uPupil.value = pup; u.uLid.value = clamp(Math.max(P.lid, bl), 0, 1.02); u.uPuff.value = P.puff; u.uWet.value = clamp(m.wet || 0, 0, 1); u.uFlash.value = flash * .5; u.uFade.value = fade; u.uGlow.value = o.hero ? .9 : 1.7 + .5 * Math.min(1, dist / 20); furPhysics(dt, m, sp, st, jumped);
      if (ghostM) ghostM.uniforms.uT.value = tw; first = false;
    },
  };
  // шерсть: 4 пружины вдоль тела с перелётом; хвост реагирует первым, голова последней — отсюда волна
  const FS = [0, 1, 2, 3].map(() => ({ x: V(), v: V(), a: V() })), wind = V(), av = V(), lv = V(); let twT = 4, twA = 0;
  function furPhysics(dt, m, sp, st, jumped) {
    q2.copy(group.quaternion).invert(); t1.set(m.vel?.x || 0, m.vel?.y || 0, m.vel?.z || 0); if (jumped) lv.copy(t1);
    av.subVectors(t1, lv).divideScalar(Math.max(dt, .002)).clampLength(0, 90).applyQuaternion(q2); lv.copy(t1); t1.applyQuaternion(q2);
    const yr = clamp(m.yawRate || 0, -9, 9), sh = st === 'shake' ? 1 : 0;
    FS.forEach((f, i) => { const z = -.8 + i * .45, src = i ? FS[i - 1].a : av; f.a.lerp(src, 1 - Math.exp(-(i ? 24 : 60) * dt)); // запаздывание вдоль тела
      t2.copy(f.a).multiplyScalar(-.030); t2.x += -t1.x * .05 - yr * z * -.10 + sh * Math.cos(tw * 46 - i * 1.1) * 2.4; t2.y += -t1.y * .055; t2.z += -t1.z * .062;
      const K = 210, C = 9.5, n = dt > .02 ? 2 : 1; for (let k = 0; k < n; k++) { t3.subVectors(t2, f.x).multiplyScalar(K).addScaledVector(f.v, -C); f.v.addScaledVector(t3, dt / n); f.x.addScaledVector(f.v, dt / n); } f.x.clampLength(0, 2.4); if (jumped) { f.x.set(0, 0, 0); f.v.set(0, 0, 0); f.a.set(0, 0, 0); } u.uF.value[i].copy(f.x); });
    const t = G.time?.t ?? tw, gust = Math.max(0, Math.sin(t * .43) * Math.sin(t * .171 + 1) + .15) + .25 * (G.rain || 0), ang = t * .05; wind.set(Math.sin(ang), .05, Math.cos(ang)).multiplyScalar(.10 + .42 * gust * (.75 + .25 * Math.sin(t * 5.3))).applyQuaternion(q2); if (G.windVec) wind.copy(G.windVec).applyQuaternion(q2);
    u.uGust.value.set(wind.x, wind.y, wind.z, 0); u.uTime.value = tw % 600; u.uDrops.value = m.rain ?? 0; u.uPurr.value = m.purr || 0;
    if ((twT -= dt) < 0) { twT = 5 + Math.random() * 9; twA = 1; u.uTwitch.value.set((Math.random() - .5) * .1, .60, -.22 + Math.random() * .3, 0); } twA = Math.max(0, twA - dt * 2.6); u.uTwitch.value.w = Math.sin(twA * Math.PI) * (sp < 1 ? 1 : .2);
  }
  const w = V(), d1 = V(), pole = V(), k1 = V(), hip = V(), ql = Q(), qf = Q();
  function solve(L, st, sp) {
    const b = L.bones, F = L.l, root = L.front ? 'chest' : 'hips'; hip.subVectors(L.b[0], L.root).applyQuaternion(qs[root]).add(pts[root]);
    // лопатка/таз немного тянутся за лапой
    t1.subVectors(F, hip); const reach = L.front ? .30 : .16; hip.z += clamp(t1.z - (L.front ? .045 : -.03), -.4, .4) * reach; if (L.front) hip.y += clamp(t1.y + .43, -.05, .10) * .4;
    const dz = F.z - hip.z, airy = P.tuck > .3; let fp;
    if (L.front) { fp = L.swing > 0 ? Math.sin(L.swing * Math.PI) * 1.05 * (L.swing < .75 ? 1 : .4) : ss(-.05, -.24, dz) * .75; if (airy) fp = T.tuck === 2 ? -.5 : T.tuck === 1 ? .45 : T.tuck >= 5 ? .8 : 0; if (P.sit > .5 && st === 'groom' && L.s > 0) fp = 1.1; if (F.y > .28 && !airy) fp = -.35; }
    else { fp = clamp(-dz * 2.0 - .08, -.45, .95) - clamp((.40 - (hip.y - F.y)) * 4.2, 0, 1.25); if (airy) fp = T.tuck === 1 || T.tuck === 2 ? (F.z < -.3 ? 1.0 : -.2) : T.tuck >= 5 ? -.6 : -.5; }
    L.pitch += (fp - L.pitch) * .5; qf.setFromEuler(eu.set(L.pitch, 0, 0));
    if (st === 'dead') qf.copy(qs[root]);
    const hock = L.front ? L.b[2] : L.b[2]; // запястье / скакательный сустав
    if (L.front) { t2.subVectors(hock, L.sole); if (L.pitch > 0) { const tz = .03; t2.z -= tz; t2.applyQuaternion(qf); t2.z += tz; } else t2.applyQuaternion(qf); w.copy(F).add(t2); }
    else { const ball = t3.copy(L.b[3]).sub(L.sole); t2.subVectors(hock, L.b[3]).applyQuaternion(qf); w.copy(F).add(ball).add(t2); }
    d1.subVectors(w, hip); let d = d1.length() || 1e-4; const mx = (L.la + L.lb) * .995, mn = Math.abs(L.la - L.lb) + .02; d1.divideScalar(d); if (d > mx) d = mx; if (d < mn) d = mn; w.copy(hip).addScaledVector(d1, d);
    pole.set(L.s * (L.front ? .10 : .22), 0, L.front ? -1 : 1); if (st === 'dead' || airy) pole.applyQuaternion(qs[root]); pole.addScaledVector(d1, -pole.dot(d1)).normalize();
    const ca = clamp((L.la * L.la + d * d - L.lb * L.lb) / (2 * L.la * d), -1, 1), sa = Math.sqrt(1 - ca * ca); k1.copy(hip).addScaledVector(d1, L.la * ca).addScaledVector(pole, L.la * sa);
    const B0 = bones[b[0]], B1 = bones[b[1]], B2 = bones[b[2]]; B0.position.copy(hip); B1.position.copy(k1); B2.position.copy(w);
    t1.subVectors(k1, hip).normalize(); t2.copy(pole); frameQ(t1, t2, ql); B0.quaternion.copy(ql).multiply(L.i1); t1.subVectors(w, k1).normalize(); frameQ(t1, t2, ql); B1.quaternion.copy(ql).multiply(L.i2);
    B2.quaternion.copy(qf); if (!L.front) { const B3 = bones[b[3]]; B3.position.subVectors(L.b[3], hock).applyQuaternion(qf).add(w); const tp = P.tuck > .3 ? .5 : L.swing > 0 ? .5 * Math.sin(L.swing * Math.PI) : 0; B3.quaternion.setFromEuler(eu.set(tp, 0, 0)); if (st === 'dead') B3.quaternion.copy(qf); }
  }
  setLod(0); if (o.ghost) api.setGhost(typeof o.ghost === 'number' ? o.ghost : .5); G.scene?.add(group);
  return api;
}
