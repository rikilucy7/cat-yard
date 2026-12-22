// Ядро: события, математика, физика (Rapier), шум, бой. Контракт модулей: см. ARCH.md
import * as THREE from 'three';
import RAPIER from 'rapier';

export const GROUP = { STATIC: 1, PROP: 2, PLAYER: 4, NPC: 8 };
const groups = (member, filter) => ((member << 16) | filter) >>> 0;

export function createEvents() {
  const map = new Map();
  return {
    on(n, f) { (map.get(n) || map.set(n, []).get(n)).push(f); return () => { const a = map.get(n); a.splice(a.indexOf(f), 1); }; },
    emit(n, d) { const a = map.get(n); if (a) for (const f of a.slice()) { try { f(d); } catch (e) { console.error('[event ' + n + ']', e); } } },
  };
}

export function makeRng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + (b - a) * r(); r.int = (a, b) => Math.floor(r.range(a, b + 1)); r.pick = (l) => l[Math.floor(r() * l.length)];
  return r;
}
// сглаживание, не зависящее от частоты кадров: damp(текущее, цель, скорость, dt)
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export async function createPhysics(G) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -26, z: 0 });
  const info = new Map(); // collider.handle -> {surface, kind, ref}
  const ALL = GROUP.STATIC | GROUP.PROP;
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  const phys = {
    RAPIER, world, info, GROUP, groups,
    _static(desc, o) {
      const p = o.pos || { x: 0, y: 0, z: 0 };
      desc.setTranslation(p.x, p.y, p.z);
      if (o.quat) desc.setRotation(o.quat);
      else if (o.rotX || o.rotY || o.rotZ) desc.setRotation(q.setFromEuler(e.set(o.rotX || 0, o.rotY || 0, o.rotZ || 0, 'YXZ')));
      desc.setCollisionGroups(groups(GROUP.STATIC, 0xffff)).setFriction(0.8).setRestitution(0.1);
      const c = world.createCollider(desc);
      info.set(c.handle, { surface: o.surface || 'concrete', kind: o.kind || 'static', climb: !!o.climb, ref: o.ref || null });
      return c;
    },
    // size: полные размеры {x,y,z}; pos: центр
    addBox(o) { return phys._static(RAPIER.ColliderDesc.cuboid(o.size.x / 2, o.size.y / 2, o.size.z / 2), o); },
    addCylinder(o) { return phys._static(RAPIER.ColliderDesc.cylinder(o.height / 2, o.radius), o); },
    addMesh(geo, o = {}) {
      const p = geo.attributes.position, v = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { v[i * 3] = p.getX(i); v[i * 3 + 1] = p.getY(i); v[i * 3 + 2] = p.getZ(i); }
      const idx = geo.index ? new Uint32Array(geo.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
      return phys._static(RAPIER.ColliderDesc.trimesh(v, idx), o);
    },
    remove(c) { info.delete(c.handle); world.removeCollider(c, true); },
    // динамика: desc = ColliderDesc
    addBody(desc, o) {
      const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(o.pos.x, o.pos.y, o.pos.z).setRotation(q.setFromEuler(e.set(0, o.rotY || 0, 0))).setLinearDamping(0.25).setAngularDamping(0.6).setCcdEnabled(!!o.ccd));
      desc.setCollisionGroups(groups(GROUP.PROP, 0xffff)).setMass(o.mass || 1).setFriction(o.friction ?? 0.6).setRestitution(o.restitution ?? 0.2);
      const c = world.createCollider(desc, b);
      info.set(c.handle, { surface: o.surface || 'wood', kind: 'prop', ref: o.ref || null });
      return { body: b, collider: c };
    },
    removeBody(b) { for (let i = 0; i < b.numColliders(); i++) info.delete(b.collider(i).handle); world.removeRigidBody(b); },
    // -> null | {point, normal, dist, info, collider}
    raycast(o, d, max, mask = ALL) {
      const h = world.castRayAndGetNormal(new RAPIER.Ray(o, d), max, true, undefined, groups(0xffff, mask));
      if (!h) return null;
      const t = h.timeOfImpact;
      return { dist: t, point: new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t), normal: new THREE.Vector3(h.normal.x, h.normal.y, h.normal.z), info: info.get(h.collider.handle) || {}, collider: h.collider };
    },
    // свободна ли прямая между точками
    los(a, b, mask = GROUP.STATIC) { const d = new THREE.Vector3().subVectors(b, a), l = d.length(); if (l < 0.01) return true; return !phys.raycast(a, d.divideScalar(l), l - 0.05, mask); },
    // Персонаж-шар (pos = точка у ног). move(delta:Vector3) двигает со скольжением, ступеньками и прилипанием к земле.
    createCharacter({ radius = 0.28, pos, npc = false, step = 0.35, snap = 0.25, slope = 0.95 }) {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + radius, pos.z));
      const col = world.createCollider(RAPIER.ColliderDesc.ball(radius).setCollisionGroups(groups(npc ? GROUP.NPC : GROUP.PLAYER, 0xffff)), body);
      info.set(col.handle, { surface: 'fur', kind: npc ? 'npc' : 'player', ref: null });
      const cc = world.createCharacterController(0.02);
      cc.enableAutostep(step, 0.1, false); cc.enableSnapToGround(snap); cc.setMaxSlopeClimbAngle(slope); cc.setMinSlopeSlideAngle(1.1);
      cc.setApplyImpulsesToDynamicBodies(true); cc.setCharacterMass(npc ? 3 : 5);
      const ch = {
        body, collider: col, controller: cc, radius, pos: new THREE.Vector3(pos.x, pos.y, pos.z), grounded: false, hits: [],
        setSnap(on) { on ? cc.enableSnapToGround(snap) : cc.disableSnapToGround(); },
        move(delta) {
          cc.computeColliderMovement(col, delta, undefined, groups(0xffff, ALL));
          const m = cc.computedMovement(); ch.grounded = cc.computedGrounded();
          ch.hits.length = 0;
          for (let i = 0; i < cc.numComputedCollisions() && i < 4; i++) { const k = cc.computedCollision(i); if (k && k.collider) ch.hits.push({ normal: new THREE.Vector3(k.normal1.x, k.normal1.y, k.normal1.z), info: info.get(k.collider.handle) || {}, collider: k.collider }); }
          ch.pos.x += m.x; ch.pos.y += m.y; ch.pos.z += m.z;
          const t = { x: ch.pos.x, y: ch.pos.y + radius, z: ch.pos.z };
          body.setNextKinematicTranslation(t); body.setTranslation(t, true);
          return m;
        },
        setPos(p) { ch.pos.set(p.x, p.y, p.z); body.setTranslation({ x: p.x, y: p.y + radius, z: p.z }, true); },
        dispose() { info.delete(col.handle); world.removeCharacterController(cc); world.removeRigidBody(body); },
      };
      info.get(col.handle).ref = ch;
      return ch;
    },
    step(dt) { world.timestep = clamp(dt, 0.0005, 1 / 30); world.step(); },
  };
  return phys;
}

