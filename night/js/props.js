// Живые предметы: падают, бьются, гремят, прилетают врагам на голову. Сигналки машин. Ношение в зубах.
import * as THREE from 'three';
import { mergeGeometries } from 'three/bgu';
const tint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
const cyl = (rt, rb, h, y, c, s = 12, open = false) => tint(new THREE.CylinderGeometry(rt, rb, h, s, 1, open).translate(0, y, 0), c);
const box = (w, h, d, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const ball = (r, x, y, z, c, s = 1) => tint(new THREE.SphereGeometry(r, 10, 8).scale(1, s, 1).translate(x, y, z), c);
// все модели центрированы по высоте; h = полная высота
const T = {
  pot: { h: .62, mass: 2.4, brk: 5, surf: 'clay', snd: 'clay', loud: .75, dmg: 22, geo: () => [cyl(.27, .19, .42, -.1, 0xa8492c), cyl(.3, .3, .08, .1, 0xbf5a38), ball(.2, 0, .2, 0, 0x2f6b34), ball(.13, .15, .27, .05, 0x3f8243), ball(.12, -.13, .25, -.08, 0x356f3a), ball(.05, .1, .4, 0, 0xff4f6d), ball(.05, -.09, .37, .06, 0xffd04f)], col: (R) => R.cylinder(.31, .27) },
  bottle: { h: .56, mass: .5, brk: 4, surf: 'glass', snd: 'crash_glass', loud: .7, dmg: 10, small: 1, geo: () => [cyl(.09, .09, .34, -.11, 0x2c7a4a), cyl(.035, .09, .1, .11, 0x2c7a4a), cyl(.035, .035, .12, .22, 0x4aa06a), cyl(.092, .092, .12, -.1, 0xd9cda0)], col: (R) => R.cylinder(.28, .09) },
  can: { h: .26, mass: .15, surf: 'metal', snd: 'crash_metal', loud: .5, dmg: 4, small: 1, geo: () => [cyl(.09, .09, .24, 0, 0xc23b32), cyl(.075, .075, .262, 0, 0xc9ced6)], col: (R) => R.cylinder(.13, .09) },
  crate: { h: .9, mass: 7, brk: 13, surf: 'wood', snd: 'crash_wood', loud: .7, dmg: 30, heavy: 1, geo: () => [box(.8, .8, .8, 0, 0, 0, 0x6d4c2c), ...[-.3, 0, .3].flatMap(y => [box(.92, .22, .06, 0, y, .42, 0x94693f), box(.92, .22, .06, 0, y, -.42, 0x94693f), box(.06, .22, .92, .42, y, 0, 0x8a6139), box(.06, .22, .92, -.42, y, 0, 0x8a6139)])], col: (R) => R.cuboid(.45, .45, .45) },
  box: { h: .6, mass: .8, surf: 'cloth', snd: null, loud: .25, dmg: 3, geo: () => [box(.8, .56, .62, 0, 0, 0, 0xb08552), box(.12, .565, .625, 0, .002, 0, 0xcfae7c), box(.8, .02, .26, 0, .3, .4, 0xb98d59)], col: (R) => R.cuboid(.4, .3, .31) },
  bag: { h: .8, mass: 2, surf: 'cloth', snd: null, loud: .3, dmg: 6, geo: () => [ball(.42, 0, -.05, 0, 0x15181d, .85), ball(.3, .1, .1, .06, 0x1b1f26), cyl(.03, .1, .16, .38, 0x15181d, 7)], col: (R) => R.ball(.38) },
  bin: { h: 1.5, mass: 12, surf: 'metal', snd: 'crash_metal', loud: .95, dmg: 34, heavy: 1, geo: () => [cyl(.52, .44, 1.36, -.06, 0x56636b, 14), cyl(.56, .56, .07, .62, 0x7c8a93, 14), cyl(.3, .54, .1, .7, 0x67757e, 14), cyl(.53, .53, .05, .2, 0x7c8a93, 14), cyl(.49, .49, .05, -.3, 0x7c8a93, 14)], col: (R) => R.cylinder(.75, .5) },
  bucket: { h: .5, mass: .9, surf: 'metal', snd: 'crash_metal', loud: .75, dmg: 9, geo: () => [cyl(.26, .19, .48, 0, 0x8f9aa3), cyl(.235, .235, .02, .235, 0x2b3035), cyl(.275, .275, .04, .23, 0xb8c2ca)], col: (R) => R.cylinder(.25, .24) },
  ball: { h: .5, mass: .4, surf: 'cloth', snd: null, loud: .2, dmg: 3, rest: .75, geo: () => [ball(.25, 0, 0, 0, 0xe0503a), cyl(.253, .253, .05, 0, 0xf3efe2, 16), tint(new THREE.CylinderGeometry(.253, .253, .05, 16).rotateX(Math.PI / 2), 0x3a78e0)], col: (R) => R.ball(.25) },
  cone: { h: .8, mass: 1, surf: 'cloth', snd: null, loud: .25, dmg: 4, geo: () => [cyl(.05, .24, .74, .03, 0xff6a1f), cyl(.125, .165, .16, .1, 0xf4f4f4), box(.56, .06, .56, 0, -.37, 0, 0x2a2a2a)], col: (R) => R.cone(.4, .28) },
  coal: { h: .5, mass: 5, brk: 8, surf: 'wood', snd: 'crash_wood', loud: .6, dmg: 24, heavy: 1, geo: () => [tint(new THREE.DodecahedronGeometry(.27), 0x221d1b)], col: (R) => R.ball(.25) },
};
export function createProps(G) {
  const R = G.phys.RAPIER.ColliderDesc, spawns = G.yard.propSpawns || [], list = [], meshes = {}, M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), Z = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .08 });
  const count = {}; spawns.forEach(s => { if (T[s.type]) count[s.type] = (count[s.type] || 0) + 1; }); for (const k in T) count[k] = (count[k] || 0) + 6;
  for (const k in T) { const g = mergeGeometries(T[k].geo()); const m = meshes[k] = new THREE.InstancedMesh(g, mat, count[k]); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.scene.add(m); }
  function spawn(type, pos, rotY = 0, home = null) {
    const t = T[type], m = meshes[type]; if (!t || m.count >= m.instanceMatrix.count) return null;
    const o = { type, t, home, pos: new THREE.Vector3(pos.x, pos.y + t.h / 2 + .01, pos.z), vel: new THREE.Vector3(), prev: 0, alive: true, i: m.count++, thrownBy: null, thrownT: 0, quiet: 1.2, deadT: 0, rotY };
    build(o); list.push(o); return o;
  }
  function build(o) { const b = G.phys.addBody(o.t.col(R), { pos: o.pos, rotY: o.rotY, mass: o.t.mass, surface: o.t.surf, restitution: o.t.rest ?? .15, ref: o, ccd: o.t.mass > 2 }); o.body = b.body; o.alive = true; o.quiet = 1.2; o.dirty = 3; if (o.home) b.body.sleep(); }
  spawns.forEach(s => spawn(s.type, s.pos, s.rotY || 0, s));
  function smash(o, by) {
    o.alive = false; o.deadT = 75; G.phys.removeBody(o.body); o.body = null; meshes[o.type].setMatrixAt(o.i, Z); meshes[o.type].instanceMatrix.needsUpdate = true;
    G.fx.burst(o.t.surf === 'wood' ? 'leaf' : 'shard', o.pos, { count: 14, color: { pot: 0xb5532f, bottle: 0x4aa06a, crate: 0x94693f, coal: 0xff6a20 }[o.type] }); G.fx.burst('dust', o.pos, { count: 6 });
    G.events.emit('prop:break', { type: o.type, pos: o.pos.clone(), by }); G.noise(o.pos, o.t.loud, by, 'crash');
  }
  function impact(o, dv) {
    const by = o.thrownT > 0 ? o.thrownBy : null;
    if (dv > 7) for (const a of G.actors) { if (!a.alive || a === by || a.kind === 'echo' || (a.faction === 'player' && by === G.player)) continue; v.subVectors(o.pos, a.pos); v.y -= a.radius; if (v.length() < a.radius + o.t.h * .6 + .45 && a.hit) { v.y = 0; const res = a.hit({ from: by, dmg: o.t.dmg * Math.min(1.6, dv / 12), knock: 5, type: 'prop', heavy: !!o.t.heavy || o.type === 'pot', dir: v.clone().normalize().negate() }); G.events.emit('hit', { from: by, to: a, res, type: 'prop', dmg: o.t.dmg, pos: a.pos.clone().setY(a.pos.y + .6) }); break; } }
    if (o.t.brk && dv > o.t.brk) return smash(o, by);
    if (dv > 2.6 && o.quiet <= 0) { o.quiet = .22; const k = Math.min(1, dv / 11); G.noise(o.pos, o.t.loud * (.35 + .65 * k), by, 'crash'); if (o.t.snd) G.audio.play(o.t.snd, { pos: o.pos, vol: .25 + .6 * k, pitch: 1.15 }); G.fx.burst(o.t.surf === 'metal' ? 'spark' : 'dust', o.pos, { count: 4 }); }
  }
  // сигналки
  const alarms = (G.yard.cars || []).map((c, i) => ({ ...c, i, t: 0, next: 0, on: false }));
  const alarm = (c) => { if (c.t > 0) return; c.t = 9; c.next = 0; G.events.emit('alarm', { pos: c.pos, on: true }); };
  const nearCar = (p, r) => alarms.find(c => { const dx = p.x - c.pos.x, dz = p.z - c.pos.z, ca = Math.cos(-c.rotY), sa = Math.sin(-c.rotY), lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca; return Math.abs(lx) < c.size.x / 2 + r && Math.abs(lz) < c.size.z / 2 + r && p.y - c.pos.y < c.size.y + 1.2; });
  G.events.on('player:land', (e) => { if (e.speed > 9) { const c = nearCar(e.pos, .1); if (c && e.pos.y > .8) alarm(c); } });
  G.events.on('noise', (e) => { if (e.kind === 'crash' && e.loud > .55) { const c = nearCar(e.pos, 1.2); if (c) alarm(c); } });
  let held = null;
  const props = {
    list, spawn, smash,
    impulse(from, dir, range, arc, power, by) {
      for (const o of list) { if (!o.alive || o === held) continue; v.subVectors(o.pos, from); if (Math.abs(v.y - .3) > 1.5) continue; v.y = 0; const d = v.length(); if (d > range + .4) continue; v.normalize(); if (d > .35 && Math.acos(Math.min(1, v.dot(dir))) > arc) continue;
        const f = Math.min(power, 9) * Math.min(o.t.mass, 3.2); o.body.applyImpulse({ x: dir.x * f, y: f * .35, z: dir.z * f }, true); o.body.applyTorqueImpulse({ x: dir.z * f * .05, y: .02, z: -dir.x * f * .05 }, true); o.thrownBy = by; o.thrownT = 5; }
    },
    get held() { return held; },
    grab(pl) {
      if (held) return held; let best = null, bd = 1.5; for (const o of list) if (o.alive && (o.t.small || ['pot', 'ball', 'bucket', 'cone', 'box', 'coal'].includes(o.type))) { const d = o.pos.distanceTo(pl.pos); if (d < bd) { bd = d; best = o; } }
      if (best) { held = best; best.body.setEnabled(false); G.audio.play('step_cloth', { vol: .4 }); } return best;
    },
    release(pl, dir) {
      if (!held) return; const o = held; held = null; o.body.setEnabled(true); const p = o.pos; o.body.setTranslation(p, true); const f = Math.max(7, 13 - o.t.mass * 1.6); o.body.setLinvel({ x: dir.x * f + pl.vel.x * .5, y: Math.max(3, dir.y * f + 4), z: dir.z * f + pl.vel.z * .5 }, true); o.body.setAngvel({ x: 4, y: 2, z: 3 }, true); o.thrownBy = pl; o.thrownT = 5; o.quiet = .1; o.prev = 0; G.audio.play('swipe', { pos: p, vol: .4 });
    },
    update(dt) {
      for (const o of list) {
        if (!o.alive) { if (o.home && (o.deadT -= dt) < 0 && G.player.pos.distanceTo(P.copy(o.home.pos)) > 28) { o.pos.copy(o.home.pos); o.pos.y += o.t.h / 2 + .01; build(o); } continue; }
        if (o === held) { const mo = G.player.rig?.mouth; if (mo) { mo.getWorldPosition(o.pos); o.pos.y -= o.t.h * .2; } else o.pos.copy(G.player.pos).add(v.set(Math.sin(G.player.yaw) * .8, .5, Math.cos(G.player.yaw) * .8)); Q.setFromAxisAngle(v.set(0, 1, 0), G.player.yaw); meshes[o.type].setMatrixAt(o.i, M.compose(o.pos, Q, S)); meshes[o.type].instanceMatrix.needsUpdate = true; continue; }
        o.quiet -= dt; o.thrownT -= dt;
        if (o.body.isSleeping() && !o.dirty) { o.prev = 0; continue; } if (o.dirty) o.dirty--;
        const t = o.body.translation(), q = o.body.rotation(), l = o.body.linvel(); o.pos.set(t.x, t.y, t.z); const sp = Math.hypot(l.x, l.y, l.z), dv = Math.hypot(l.x - o.vel.x, l.y - o.vel.y, l.z - o.vel.z); o.vel.set(l.x, l.y, l.z);
        if (t.y < -6) { o.alive = false; o.deadT = 5; G.phys.removeBody(o.body); continue; }
        meshes[o.type].setMatrixAt(o.i, M.compose(o.pos, Q.set(q.x, q.y, q.z, q.w), S)); meshes[o.type].instanceMatrix.needsUpdate = true;
        if (dv > 2.6 && sp < o.prev + .5 && o.prev > 2.4 && o.quiet < 1) impact(o, dv); o.prev = sp;
      }
      for (const c of alarms) if (c.t > 0) { c.t -= dt; if ((c.next -= dt) < 0) { c.next = .5; c.on = !c.on; G.yard.carBlink?.(c.i, c.on); if (c.on) G.noise(c.pos, .85, null, 'alarm'); } if (c.t <= 0) { G.yard.carBlink?.(c.i, false); G.events.emit('alarm', { pos: c.pos, on: false }); } }
    },
  };
  return props;
}
