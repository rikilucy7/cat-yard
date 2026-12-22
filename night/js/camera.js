// Камера: низкий пружинный рычаг за спиной, столкновения шаром, живое FOV, крен, мягкий боевой фокус, тряска.
import * as THREE from 'three';
import { damp, clamp, angDiff, GROUP } from './core.js';
export function createCamera(G) {
  const V = () => new THREE.Vector3(), cam = G.camera, piv = V(), pos = V(), dir = V(), side = V(), look = V(), a = V(), b = V(), sh = new G.phys.RAPIER.Ball(.17), rot = { x: 0, y: 0, z: 0, w: 1 };
  let cine = null, arm = 3, want = 3, fov = 62, roll = 0, first = true, still = 0, lead = V(), pivY = 0, sx = 0, fade = 1, foc = 0, cineK = 0;
  const cast = (from, d, max) => { const h = G.phys.world.castShape(from, rot, d, sh, 0, max, true, undefined, G.phys.groups(0xffff, GROUP.STATIC)); return h ? h.time_of_impact ?? h.timeOfImpact : null; };
  const C = {
    yaw: 0, pitch: .20, dist: 3, cine(f) { cine = f; if (!f) first = cineK > 0; }, snap(yaw) { if (yaw !== undefined) C.yaw = yaw; C.pitch = .2; first = true; },
    get active() { return !!cine; },
    update(dt, raw, p, I) {
      const sp = Math.hypot(p.vel.x, p.vel.z), S = G.sense, calm = sp < .3 && p.grounded && !p.fighting;
      C.yaw -= I.look.x; C.pitch = clamp(C.pitch + I.look.y, -.62, 1.25);
      // авто-подворот за спину, когда мышь молчит
      const auto = I.device === 'kb' ? (I.locked ? 1.1 : .5) : .35; const vyaw = Math.atan2(p.vel.x, p.vel.z);
      if (I.lookIdle > auto && sp > 2 && !p.fighting) { const d = angDiff(C.yaw, vyaw), k = clamp((I.lookIdle - auto) * 1.2, 0, 1) * clamp(sp / 9, 0, 1); if (Math.abs(d) < 2.5) C.yaw += clamp(d, -1, 1) * k * 1.7 * raw; C.pitch = damp(C.pitch, p.state === 'wallrun' && p.wallUp || p.state === 'climb' ? -.05 : .17 - clamp(p.vel.y * .012, -.25, .15), .9 * k, raw); }
      // мягкий фокус на враге
      const e = p.focusEnemy; foc = damp(foc, e && p.fighting ? 1 : 0, 3, raw); if (e && p.fighting && I.lookIdle > .35) { const d = angDiff(C.yaw, Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z)); if (Math.abs(d) < 2.3) C.yaw += d * 1.5 * raw * foc; }
      still = calm && I.lookIdle > .4 ? still + raw : 0; const float = clamp((still - 3) / 4, 0, 1), fl = float * float * (3 - 2 * float);
      const run = clamp((sp - 2.5) / 5.5, 0, 1), spr = clamp((sp - 8.5) / 4, 0, 1);
      want = 2.8 + run * 1.0 + spr * .8 - fl * .85 + foc * .7 - S * .9 - (p.crouching ? .35 : 0) + (p.grounded ? 0 : .35); if (G.touch) want += .5;
      // точка опоры чуть выше холки с упреждением по скорости
      const h = .74 + run * .10 - (p.crouching ? .20 : 0) - S * .12 - fl * .16; a.copy(p.vel).setY(0).multiplyScalar(.055); lead.lerp(a, 1 - Math.exp(-3.5 * raw)); a.copy(p.pos); 
      const ty = p.pos.y; pivY = first ? ty : damp(pivY, ty, p.grounded ? 11 : Math.abs(ty - pivY) > 1.6 ? 14 : 7, raw); if (Math.abs(ty - pivY) > 2.4) pivY = ty - Math.sign(ty - pivY) * 2.4; piv.set(p.pos.x + lead.x, pivY + h, p.pos.z + lead.z);
      if (e && foc > .02) { b.subVectors(e.pos, p.pos).setY(0).clampLength(0, 3); piv.addScaledVector(b, .22 * foc); }
      const yaw = C.yaw, pt = C.pitch; dir.set(-Math.sin(yaw) * Math.cos(pt), Math.sin(pt), -Math.cos(yaw) * Math.cos(pt)); side.set(-Math.cos(yaw), 0, Math.sin(yaw));
      sx = damp(sx, (fl * .42 + (G.sense * .18)) * 1, 1.6, raw);
      // опора не должна уйти в стену: сначала от кота к опоре, потом рычаг
      a.set(p.pos.x, p.pos.y + .45, p.pos.z); b.copy(piv).addScaledVector(side, sx).sub(a); let l = b.length(); if (l > .001) { b.divideScalar(l); const t = cast(a, b, l + .02); if (t !== null) l = Math.max(0, Math.min(l, t - .03)); piv.copy(a).addScaledVector(b, l); }
      const hit = cast(piv, dir, want + .15); let free = hit === null ? want : clamp(hit - .06, .25, want); arm = first ? free : free < arm ? damp(arm, free, 26, raw) : damp(arm, free, 2.6, raw); if (arm > free + .25) arm = free + .1;
      pos.copy(piv).addScaledVector(dir, arm); if (pos.y < .16) pos.y = .16; C.dist = arm;
      // слишком близко: кот прозрачный
      a.set(p.pos.x, p.pos.y + .45, p.pos.z); fade = damp(fade, clamp((pos.distanceTo(a) - .55) / .55, .16, 1), 14, raw); p.rig?.setFade(cine ? 1 : fade);
      const tr = G.trauma * G.trauma, t = performance.now() * .001; const n = (s) => Math.sin(t * 31 * s + s * 9) * .6 + Math.sin(t * 57 * s + s * 4) * .4;
      look.copy(piv).addScaledVector(dir, -4); look.y += .10 + fl * -.05;
      const lat = clamp(angDiff(p._cy ?? p.yaw, p.yaw) / Math.max(raw, .004), -5, 5); p._cy = p.yaw; let rt = clamp(lat * sp * -.0011, -.045, .045); if (p.state === 'wallrun' && !p.wallUp) rt = p.wallSide * .15; roll = damp(roll, rt, 5, raw);
      const f = (G.touch ? 60 : 58) + run * 5 + spr * 11 + (p.state === 'pounce' ? 6 : 0) - S * 5 - fl * 8; fov = first ? f : damp(fov, f, spr > .2 ? 5 : 3.5, raw);
      if (cine) { cineK = 1; cine(cam, raw, p); cam.updateProjectionMatrix(); first = false; return; } cineK = 0;
      cam.position.copy(pos); cam.position.x += n(1) * tr * .22; cam.position.y += n(1.3) * tr * .2; cam.up.set(0, 1, 0); cam.lookAt(look); cam.rotateZ(roll + n(.8) * tr * .06); if (Math.abs(cam.fov - fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); } first = false;
    },
  };
  return C;
}
