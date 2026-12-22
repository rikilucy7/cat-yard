// Игрок: контроллер кота. Бег, прыжки, стены, карабканье, бой, чутьё. Камера в camera.js, ввод в input.js, тело в cat.js.
import * as THREE from 'three';
import { damp, clamp, angDiff, GROUP } from './core.js';
import { createCatRig } from './cat.js';
import { createInput } from './input.js';
import { createCamera } from './camera.js';

const GR = 26, FALL = 31.2, JUMP = 14.45, WALK = 3, RUN = 8, SPRINT = 13, R = .28;
const BREED = { alley: { hp: 100, speed: 1, stealth: 1 }, mainecoon: { hp: 130, speed: .93, stealth: 1 }, siamese: { hp: 85, speed: 1.08, stealth: 1 }, sphynx: { hp: 90, speed: 1, stealth: .75 } };
const COMBO = [{ type: 'swipe', dur: .27, at: .42, dmg: 11, knock: 3, arc: 1.0 }, { type: 'swipe2', dur: .26, at: .42, dmg: 11, knock: 3, arc: 1.0 }, { type: 'swipe3', dur: .38, at: .44, dmg: 19, knock: 8, arc: 1.25 }];
const LOUD = { metal: 1.5, gravel: 1.4, glass: 1.3, water: 1.5, grass: .6, cloth: .5 }, SLIP = { asphalt: 1, concrete: 1, metal: 1.35, glass: 1.3, water: 1.2, wood: .8 };
const DEFLOOK = { breed: 'alley', color: '#8f7a62', color2: '#1d1612', pattern: 'tabby', eye: '#ffb52e', size: 1, fluff: 1, scar: true };

