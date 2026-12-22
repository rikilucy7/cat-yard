// «Девять жизней»: эхо повторяет твои последние секунды и дерётся; каждая потерянная жизнь добавляет призрака.
import * as THREE from 'three';
import { angDiff, damp } from './core.js';
const HZ = 30, LEN = 9 * HZ;
export function createEcho(G) {
  let tape = [], acc = 0, ghosts = [], cd = 0, makeRig = null, lastAtk = 0; const v = new THREE.Vector3(), pool = [];
  const deaths = G.saveData.deaths ||= []; // [{x,y,z}] места гибели
  import('./cat.js').then(m => { makeRig = m.createCatRig; }).catch(() => { });
  const getRig = () => pool.pop() || (makeRig ? makeRig(G, { ...(G.saveData.cat || {}), ghost: true }) : (() => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(.3, .6), new THREE.MeshBasicMaterial({ color: 0x66ddff, transparent: true, opacity: .4 })), g = new THREE.Group(); g.add(m); m.position.y = .4; return { group: g, update(dt, s) { g.position.copy(s.pos); g.rotation.y = s.yaw; }, setGhost(a) { m.material.opacity = a; } }; })());
  function summon(tp, pos, life) {
    const rig = getRig(); G.scene.add(rig.group); rig.group.visible = true;
    const a = { id: 'echo' + Math.random(), name: 'Эхо', kind: 'echo', faction: 'player', pos: pos.clone(), vel: new THREE.Vector3(), yaw: G.player.yaw, radius: .35, hp: 1, maxHp: 1, alive: true, rig, tape: tp, i: 0, life, max: life, atk: 0, cool: 0, target: null, seen: 0, hit() { a.life -= 1; G.fx.burst('ghost', a.pos, { count: 8 }); return 'blocked'; } };
    G.actors.push(a); ghosts.push(a); G.fx.burst('ghost', pos, { count: 26 }); G.fx.ring?.(pos, 0x7fe8ff, 3); return a;
  }
  function call() {
    if (cd > 0 || G.state !== 'play' || tape.length < HZ) return cd > 0 && G.toast(`Эхо вернётся через ${Math.ceil(cd)} с`, '👻');
    cd = 24 / (G.mods?.echo || 1); G.audio.play('echo', { pos: G.player.pos, vol: .9 }); G.setSlow(.35, .5);
    const copy = tape.slice(); summon(copy, copy[0].p, 11);
    // призраки прошлых жизней выходят рядом
    const n = Math.min(8, 9 - (G.player.lives ?? 9)); for (let i = 0; i < n; i++) { const a = i / Math.max(1, n) * 6.28; summon(null, v.set(G.player.pos.x + Math.sin(a) * 1.8, G.player.pos.y + .05, G.player.pos.z + Math.cos(a) * 1.8), 9 + i * .3); }
    G.events.emit('echo:call', { ghosts: n + 1 });
  }
  G.events.on('player:echo', call); G.events.on('player:death', () => { deaths.push({ x: +G.player.pos.x.toFixed(1), y: +G.player.pos.y.toFixed(1), z: +G.player.pos.z.toFixed(1) }); if (deaths.length > 8) deaths.shift(); });
  const st = { pos: null, vel: null, yaw: 0, yawRate: 0, grounded: true, normal: new THREE.Vector3(0, 1, 0), state: 'idle', attack: 0, attackType: 'swipe', crouch: 0, look: null, hurt: 0, sleep: 0, fear: 0, wet: 0, ground: () => null };
  return {
    get cd() { return cd; }, get ready() { return cd <= 0; }, ghosts, call, clear() { tape = []; ghosts.forEach(g => g.life = 0); },
    update(dt) {
      cd = Math.max(0, cd - dt); const p = G.player; acc += dt;
      while (acc > 1 / HZ) { acc -= 1 / HZ; const atk = (p.attackId || 0) !== lastAtk; lastAtk = p.attackId || 0; if (p.alive) { tape.push({ p: p.pos.clone(), y: p.yaw, s: p.state, a: atk ? p.attackType || 'swipe' : null, g: p.grounded }); if (tape.length > LEN) tape.shift(); } }
      for (let k = ghosts.length - 1; k >= 0; k--) {
        const a = ghosts[k]; a.life -= dt; a.cool -= dt; a.atk = Math.max(0, a.atk - dt * 3.2); v.copy(a.pos); const py = a.yaw; let state = 'idle', grounded = true;
        // враг рядом: дерёмся; иначе запись или за игроком
        let t = null, td = a.tape ? 4.2 : 11; for (const e of G.actors) if (e.alive && e.faction !== 'player' && (e.faction === 'scar' || e.faction === 'boss' || e.kind === 'boss')) { const d = e.pos.distanceTo(a.pos); if (d < td) { td = d; t = e; } }
        const go = (to, sp) => { const dx = to.x - a.pos.x, dz = to.z - a.pos.z, d = Math.hypot(dx, dz); if (d > .01) a.yaw += angDiff(a.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 12); if (d > 1.1) { const m = Math.min(sp * dt, d - 1); a.pos.x += dx / d * m; a.pos.z += dz / d * m; a.pos.y = damp(a.pos.y, to.y, 6, dt); state = sp > 6 ? 'sprint' : 'run'; } };
        if (t) { go(t.pos, 11); if (td < 1.7 + t.radius && a.cool < 0) { a.cool = .55; a.atk = 1; G.combat.strike(a, { range: 1.5, arc: 1.2, dmg: 7, knock: 3, type: 'swipe', dir: new THREE.Vector3(Math.sin(a.yaw), 0, Math.cos(a.yaw)) }); G.fx.burst('ghost', t.pos, { count: 5 }); } if (a.atk > 0) state = 'swipe'; }
        else if (a.tape && a.i < a.tape.length - 1) { a.i = Math.min(a.tape.length - 1, a.i + dt * HZ); const f = a.tape[a.i | 0], n = a.tape[Math.min(a.tape.length - 1, (a.i | 0) + 1)]; a.pos.lerpVectors(f.p, n.p, a.i % 1); a.yaw = f.y; state = f.s; grounded = f.g; if (f.a && a.cool < 0) { a.cool = .3; a.atk = 1; G.combat.strike(a, { range: 1.5, arc: 1.2, dmg: 8, knock: 4, type: 'swipe', dir: new THREE.Vector3(Math.sin(a.yaw), 0, Math.cos(a.yaw)) }); } }
        else if (a.pos.distanceTo(p.pos) > 3) go(p.pos, 9);
        a.vel.subVectors(a.pos, v).divideScalar(Math.max(dt, .001)); st.pos = a.pos; st.vel = a.vel; st.yaw = a.yaw; st.yawRate = angDiff(py, a.yaw) / Math.max(dt, .001); st.state = state; st.grounded = grounded; st.attack = a.atk > 0 ? 1 - a.atk : 0; a.rig.setGhost?.(Math.min(1, a.life, (a.max - a.life) * 3) * .75); a.rig.update(dt, st);
        if (a.life <= 0) { a.alive = false; G.fx.burst('ghost', a.pos, { count: 16 }); a.rig.group.visible = false; G.scene.remove(a.rig.group); pool.push(a.rig); ghosts.splice(k, 1); const i = G.actors.indexOf(a); if (i >= 0) G.actors.splice(i, 1); }
      }
    },
  };
}