// Бой: атакующий бьёт дугой перед собой. Урон получает actor.hit(info).
export function createCombat(G) {
  const v = new THREE.Vector3();
  return {
    // o: {range, arc (рад, половина), dmg, knock, type:'swipe'|'pounce'|'bite'|'slam', dir:Vector3}
    strike(from, o) {
      const hits = [];
      for (const a of G.actors) {
        if (a === from || !a.alive || a.faction === from.faction || !a.hit) continue;
        v.subVectors(a.pos, from.pos); const dy = Math.abs(v.y); v.y = 0; const d = v.length();
        if (d > o.range + a.radius || dy > 1.6) continue;
        v.normalize();
        if (d > a.radius && Math.acos(clamp(v.dot(o.dir), -1, 1)) > o.arc) continue;
        const res = a.hit({ from, dmg: o.dmg, knock: o.knock || 4, type: o.type || 'swipe', dir: v.clone() });
        // res: 'dodged' | 'blocked' | 'hit' | 'killed' | false
        if (res) { hits.push({ actor: a, res }); G.events.emit('hit', { from, to: a, res, type: o.type, dmg: o.dmg, pos: a.pos.clone().setY(a.pos.y + 0.5) }); }
      }
      if (G.props) G.props.impulse(from.pos, o.dir, o.range + 0.3, o.arc, (o.knock || 4) * 1.4, from);
      return hits;
    },
  };
}
