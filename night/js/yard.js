// Двор: собирает всё вместе и отдаёт контракт G.yard.
import * as THREE from 'three';
import { mergeGeometries } from 'three/bgu';
import { installFog, createShared, createKit, patch, HALF } from './yard_kit.js';
import { createCity } from './yard_city.js';
import { createAtlas } from './yard_atlas.js';
import { buildObjects, ARENA } from './yard_objects.js';
import { createGround } from './yard_ground.js';
import { createWeather } from './weather.js';
import { createNav } from './yard_nav.js';

const OWN = { player: [.25, 2.7, 2.1], scar: [3.6, .22, .28], neutral: [.55, .65, .85] };
export function createYard(G) {
  const T = performance.now(), V = (x, y, z) => new THREE.Vector3(x, y, z), scene = G.scene, before = new Set(scene.children);
  installFog(); const S = createShared(G), kit = createKit(G, S), atlas = createAtlas(G, kit), city = createCity(G, kit), ob = buildObjects(G, kit, atlas, city);
  // зональные неоновые знаки: кольцо на земле + кошачья голова на флагштоке
  { const g = [new THREE.TorusGeometry(1.5, .05, 5, 40).rotateX(Math.PI / 2).translate(0, .07, 0), new THREE.TorusGeometry(.62, .06, 6, 28).scale(1.15, 1, 1).translate(0, 5, 0)]; const L = (a, b) => { const d = b.clone().sub(a), c = new THREE.CylinderGeometry(.055, .055, d.length(), 5, 1); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize())); c.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); g.push(c); }; const ring = g.shift(); for (const s of [-1, 1]) { L(V(.66 * s, 5.25, 0), V(.62 * s, 6.05, 0)); L(V(.62 * s, 6.05, 0), V(.18 * s, 5.58, 0)); L(V(.16 * s, 5.05, 0), V(.34 * s, 5.12, 0)); } for (const q of g) q.translate(0, 0, -1.5); g.unshift(ring); kit.defInst('zone', mergeGeometries(g), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), { shadow: false }); }
  const zids = ['garages', 'playground', 'shop', 'pipes', 'roofs', 'kiosk'], zones = zids.map((id) => { const z = ob.zones[id]; kit.inst('zone', z.mark.x, z.mark.y, z.mark.z, 0xffffff, { ry: z.face }); return { id, ...z }; });
  const built = kit.build();
  // наклейки и вывески
  const dl = new THREE.Mesh(mergeGeometries(atlas.q.lit), patch(S, new THREE.MeshStandardMaterial({ map: atlas.tex, vertexColors: true, transparent: true, roughness: .8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'plain', { key: 'decal', noWet: true })); dl.receiveShadow = true; const dg = new THREE.Mesh(mergeGeometries(atlas.q.glow), new THREE.MeshBasicMaterial({ map: atlas.tex, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); dl.renderOrder = 1; dg.renderOrder = 2; scene.add(dl, dg);
  // кусты: перекрёстные плоскости с ветками
  const bush = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), r = G.rng; const br = (a, b, an, l, w) => { const e = a + Math.sin(an) * l, f = b - Math.cos(an) * l; x.strokeStyle = `hsl(28,22%,${13 + r() * 12}%)`; x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(e, f); x.stroke(); if (w < 1.3) { if (r() < .75) { x.fillStyle = `hsl(${24 + r() * 45},${35 + r() * 25}%,${14 + r() * 18}%)`; x.beginPath(); x.ellipse(e, f, 3.5 + r() * 3, 2.4, r() * 3, 0, 7); x.fill(); } return; } for (let i = 0; i < 3; i++) br(a + (e - a) * (.55 + r() * .45), b + (f - b) * (.55 + r() * .45), an + (r() - .5) * 1.5, l * (.62 + r() * .2), w * .62); }; for (let i = 0; i < 9; i++) br(128 + (r() - .5) * 50, 255, (r() - .5) * 1.5, 62 + r() * 24, 5); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const g = mergeGeometries([0, 1.05, 2.1].map(a => { const p = new THREE.PlaneGeometry(3.4, 2.6); p.translate(0, 1.25, 0); p.rotateY(a); const n = p.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * .5, .8, n.getZ(i) * .5); return p; })), m = new THREE.InstancedMesh(g, patch(S, new THREE.MeshStandardMaterial({ map: t, alphaTest: .35, side: THREE.DoubleSide, roughness: .9 }), 'plain', { key: 'bush', noWet: true, bump: .01 }), ob.bushes.length), M = new THREE.Matrix4(); ob.bushes.forEach(([a, b, s], i) => m.setMatrixAt(i, M.makeRotationY(i * 1.7).scale(V(s, s, s)).setPosition(a, -.05, b))); m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); return m; })();
  // провода
  const wires = (() => { const p = []; for (const [a, b, s] of ob.wires) { const f = (t) => a.clone().lerp(b, t).add(V(0, -s * 4 * t * (1 - t), 0)); for (let i = 0; i < 14; i++) { const u = f(i / 14), v = f((i + 1) / 14); p.push(u.x, u.y, u.z, v.x, v.y, v.z); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x07090c })); scene.add(l); return l; })();
  // края мира
  for (const [x, z, w, d] of [[0, 83.2, 172, 2], [0, -83.2, 172, 2], [83.2, 0, 2, 172], [-83.2, 0, 2, 172]]) G.phys.addBox({ pos: { x, y: 45, z }, size: { x: w, y: 90, z: d }, kind: 'edge' });
  // высоты крыш: где капле остановиться
  const RN = 340, rh = new Float32Array(RN * RN); kit.raster(RN, .05, (c) => c.y1 > .3, (i, c) => { if (c.y1 > rh[i]) rh[i] = c.y1; }); const roof = S.uRoof.value = new THREE.DataTexture(rh, RN, RN, THREE.RedFormat, THREE.FloatType); roof.minFilter = roof.magFilter = THREE.NearestFilter; roof.needsUpdate = true;
  const ground = createGround(G, S), inArena = (p) => Math.abs(p.x - ARENA.x) < ARENA.w / 2 && Math.abs(p.z - ARENA.z) < ARENA.d / 2 && p.y < ARENA.h - .2;
  const wx = createWeather(G, S, { lamps: ob.lamps, halos: ob.halos, cones: ob.cones, steam: ob.steam, inArena });
  if (ob.lamps.length > 20) console.warn('ламп больше, чем в шейдере', ob.lamps.length);
  // окружение для бликов
  { const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(G.renderer), m = (c, x, y, z, w, h) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide, fog: false })); q.position.set(x, y, z); q.lookAt(0, 0, 0); s.add(q); }; s.background = new THREE.Color(.018, .026, .05); for (let i = 0; i < 40; i++) { const a = G.rng() * 6.283, w = G.rng() < .75; m(w ? [2.2, 1.2, .5] : [.8, 1.2, 2], Math.sin(a) * 20, 1 + G.rng() * 9, Math.cos(a) * 20, .9, .8); } m([1.4, 1.6, 2.1], 10, 18, 12, 2.4, 2.4); m([.07, .09, .15], 0, 20, 0, 40, 40); m([.03, .028, .028], 0, -8, 0, 60, 60); scene.environment = pm.fromScene(s, .03).texture; pm.dispose(); }
  G.phys.step(1 / 60); const spawn = V(0, .1, -12), door = V(60, 0, 40), nav = createNav(G, kit, { spawn, door });
  // дверь котельной
  let doorCol = G.phys.addBox({ pos: { x: 60, y: 3, z: 42.4 }, size: { x: 5.7, y: 6, z: .7 }, surface: 'metal', kind: 'door' }), doorOpen = false, doorY = 0;
  const boss = { center: V(60, 0, ARENA.cz), radius: 13, door, spawn: V(60, 0, 63), get isOpen() { return doorOpen; }, open() { if (doorOpen) return; doorOpen = true; G.phys.remove(doorCol); doorCol = null; nav.setDoor(true); G.audio?.play?.('crash_metal', { pos: door, vol: .5 }); }, close() { if (!doorOpen) return; doorOpen = false; doorCol = G.phys.addBox({ pos: { x: 60, y: 3, z: 42.4 }, size: { x: 5.7, y: 6, z: .7 }, surface: 'metal', kind: 'door' }); nav.setDoor(false); } };
  // мелочь по земле, чтобы двор жил
  const r = G.rng; for (let i = 0; i < 34; i++) { const p = nav.cellPos(r.pick(nav.free)); kit.props.push({ type: r.pick(['can', 'bottle', 'can', 'box', 'bag', 'ball']), pos: p, rotY: r() * 6.28 }); }
  const mine = new Set(scene.children.filter(o => !before.has(o))), hide = new Set([ground.mesh, dl, bush, wires, ...wx.hideInMirror, ...(built.grid || []), ...(built.inst.dish ? [built.inst.dish] : [])]);
  const zi = built.inst.zone, col = new THREE.Color(), zc = zones.map(() => [...OWN.neutral]), zt = zones.map(() => OWN.neutral), blink = built.inst.blink, bs = ob.cars.map(() => false), v = V(), dn = V(0, -1, 0);
  const paint = (i) => { const k = 1 + .12 * Math.sin(G.time.t * 3 + i * 2); zi.setColorAt(i, col.setRGB(zc[i][0] * k, zc[i][1] * k, zc[i][2] * k)); };
  const yard = {
    size: HALF * 2, spawn, zones, boss, propSpawns: kit.props, cars: ob.cars, hides: ob.hides, perches: ob.perches, food: ob.food, water: ob.water, secrets: ob.secrets, preySpots: ob.prey, nav, trees: ob.trees,
    npc: { granny: V(-24.4, 0, 74.5), janitor: [V(12, 0, -62), V(-10, 0, -58), V(-24, 0, -28), V(-22, 0, 4), V(16, 0, 2), V(34, 0, -30)], dog: V(60, 0, 2), shopkeeper: V(57, 0, -51.4) },
    carBlink(i, on) { if (!blink || i < 0 || i >= bs.length) return; bs[i] = on; blink.setColorAt(i, on ? col.setRGB(7, 2.6, .3) : col.setRGB(.10, .045, .02)); blink.instanceColor.needsUpdate = true; },
    setZoneOwner(id, who) { const i = zids.indexOf(id); if (i >= 0) { zt[i] = OWN[who] || OWN.neutral; zones[i].owner = who; } },
    inside(p) { if (inArena(p)) return true; for (const c of kit.covers) if (p.y < c.y1 && p.y > c.y0 - .5 && kit.hit(c, p.x, p.z, 0)) return true; return false; },
    surfaceAt(p) { if (inArena(p) && p.y < .5) return 'concrete'; if (p.y > .3) { const h = G.phys.raycast(v.set(p.x, p.y + .25, p.z), dn, 1.2, G.phys.GROUP.STATIC); if (h && h.info.kind !== 'ground') return h.info.surface || 'concrete'; } return ground.surface(p.x, p.z); },
    prerender(rr, cam) { ground.prerender(rr, cam, hide, mine, inArena(cam.position)); },
    update(dt) {
      wx.update(dt); for (let i = 0; i < zones.length; i++) { for (let k = 0; k < 3; k++) zc[i][k] += (zt[i][k] - zc[i][k]) * Math.min(1, dt * 3); paint(i); } zi.instanceColor.needsUpdate = true;
      const ty = doorOpen ? 5.7 : 0; if (doorY !== ty) { doorY = doorY < ty ? Math.min(ty, doorY + dt * 3) : Math.max(ty, doorY - dt * 9); ob.door.position.y = doorY; }
    },
  };
  zids.forEach((id) => yard.setZoneOwner(id, 'neutral')); yard.info = { buildMs: performance.now() - T, navMs: nav.buildMs, cols: kit.cols.length, lamps: ob.lamps.length }; yard._kit = kit; yard._wx = wx; wx.update(0); return yard;
}
