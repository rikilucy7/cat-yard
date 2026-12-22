// Заглушки: позволяют запускать игру с любым набором готовых модулей.
import * as THREE from 'three';
export const stubs = {
  yard(G) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    G.scene.background = new THREE.Color(0x0a1020); G.scene.fog = new THREE.FogExp2(0x0a1020, 0.012);
    const add = (x, y, z, w, h, d, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: .8 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; G.scene.add(m); G.phys.addBox({ pos: m.position, size: V(w, h, d) }); };
    add(0, -.5, 0, 170, 1, 170, 0x2a2f36); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 9 + i * 2.4, h = 1 + (i % 5) * 1.6; add(Math.sin(a) * r, h / 2, Math.cos(a) * r, 5, h, 5, 0x55606e); }
    const s = new THREE.DirectionalLight(0x9fb8ff, 2); s.position.set(30, 50, 20); s.castShadow = true; s.shadow.camera.left = s.shadow.camera.bottom = -50; s.shadow.camera.right = s.shadow.camera.top = 50; s.shadow.mapSize.set(2048, 2048); G.scene.add(s, new THREE.HemisphereLight(0x6688bb, 0x332a22, 1.2));
    const zones = ['garages', 'playground', 'shop', 'pipes', 'roofs', 'kiosk'].map((id, i) => { const c = V(Math.sin(i * 1.05) * 38, 0, Math.cos(i * 1.05) * 38); return { id, name: id, center: c, radius: 12, mark: c.clone(), guards: [c.clone().add(V(3, 0, 0)), c.clone().add(V(-3, 0, 2))] }; });
    const rnd = (c, r) => V(c.x + (G.rng() - .5) * 2 * r, 0, c.z + (G.rng() - .5) * 2 * r);
    return { size: 170, spawn: V(0, .1, 0), zones, boss: { center: V(60, 0, 60), radius: 14, door: V(48, 0, 48), spawn: V(62, 0, 62), open() { }, close() { } }, propSpawns: Array.from({ length: 40 }, (_, i) => ({ type: ['pot', 'can', 'bottle', 'box', 'crate', 'bin', 'bag', 'bucket', 'ball', 'cone'][i % 10], pos: rnd(V(0, 0, 0), 25).setY(.6), rotY: i })), cars: [], hides: [{ pos: V(5, 0, 5), radius: 2 }], perches: [], food: [{ pos: V(-6, 0, 4), name: 'Мусорка', kind: 'trash' }], water: [{ pos: V(6, 0, -4), name: 'Лужа' }], npc: { granny: V(10, 0, 10), janitor: [V(-10, 0, -10), V(-10, 0, 20)], dog: V(-20, 0, 0), shopkeeper: V(20, 0, 0) }, preySpots: Array.from({ length: 8 }, (_, i) => ({ pos: rnd(V(0, 0, 0), 40), kind: i % 2 ? 'mouse' : 'pigeon' })), secrets: [], nav: { path: (a, b) => [{ p: b.clone(), jump: false }], random: rnd, nearest: p => p.clone() }, surfaceAt: () => 'asphalt', inside: () => false, setZoneOwner() { }, update() { } };
  },
  player(G) {
    const g = new THREE.Mesh(new THREE.CapsuleGeometry(.3, .6), new THREE.MeshStandardMaterial({ color: 0xff9e44 })); G.scene.add(g);
    const ch = G.phys.createCharacter({ pos: G.yard.spawn }), k = {}; addEventListener('keydown', e => k[e.code] = 1); addEventListener('keyup', e => k[e.code] = 0); const vel = new THREE.Vector3();
    const p = { id: 'player', name: 'Вы', kind: 'player', faction: 'player', pos: ch.pos, vel, yaw: 0, radius: .4, hp: 100, maxHp: 100, stam: 100, maxStam: 100, hunger: 80, lives: 9, bravery: 30, alive: true, grounded: true, state: 'idle', camera: { cine() { } }, hit(i) { p.hp -= i.dmg; if (p.hp <= 0) G.events.emit('player:death', { by: i.from }); return 'hit'; }, teleport(q) { ch.setPos(q); }, heal(n) { p.hp = Math.min(p.maxHp, p.hp + n); }, resetForRespawn(q) { p.hp = p.maxHp; p.alive = true; ch.setPos(q); }, update(dt) { vel.x = ((k.KeyA || 0) - (k.KeyD || 0)) * 8; vel.z = ((k.KeyW || 0) - (k.KeyS || 0)) * 8; vel.y = ch.grounded ? -1 : vel.y - 26 * dt; ch.move({ x: vel.x * dt, y: vel.y * dt, z: vel.z * dt }); g.position.copy(ch.pos).y += .5; if (vel.x || vel.z) p.yaw = Math.atan2(vel.x, vel.z); G.camera.position.set(ch.pos.x, ch.pos.y + 5, ch.pos.z - 9); G.camera.lookAt(ch.pos); } };
    return p;
  },
  ai: () => ({ cats: [], people: [], prey: [], gang: [], boss: null, raid: null, spawnAll() { }, reset() { }, startRaid() { }, startBoss() { }, order() { }, relation: () => 0, aliveEnemiesIn: () => 0, update() { } }),
  sense: () => ({ update() { } }),
  fx: () => ({ burst() { }, ring() { }, trail() { }, pawprint() { }, update() { } }),
  audio: () => ({ unlock() { }, play() { }, loop: () => ({ set() { }, stop() { } }), mood() { }, setVolume() { }, update() { } }),
};
