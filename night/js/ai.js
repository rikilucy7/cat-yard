// Живые существа двора: коты с памятью, банда, набеги, пёс, люди, добыча, босс. Контракт: ARCH.md п.3
import * as THREE from 'three';
import { makeRng, clamp, damp } from './core.js';
import { fallbackCat } from './ai_rig.js';
import { flat } from './ai_body.js';
import { Cat, retitle } from './ai_cat.js';
import { LT, makeName, line, AT } from './ai_lines.js';
import { createPrey } from './prey.js';
import { createDog } from './dog.js';
import { createPeople } from './people.js';
import { createBoss } from './boss.js';

const SHRAM = { name: 'Шрам', trait: 'boss', color: 0x26282d, color2: 0x5a5550, pattern: 'tabby', eye: 0xff4a2a, size: 1.28, fluff: .5, scar: true };
const NEUTRAL = [{ id: 'murzik', name: 'Мурзик', color: 0x8a8f98, color2: 0xf2efe8, pattern: 'tabby', eye: 0x9cff5a, size: 1, st: { like: .7, brave: .55, loyal: .8 } }, { id: 'busya', name: 'Буся', color: 0xf0e6d6, color2: 0x4a3426, pattern: 'siamese', eye: 0x5ac8ff, size: .88, fluff: .7, st: { like: .4, brave: .4, loyal: .7 } }, { id: 'ryzhik', name: 'Рыжик-Бандит', color: 0xd9701e, color2: 0xffe0b0, pattern: 'tabby', eye: 0xffd23a, size: 1.1, st: { like: .25, brave: .85, loyal: .45, grudge: .2 }, trait: 'trickster' }];

