// Движение существ: физический шар + путь nav + прыжки дугой. Далеко от игрока физика выключена.
import * as THREE from 'three';
import { angDiff, clamp, damp } from './core.js';
const tmp = new THREE.Vector3(), a0 = new THREE.Vector3(), b0 = new THREE.Vector3(), D = { x: 0, y: 0, z: 0 };
export const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Walker {
  constructor(A, pos, { radius = .28, step = .35, turn = 10, acc = 34, jump = true } = {}) {
    this.A = A; this.G = A.G; this.ch = A.G.phys.createCharacter({ npc: true, radius, pos, step }); this.pos = this.ch.pos; this.vel = new THREE.Vector3(); this.wish = new THREE.Vector3(); this.push = new THREE.Vector3();
    this.yaw = 0; this.yawRate = 0; this.turn = turn; this.acc = acc; this.canJump = jump; this.radius = radius; this.grounded = true; this.face = null; this.path = null; this.idx = 0; this.dest = new THREE.Vector3(1e9, 0, 0); this.repath = 0; this.arc = null; this.leap = false; this.stuck = 0; this.stuckT = 0; this.last = pos.clone(); this.side = 0; this.sideT = 0; this.blocked = false; this.direct = false; this.directT = 0; this.idleT = 0; this.far = false; this.skip = 0; this.landed = 0;
  }
  stop() { this.wish.set(0, 0, 0); this.path = null; this.dest.x = 1e9; }
  setPos(p) { this.ch.setPos(p); this.vel.set(0, 0, 0); this.arc = null; this.leap = false; this.path = null; this.dest.x = 1e9; this.stuck = 0; this.last.copy(p); }
  steer(x, z, sp) { const l = Math.hypot(x, z) || 1; this.wish.set(x / l * sp, 0, z / l * sp); }
  // идти к точке; true = пришёл
  go(p, sp, near = .5) {
    if (this.arc || this.leap) return false;
    const d = flat(this.pos, p), dy = p.y - this.pos.y; if (d < near && Math.abs(dy) < 1.1) { this.wish.set(0, 0, 0); this.path = null; this.dest.x = 1e9; this.blocked = false; return true; }
    const now = this.G.time.t;
    if (now > this.directT) { this.directT = now + .35 + Math.random() * .1; this.direct = this.far ? false : d < 13 && Math.abs(dy) < .7 && this.clear(p, d); }
    if (this.direct) { this.steer(p.x - this.pos.x, p.z - this.pos.z, sp); this.path = null; return false; }
    if ((!this.path && now > this.repath) || (this.path && now > this.repath && flat(this.dest, p) > 1.5 + d * .12)) {
      if (this.A.pathBudget > 0) { this.A.pathBudget--; this.dest.copy(p); this.repath = now + (this.far ? 3 : .8) + Math.random() * .4; let q = null; try { q = this.G.yard.nav.path(this.pos, p); } catch { } this.path = q && q.length ? q : null; this.idx = 0; if (!q) { this.fail = (this.fail || 0) + 1; if (this.fail > 3) this.blocked = true; } else { this.fail = 0; this.blocked = false; } }
    }
    let n = this.path && this.path[this.idx];
    while (n && !n.jump && flat(this.pos, n.p) < .55) n = this.path[++this.idx];
    if (n && n.jump && this.canJump) { this.jumpTo(n.p); this.idx++; return false; }
    if (n) this.steer(n.p.x - this.pos.x, n.p.z - this.pos.z, sp); else if (d > near) this.steer(p.x - this.pos.x, p.z - this.pos.z, d > 1.5 || Math.abs(dy) < 1.5 ? sp : 0); else this.wish.set(0, 0, 0);
    return false;
  }
  clear(p, d) { a0.copy(this.pos); a0.y += .32; b0.copy(p); b0.y += .32; if (d < .6) return true; tmp.subVectors(b0, a0).normalize(); return !this.G.phys.raycast(a0, tmp, d - .3, 1); }
  // надёжный прыжок по дуге без физики (крыши, козырьки)
  jumpTo(p, h = null) { const d = flat(this.pos, p), dy = p.y - this.pos.y, T = clamp(d / 9, .32, .95) + Math.max(0, dy) * .05; this.arc = { a: this.pos.clone(), b: p.clone(), t: 0, T, h: h ?? .7 + d * .1 + Math.max(0, dy) * .12 }; this.yaw0 = Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  // боевой бросок с физикой
  pounce(p, lead = 1) { const d = flat(this.pos, p), T = clamp(d / 11, .22, .5); tmp.subVectors(p, this.pos); this.vel.set(tmp.x / T * lead, clamp((tmp.y + 13 * T * T) / T, 2, 13), tmp.z / T * lead); this.leap = true; this.leapT = 0; this.grounded = false; this.ch.setSnap(false); }
  hop(x, z, sp, up = 3.5) { const l = Math.hypot(x, z) || 1; this.vel.set(x / l * sp, up, z / l * sp); this.leap = true; this.leapT = 0; this.ch.setSnap(false); this.grounded = false; }
  update(dt, distP) {
    const far = distP > 45, G = this.G; if (this.far && !far) { this.ch.setPos(this.pos); this.last.copy(this.pos); } this.far = far; this.landed = Math.max(0, this.landed - dt);
    const v = this.vel, w = this.wish, y0 = this.yaw;
    if (this.arc) {
      const a = this.arc; a.t += dt; const k = Math.min(1, a.t / a.T); const px = this.pos.x, py = this.pos.y, pz = this.pos.z; tmp.lerpVectors(a.a, a.b, k); tmp.y += Math.sin(k * Math.PI) * a.h; this.ch.setPos(tmp); v.set((tmp.x - px) / dt, (tmp.y - py) / dt, (tmp.z - pz) / dt); this.grounded = false; this.yaw += angDiff(this.yaw, this.yaw0) * Math.min(1, dt * 16);
      if (k >= 1) { this.arc = null; v.y = 0; v.multiplyScalar(.4); this.grounded = true; this.landed = .2; this.last.copy(this.pos); }
    } else {
      if (!this.leap) { const k = this.acc * dt, dx = w.x + this.push.x - v.x, dz = w.z + this.push.z - v.z, l = Math.hypot(dx, dz), f = l > k ? k / l : 1; v.x += dx * f; v.z += dz * f; if (this.sideT > 0 && l < 90) { this.sideT -= dt; const s = this.side * 14 * dt; v.x += w.z / (w.length() || 1) * s * 4; v.z -= w.x / (w.length() || 1) * s * 4; } }
      this.push.multiplyScalar(Math.max(0, 1 - dt * 7)); const sp = Math.hypot(v.x, v.z);
      if (far) {
        this.pos.x += v.x * dt; this.pos.z += v.z * dt; const n = this.path?.[this.idx]; if (n) this.pos.y = damp(this.pos.y, n.p.y, 3, dt); this.grounded = true; this.leap = false; v.y = 0; if (sp > .1 && !this.path && w.lengthSq() > .1 && this.G.time.t > this.repath + 6) this.blocked = true;
      } else if (sp > .04 || !this.grounded || this.leap || (this.idleT += dt) > .5) {
        this.idleT = 0; v.y = this.grounded && !this.leap ? -2 : v.y - 26 * dt; D.x = v.x * dt; D.y = Math.max(-30, v.y) * dt; D.z = v.z * dt; this.ch.move(D); const g = this.ch.grounded;
        if (this.leap) { this.leapT += dt; if (g && this.leapT > .08 && v.y <= 0) { this.leap = false; this.ch.setSnap(true); this.landed = .18; v.x *= .35; v.z *= .35; } else if (this.leapT > 2.5) { this.leap = false; this.ch.setSnap(true); } }
        if (g && v.y < 0) v.y = 0; this.grounded = g;
        if (this.pos.y < -6) this.setPos(G.yard.nav.nearest(tmp.set(this.pos.x, 0, this.pos.z)));
      }
      // застрял?
      if (w.lengthSq() > 1 && !this.leap) { if ((this.stuckT += dt) > .7) { this.stuckT = 0; if (flat(this.pos, this.last) < .3) { this.stuck++; this.side = Math.random() < .5 ? 1 : -1; this.sideT = .5; this.path = null; this.repath = 0; if (this.stuck === 2 && this.canJump && !far) this.hop(w.x, w.z, 4, 8.5); if (this.stuck > 4) { this.blocked = true; if (distP > 22) { const n = G.yard.nav.nearest(this.pos); if (n) this.setPos(n); } this.stuck = 1; } } else { this.stuck = Math.max(0, this.stuck - 1); } this.last.copy(this.pos); } } else this.stuckT = 0;
      const ty = this.face ? Math.atan2(this.face.x - this.pos.x, this.face.z - this.pos.z) : sp > .4 ? Math.atan2(v.x, v.z) : this.yaw; this.yaw += angDiff(this.yaw, ty) * Math.min(1, dt * this.turn);
    }
    this.yawRate = damp(this.yawRate, angDiff(y0, this.yaw) / Math.max(dt, 1e-4), 12, dt);
  }
  dispose() { this.ch.dispose(); }
}
// след для чутья: последние 24 точки
export function track(a, dt) {
  a.heard = Math.max(0, a.heard - dt * 1.6); a.trailT -= dt; if (a.trailT > 0) return; a.trailT = .35; const T = a.trail, l = T[T.length - 1];
  if (l && l.distanceToSquared(a.pos) < .04) return; const v = T.length >= 24 ? T.shift() : new THREE.Vector3(); T.push(v.copy(a.pos));
}
export const senseFields = (c) => ({ trail: [], trailT: Math.random() * .35, scentColor: new THREE.Color(c), heard: 0 });