export function createPlayer(G) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), phys = G.phys, ST = GROUP.STATIC;
  G.mods ??= { speed: 1, jump: 1, dmg: 1, stam: 1, focus: 1, stealth: 1, climb: 1, dodge: 1, echo: 1 };
  const I = G.input = createInput(G), cam = createCamera(G), ch = phys.createCharacter({ radius: R, pos: G.yard.spawn });
  phys.info.get(ch.collider.handle).ref = ch;
  const vel = V(), wish = V(), a = V(), b = V(), c = V(), n = V(0, 1, 0), gN = V(0, 1, 0), wallN = V(), tang = V(), d2 = V(), look = V(), lookT = V(), dOut = V();
  let breed = BREED.alley, mode = 'ground', tMode = 0, coyote = 0, airT = 0, fallTop = 0, jumpHeld = false, charged = false, charge = 0, wallT = 0, wallUsed = 0, lastWall = V(), pressT = 0, assist = null, hop = 0, skid = 0, slideT = 0, dodgeT = 0, iT = 0, dodgeAge = 9, dodgeCd = 0, perfectDone = true, stamLock = 0, atk = null, atkBuf = 0, combo = 0, comboT = 0, heavy = 0, pounce = null, airSwipe = false, hurtT = 0, hissT = 0, shakeT = 0, calmT = 0, fightT = 0, scanT = 0, stepWet = 0, regenT = 0, pyaw = 0, dead = false, grab = null, ledge = null, wetPrint = 0, landT = 0, stuckT = 0;

  const p = {
    id: 'player', name: 'Вы', kind: 'player', faction: 'player', pos: ch.pos, vel, yaw: 0, radius: .4, hp: 100, maxHp: 100, stam: 100, maxStam: 100, focus: 100, maxFocus: 100, hunger: 80, wetness: 0, lives: 9, bravery: 30, alive: true,
    crouching: false, hidden: false, noiseLevel: 0, grounded: true, state: 'idle', attackId: 0, attackType: 'swipe', interactTarget: null, focusEnemy: null, fighting: false, carrying: null, canGrab: false, balancing: false, charge: 0, wallUp: false, wallSide: 0, surface: 'asphalt', invuln: false, windup: 0,
    character: ch, camera: cam, input: I, rig: null,
    teleport(q) { ch.setPos(q); vel.set(0, 0, 0); mode = 'air'; fallTop = q.y; ledge = pounce = assist = null; cam.snap(); },
    heal(h) { p.hp = Math.min(p.maxHp, p.hp + h); },
    resetForRespawn(q) { p.hp = p.maxHp; p.stam = p.maxStam; p.focus = p.maxFocus; p.alive = true; dead = false; atk = pounce = ledge = null; hurtT = dodgeT = heavy = charge = 0; p.wetness = 0; p.state = 'idle'; iT = 1.5; if (q) p.teleport(q); I.clear(); },
    hit(i) {
      if (!p.alive || G.state !== 'play') return false; const d = dodgeAge;
      if (iT > 0) { if (dodgeT > 0 && !perfectDone && d < .22) perfect(); return 'dodged'; }
      p.hp -= i.dmg; fightT = 5; hurtT = .32; iT = .5; heavy = charge = 0; atk = null; if (mode === 'ledge' || mode === 'climb' || mode === 'wall') setMode('air'); regenT = 5;
      if (i.dir) { vel.x = i.dir.x * i.knock * 1.1; vel.z = i.dir.z * i.knock * 1.1; vel.y = Math.max(vel.y, 2 + i.knock * .35); if (vel.y > 3) setMode('air'); } p.rig.flash(); G.fx?.burst?.('fur', a.copy(p.pos).setY(p.pos.y + .5), { count: 10 });
      if (i.from?.windup !== undefined || i.from?.faction !== 'player') p.lastFoe = i.from; if (p.hp <= 0) { die(i.from); return 'killed'; } return 'hit';
    },
    setLook(o = {}) {
      const L = { ...DEFLOOK, ...o }; if (o.pattern && !('scar' in o)) L.scar = L.breed === 'alley'; breed = BREED[L.breed] || BREED.alley; const k = p.hp / p.maxHp; p.maxHp = breed.hp + (G.mods.hp || 0); p.hp = p.maxHp * k; p.rig?.dispose(); p.rig = createCatRig(G, { ...L, hero: 1, seed: .3 }); first = true; p.size = L.size ?? 1; poseRig(1 / 60);
    },
    poseMenu(dt) { p.state = 'sit'; m.rain = 0; p.rig.setFade(1); m.purr = .6; look.copy(G.camera.position); m.look = look; poseRig(dt, true); }, // меню: сидит, смотрит в камеру
    update,
  };
  const m = { pos: p.pos, vel, yaw: 0, yawRate: 0, grounded: true, normal: n, state: 'idle', attack: 0, attackType: 'swipe', crouch: 0, look: null, hurt: 0, sleep: false, fear: 0, wet: 0, rain: 0, purr: 0, wiggle: 0, ledge: 0, wallUp: false, radius: R, climbDir: V(0, 1, 0), ground: (x, y, z) => { const h = phys.raycast(a.set(x, y, z), DOWN, 1.0, ST); return h ? h.point.y : null; }, onStep: step };
  const DOWN = V(0, -1, 0), UP = V(0, 1, 0), O = V(), D = V(); let first = true;
  const ray = (x, y, z, dir, l, mask = ST) => phys.raycast(O.set(x, y, z), dir, l, mask);
  const setMode = (s) => { if (mode === s) return; mode = s; tMode = 0; ch.setSnap(s === 'ground' || s === 'slide'); if (s === 'ground') { wallUsed = 0; lastWall.set(0, 0, 0); airSwipe = false; assist = null; } };
  const hs = () => Math.hypot(vel.x, vel.z);

  function step(i, w) { // лапа коснулась земли
    if (G.state !== 'play') return; const sp = hs(), wet = G.wet > .55 && !G.yard.inside(p.pos) || p.wetness > .4; if (sp < 9 && (wet || p.surface === 'water')) G.fx?.pawprint?.(w, p.yaw, true); if (i !== 1 && i !== 3) return;
    const pos = w.clone(); G.events.emit('player:step', { surface: p.surface, speed: sp, pos }); const l = p.noiseLevel; if (l > .02) G.noise(pos, l, p, 'step'); if (sp > 9.5) G.fx?.burst?.(wet ? 'splash' : 'dust', pos, { count: 3, size: .5 });
  }
  function die(by) { if (dead) return; dead = true; p.hp = 0; p.alive = false; p.state = 'dead'; if (p.carrying) drop(); G.events.emit('player:death', { by }); }
  function perfect() { perfectDone = true; G.setSlow(.25, .9); G.events.emit('player:dodge', { perfect: true }); p.stam = Math.min(p.maxStam, p.stam + 22); p.focus = Math.min(p.maxFocus, p.focus + 15); iT = Math.max(iT, .45); fightT = 5; }
  const spend = (v) => { p.stam = Math.max(0, p.stam - v); stamLock = .7; if (p.stam <= 0) stamLock = 1.4; };
  const hostile = (e) => e !== p && e.alive && e.hit && e.faction !== 'player' && e.kind !== 'echo';

  function target(range, cone, dir) { // лучшая цель в конусе
    let best = null, bs = 1e9; for (const e of G.actors) { if (!hostile(e)) continue; b.subVectors(e.pos, p.pos); if (Math.abs(b.y) > 4) continue; const y = b.y; b.y = 0; const d = b.length(); if (d > range + e.radius) continue; const an = d < .3 ? 0 : Math.acos(clamp(b.dot(dir) / d, -1, 1)); if (an > cone) continue; const s = d * (1 + an * 1.2) + Math.abs(y) * .5 + (e.kind === 'human' ? 6 : 0) + (e.windup > 0 ? -1 : 0); if (s < bs) { bs = s; best = e; } } return best;
  }

  // ---------- прыжки ----------
  const flight = (y, vy, ty) => { let t = 0; if (vy > 0) { t = vy / GR; y += vy * vy / (2 * GR); vy = 0; } const d = y - ty; if (d < 0) return null; return t + (vy + Math.sqrt(vy * vy + 2 * FALL * d)) / FALL; };
  function pickPerch(vy, sp) { // куда кот «и так хотел» прыгнуть
    const list = G.yard.perches; if (!list?.length || wish.lengthSq() < .05) return null; let best = null, bs = .5; for (const q0 of list) { const q = q0.pos || q0; b.subVectors(q, p.pos); if (b.y < -5 || b.y > 6.5 || b.y > -.4 && b.y < .5) continue; const d = Math.hypot(b.x, b.z); if (d < 1.2 || d > 13) continue; const t = flight(p.pos.y, vy, q.y + .02); if (!t) continue; const need = d / t, an = Math.abs(angDiff(Math.atan2(wish.x, wish.z), Math.atan2(b.x, b.z))); if (an > .42 || need > Math.max(sp, 5) * 1.28 + 1 || need < sp * .45) continue; const s = an + Math.abs(need - sp) / 22; if (s < bs) { bs = s; best = q; } } return best;
  }
  function jump(vy, forward = null) {
    vy *= Math.sqrt(G.mods.jump); vel.y = vy; if (forward) { vel.x = forward.x; vel.z = forward.z; } assist = pickPerch(vy, hs()); setMode('air'); coyote = 0; airT = 0; jumpHeld = true; charged = !!forward; fallTop = p.pos.y; skid = 0; ch.pos.y += .03; G.events.emit('player:jump', {}); G.fx?.burst?.('dust', p.pos, { count: forward ? 14 : 7 }); G.noise(p.pos, .08 * G.mods.stealth, p, 'step');
  }
  // край: стена перед мордой, а над ней площадка
  function tryLedge(dir, hi = 1.35, lo = .3) {
    let h = ray(p.pos.x, p.pos.y + .3, p.pos.z, dir, R + .36) || ray(p.pos.x, p.pos.y + .72, p.pos.z, dir, R + .36); if (!h || Math.abs(h.normal.y) > .4) return false; c.set(h.normal.x, 0, h.normal.z).normalize(); if (c.dot(dir) > -.35) return false;
    const x = h.point.x - c.x * .24, z = h.point.z - c.z * .24, t = ray(x, p.pos.y + hi + .06, z, DOWN, hi + .06 - lo); if (!t || t.dist < .02 || t.normal.y < .7) return false; const up = ray(x, t.point.y + .04, z, UP, .56); if (up) return false; if (ray(p.pos.x, p.pos.y + .3, p.pos.z, UP, Math.max(.1, t.point.y - p.pos.y + .2))) return false;
    const hgt = t.point.y - p.pos.y; ledge = { p0: p.pos.clone(), p1: V(h.point.x - c.x * .34, t.point.y + .02, h.point.z - c.z * .34), t: 0, dur: .15 + .16 * clamp(hgt, 0, 1.4), sp: clamp(hs(), 3.2, 9), dir: c.clone().negate(), hang: hgt > .85 ? .05 : 0 }; p.yaw += angDiff(p.yaw, Math.atan2(-c.x, -c.z)) * .7; setMode('ledge'); vel.set(0, 0, 0); atk = null; G.audio?.play?.('step_' + (h.info.surface || 'concrete'), { pos: p.pos, vol: .7 }); G.rumble(.2, 60); return true;
  }
  function tryWall() { // бег по стене или карабканье
    const s = hs(); if (wish.lengthSq() < .08 || hurtT > 0) return false; D.copy(wish).normalize(); let h = null;
    for (const an of [0, .8, -.8, 1.45, -1.45]) { d2.copy(D).applyAxisAngle(UP, an); const q = ray(p.pos.x, p.pos.y + .32, p.pos.z, d2, R + .26); if (q && Math.abs(q.normal.y) < .3 && (!h || q.dist < h.dist)) h = q; } if (!h) return false; c.set(h.normal.x, 0, h.normal.z).normalize(); const into = -c.dot(D);
    if (h.info.climb && into > .35 && p.stam > 4) { wallN.copy(c); setMode('climb'); vel.set(0, 0, 0); assist = null; fallTop = p.pos.y; return true; }
    if (wallUsed >= 3 || lastWall.dot(c) > .5 || vel.y < -13 || p.stam < 6) return false; const front = into > .78; if (front ? s < 2.5 && vel.y < 1 : s < 5 || into < -.1) return false;
    wallN.copy(c); lastWall.copy(c); wallUsed++; p.wallUp = front; wallT = (front ? .62 : .9) * G.mods.climb; if (front) { vel.set(0, Math.max(9.6, vel.y * .8 + 2), 0); } else { tang.copy(vel).setY(0).addScaledVector(c, -vel.dot(c)); if (tang.lengthSq() < 1) tang.copy(D).addScaledVector(c, -D.dot(c)); tang.normalize(); const k = Math.max(8.5, s); vel.set(tang.x * k, clamp(vel.y * .45 + 2.2, 2.6, 6), tang.z * k); }
    p.wallSide = Math.sign(tang.x * c.z - tang.z * c.x) || 1; assist = null; spend(6); setMode('wall'); G.events.emit('player:wallrun', { up: front }); G.fx?.burst?.('dust', h.point, { count: 8 }); return true;
  }

  // ---------- бой ----------
  function strike(o, dir) { p.attackId++; p.attackType = o.type; const r = G.combat.strike(p, { range: o.range || 1.25, arc: o.arc, dmg: o.dmg * G.mods.dmg, knock: o.knock, type: o.type, dir }); if (r.length) { fightT = 5; p.lastFoe = r[0].actor; } return r; }
  function startAttack() {
    fwd(d2); const aim = wish.lengthSq() > .05 ? D.copy(wish).normalize() : d2; const t = target(3.4, 1.35, aim) || target(1.6, 3.2, aim); if (!atk && comboT <= 0) combo = 0; const A = COMBO[combo]; combo = (combo + 1) % 3; atk = { ...A, t: 0, done: false, target: t }; p.attackType = A.type; if (t) { b.subVectors(t.pos, p.pos).setY(0); const d = b.length(); b.normalize(); atk.yaw = Math.atan2(b.x, b.z); if (mode === 'ground') { const l = clamp((d - t.radius - .55) * 7, 0, 8.5); vel.x = b.x * l; vel.z = b.z * l; } } else { atk.yaw = Math.atan2(aim.x, aim.z); if (mode === 'ground') { vel.x = aim.x * Math.max(3.4, hs() * .75); vel.z = aim.z * Math.max(3.4, hs() * .75); } } spend(2.5);
  }
  function startPounce() {
    const f = V(); fwd(f); const cy = V(Math.sin(cam.yaw), 0, Math.cos(cam.yaw)), aim = wish.lengthSq() > .05 ? D.copy(wish).normalize() : cy; const t = target(9.5, .75, aim) || target(4, 1.5, f); spend(12); assist = null;
    if (t) { b.subVectors(t.pos, p.pos); const y = b.y; b.y = 0; const d = b.length(), T = clamp(d / 15, .20, .62); vel.set(b.x / T, (y + .15 + .5 * GR * T * T) / T, b.z / T); pounce = { t, T, k: 0, done: false }; p.yaw = Math.atan2(b.x, b.z); } else { vel.set(aim.x * 13.5, Math.max(6.2, mode === 'air' ? vel.y * .4 + 4 : 7), aim.z * 13.5); pounce = { t: null, T: 1, k: 0, done: false }; p.yaw = Math.atan2(aim.x, aim.z); }
    p.attackType = 'pounce'; p.attackId++; setMode('air'); coyote = 0; ch.pos.y += .04; fallTop = p.pos.y; charge = 0; airSwipe = true; atk = null; G.events.emit('player:jump', { pounce: true }); G.fx?.burst?.('dust', p.pos, { count: 12 });
  }
  function startDodge() {
    if (dodgeCd > 0 || p.stam < 8 || mode === 'ledge') return; if (wish.lengthSq() > .05) dOut.copy(wish).normalize(); else if (p.focusEnemy) dOut.subVectors(p.pos, p.focusEnemy.pos).setY(0).normalize(); else fwd(dOut).negate();
    dodgeT = .24; dodgeAge = 0; iT = Math.max(iT, .30 * G.mods.dodge); dodgeCd = .42; atk = null; heavy = charge = 0; pounce = null; if (mode !== 'ground') { vel.y = Math.max(vel.y, 2.5); setMode('air'); } spend(15); perfectDone = false;
    let near = false; for (const e of G.actors) if (hostile(e) && e.windup > 0 && e.pos.distanceTo(p.pos) < 4.5 + e.radius) near = true; if (near) perfect(); else G.events.emit('player:dodge', { perfect: false }); G.fx?.burst?.('dust', p.pos, { count: 9 }); G.rumble(.2, 60);
  }
  const fwd = (o) => o.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
  function drop() { const it = p.carrying; p.carrying = null; if (it) { d2.set(Math.sin(p.yaw), .25, Math.cos(p.yaw)); G.props.release?.(p, d2.clone()); } }

  // ---------- кадр ----------
  function update(dt) {
    const raw = G.time.raw || dt, play = G.state === 'play' && p.alive; I.poll(raw); if (!play) { I.move.x = I.move.y = I.move.len = 0; I.look.x = I.look.y = 0; }
    const cy = Math.sin(cam.yaw), cc = Math.cos(cam.yaw); wish.set(cy * I.move.y - cc * I.move.x, 0, cc * I.move.y + cy * I.move.x); if (hurtT > .16) wish.set(0, 0, 0);
    tMode += dt; hurtT = Math.max(0, hurtT - dt); iT = Math.max(0, iT - dt); dodgeT = Math.max(0, dodgeT - dt); dodgeAge += dt; dodgeCd -= dt; comboT -= dt; fightT = Math.max(0, fightT - dt); hissT = Math.max(0, hissT - dt); landT = Math.max(0, landT - dt); p.invuln = iT > 0; if (play) { controls(dt, raw); vitals(dt, raw); }
    move(dt); if (play) scan(dt); animate(dt, raw); if (!G.photo) cam.update(dt, raw, p, I);
  }

  function controls(dt, raw) {
    const cr = I.down('crouch'); if (cr && !p.crouching && mode === 'ground' && hs() > 7 && p.stam > 5) { slideT = .8; setMode('slide'); const k = Math.max(hs() * 1.12, 10); d2.copy(vel).setY(0).normalize(); vel.x = d2.x * k; vel.z = d2.z * k; G.fx?.burst?.('dust', p.pos, { count: 8 }); } p.crouching = cr;
    if (I.pressed('dodge', .1)) startDodge();
    // атака
    if (I.pressed('attack', .1)) atkBuf = .22; atkBuf -= dt; if (I.pressed('pounce', .12)) { if (p.carrying) drop(); else if (mode !== 'climb' && mode !== 'ledge' && p.stam > 8 && !pounce) startPounce(); }
    if (atkBuf > 0 && dodgeT <= 0 && mode !== 'ledge' && !pounce) {
      if (p.carrying) { drop(); atkBuf = 0; } else if (p.crouching && (mode === 'ground' || mode === 'slide') && p.stam > 8) { startPounce(); atkBuf = 0; } else if (mode === 'air' && !airSwipe && airT > .06) { fwd(d2); if (target(8.5, .8, wish.lengthSq() > .05 ? D.copy(wish).normalize() : d2) && p.stam > 8) startPounce(); else if (!atk) { startAttack(); airSwipe = true; } atkBuf = 0; }
      else if (mode === 'ground' || mode === 'slide' || mode === 'wall') { if (mode === 'wall') startPounce(); else if (!atk || atk.t > atk.dur * .72) { startAttack(); } else atkBuf = Math.max(atkBuf, .05); if (atk && atk.t === 0) atkBuf = 0; }
    }
    if (atk && atk.type !== 'heavy' && atk.t >= atk.dur * .9 && I.down('attack') && I.held('attack') > .2 && p.stam > 10 && mode === 'ground') { atk = { type: 'heavy', dur: .34, at: .40, t: 0, hold: true, ch: 0, dmg: 26, knock: 11, arc: 1.5, range: 1.5, done: false, yaw: p.yaw }; p.attackType = 'heavy'; }
    // прыжок
    const canJ = mode === 'ground' || mode === 'slide' || coyote > 0; if (p.crouching && mode === 'ground' && I.down('jump') && !atk) { I.pressed('jump', .2); charge = Math.min(1, charge + dt / .7); }
    else if (charge > 0) { const k = charge; charge = 0; if (mode === 'ground') { const f = wish.lengthSq() > .05 ? D.copy(wish).normalize() : D.set(cySin(), 0, cyCos()); if (k < .16) jump(JUMP, V(f.x * Math.max(hs(), 3), 0, f.z * Math.max(hs(), 3))); else { p.yaw = Math.atan2(f.x, f.z); jump(chV(k), V(f.x * chH(k), 0, f.z * chH(k))); spend(10 * k); } } }
    else if (I.pressed('jump', .13, false)) {
      if (canJ && dodgeT < .08 && !p.crouching) { I.pressed('jump', .2); if (atk) atk = null; jump(JUMP); if (hs() > 9) { vel.y += .7; } }
      else if (mode === 'wall' || mode === 'climb') { I.pressed('jump', .2); const k = mode === 'wall' && !p.wallUp ? .85 : 0; a.copy(vel).multiplyScalar(k); a.addScaledVector(wallN, mode === 'climb' || p.wallUp ? 8 : 7); if (wish.lengthSq() > .05 && wish.dot(wallN) > 0) a.addScaledVector(wish, 3); const w = wallN.clone(); jump(13, V(a.x, 0, a.z)); lastWall.copy(w); p.yaw = Math.atan2(vel.x, vel.z); charged = false; }
    } if (!I.down('jump')) jumpHeld = false;
    // разовые действия
    for (let k = 1; k <= 4; k++) if (I.pressed('meow' + k)) { G.events.emit('player:meow', { kind: k }); G.noise(p.pos, [0, .45, .6, .8, .5][k], p, k === 4 ? 'hiss' : 'meow'); if (k === 4) hissT = .9; meowT = .45; } if (I.pressed('mark')) G.events.emit('player:mark', { pos: p.pos.clone() }); if (I.pressed('echo')) G.events.emit('player:echo', {});
    if (I.pressed('act')) { const t = p.interactTarget; if (t?.item) { t.item.use(p); } G.events.emit('player:interact', { pos: t?.pos?.clone?.() || fwd(d2).multiplyScalar(.7).add(p.pos).clone(), id: t?.id }); scanT = 0; }
    if (I.pressed('grab')) { if (p.carrying) drop(); else if (G.props?.grab) { p.carrying = G.props.grab(p) || null; scanT = 0; } }
    if (I.down('groom') && mode === 'ground' && hs() < 1 && fightT <= 0) { grooming = true; } else grooming = false;
    // чутьё в реальном времени: замедление мира его не продлевает
    const on = I.down('sense') && (senseOn ? p.focus > 0 : p.focus > 12); senseOn = on; G.sense = damp(G.sense, on ? 1 : 0, on ? 7 : 9, raw); if (G.sense < .004) G.sense = 0; p.maxFocus = 100 * (G.mods.focus || 1); p.focus = clamp(p.focus + (on ? -11 : 8 * (G.mods.focus || 1)) * raw, 0, p.maxFocus);
  }
  let grooming = false, senseOn = false, meowT = 0; const cySin = () => Math.sin(cam.yaw), cyCos = () => Math.cos(cam.yaw), chV = (k) => 14 + 5.2 * k, chH = (k) => 5.5 + 6 * k;

  function vitals(dt) {
    p.maxStam = 100 * G.mods.stam * (.75 + .25 * clamp(p.hunger / 45, 0, 1)); p.hunger = Math.max(0, p.hunger - dt * .09); if ((stamLock -= dt) < 0) p.stam += dt * (mode === 'ground' ? 30 : 8) * G.mods.stam; p.stam = clamp(p.stam, 0, p.maxStam); regenT -= dt; if (regenT < 0 && fightT <= 0 && p.hunger > 15 && p.hp < p.maxHp * .6) p.hp += dt * .9;
    const dry = G.yard.inside(p.pos), rain = dry ? 0 : G.rain; m.rain = rain; p.wetness = clamp(p.wetness + (rain > .05 ? rain * .028 : -.008) * dt + (p.surface === 'water' && p.grounded ? .1 * dt : 0), 0, 1);
    if (grooming) { p.wetness = Math.max(0, p.wetness - dt * .11); if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + dt * 3.2); }
    // отряхнуться, когда дождь кончился или кот под козырьком
    calmT = hs() < .3 && mode === 'ground' && !p.crouching && fightT <= 0 && !grooming ? calmT + dt : 0; if (shakeT <= 0 && p.wetness > .38 && rain < .05 && calmT > 1.1) { shakeT = 1.0; calmT = -3; }
    if (shakeT > 0) { const q = Math.floor(shakeT * 14); shakeT -= dt; if (hs() > 2) shakeT = 0; p.wetness = Math.max(.12, p.wetness - dt * .5); if (Math.floor(shakeT * 14) !== q) G.fx?.burst?.('splash', a.set(p.pos.x + (Math.random() - .5) * .3, p.pos.y + .5, p.pos.z + (Math.random() - .5) * .5), { count: 6, speed: 4 }); }
    const k = p.crouching ? .012 : hs() > 9.5 ? .42 : hs() > 4 ? .2 : hs() > .5 ? .06 : 0; p.noiseLevel = damp(p.noiseLevel, k * (LOUD[p.surface] || 1) * G.mods.stealth * breed.stealth, 12, dt);
  }

  function move(dt) {
    const w = clamp(wish.length(), 0, 1), S = G.mods.speed * breed.speed, slip = (G.wet > .5 && !G.yard.inside(p.pos) ? .5 + .5 * (1 - G.wet) : 0), grip = slip ? 1 - .62 * (SLIP[p.surface] || .4) * (1 - slip * .5) : 1; p.skidding = false; pyaw = p.yaw; let turn = 15, yawT = null; p.balancing = false;
    if (mode === 'ledge') { // подтягивание: сначала вверх, потом вперёд
      const L = ledge; if (L.hang > 0) L.hang -= dt; else L.t += dt / L.dur; const t = clamp(L.t, 0, 1), y = 1 - Math.pow(1 - clamp(t / .75, 0, 1), 2), h = clamp((t - .4) / .6, 0, 1); m.ledge = t; ch.setPos(a.set(L.p0.x + (L.p1.x - L.p0.x) * h * h * (3 - 2 * h), L.p0.y + (L.p1.y - L.p0.y) * y, L.p0.z + (L.p1.z - L.p0.z) * h * h * (3 - 2 * h))); fallTop = p.pos.y; if (t >= 1) { setMode('ground'); const k = w > .1 ? L.sp * .8 : 1.5; vel.set(L.dir.x * k, -1, L.dir.z * k); ledge = null; } p.grounded = false; return;
    }
    if (mode === 'climb') {
      const h = ray(p.pos.x, p.pos.y + .28, p.pos.z, d2.copy(wallN).negate(), R + .4), up = wish.dot(d2); tang.set(-wallN.z, 0, wallN.x); const sd = wish.dot(tang), sp = 4.6 * G.mods.climb;
      if (!h || !h.info.climb) { if (up > .2 && tryLedge(d2.clone(), 1.35, .02)) return; if (!h && up > .2) { vel.set(d2.x * 3.5, 6.5, d2.z * 3.5); } setMode('air'); return; } wallN.set(h.normal.x, 0, h.normal.z).normalize();
      if (up > .2 && tryLedge(d2.clone().copy(wallN).negate(), 1.2, .3)) return; const pull = (h.dist - R - .02) * 8; vel.set(tang.x * sd * sp - wallN.x * pull, Math.abs(up) > .15 ? up * sp : 0, tang.z * sd * sp - wallN.z * pull); if (w > .1) { p.stam = Math.max(0, p.stam - dt * 7); stamLock = .3; } if (p.crouching || p.stam <= 0) { setMode('air'); vel.set(wallN.x * 2, 0, wallN.z * 2); lastWall.copy(wallN); wallUsed = 3; return; }
      ch.move(a.copy(vel).multiplyScalar(dt)); p.yaw = Math.atan2(-wallN.x, -wallN.z); m.climbDir.set(tang.x * sd, Math.max(.35, 1 - Math.abs(sd) * .6) * (up < -.3 && Math.abs(sd) < .3 ? 1 : 1), tang.z * sd).normalize(); if (ch.grounded && up < -.1) setMode('ground'); p.grounded = false; fallTop = p.pos.y; return;
    }
    if (mode === 'wall') {
      wallT -= dt; const h = ray(p.pos.x, p.pos.y + .3, p.pos.z, d2.copy(wallN).negate(), R + .45); if (p.wallUp && w > .1 && tryLedge(d2.clone(), 1.45, .1)) return; if (!h || wallT <= 0 || w < .1 || p.stam <= 0) { setMode('air'); if (!h && p.wallUp) { vel.addScaledVector(wallN, -3); vel.y = Math.max(vel.y, 5); } airT = .2; return; }
      if (h.info.climb && p.wallUp) { setMode('climb'); return; } wallN.set(h.normal.x, 0, h.normal.z).normalize(); if (p.wallUp) vel.y = Math.max(vel.y - 11 * dt, 2.5); else { vel.y -= 7.5 * dt; tang.copy(vel).setY(0).addScaledVector(wallN, -vel.dot(wallN)); const k = damp(tang.length(), 10 * S, 3, dt); tang.normalize(); vel.x = tang.x * k; vel.z = tang.z * k; p.wallSide = Math.sign(tang.x * wallN.z - tang.z * wallN.x) || 1; p.yaw += angDiff(p.yaw, Math.atan2(tang.x, tang.z)) * Math.min(1, dt * 14); }
      p.stam = Math.max(0, p.stam - dt * 10); stamLock = .4; const pull = (h.dist - R - .02) * 10; ch.move(a.copy(vel).addScaledVector(wallN, -pull).multiplyScalar(dt)); fallTop = p.pos.y; p.grounded = false; if (ch.hits.some(q => q.normal.y < -.5)) vel.y = Math.min(vel.y, 0); if (ch.grounded && vel.y < 0) land(4); return;
    }
    const s = hs(); let sprint = false;
    if (mode === 'ground') {
      sprint = I.down('sprint') && w > .4 && !p.crouching && p.stam > 0 && (stamLock < 1.2 || p.stam > 15) && !atk; if (sprint) { p.stam -= dt * 13; stamLock = Math.max(stamLock, .5); if (p.stam <= 0) { p.stam = 0; stamLock = 1.5; } }
      let max = (p.crouching ? 2.5 : sprint ? SPRINT : I.device === 'kb' ? RUN : w < .6 ? WALK * w / .6 + .3 : RUN * (.4 + .6 * (w - .6) / .4)) * S * (p.carrying ? .85 : 1) * (p.surface === 'water' ? .8 : 1); if (atk) max = atk.hold ? .8 : Math.min(max, 3); if (charge > 0) max = 0; if (grooming || shakeT > 0 && w < .1 || hissT > .3) max = 0; if (hurtT > 0) max = Math.min(max, 2);
      if (dodgeT > 0) { vel.x = dOut.x * 14.5; vel.z = dOut.z * 14.5; }
      else if (atk && !atk.hold && atk.t < atk.dur * .6) { vel.x = damp(vel.x, 0, 5, dt); vel.z = damp(vel.z, 0, 5, dt); }
      else if (w > .05 && max > .05) {
        const wa = Math.atan2(wish.x, wish.z), va = s > .6 ? Math.atan2(vel.x, vel.z) : wa, df = angDiff(va, wa);
        if (Math.abs(df) > 2.0 && s > 5.5) { const k = Math.max(0, s - (30 + 34 * grip) * dt); vel.x *= k / s; vel.z *= k / s; p.skidding = true; if ((skid += dt) > .05) { skid = 0; G.fx?.burst?.(slip ? 'splash' : 'dust', p.pos, { count: 4 }); } }
        else { const rate = clamp(17 - s * .85, 5.2, 16) * (.35 + .65 * grip), na = va + clamp(df, -rate * dt, rate * dt), acc = s < max ? (s < 4 ? 62 : s < RUN * S ? 38 : 15) * (.45 + .55 * grip) : 20 * grip + 4; let k = s < max ? Math.min(max, s + acc * dt) : Math.max(max, s - acc * dt); k *= 1 - Math.min(.5, Math.abs(df) * dt * 1.1); vel.x = Math.sin(na) * k; vel.z = Math.cos(na) * k; if (Math.abs(df) > .35 && s > 9 && slip) { p.skidding = true; if ((skid += dt) > .06) { skid = 0; G.fx?.burst?.('splash', p.pos, { count: 3 }); } } }
        yawT = wa;
      } else { const k = Math.max(0, s - (14 + 30 * grip) * dt); if (s > 0) { vel.x *= k / s; vel.z *= k / s; } }
      balance(dt, w); vel.y = -2.5; coyote = .11; airT = 0;
      // упёрлись на ходу: запрыгиваем на невысокое, карабкаемся, взбегаем на стену
      if (w > .3 && !p.crouching && !atk && dodgeT <= 0) { let blocked = false; for (const h of ch.hits) if (Math.abs(h.normal.y) < .4 && h.normal.x * wish.x + h.normal.z * wish.z < -.45) blocked = true; pressT = blocked ? pressT + dt : 0; if (pressT > .05 && tryLedge(d2.copy(wish).normalize().clone(), 1.25, .32)) { pressT = 0; return; } if (pressT > .11 && (sprint || ch.hits.some(h => h.info.climb))) { pressT = 0; lastWall.set(0, 0, 0); if (tryWall()) { ch.pos.y += .05; return; } } }
    } else if (mode === 'slide') {
      slideT -= dt; const k = Math.max(0, s - 5.5 * dt); if (s > .1) { vel.x *= k / s; vel.z *= k / s; if (w > .1) { const va = Math.atan2(vel.x, vel.z), na = va + clamp(angDiff(va, Math.atan2(wish.x, wish.z)), -1.6 * dt, 1.6 * dt); vel.x = Math.sin(na) * k; vel.z = Math.cos(na) * k; } } vel.y = -3; coyote = .11; if ((skid += dt) > .07) { skid = 0; G.fx?.burst?.(slip ? 'splash' : 'dust', p.pos, { count: 3 }); } if (slideT < 0 || s < 3.5 || !p.crouching && slideT < .55) setMode('ground');
    } else { // воздух
      coyote -= dt; airT += dt; if (dodgeT > 0) { vel.x = dOut.x * 13; vel.z = dOut.z * 13; }
      else if (pounce) { pounce.k += dt; const t = pounce.t; if (t?.alive && !pounce.done) { const left = Math.max(.06, pounce.T - pounce.k); b.subVectors(t.pos, p.pos).setY(0); const d = b.length(), v = Math.min(22, d / left); b.normalize(); vel.x = damp(vel.x, b.x * v, 9, dt); vel.z = damp(vel.z, b.z * v, 9, dt); yawT = Math.atan2(b.x, b.z); } }
      else if (hurtT <= 0) { if (assist) { const T = flight(p.pos.y, vel.y, assist.y + .02); b.subVectors(assist, p.pos).setY(0); const d = b.length(); if (!T || T < .02 || w > .3 && wish.dot(b) < d * w * .45) assist = null; else { const v = Math.min(d / T, 16); b.normalize(); vel.x = damp(vel.x, b.x * v, 7, dt); vel.z = damp(vel.z, b.z * v, 7, dt); } }
        else if (w > .05) { const cap = Math.max(RUN * S * .95, Math.min(s, 15)), x = wish.x * cap - vel.x, z = wish.z * cap - vel.z, l = Math.hypot(x, z), k = Math.min(l, 24 * dt); if (l > .01) { vel.x += x / l * k; vel.z += z / l * k; } } if (w > .05) yawT = Math.atan2(wish.x, wish.z); turn = 7; }
      const g = pounce ? GR : vel.y > 0 ? (jumpHeld || charged || hurtT > 0 ? GR : GR * 2.3) : FALL; vel.y = Math.max(-36, vel.y - g * dt);
    }
    if (atk) yawT = atk.yaw; if (dodgeT > 0 && !p.focusEnemy) yawT = Math.atan2(dOut.x, dOut.z); else if (yawT === null && p.fighting && p.focusEnemy && s < 3 && mode === 'ground') { b.subVectors(p.focusEnemy.pos, p.pos); yawT = Math.atan2(b.x, b.z); turn = 6; }
    if (yawT !== null) { const df = angDiff(p.yaw, yawT); p.yaw += df * (1 - Math.exp(-(atk ? 26 : turn - (mode === 'ground' ? Math.min(6, s * .45) : 0)) * dt)); }
    const y0 = p.pos.y, vy = vel.y, x0 = p.pos.x, z0 = p.pos.z; ch.move(a.copy(vel).multiplyScalar(dt)); const sp0 = hs();
    for (const h of ch.hits) { const q = h.normal; if (Math.abs(q.y) < .5) { const k = vel.x * q.x + vel.z * q.z; if (k < 0) { vel.x -= q.x * k; vel.z -= q.z * k; } } else if (q.y < -.5 && vel.y > 0) vel.y = 0; }
    if (p.pos.y < -30) p.teleport(G.yard.spawn);
    if (mode === 'ground' || mode === 'slide') { if (!ch.grounded) { const h = ray(p.pos.x, p.pos.y + .25, p.pos.z, DOWN, .25 + .3); if (!h) { setMode('air'); vel.y = Math.max(-1, (p.pos.y - y0) / Math.max(dt, .001) * .5); fallTop = p.pos.y; } } }
    else { fallTop = Math.max(fallTop, p.pos.y); if (ch.grounded && vy <= .5 && airT > .03) land(-vy); else {
      if (pounce && !pounce.done) hitPounce(false);
      if (vel.y < 5.5 && w > .15 && !pounce && hurtT <= 0) { D.copy(wish).normalize(); if (airT > .08 && tryLedge(D.clone())) return; if (airT > .10 && tryWall()) return; } else if (pounce && pounce.k > .15 && !pounce.t) { D.copy(vel).setY(0).normalize(); if (tryLedge(D.clone())) { pounce = null; return; } }
      // зависли на углу: мягко соскальзываем
      stuckT = Math.abs(p.pos.y - y0) < .002 && Math.hypot(p.pos.x - x0, p.pos.z - z0) < .002 ? stuckT + dt : 0; if (stuckT > .25) { stuckT = 0; land(3); vel.x += (Math.random() - .5) * 4; vel.z += (Math.random() - .5) * 4; } } }
    p.grounded = mode === 'ground' || mode === 'slide'; p.sprinting = sprint; const g = ray(p.pos.x, p.pos.y + .3, p.pos.z, DOWN, .75, ST | GROUP.PROP); if (g && p.grounded) { p.surface = G.yard.surfaceAt?.(p.pos) || g.info.surface || 'asphalt'; if (g.info.surface && p.pos.y > .4) p.surface = g.info.surface; gN.copy(g.normal.y > .6 ? g.normal : UP); } else gN.copy(UP); n.copy(gN);
  }
  function hitPounce(landing) { const t = pounce.t, near = t && t.alive ? t.pos.distanceTo(p.pos) < t.radius + .95 : false; if (!near && !landing && !target(.7, 1.2, fwd(d2))) return; pounce.done = true; const r = strike({ type: 'pounce', dmg: 34, knock: 10, arc: 1.7, range: 1.25 }, fwd(V())); p.attackId--; if (r.length && !landing) { vel.x *= -.18; vel.z *= -.18; vel.y = 6.5; pounce = null; charged = true; } }
  function land(v) {
    const drop = fallTop - p.pos.y; if (pounce) { if (!pounce.done) hitPounce(true); pounce = null; } setMode('ground'); landT = clamp(v / 60, .05, .22); assist = null; const g = ray(p.pos.x, p.pos.y + .3, p.pos.z, DOWN, .8, ST | GROUP.PROP); p.surface = g?.info?.surface || p.surface; if (v > 3) { G.events.emit('player:land', { speed: v, surface: p.surface, pos: p.pos.clone() }); if (v > 8) { G.fx?.burst?.(G.wet > .6 ? 'splash' : 'dust', p.pos, { count: Math.min(22, v) | 0 }); G.noise(p.pos, clamp(v / 60, 0, .5) * G.mods.stealth * (p.crouching ? .4 : 1), p, 'step'); } if (v > 17) { G.shake(clamp((v - 14) / 60, 0, .3)); G.rumble(.35, 90); } }
    if (wish.lengthSq() < .05) { vel.x *= .55; vel.z *= .55; } if (drop > 25 && p.alive && G.state === 'play') { const d = Math.min(18, (drop - 25) * .8 + 3); p.hp = Math.max(1, p.hp - d); p.rig.flash(); hurtT = .25; }
  }
  function balance(dt, w) { // узкая труба или забор: держим середину
    const s = hs(), dir = s > .5 ? d2.copy(vel).setY(0).normalize() : fwd(d2), sx = dir.z, sz = -dir.x, y = p.pos.y + .2; if (p.pos.y < .5 || !p.grounded) return; const at = (o) => ray(p.pos.x + sx * o, y, p.pos.z + sz * o, DOWN, .5); if (at(.34) || at(-.34)) return; let best = 0, by = -1e9, cnt = 0, sum = 0; for (let i = -4; i <= 4; i++) { const h = at(i * .07); if (h) { if (h.point.y > by + .004) { by = h.point.y; sum = i * .07; cnt = 1; } else if (h.point.y > by - .004) { sum += i * .07; cnt++; } } } if (!cnt) return; best = sum / cnt; p.balancing = true;
    if (w > .1 && Math.abs(wish.x * sx + wish.z * sz) > .82 * w) return; const lat = vel.x * sx + vel.z * sz, k = clamp(best * 9, -2.2, 2.2) - lat * .5; vel.x += sx * k; vel.z += sz * k; const q = Math.min(1, 9 / Math.max(s, .1)); vel.x *= q; vel.z *= q;
  }

  // ---------- окружение: цель в бою, взаимодействие, укрытие ----------
  function scan(dt) {
    if (atk) { atk.t += dt; if (atk.hold) { atk.ch = Math.min(1, atk.ch + dt / .6); atk.t = Math.min(atk.t, atk.dur * .28); if (!I.down('attack')) { atk.hold = false; atk.dmg = 24 + 24 * atk.ch; spend(9 + 7 * atk.ch); const t = target(3.4, 1.3, fwd(d2)); if (t) { b.subVectors(t.pos, p.pos).setY(0); const d = b.length(); b.normalize(); atk.yaw = Math.atan2(b.x, b.z); const l = clamp((d - t.radius - .5) * 7, 0, 10); vel.x = b.x * l; vel.z = b.z * l; } } } else { if (!atk.done && atk.t >= atk.dur * atk.at) { atk.done = true; const dir = V(Math.sin(atk.yaw), 0, Math.cos(atk.yaw)); const r = strike(atk, dir); if (atk.type === 'heavy') { G.shake(.2); G.fx?.burst?.('dust', a.copy(p.pos).addScaledVector(dir, .8), { count: 14 }); } if (!r.length) G.events.emit('player:whiff', { type: atk.type }); } if (atk.t >= atk.dur) { comboT = .45; atk = null; } } }
    if ((scanT -= dt) > 0) return; scanT = .08; let fe = null, bs = 1e9; for (const e of G.actors) { if (!hostile(e)) continue; const d = e.pos.distanceTo(p.pos); if (e.windup > 0 && d < 7) fightT = Math.max(fightT, 2.5); if (d > 9 || Math.abs(e.pos.y - p.pos.y) > 3) continue; const s = d - (e === p.lastFoe ? 2.5 : 0) - (e.windup > 0 ? 2 : 0) + (e.kind === 'human' ? 5 : 0); if (s < bs) { bs = s; fe = e; } } p.fighting = fightT > 0 && !!fe; p.focusEnemy = p.fighting ? fe : null; near = fe;
    let it = null, bd = 1e9; for (const [id, o] of G.interact) { const q = typeof o.pos === 'function' ? o.pos() : o.pos; if (!q) continue; const d = q.distanceTo(p.pos); if (d > (o.radius || 1.5) || d > bd || o.enabled && !o.enabled()) continue; bd = d; it = { id, item: o, pos: q, label: typeof o.label === 'function' ? o.label() : o.label }; } p.interactTarget = it;
    p.canGrab = !p.carrying && !!G.props?.list?.some?.(o => o.alive && (o.t?.small) && o.pos.distanceToSquared(p.pos) < 2.2);
    let hid = false; if (p.crouching) { for (const h of G.yard.hides || []) if (Math.hypot(h.pos.x - p.pos.x, h.pos.z - p.pos.z) < h.radius && Math.abs(h.pos.y - p.pos.y) < 2) { hid = true; break; } if (!hid) { const l = G.yard.lightAt?.(p.pos); if (l !== undefined && l !== null) hid = l < .22 && hs() < 3; } } p.hidden = hid && fightT < 3;
  }
  let near = null;

  // ---------- анимация ----------
  function animate(dt, raw) {
    const s = hs(); let st;
    if (!p.alive) st = 'dead'; else if (mode === 'ledge') st = 'ledge'; else if (mode === 'climb') st = 'climb'; else if (mode === 'wall') st = 'wallrun'; else if (mode === 'slide') st = 'slide'; else if (pounce) st = 'pounce'; else if (atk) st = 'swipe'; else if (mode === 'air') st = vel.y > 0 ? 'jump' : 'fall'; else if (hurtT > .1) st = 'hurt'; else if (hissT > 0 && s < 1.5) st = 'hiss'; else if (shakeT > 0) st = 'shake'; else if (grooming) st = 'groom'; else if (p.crouching) st = 'crouch'; else if (p.carrying) st = 'carry'; else st = s < .25 ? 'idle' : s < 4 ? 'walk' : s < 9.5 ? 'run' : 'sprint'; if (landT > 0 && st === 'idle') st = 'land'; p.state = st;
    m.attack = atk ? atk.t / atk.dur : pounce ? .6 : 0; m.attackType = atk ? atk.type : pounce ? 'pounce' : 'swipe'; m.crouch = damp(m.crouch, (p.crouching && p.grounded) ? 1 : 0, 14, dt); m.wiggle = damp(m.wiggle, charge > 0 ? .35 + .65 * charge : (p.crouching && s < .3 && near && p.stam > 8 && near.pos.distanceTo(p.pos) < 7) ? .7 : 0, 10, dt); p.charge = charge; m.hurt = clamp(hurtT * 3, 0, 1); m.wallUp = p.wallUp; m.wet = p.wetness; m.purr = damp(m.purr, grooming || st === 'idle' && calmT > 4 && p.hp > p.maxHp * .5 ? 1 : 0, 2, dt); meowT = Math.max(0, meowT - dt);
    m.fear = damp(m.fear, p.hp < p.maxHp * .25 && p.fighting ? .35 : near && (near.kind === 'dog' || near.kind === 'boss') && near.pos.distanceTo(p.pos) < 6 ? .4 : 0, 4, dt); p.purr = m.purr;
    // куда смотрит голова: враг, предмет, интересный сосед, взгляд камеры
    let L = null; if (p.focusEnemy) L = lookT.copy(p.focusEnemy.pos).setY(p.focusEnemy.pos.y + .5 * Math.min(2, p.focusEnemy.radius * 2.5)); else if (p.interactTarget && s < 5) L = lookT.copy(p.interactTarget.pos); else if (near && s < 6) L = lookT.copy(near.pos).setY(near.pos.y + .5); else if (s < 4 && I.lookIdle < 2.5) L = lookT.set(p.pos.x + Math.sin(cam.yaw) * 6, p.pos.y + .6 - cam.pitch * 3, p.pos.z + Math.cos(cam.yaw) * 6); if (L) { if (!m.look) look.copy(L); else look.lerp(L, 1 - Math.exp(-9 * dt)); m.look = look; } else m.look = null;
    poseRig(dt); hint();
  }
  function poseRig(dt) { m.state = p.state; m.yaw = p.yaw; const yr = first ? 0 : angDiff(pyaw, p.yaw) / Math.max(dt, .002); m.yawRate = first ? 0 : damp(m.yawRate, clamp(yr, -10, 10), 12, dt); m.grounded = p.grounded; if (mode === 'climb' || mode === 'wall') n.copy(wallN); if (p.rig) { p.rig.update(dt, m); if (meowT > 0) { p.rig.params.jaw = Math.max(p.rig.params.jaw, .9); } } first = false; }

  // дуга-подсказка заряженного прыжка
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(.045, 8, 6), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: .75, depthTest: false }), 34), ring = new THREE.Mesh(new THREE.RingGeometry(.26, .36, 28), new THREE.MeshBasicMaterial({ color: 0xffc76a, transparent: true, opacity: .9, depthTest: false, side: THREE.DoubleSide })), M4 = new THREE.Matrix4(), hq = V(), hv = V(); dots.frustumCulled = false; dots.visible = ring.visible = false; G.overlay.add(dots, ring);
  function hint() {
    if (charge < .16 || G.state !== 'play') { dots.visible = ring.visible = false; return; } const f = wish.lengthSq() > .05 ? D.copy(wish).normalize() : D.set(cySin(), 0, cyCos()), k = charge; p.yaw += angDiff(p.yaw, Math.atan2(f.x, f.z)) * .15; hq.copy(p.pos).setY(p.pos.y + .28); hv.set(f.x * chH(k), chV(k) * Math.sqrt(G.mods.jump), f.z * chH(k)); let i = 0, land = null; const h = .036; for (; i < 60 && !land; i++) { b.copy(hv).multiplyScalar(h); const l = b.length(), q = phys.raycast(hq, c.copy(b).divideScalar(l), l + .2, ST); if (q) { land = q; break; } hq.add(b); hv.y -= (hv.y > 0 ? GR : FALL) * h; if (i % 2 === 0 && i / 2 < 34) { const s = 1 - i / 90; M4.makeScale(s, s, s).setPosition(hq); dots.setMatrixAt(i / 2, M4); } } dots.count = Math.min(34, Math.ceil(i / 2)); dots.instanceMatrix.needsUpdate = true; dots.visible = true; ring.visible = !!land; if (land) { ring.position.copy(land.point).addScaledVector(land.normal, .03); ring.quaternion.setFromUnitVectors(a.set(0, 0, 1), land.normal); ring.material.color.setHex(land.normal.y > .7 ? 0xffc76a : 0xff6a5a); }
  }

  p.setLook(G.saveData?.cat || DEFLOOK); p.hp = p.maxHp; cam.snap(p.yaw);
  return p;
}