export async function createAI(G) {
  let mkRig = null; try { mkRig = (await import('./cat.js')).createCatRig; } catch (e) { console.warn('ai: cat.js нет, запасная модель'); }
  const A = { G, r: makeRng((+G.params?.get('seed') || 0) + Date.now() % 1e6 + 7), cats: [], gang: [], pathBudget: 3, wins: 0, night: 1, light: .7, ringA: 0, sayT: 0, orderK: 'follow', dirty: false, tokens: new Map(), clockN: 0 };
  const E = G.events, V = (x, y, z) => new THREE.Vector3(x, y, z), v = V(), store = (G.saveData.cats ||= {}), used = new Set(), slots = new Map(); let raid = null, orderT = 0, saveT = 20, menuT = 0, cost = 0; const cleared = {};
  A.mkCat = (o) => { if (o.pattern !== 'solid' && !o.whiteColor) { const k = o.pattern === 'tabby' || o.pattern === 'calico' ? .32 : .45; o = { ...o, whiteColor: o.color2, color2: '#' + new THREE.Color(o.color).multiplyScalar(k).getHexString() }; if (o.pattern === 'siamese') o.color2 = '#3a2a20'; } if (mkRig) try { return mkRig(G, o); } catch (e) { console.error('ai: createCatRig', e); mkRig = null; } return fallbackCat(G, o); };
  A.tick = () => (store._t = (store._t || 0) + 1); A.zone = (id) => G.yard.zones.find(z => z.id === id); A.owner = (id) => G.story?.owner?.(id) ?? 'scar';
  A.zoneAt = (p) => { let b = null, d = 1e9; for (const z of G.yard.zones) { const k = flat(z.center, p) - z.radius; if (k < d) { d = k; b = z.id; } } return d < 14 ? b : null; };
  A.add = (a) => { if (!G.actors.includes(a)) G.actors.push(a); }; A.rm = (a) => { const i = G.actors.indexOf(a); if (i >= 0) G.actors.splice(i, 1); };
  A.perch = (id) => { const z = A.zone(id), l = (G.yard.perches || []).filter(p => flat(p, z.center) < z.radius && p.y > 1.5); return l.length ? A.r.pick(l) : null; };

  // ---- очередь на удар и круг ----
  const tok = (t) => A.tokens.get(t) || (A.tokens.set(t, []), A.tokens.get(t));
  A.token = (c, t) => { const l = tok(t); for (let i = l.length - 1; i >= 0; i--) if (!l[i].alive || l[i].target !== t || l[i].state !== 'fight') l.splice(i, 1); if (l.includes(c)) return true; if (l.length >= (t.kind === 'player' && A.wins < 2 ? 1 : 2)) return false; if (t.kind === 'player' && l.length && G.time.t - (A.lastTok || 0) < .35) return false; A.lastTok = G.time.t; l.push(c); return true; };
  A.release = (c) => { for (const l of A.tokens.values()) { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); } };
  A.count = (t) => { let n = 0; for (const c of A.cats) if (c.target === t && c.state === 'fight' && c.alive) n++; return n; };
  const RES = [0, 1]; A.slot = (c, t) => { let i = 0, n = 0; for (const q of A.cats) if (q.target === t && q.state === 'fight' && q.alive && !q.gone) { if (q === c) i = n; n++; } RES[0] = i; RES[1] = n; return RES; };

  // ---- телеграф: вспышка глаз ----
  const tc = document.createElement('canvas'); tc.width = tc.height = 64; { const x = tc.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.12, 'rgba(255,255,255,.6)'); g.addColorStop(.3, 'rgba(255,255,255,.1)'); g.addColorStop(.6, 'rgba(255,255,255,.012)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); x.globalCompositeOperation = 'lighter'; for (const [w, h] of [[64, 2.4], [2.4, 44]]) { const q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(32 - w / 2, 32 - h / 2, w, h); } } const glow = A.glow = new THREE.CanvasTexture(tc);
  const flares = Array.from({ length: 6 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(6, 1.2, .5), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); s.visible = false; s.t = 0; G.scene.add(s); return s; });
  A.tele = (a, k, size = 1, col = null) => { const s = flares.find(f => f.who === a) || flares.find(f => f.t <= 0); if (!s) return; s.who = a; s.t = .1; a.rig.headPos(s.position); if (!isFinite(s.position.x)) s.position.copy(a.pos).setY(a.pos.y + .6); v.subVectors(G.camera.position, s.position).normalize(); s.position.addScaledVector(v, .22 * size); if (col) s.material.color.setRGB(...col); else s.material.color.setRGB(2.5 + k * 3, .7 + (1 - k) * 1.6, .25); s.scale.setScalar(size * (.35 + k * .95)); s.visible = true; };

  // ---- память и создание ----
  const rec = (id, d) => { const o = store[id] ||= {}; const s = { brave: .5, loyal: .6, grudge: 0, respect: 0, fear: .1, like: 0, ...(d.st || {}) }; for (const k in s) if (typeof o[k] !== 'number') o[k] = s[k]; o.id = id; o.name = d.name; o.trait = d.trait || 'normal'; o.lt = d.lt ? 1 : 0; o.ev ||= []; o.won ||= 0; o.lost ||= 0; o.title ||= ''; o.faction ||= d.faction || 'neutral'; if (o.z === undefined) o.z = d.z || null; used.add(o.name); return o; };
  const LOOKS = [[0x3a3c42, 0x8d9098, 'tabby'], [0x7a5a3c, 0xd8bd94, 'tabby'], [0x15161a, 0x2a2c33, 'solid'], [0xc46a2a, 0xf0d0a0, 'tabby'], [0xd8d2c6, 0x55504a, 'spots'], [0x4a4e57, 0xe8e6e0, 'tuxedo'], [0x5c4634, 0x241a14, 'tabby'], [0x9a9488, 0x3a332c, 'calico']], EYE = [0xffc23a, 0xb8ff4a, 0xff8a2a, 0xe8ff6a, 0x7affc0];
  const lookOf = (h) => { const r = makeRng(h), l = r.pick(LOOKS); return { color: l[0], color2: l[1], pattern: l[2], eye: r.pick(EYE), size: r.range(.92, 1.1), fluff: r() < .35 ? 1.6 : 1, scar: r() < .3 }; };
  const HERO = (o) => ({ color: o.color, color2: o.color2, pattern: o.pattern, eye: o.eye, size: o.size, fluff: o.fluff ? 1.6 : 1, scar: !!o.scar });
  function make(id, d, look, pos, o = {}) { const rc = o.temp ? { ...rec('tmp', d) } : rec(id, d); if (o.temp) { delete store.tmp; Object.assign(rc, { id: 'raider', ev: [], faction: 'scar', name: d.name, trait: d.trait || 'normal', z: null, lost: 0, title: '' }); } Object.defineProperty(rc, 'look', { value: look, enumerable: false, configurable: true, writable: true }); const c = new Cat(A, rc, pos, o); if (rc.title) c.name = rc.name + ', ' + rc.title; A.cats.push(c); A.add(c); return c; }
  Object.defineProperty(Cat.prototype, 'alert', { get() { return this.state === 'fight' ? 1 : this.aw; }, configurable: true });
  const at = (z, i) => { const g = z.guards || [], p = g.length ? g[i % g.length] : G.yard.nav.random(z.center, z.radius * .6); const q = i < g.length ? p : G.yard.nav.random(z.center, z.radius * .6) || p; return V(q.x, q.y + .02, q.z); };
  function spawnAll() {
    if (A.cats.length) return; A.night = store._n = (store._n || 0) + 1;
    G.yard.zones.forEach((z, k) => { const L = LT[z.id] || { ...Object.values(LT)[k % 6] }, n = ['garages', 'playground', 'kiosk'].includes(z.id) ? 1 : 2; make('lt_' + z.id, { name: L.name, trait: L.trait, lt: true, faction: 'scar', z: z.id, st: { brave: { coward: .12, psycho: 1, brute: .9 }[L.trait] ?? .6, loyal: { coward: .35, thief: .4, brute: .85 }[L.trait] ?? .65 } }, HERO(L), at(z, 0));
      for (let i = 0; i < n + (k === 0 ? 0 : 0); i++) { const id = z.id + i, s = store[id], r = makeRng(id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)); make(id, { name: s?.name || makeName(r, used), faction: 'scar', z: z.id, st: { brave: r.range(.25, .8), loyal: r.range(.4, .75) } }, lookOf(r() * 1e9), at(z, i + 1)); } });
    const zr = A.zone('roofs') || G.yard.zones[4]; make('shram', { name: 'Шрам', trait: 'boss', lt: true, faction: 'scar', z: zr.id, st: { brave: 1, loyal: 1 } }, HERO(SHRAM), at(zr, 3));
    const sp = G.yard.spawn, put = (dx, dz, r = 5) => { const q = G.yard.nav.random(v.set(sp.x + dx, 0, sp.z + dz), r) || v; return V(q.x, q.y + .02, q.z); }; const N = [[7, 6], [-16, 14], [20, -16]];
    NEUTRAL.forEach((n, i) => make(n.id, { ...n, faction: 'neutral' }, HERO(n), put(...N[i])));
    for (let i = 0; i < 2; i++) { const id = 'stray' + i, r = makeRng(900 + i * 77); make(id, { name: store[id]?.name || makeName(r, used), faction: 'neutral', st: { like: .15, brave: r.range(.3, .8), loyal: .5 } }, lookOf(r() * 1e9), put(i ? -26 : 28, i ? -22 : 26, 8)); }
    for (const id in store) if (id[0] !== '_' && !A.cats.some(c => c.rec.id === id)) delete store[id];
    regang(); prey.spawn(); dog.spawn(); people.spawn(); warm(); G.saveData.cats = store;
  }
  const warm = () => { boss.prepare(); };
  // банда
  function regang() { A.gang.length = 0; for (const c of A.cats) if (c.faction === 'player') A.gang.push(c); const slotN = 4 + (G.mods?.gang || 0); A.gang.sort((a, b) => (b.escort ? 1 : 0) - (a.escort ? 1 : 0)); A.gang.forEach((c, i) => { c.escort = i < slotN; c.gi = i; if (c.escort) { c.home = null; if (c.state === 'patrol') c.enter('follow'); } else { if (!c.home || A.owner(c.home) !== 'player') { const mine = G.yard.zones.filter(z => A.owner(z.id) === 'player').sort((a, b) => A.cats.filter(q => q.home === a.id && q.faction === 'player').length - A.cats.filter(q => q.home === b.id && q.faction === 'player').length); c.home = mine[0]?.id || null; if (c.home) c.post.copy(A.zone(c.home).center); } if (c.state === 'follow') c.enter('patrol'); } }); }
  A.regang = regang;
  // ушёл с глаз: пропал, зализывает раны, вернётся
  A.vanish = (c) => { c.gone = c.temp ? 1e9 : 75 + A.r() * 70; c.rig.group.visible = false; A.rm(c); c.w.stop(); c.state = 'gone'; if (c.temp) { c.dead = true; } };
  A.tryReturn = (c, dt) => {
    if (c.dead) return; if ((c.gone -= dt) > 0) return; c.gone = 6; const P = G.player.pos, mine = (c.home && A.owner(c.home) === 'scar') ? c.home : null; let z = mine; if (c.faction === 'scar' && !z) { const l = G.yard.zones.filter(q => A.owner(q.id) === 'scar' && A.cats.filter(k => k.home === q.id && !k.gone).length < 4); if (l.length) z = A.r.pick(l).id; }
    if (c.faction === 'scar' && z && c.rec.like + c.rec.fear * .3 < 1.1) { const Z = A.zone(z); if (flat(Z.center, P) < 42) return; const q = at(Z, A.r.int(0, 5)); revive(c, q, z); c.rec.lost > 0 && retitle(c.rec, A.r, c.lieutenant); c.name = c.rec.name + (c.rec.title ? ', ' + c.rec.title : ''); }
    else { const q = G.yard.nav.random(v.set(P.x * -.4, 0, P.z * -.4), 22); if (!q || flat(q, P) < 35) return; c.setFaction('neutral'); c.home = c.rec.z = null; c.rec.loyal *= .5; revive(c, V(q.x, q.y, q.z), null); }
  };
  function revive(c, pos, home) { c.gone = 0; c.alive = true; c.hp = c.maxHp; c.met = false; c.fled = false; c.angry = null; c.target = null; c.aw = 0; c.raid = null; c.willJoin = false; c.stunT = 0; c.w.setPos(pos); c.post.copy(pos); c.home = c.rec.z = home; A.add(c); c.rig.group.visible = true; c.enter('patrol'); if (home) delete cleared[home]; A.dirty = true; }

  // ---- война ----
  const enemies = (z) => { const id = typeof z === 'string' ? z : z?.id, Z = A.zone(id); let n = 0; for (const c of A.cats) if (c.faction === 'scar' && c.alive && !c.gone && (c.home === id && flat(c.pos, Z.center) < Z.radius + 26 || flat(c.pos, Z.center) < Z.radius)) n++; return n; };
  A.checkZone = (id) => { if (!id || cleared[id] || A.owner(id) === 'player') return; if (enemies(id) === 0 && !A.cats.some(c => c.home === id && c.faction === 'scar' && c.alive && !c.gone)) { cleared[id] = 1; E.emit('zone:cleared', { id }); } };
  function startRaid(id) {
    if (raid) return raid; const Z = A.zone(id); if (!Z) return null; const N = A.r.int(4, 7), pool = A.cats.filter(c => c.faction === 'scar' && c.home && A.owner(c.home) === 'scar' && !c.temp && c.state !== 'fight' && c.state !== 'yield' && c.state !== 'leave' && flat(c.pos, G.player.pos) > 25).sort((a, b) => b.rec.grudge - a.rec.grudge), sent = {}, team = [];
    for (const c of pool) { if (team.length >= Math.min(3, N - 2)) break; if ((sent[c.home] || 0) >= 1 || c.trait === 'boss' && c.rec.lost < 1) continue; sent[c.home] = 1; if (c.gone) { if (c.gone > 60) continue; revive(c, c.pos.clone(), c.home); } team.push(c); }
    const dirs = G.yard.zones.filter(z => A.owner(z.id) === 'scar' && z.id !== id); const ctr = V(); for (let k = 0; k < 12; k++) { const a = A.r() * 6.28, lim = G.yard.size / 2 - 9; ctr.set(clamp(Z.center.x + Math.sin(a) * 40, -lim, lim), 0, clamp(Z.center.z + Math.cos(a) * 40, -lim, lim)); if (flat(ctr, G.player.pos) > 24 && flat(ctr, Z.center) > 28) break; } if (dirs.length && flat(dirs[0].center, Z.center) < 60 && flat(dirs[0].center, G.player.pos) > 26) ctr.copy(dirs[0].center).setY(0);
    const spot = () => { const q = G.yard.nav.random(ctr, 6) || ctr; return V(q.x, Math.min(q.y, 6) + .02, q.z); }; for (const c of team) if (c.dp > 30 || flat(c.pos, G.player.pos) > 30) c.w.setPos(spot());
    while (team.length < N) { const r = makeRng(A.r() * 1e9); team.push(make('raider', { name: makeName(A.r, used), trait: A.r() < .2 ? 'psycho' : 'normal', st: { brave: .7, loyal: .9 } }, lookOf(r() * 1e9), spot(), { temp: true })); }
    raid = api.raid = { id, cats: team, total: team.length, alive: team.length, t: 0, hold: 0 }; for (const c of team) { c.raid = raid; c.enter('raid'); c.aw = 0; } A.r.pick(team).say(line(A.r, 'raid'), 3, true); G.noise(ctr, .8, team[0], 'meow'); G.audio?.play('growl', { pos: ctr, vol: .8 }); E.emit('raid:start', { id }); return raid;
  }
  A.raidLoss = () => { if (raid && raid.cats.filter(c => c.alive && c.raid === raid).length <= Math.floor(raid.total * .25) && raid.total > 3) for (const c of raid.cats) if (c.alive && c.trait !== 'psycho') { if (A.r() < .6) c.say(line(A.r, 'retreat'), 2); } };
  function updateRaid(dt) {
    raid.t += dt; const Z = A.zone(raid.id); let al = 0, inz = 0, def = 0; for (const c of raid.cats) if (c.alive && !c.gone && c.faction === 'scar') { al++; if (flat(c.pos, Z.center) < Z.radius) inz++; } raid.alive = al; for (const c of A.gang) if (c.alive && flat(c.pos, Z.center) < Z.radius + 3) def++; const p = G.player; if (p.alive && flat(p.pos, Z.center) < Z.radius + 2) def++;
    if (inz && inz > def * 1.5) raid.hold += dt / (def ? 26 : 16); else raid.hold = Math.max(0, raid.hold - dt / 20); if (al === 0) return endRaid(false); if (raid.hold >= 1) return endRaid(true); if (raid.t > 150) endRaid(inz > def);
  }
  function endRaid(won) { const R = raid; raid = api.raid = null; if (!R) return; for (const c of R.cats) { c.raid = null; if (!c.alive || c.faction !== 'scar') continue; if (won) { c.home = c.rec.z = R.id; c.post.copy(A.zone(R.id).center); if (c.temp && A.cats.filter(q => q.home === R.id && q.temp).length > 3) c.enter('leave'); else if (c.state !== 'fight') c.enter('patrol'); } else if (c.temp) { c.alive = false; c.enter('leave'); } else c.enter('patrol'); } if (won) { delete cleared[R.id]; } E.emit('raid:end', { id: R.id, won }); regang(); }

  // ---- еда, подарки, знакомство ----
  const drops = []; let gift = null;
  const dropG = new THREE.SphereGeometry(.12, 8, 6).scale(.8, .6, 1.5), dropM = new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: .9 });
  A.eatDrop = (p) => { for (let i = drops.length - 1; i >= 0; i--) if (flat(drops[i].pos, p) < 1.2) { drops[i].mesh.removeFromParent(); drops.splice(i, 1); } };
  E.on('prop:drop', (e) => { if (!e || (e.type !== 'prey' && e.type !== 'food')) return; if (e.type === 'prey') prey.clearCarry(); const p = V(e.pos.x, e.pos.y, e.pos.z), m = new THREE.Mesh(dropG, dropM); m.position.copy(p).y += .08; G.scene.add(m); drops.push({ pos: p, mesh: m, t: 40 }); if (dog.offer(p)) return; let b = null, d = 9; for (const c of A.cats) if (c.alive && !c.gone && c.faction !== 'player' && c.state !== 'fight' && c.state !== 'flee' && c.state !== 'raid') { const k = flat(c.pos, p); if (k < d && Math.abs(c.pos.y - p.y) < 2.5) { d = k; b = c; } } if (!b) for (const c of A.cats) if (c.alive && !c.gone && c.faction === 'scar' && (c.stunT > 0 || c.state === 'fight' && c.rec.loyal < .5) && flat(c.pos, p) < 5) { b = c; break; } if (b) b.feed(p); });
  const talkTo = () => { let b = null, d = 2.6; const p = G.player.pos; for (const c of A.cats) if (c.faction === 'neutral' && c.alive && !c.gone && c.state !== 'fight') { const k = c.pos.distanceTo(p); if (k < d) { d = k; b = c; } } return b; }; let talk = null;
  G.interact.set('ai-talk', { pos: () => talk ? talk.pos : v.set(0, -99, 0), radius: 2.4, label: () => talk?.met2 ? 'Потереться лбом: ' + talk.rec.name : 'Познакомиться: ' + (talk?.rec.name || ''), enabled: () => !!talk && !prey.carry, use() { const c = talk; if (!c) return; c.met2 = true; c.w.face = G.player.pos; c.lookT = 3; if (c.rec.like >= .6 && !c.angry) return c.befriend(); if (G.time.t > (c.talkT || 0)) { c.talkT = G.time.t + 12; c.feel({ like: .06 }); c.sayT = 0; A.sayT = 0; c.say(A.r() < .5 ? 'Поймай мышь, поделись. Тогда поговорим.' : line(A.r, 'idle_n'), 3.4, true); c.snd('meow' + A.r.int(1, 4), .6); } } });
  G.interact.set('ai-give', { pos: () => gift ? gift.pos : v.set(0, -99, 0), radius: 3.4, label: () => 'Угостить: ' + (gift ? gift.rec?.name || gift.name : ''), enabled: () => !!gift && !!prey.carry, use() { const p = G.player, q = V().lerpVectors(p.pos, gift.pos, .5); if (gift.kind === 'dog') q.copy(p.pos).lerp(gift.pos, .35); prey.clearCarry(); E.emit('prop:drop', { type: 'prey', pos: q }); } });

  // ---- события ----
  E.on('noise', (e) => { for (const c of A.cats) c.hear(e); dog.hear(e); people.hear(e); prey.hear(e); if (e.source && e.source.heard !== undefined) e.source.heard = Math.max(e.source.heard, clamp(e.loud * 1.3, 0, 1)); });
  E.on('player:dodge', (e) => { if (!e?.perfect) return; for (const c of A.cats) if (c.alive && !c.gone && c.target === G.player && flat(c.pos, G.player.pos) < 4.5 && (c.mode === 'wind' || c.mode === 'strike' || c.mode === 'leap' || c.mode === 'recover')) c.stun(1.6); });
  E.on('player:meow', (e) => { const p = G.player.pos; if (e.kind === 3) { for (const c of A.cats) if (!c.gone && c.faction !== 'player' && c.pos.distanceTo(p) < 5.5) c.purred(); people.purr(); dog.purr?.(); } else if (e.kind === 2 || e.kind === 4) for (const c of A.cats) if (c.alive && !c.gone && c.faction === 'scar' && flat(c.pos, p) < 5 && c.state !== 'fight' && A.r() < .25 + c.rec.fear * .4 - c.rec.brave * .3) c.panic(G.player, 2.5); });
  E.on('player:death', (e) => { const c = e?.by; if (c?.rec) { c.rec.won++; c.feel({ respect: -.15, fear: -.2 }); c.note('won', 1.3); c.say(line(A.r, 'win'), 3.4, true); } save(); });
  E.on('zone:capture', (e) => { delete cleared[e.id]; if (e.by === 'player') { for (const c of A.cats) if (c.faction === 'scar' && c.home === e.id && (c.gone || !c.alive)) c.lostHome = true; if (raid?.id === e.id) endRaid(false); } regang(); });
  E.on('story:start', () => { const fresh = G.yard.zones.every(z => A.owner(z.id) !== 'player') && !(G.story?.run?.perks?.length); A.wins = fresh ? 0 : 5; if (fresh) for (const c of A.cats) if (c.faction === 'player') { c.setFaction('neutral'); c.rec.like = Math.max(.62, c.rec.like); c.escort = false; c.home = null; c.enter('patrol'); } regang(); });
  E.on('memory', (e) => { void e; A.dirty = true; });
  const save = () => { for (const c of A.cats) if (!c.temp) for (const k of ['brave', 'loyal', 'grudge', 'respect', 'fear', 'like']) c.rec[k] = Math.round(c.rec[k] * 100) / 100; A.dirty = false; try { G.save?.(); } catch { } };

  const prey = createPrey(A), dog = createDog(A), people = createPeople(A), boss = createBoss(A); A.prey = prey; A.dog = dog; A.people = people;
  const api = {
    cats: A.cats, gang: A.gang, get dog() { return dog.actor; }, dogCtl: dog, people: people.list, prey: prey.list, get boss() { return boss.actor; }, bossCtl: boss, raid: null, spawnAll, startRaid, A,
    startBoss() { boss.start(); }, aliveEnemiesIn: enemies, relation: (a) => a?.rec ? { faction: a.faction, like: a.rec.like, fear: a.rec.fear, grudge: a.rec.grudge, respect: a.rec.respect, trait: a.trait, title: a.rec.title, lost: a.rec.lost, won: a.rec.won } : a?.kind === 'dog' ? { faction: a.faction, like: dog.fed / 3 } : null,
    order(k) { if (k === 'hold') for (const c of A.gang) c.holdP = null; A.orderK = k; orderT = k === 'attack' ? 18 : 0; const c = A.gang.find(q => q.escort && q.alive); c?.say(line(A.r, k), 2, true); },
    get orderNow() { return A.orderK; }, get carry() { return prey.carry; }, get ms() { return cost; }, hud: null,
    // возрождение игрока: все по местам, память цела
    reset() {
      if (raid) { const R = raid; raid = api.raid = null; for (const c of R.cats) c.raid = null; E.emit('raid:end', { id: R.id, won: false }); } A.tokens.clear();
      for (let i = A.cats.length - 1; i >= 0; i--) { const c = A.cats[i]; if (c.temp) { A.rm(c); c.dispose(); A.cats.splice(i, 1); continue; } c.target = null; c.stunT = 0; c.raid = null; if (c.faction === 'scar') { if (c.gone) { if (c.home && A.owner(c.home) !== 'scar') continue; if (c.gone > 30) c.gone = 30; continue; } const Z = c.home && A.zone(c.home); revive(c, Z && A.owner(c.home) === 'scar' ? at(Z, A.r.int(0, 5)) : c.post.clone(), c.home); } else { c.alive = true; c.hp = c.maxHp; c.angry = null; c.aw = 0; c.enter(c.escort ? 'follow' : 'patrol'); if (c.escort) { const q = G.yard.nav.random(G.player.pos, 4); if (q) c.w.setPos(V(q.x, q.y, q.z)); } } }
      dog.reset(); people.reset(); boss.reset(); A.orderK = 'follow'; save();
    },
    update(dt) {
      if (!A.cats.length || dt <= 0) return; const t0 = performance.now(), P = G.player; A.pathBudget = 1; A.ringA += dt * .28; G.actors.length < 4 && A.cats.forEach(c => !c.gone && A.add(c));
      if (orderT > 0 && (orderT -= dt) <= 0) A.orderK = 'follow';
      const L = G.yard.lightAt?.(P.pos); A.light = damp(A.light, Math.max(L ?? .65, G.lightning), 6, dt); 
      if (G.state === 'play') { talk = talkTo(); if (prey.carry) { gift = null; let d = 3.4; for (const c of A.cats) if (c.alive && !c.gone && c.faction !== 'player' && c.state !== 'fight') { const k = c.pos.distanceTo(P.pos); if (k < d) { d = k; gift = c; } } if (!gift && dog.actor && dog.actor.pos.distanceTo(P.pos) < 9 && dog.actor.faction !== 'player') gift = dog.actor; } }
      for (let i = A.cats.length - 1; i >= 0; i--) { const c = A.cats[i]; if (c.dead) { c.dispose(); A.cats.splice(i, 1); continue; } c.update(dt); }
      if (raid) updateRaid(dt); for (let i = drops.length - 1; i >= 0; i--) if ((drops[i].t -= dt) < 0) { drops[i].mesh.removeFromParent(); drops.splice(i, 1); }
      const t1 = performance.now(); prey.update(dt); dog.update(dt); people.update(dt); boss.update(dt); for (const s of flares) if (s.t > 0 && (s.t -= dt) <= 0) { s.visible = false; s.who = null; }
      if ((saveT -= dt) < 0) { saveT = 20; if (A.dirty) save(); } if ((menuT -= dt) < 0) { menuT = 1.5; for (const id of G.yard.zones) A.checkZone(id.id); }
      const t2 = performance.now(); cost = damp(cost, t2 - t0, 2, .016); api.msCats = damp(api.msCats || 0, t1 - t0, 2, .016);
    },
  };
  return api;
}
