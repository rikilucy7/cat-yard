// Мозг кота: характер, память, чувства, бой, служба.
import * as THREE from 'three';
import { clamp, damp, angDiff } from './core.js';
import { Walker, flat, track, senseFields } from './ai_body.js';
import { line, recall, retitle } from './ai_lines.js';
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), dirv = new THREE.Vector3(), LOOK = new THREE.Vector3();
const COL = { scar: 0xff3b30, neutral: 0xffd75a, player: 0x4dff9a };
// характер → боевые числа
const TR = {
  normal: { hp: 62, dmg: 8, sp: 7.4, dodge: .24, block: .15, cd: 1.35, combo: 1, leap: .35 }, coward: { hp: 64, dmg: 7, sp: 8, dodge: .34, block: .05, cd: 2.4, combo: 1, leap: .1 }, psycho: { hp: 100, dmg: 7, sp: 8.6, dodge: .1, block: 0, cd: .8, combo: 3, leap: .5 },
  trickster: { hp: 92, dmg: 8, sp: 8, dodge: .42, block: .15, cd: 1.2, combo: 2, leap: .3 }, brute: { hp: 160, dmg: 13, sp: 5.6, dodge: 0, block: .3, cd: 1.5, combo: 1, leap: .25 }, sniper: { hp: 84, dmg: 11, sp: 8.4, dodge: .3, block: 0, cd: 1.6, combo: 1, leap: 1 },
  thief: { hp: 80, dmg: 6, sp: 9.2, dodge: .4, block: 0, cd: 1.2, combo: 1, leap: .3 }, boss: { hp: 220, dmg: 12, sp: 8, dodge: .2, block: .3, cd: 1, combo: 3, leap: .45 },
};
let NID = 1;

export class Cat {
  constructor(A, rec, pos, o = {}) {
    const G = A.G, T = this.T = TR[rec.trait] || TR.normal; this.A = A; this.G = G; this.rec = rec; this.temp = !!o.temp; this.id = 'cat:' + rec.id + (o.temp ? NID++ : ''); this.name = rec.name; this.kind = 'cat'; this.lieutenant = !!rec.lt; this.trait = rec.trait;
    this.faction = rec.faction; this.look = rec.look; this.w = new Walker(A, pos, { radius: .28 * Math.min(1.25, rec.look.size), turn: 11 }); this.pos = this.w.pos; this.vel = this.w.vel; this.radius = .36 * rec.look.size; this.maxHp = this.hp = T.hp; this.alive = true;
    this.rig = A.mkCat(rec.look); G.scene.add(this.rig.group); Object.assign(this, senseFields(COL[this.faction] || COL.neutral));
    this.home = rec.z || null; this.post = pos.clone(); this.state = 'patrol'; this.mode = ''; this.aw = 0; this.windup = 0; this.think = Math.random() * .3; this.last = pos.clone(); this.lastT = -99; this.wait = Math.random() * 4; this.cd = 1 + Math.random() * 2; this.mt = 0; this.stunT = 0; this.fearT = 0; this.sayT = 0; this.gone = 0; this.anim = ''; this.animT = 0; this.atk = 0; this.fooled = null; this.fedT = 0; this.target = null; this.raid = null; this.side = Math.random() < .5 ? 1 : -1; this.orbit = Math.random() * 6; this.escort = false; this.hidden = false; this.met = false; this.napper = !rec.lt && A.r() < .25; this.idleK = 'idle'; this.rigT = 0;
    this.m = { pos: this.pos, vel: this.vel, yaw: 0, yawRate: 0, grounded: true, normal: new THREE.Vector3(0, 1, 0), state: 'idle', attack: 0, attackType: 'swipe', crouch: 0, look: null, hurt: 0, sleep: 0, fear: 0, wet: 0, ground: null }; this.gfn = (x, y, z) => { v1.set(x, y + .5, z); const h = G.phys.raycast(v1, DOWN, 1.4, 1); return h ? h.point.y : null; };
  }
  get yaw() { return this.w.yaw; } set yaw(v) { this.w.yaw = v; }
  get grounded() { return this.w.grounded; }
  say(t, sec = 2.4, force = false) { const now = this.G.time.t; if (!force && (now < this.sayT || now < this.A.sayT) || this.dp > 26) return; this.sayT = now + 5; this.A.sayT = now + 1.4; this.G.say(this, t, sec); this.heard = Math.max(this.heard, .5); }
  line(k) { return line(this.A.r, k, this.trait); }
  snd(n, vol = .7, pitch = 1) { if (this.dp < 32) this.G.audio?.play(n, { pos: this.pos, vol, pitch: pitch * (1.25 - this.look.size * .22) }); }
  note(k, w = 1) { const e = this.rec.ev, z = this.A.zoneAt(this.pos) || this.home || ''; const o = e.find(x => x.k === k && x.z === z); if (o) { o.t = this.A.tick(); o.n = this.A.night; o.said = 0; o.w = Math.min(3, (o.w || 1) + .3); } else { e.push({ k, z, n: this.A.night, t: this.A.tick(), w }); if (e.length > 6) e.shift(); } this.A.dirty = true; }
  feel(o) { for (const k in o) this.rec[k] = clamp(this.rec[k] + o[k], 0, 1); this.A.dirty = true; }
  setFaction(f) { this.faction = this.rec.faction = f; this.scentColor.set(COL[f] || COL.neutral); this.A.dirty = true; }
  hostile(a) { if (!a || a === this || !a.alive || a.gone) return false; const f = this.faction; if (f === 'scar') return a.faction === 'player' && a.kind !== 'dog'; if (f === 'player') return a.faction === 'scar' && a.kind === 'cat' || a === this.A.bossU?.(); return a === this.angry; }
  free() { return this.mode === 'circle' || this.mode === 'approach' || this.mode === 'back' || !this.mode; }

  // ---- чувства ----
  sight(p) {
    const d = flat(this.pos, p.pos); let R = 24; const isP = p.kind === 'player';
    if (isP) { R *= .45 + .65 * this.A.light; if (p.crouching) R *= .55; if (p.hidden) R = Math.min(R, 1.6); R *= this.G.mods?.stealth ?? 1; if (p.state === 'run' || p.state === 'sprint') R *= 1.15; R *= 1 - this.G.rain * .2; }
    if (this.state === 'fight' || this.state === 'search') R *= 1.25; if (d > R) return 0;
    const a = Math.abs(angDiff(this.yaw, Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z))), cone = a < 1 ? 1 : a < 1.7 ? .35 : d < 2.2 ? .5 : 0; if (!cone) return 0;
    v1.copy(this.pos).setY(this.pos.y + .5); v2.copy(p.pos).setY(p.pos.y + .4); if (!this.G.phys.los(v1, v2, 1)) return 0; return cone * clamp(1.5 * (1 - d / R) + .25, 0, 1);
  }
  spot(p, quiet) {
    if (this.state === 'fight') { this.target = p; return; } this.aw = 1; this.target = p; this.last.copy(p.pos); this.lastT = this.G.time.t; this.enter('fight'); this.mode = 'circle'; this.cd = .35 + Math.random() * .9 + (this.A.wins < 2 ? .4 : 0);
    if (p.kind === 'player') { const e = !this.met && recall(this.rec, this.A.r, this.A.night); if (e) { this.met = true; const w = this.rec.ev.find(x => !x.said); for (const x of this.rec.ev) x.said = 1; this.say(e, 3.6, true); this.G.events.emit('memory', { actor: this, text: e }); void w; } else if (!quiet) this.say(this.line('spot')); this.met = true; this.anim = 'hiss'; this.animT = .5; this.snd('hiss', .7); }
    else if (!quiet && this.A.r() < .4) this.say(this.line(this.faction === 'player' ? 'ally_fight' : 'hiss'));
    this.G.noise(this.pos, .3, this, 'hiss'); for (const c of this.A.cats) if (c !== this && c.faction === this.faction && c.alive && !c.gone && c.state !== 'fight' && flat(c.pos, this.pos) < 13 && c.faction !== 'neutral') { c.aw = Math.max(c.aw, .75); c.last.copy(p.pos); c.lastT = this.G.time.t; if (c.state === 'sleep' || c.state === 'patrol') c.enter('alert'); }
  }
  hear(e) { // {pos, loud, source, kind}
    if (!this.alive || this.gone || this.state === 'fight' || this.state === 'flee' || this.state === 'yield') return; const s = e.source; if (s && (s === this || s.faction === this.faction && s.kind !== 'human')) return; if (this.faction !== 'scar' && e.kind !== 'crash' && e.kind !== 'bark') return;
    const R = e.loud * 45 * (this.state === 'sleep' ? .5 : 1) * (s?.kind === 'player' ? this.G.mods?.stealth ?? 1 : 1) * (1 - this.G.rain * .3), d = this.pos.distanceTo(e.pos); if (d > R) return; const k = 1 - d / R;
    if (this.faction === 'scar') { this.aw = Math.min(.95, this.aw + k * (e.kind === 'step' ? .25 : .55)); this.last.copy(e.pos); this.lastT = this.G.time.t; if (this.state === 'sleep' ? k > .25 : this.aw > .3) { if (this.state === 'patrol' || this.state === 'sleep') { this.enter('alert'); if (this.A.r() < .5) this.say(this.line('hear')); } } } else LOOK.copy(e.pos), this.lookT = 1.5, this.lookP = e.pos;
  }
  sense(dt) {
    const G = this.G, P = G.player, A = this.A, now = G.time.t;
    if (this.faction === 'scar') {
      let best = null, bs = 0, vis = 0;
      if (P.alive && G.state === 'play') { const s = this.sight(P); vis = s; if (s) { best = P; bs = s + .15; } }
      for (const a of G.actors) if (a.kind === 'echo' && a.alive !== false && a !== this.fooled) { const s = flat(a.pos, this.pos) < 24 ? this.sight(a) : 0; if (s) { const near = s + (flat(a.pos, this.pos) < flat(P.pos, this.pos) ? .5 : 0); if (near > bs) { bs = near; best = a; vis = s; } } }
      for (const a of A.gang) if (a.alive && !a.gone) { const d = flat(a.pos, this.pos); if (d < 13 && Math.abs(a.pos.y - this.pos.y) < 3) { const s = .9 - d / 16 + (this.angry === a ? .3 : 0) + (best && A.count(best) > 3 ? .5 : 0); if (s > bs) { bs = s; best = a; vis = .9; } } }
      if (best) { this.aw = Math.min(1, this.aw + dt * vis * (this.state === 'sleep' ? 0 : this.state === 'patrol' ? 1.7 : 3.2) * (flat(best.pos, this.pos) < 3 ? 2.5 : 1)); if (this.aw > .35) { this.last.copy(best.pos); this.lastT = now; } if (this.aw >= 1) { if (this.state !== 'fight') this.spot(best); else if (this.free()) this.target = best; this.seenT = now; } }
      else { const dirt = P.dirt ?? 0, d = flat(P.pos, this.pos); if (P.alive && d < 2 + 6 * dirt && this.state !== 'fight' && this.state !== 'sleep') { this.aw = Math.min(.8, this.aw + dt * .35); this.last.copy(P.pos); if (this.aw > .6 && this.state === 'patrol') { this.enter('alert'); this.say(this.line(dirt > .4 ? 'smell' : 'hear')); } } else if (this.state !== 'fight') this.aw = Math.max(0, this.aw - dt * .06); }
      if (this.aw > .4 && (this.state === 'patrol' || this.state === 'raid') && best) { this.enter('alert'); if (A.r() < .4) this.say(this.line('hear')); }
    } else if (this.faction === 'player') {
      const far = A.orderK === 'attack' ? 26 : A.orderK === 'hold' ? 9 : 13; let best = null, bs = 1e9; for (const c of A.cats) if (c.faction === 'scar' && c.alive && !c.gone) { const d = flat(c.pos, this.pos), hot = c.state === 'fight' || c.state === 'raid' || c.raid; if (d < (hot ? far + 5 : A.orderK === 'attack' || !this.escort ? far : 5) && (this.escort || !this.home || flat(c.pos, this.post) < 30)) { const s = d + A.count(c) * 3 - (c.target === P ? 4 : 0); if (s < bs) { bs = s; best = c; } } }
      const bu = this.escort && !best && A.bossU?.(); if (bu && flat(bu.pos, this.pos) < 24) best = bu; if (best && this.state !== 'fight' && this.state !== 'flee' && !(this.escort && flat(this.pos, P.pos) > 24 && A.orderK !== 'attack')) this.spot(best); else if (best && this.free()) this.target = best; if (best) this.seenT = now;
    } else if (this.angry && this.state !== 'fight' && this.state !== 'flee' && this.angry.alive && flat(this.angry.pos, this.pos) < 9) this.spot(this.angry);
  }
  enter(s) { if (this.state === 'fight' && s !== 'fight') this.A.release(this); this.state = s; this.mode = ''; this.mt = 0; this.windup = 0; this.w.face = null; this.wait = 0; this.st = 0; this.goal = null; this.stat = 0; }

  // ---- урон ----
  hit(i) {
    if (!this.alive || this.gone) return false; const A = this.A, f = i.from, r = A.r, now = this.G.time.t; const byP = f?.kind === 'player', heavy = i.type === 'prop' && i.heavy;
    if (this.arcing || this.w.arc) return false; if (this.mode === 'dodge') return 'dodged';
    const ready = (this.state === 'fight' && (this.mode === 'circle' || this.mode === 'approach' || this.mode === 'block')) && this.stunT <= 0 && i.type !== 'prop';
    if (ready) { const facing = Math.abs(angDiff(this.yaw, Math.atan2(-i.dir.x, -i.dir.z))) < 1.3, ez = A.wins < 2 ? .4 : 1;
      if (this.mode === 'block' && facing && i.type !== 'pounce' && i.type !== 'heavy') { this.snd('hit', .4, 1.4); this.w.push.addScaledVector(i.dir, 3); if (r() < .3) this.say(this.line('block')); this.mt = Math.min(this.mt, .2); return 'blocked'; }
      if (r() < this.T.dodge * ez) { this.mode = 'dodge'; this.mt = .34; const s = r() < .5 ? 1 : -1; this.w.hop(i.dir.x * .5 + i.dir.z * s, i.dir.z * .5 - i.dir.x * s, 8, 3.2); this.snd('dodge', .5); return 'dodged'; } }
    let dmg = f?.kind === 'echo' ? 0 : i.dmg; const sneak = byP && this.state !== 'fight' && this.aw < .9; if (sneak) dmg *= 2; if (this.stunT > 0) dmg *= 1.4; if (this.trait === 'brute' && i.type.startsWith('swipe')) dmg *= .85;
    this.hp -= dmg; this.w.push.addScaledVector(i.dir, (i.knock || 4) * (this.trait === 'brute' ? .8 : 1.6)); this.rig.flash?.(); this.snd(i.type === 'pounce' || heavy ? 'hit_heavy' : 'hit', .8); this.G.fx?.burst('fur', v1.copy(this.pos).setY(this.pos.y + .5), { n: 10, color: this.look.color, dir: i.dir }); this.hurtT = .3; this.heard = 1;
    if (heavy) { this.stunT = 2.2; this.mode = 'stun'; this.windup = 0; A.release(this); this.say(this.line('heavy'), 2, true); if (byP) this.note('pot', 1.4); } else if (this.windup > (i.type === 'pounce' || i.type === 'heavy' ? 0 : .16) && (this.trait !== 'brute' || i.type === 'pounce' || i.type === 'heavy') && (r() < .55 || i.type === 'pounce' || i.type === 'heavy')) { this.windup = 0; this.mode = 'back'; this.mt = .4; A.release(this); } else if (this.mode === 'approach' || this.mode === 'circle') this.mt = Math.max(0, this.mt - .1);
    if (f?.kind === 'echo') { this.ghosted(f); return 'hit'; }
    if (byP) { this.feel({ grudge: .025, fear: .03 }); if (this.faction === 'neutral') { this.feel({ like: -.2 }); this.angry = f; } } else if (f) this.angry = f;
    if (this.hp <= 0) { this.defeat(f, i); return 'killed'; }
    if (this.state !== 'fight' && this.state !== 'flee' && f && (f.kind === 'player' || f.kind === 'cat')) { if (this.hostile(f)) this.spot(f, true); } else if (f?.kind === 'dog' || f?.kind === 'human') this.panic(f, 4);
    else if (this.state === 'fight' && this.trait !== 'psycho' && this.trait !== 'boss' && !this.fled && this.hp < this.maxHp * (this.trait === 'coward' ? .62 : .3) && this.rec.fear + (this.trait === 'coward' ? .5 : 0) > this.rec.brave * .75) { this.fled = true; this.panic(f, 5); this.say(this.line('flee')); }
    return 'hit';
  }
  ghosted(e) { if (this.fooled === e) return; this.fooled = e; this.aw = .3; this.feel({ fear: .06 }); this.note('ghost', .8); this.say(this.line('ghost'), 3, true); this.panic(e, 1.8); }
  stun(t = 1.4) { if (!this.alive) return; this.stunT = t; this.windup = 0; this.mode = 'stun'; this.w.stop(); this.w.face = null; this.A.release(this); this.G.fx?.burst('spark', this.rig.headPos(v1), { n: 8 }); if (this.A.r() < .5) this.say(this.line('stun'), 1.6); }
  panic(from, t) { if (this.state === 'yield') return; this.enter('flee'); this.fearT = t; this.fleeFrom = from; this.goal = null; if (this.dp < 25) this.snd('hiss', .5, 1.3); }
  defeat(by, i) {
    const A = this.A, rec = this.rec, G = this.G, byP = by?.faction === 'player' && by.kind !== 'dog' || by?.kind === 'player'; this.hp = 0; this.alive = false; A.release(this); this.windup = 0; this.stunT = 0;
    if (this.faction === 'player') { this.enter('rest'); this.st = 0; this.say('Я… полежу чуток.', 2.5, true); return; }
    rec.lost++; if (this.faction === 'scar') A.wins++; if (byP) { this.feel({ respect: .22, fear: .22 * (1.2 - rec.brave), grudge: rec.like > .5 ? 0 : .14 }); this.note('beat', 1.2); } if (by?.kind === 'dog') this.note('dog', 1.3);
    const want = rec.respect * .55 + rec.like * .8 + rec.fear * .2 - rec.loyal * .75 - rec.grudge * .2; this.willJoin = !this.temp && byP && this.trait !== 'boss' && rec.lost >= 2 && want + A.r() * .25 > .28; this.enter('yield'); this.st = 0; this.say(this.line('yield'), 2.6, true); this.snd('meow3', .8, .8); G.events.emit('cat:defeated', { actor: this, by }); A.checkZone(this.home); if (this.raid) A.raidLoss(this);
  }
  befriend() { if (this.faction === 'player') return; const old = this.faction; A_leave(this); this.setFaction('player'); this.alive = true; this.hp = Math.max(this.hp, this.maxHp * .6); this.angry = null; this.aw = 0; this.feel({ like: .4, loyal: -1 }); this.feel({ loyal: .5, grudge: -.6, fear: -.4 }); this.rec.z = this.home = null; this.rec.title = old === 'scar' ? 'бывший шрамов' : this.rec.title; this.temp = false; this.raid = null; this.enter('follow'); this.A.regang(); this.G.fx?.burst('heart', this.rig.headPos(v1), { n: 8 }); this.snd('purr', .8); this.say(this.line(old === 'scar' ? 'join' : 'friend'), 3, true); this.G.events.emit('cat:befriended', { actor: this }); this.A.checkZone(old === 'scar' ? this.oldHome : null); }
  feed(pos) { this.enter('eat'); this.goal = pos.clone(); }
  purred() { const rec = this.rec, now = this.G.time.t; if (now < (this.purrT || 0)) return; this.purrT = now + 7; if (this.state === 'yield') { this.feel({ respect: .15, like: .25, grudge: -.3 }); this.note('spared'); this.say(this.line('purr'), 2.4, true); this.G.fx?.burst('heart', this.rig.headPos(v1), { n: 3 }); if (rec.like + rec.respect * .5 - rec.loyal * .5 > .45 && !this.temp) this.willJoin = true; return; }
    if (this.faction !== 'neutral' || this.state === 'fight') return; this.angry = null; this.feel({ like: .12, fear: -.1, grudge: -.1 }); this.lookT = 3; this.say(this.line('purr')); this.snd('purr', .6); this.G.fx?.burst('heart', this.rig.headPos(v1), { n: 3 }); if (rec.like > .75) this.befriend(); }

  // ---- бой ----
  fight(dt) {
    const A = this.A, G = this.G, t = this.target, w = this.w, T = this.T, now = G.time.t, r = A.r;
    if (!t || !this.hostile(t) || t.kind === 'player' && G.state !== 'play') { if (t && !t.alive && t.kind === 'player') { this.say(this.line('win')); } this.target = null; if (this.free()) this.calm(); return; }
    const d = flat(this.pos, t.pos), dy = t.pos.y - this.pos.y, sees = now - (this.seenT || 0) < 1.2; if (sees) this.last.copy(t.pos);
    this.mt -= dt; if (this.free()) {
      if (!sees && now - (this.seenT || 0) > 3 && t.kind !== 'cat') { this.enter('search'); return; }
      const hc = this.raid ? null : this.home ? A.zone(this.home)?.center : null; if (hc && this.faction === 'scar' && flat(this.pos, hc) > (A.zone(this.home).radius || 12) + 24) { if (t.kind === 'player') { this.note('fled'); this.feel({ fear: -.08, respect: -.06 }); this.say('Беги, беги! ' + (r() < .5 ? 'Двор маленький!' : 'Мы запомнили!'), 2.6); } this.aw = .1; this.enter('patrol'); return; }
      if (this.faction === 'player' && this.escort && flat(this.pos, G.player.pos) > 30 && A.orderK !== 'attack') { this.enter('follow'); return; }
    }
    this.cd -= dt; const reach = .95 + t.radius + this.radius * .5;
    switch (this.mode) {
      default: this.mode = 'circle';
      case 'circle': {
        if (d > 7 || Math.abs(dy) > 1.3) { w.face = null; w.go(sees || t.kind !== 'player' ? t.pos : this.last, T.sp * (d > 9 ? 1.1 : 1), 1.4); if (this.trait === 'sniper' && d < 11 && this.cd < 0 && Math.abs(dy) < 6 && sees && A.token(this, t)) { this.windT = .45; this.windup = .45; this.mode = 'wind'; this.kindA = 'pounce'; } if (w.blocked && this.cd < 0) { this.anim = 'hiss'; this.animT = 1; this.cd = 3; this.say(this.line('hiss')); this.snd('hiss', .6); } break; }
        w.face = t.pos; const [k, n] = A.slot(this, t), R = this.trait === 'sniper' ? 5.2 : n > 2 ? 3.5 : 2.9, a = A.ringA + k / Math.max(1, n) * 6.283 + (this.trait === 'trickster' ? Math.sin(now + this.orbit) * .8 : 0); v1.set(t.pos.x + Math.sin(a) * R, 0, t.pos.z + Math.cos(a) * R); const dd = flat(v1, this.pos); if (d < 1.7) w.steer(this.pos.x - t.pos.x, this.pos.z - t.pos.z, 5); else if (dd > .35) w.steer(v1.x - this.pos.x, v1.z - this.pos.z, clamp(dd * 2.4, 1.2, T.sp * .75)); else w.wish.set(0, 0, 0);
        if (T.block && this.mt <= 0 && d < 3 && t.kind !== 'cat' && t.state === 'swipe' && r() < T.block * dt * 20) { this.mode = 'block'; this.mt = .7; break; }
        if (this.cd <= 0 && A.token(this, t)) { this.kindA = d > 2.3 && r() < T.leap ? 'pounce' : 'swipe'; this.combo = 1 + (r() < .75 ? r.int(0, T.combo - 1) : 0); if (this.kindA === 'pounce') this.wind(A.wins < 2 ? .6 : .45); else { this.mode = 'approach'; this.mt = 1.5; } }
        else if (this.cd > .5 && r() < dt * .12) { this.anim = 'hiss'; this.animT = .7; this.snd('hiss', .45); if (r() < .5) this.say(this.line('hiss')); } break;
      }
      case 'approach': w.face = t.pos; w.steer(t.pos.x - this.pos.x, t.pos.z - this.pos.z, T.sp); if (d < reach && Math.abs(dy) < 1.2) this.wind(A.wins < 2 ? .6 : .45); else if (this.mt <= 0) { A.release(this); this.mode = 'circle'; this.cd = .6; } break;
      case 'wind': // телеграф: глаза вспыхивают, поза прижатая
        this.windup = Math.max(0, this.windup - dt); w.wish.set(0, 0, 0); w.face = this.windup > .13 ? t.pos : w.face === t.pos ? this.lock.copy(t.pos).addScaledVector(t.vel, this.kindA === 'pounce' ? .12 : .04) : w.face; A.tele(this, 1 - this.windup / this.windT); if (this.windup < .1 && this.kindA !== 'pounce' && d > .9) { const k = 70 * dt; w.push.x += Math.sin(this.yaw) * k; w.push.z += Math.cos(this.yaw) * k; }
        if (this.windup <= 0) { if (this.kindA === 'pounce') { w.pounce(this.lock, 1.08); this.mode = 'leap'; this.mt = .8; this.landHit = false; this.snd('jump', .5); } else { this.mode = 'strike'; this.mt = .2; this.atk = .001; this.strike(T.dmg, 1.1 + this.radius * .5, 1.05, 'swipe', 4); } } break;
      case 'strike': if (this.mt <= 0) { if (--this.combo > 0 && d < reach + .7) { w.steer(t.pos.x - this.pos.x, t.pos.z - this.pos.z, 5); this.wind(.34); } else { this.mode = 'recover'; this.mt = this.trait === 'brute' ? .7 : .42; } } break;
      case 'leap': this.atk = Math.max(this.atk, .3); if (!this.landHit && d < reach + .25 && Math.abs(dy) < 1.4) { this.landHit = true; this.strike(T.dmg * 1.35, .8 + this.radius, 1.5, 'pounce', 7); } if (!w.leap || this.mt < -.8) { this.mode = 'recover'; this.mt = .55; this.G.fx?.burst('dust', this.pos, { n: 6 }); } break;
      case 'recover': w.wish.set(0, 0, 0); if (this.mt <= 0) { A.release(this); this.mode = 'back'; this.mt = .35; if (d < 2.4) w.hop(this.pos.x - t.pos.x, this.pos.z - t.pos.z, 6.5, 3); this.cd = T.cd * (.75 + r() * .8) * (A.wins < 3 ? 1.5 : 1) * (this.rec.grudge > .6 ? .8 : 1); } break;
      case 'back': w.face = t.pos; w.wish.set(0, 0, 0); if (this.mt <= 0 && !w.leap) this.mode = 'circle'; break;
      case 'dodge': w.face = t.pos; if (this.mt <= 0 && !w.leap) { this.mode = 'circle'; if (r() < .45) this.cd = Math.min(this.cd, .25); } break;
      case 'block': w.face = t.pos; w.wish.set(0, 0, 0); if (this.mt <= 0) { this.mode = 'circle'; this.cd = Math.min(this.cd, .3); } break;
      case 'stun': w.wish.set(0, 0, 0); if (this.stunT <= 0) { this.mode = 'circle'; this.cd = .8; } break;
    }
  }
  wind(t) { this.A.nWind = (this.A.nWind || 0) + 1; this.mode = 'wind'; this.windT = this.windup = t; this.w.wish.set(0, 0, 0); this.lock = this.lock || new THREE.Vector3(); this.lock.copy(this.target.pos); if (this.target.kind === 'player') this.snd('growl', .35, 1.5); }
  strike(dmg, range, arc, type, knock) {
    dirv.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); const t = this.target, k = t?.kind === 'cat' ? 1 : this.A.wins < 3 ? .7 : 1; this.snd('swipe', .6); this.heard = 1; this.lastStrike = this.G.time.t; const H = this.G.combat.strike(this, { range, arc, dmg: dmg * k, knock, type, dir: dirv.clone() }); this.combo = this.combo || 1;
    for (const h of H) { if (h.actor.kind === 'echo') { this.ghosted(h.actor); return; } if (h.actor.kind === 'player' && h.res === 'hit') { if (this.trait === 'thief') { h.actor.hunger = Math.max(0, h.actor.hunger - 6); this.say('Это теперь моё.'); this.panic(h.actor, 2.5); return; } if (this.trait === 'psycho' && this.A.r() < .4) this.say(this.line('hiss')); } }
    if (t?.kind === 'echo' && flat(t.pos, this.pos) < range + .5) this.ghosted(t);
  }
  calm() { this.A.release(this); this.aw = Math.min(this.aw, .3); this.enter(this.raid ? 'raid' : this.faction === 'player' && this.escort ? 'follow' : 'patrol'); }

  // ---- служба ----
  act(dt) {
    const A = this.A, G = this.G, w = this.w, r = A.r, P = G.player, T = this.T; this.st = (this.st || 0) + dt; this.idleK = 'idle';
    switch (this.state) {
      case 'sleep': w.wish.set(0, 0, 0); this.idleK = 'sleep'; if (this.st > this.wait) this.enter('patrol'); break;
      case 'patrol': {
        const z = this.home && A.zone(this.home); if (!this.goal) { if (this.wait > 0) { this.wait -= dt; w.wish.set(0, 0, 0); this.idleK = this.groom ? 'groom' : 'idle'; if (this.faction === 'neutral' || this.faction === 'player') this.social(dt); break; }
          if (this.napper && r() < .3 && this.faction !== 'player') { this.enter('sleep'); this.wait = 15 + r() * 25; break; } const g = z && z.guards?.length && r() < .6 ? r.pick(z.guards) : null; let q = g || G.yard.nav.random(z ? z.center : this.post, z ? z.radius * .75 : 7); if (z && this.trait === 'sniper') { const hi = A.perch(this.home); if (hi) q = hi; } if (!q) { this.wait = 2; break; } this.goal = q.clone ? q.clone() : new THREE.Vector3(q.x, q.y, q.z); this.st = 0; }
        if (w.go(this.goal, 2.2 + (this.trait === 'psycho' ? 1.5 : 0), .8) || w.blocked || this.st > 26) { this.goal = null; w.blocked = false; w.stop(); this.wait = 2 + r() * 7; this.groom = r() < .35; } break;
      }
      case 'alert': if (this.st < .7) { w.wish.set(0, 0, 0); w.face = this.last; } else { w.face = null; if (w.go(this.last, 3.4, 1.4) || w.blocked || this.st > 14) { w.blocked = false; this.enter('search'); } } if (this.aw < .12) { this.enter(this.raid ? 'raid' : 'patrol'); } break;
      case 'search': if (!this.goal || w.go(this.goal, 4.6, .9) || w.blocked) { w.blocked = false; if ((this.wait -= dt) < 0) { this.wait = .7 + r() * .8; const q = this.stat++ ? G.yard.nav.random(this.last, 6) : this.last; this.goal = q ? new THREE.Vector3(q.x, q.y, q.z) : null; } w.wish.multiplyScalar(this.goal ? 1 : 0); } if (this.st > 11) { this.aw = .05; if (flat(P.pos, this.pos) > 14 && r() < .6) { this.note('fled'); } this.say(this.line('lost')); this.enter(this.raid ? 'raid' : 'patrol'); } break;
      case 'flee': { this.fearT -= dt; const f = this.fleeFrom; if (!this.goal || w.go(this.goal, T.sp * 1.25, 1.2) || w.blocked) { w.blocked = false; if (this.goal && this.trait !== 'sniper' && this.faction === 'scar') for (const c of A.cats) if (c !== this && c.faction === 'scar' && c.alive && !c.gone && flat(c.pos, this.pos) < 16 && c.state !== 'fight' && f?.kind === 'player') { c.aw = .8; c.last.copy(f.pos); if (c.state !== 'alert') c.enter('alert'); } const fx = f ? this.pos.x - f.pos.x : r() - .5, fz = f ? this.pos.z - f.pos.z : r() - .5, l = Math.hypot(fx, fz) || 1; v1.set(this.pos.x + fx / l * 11, 0, this.pos.z + fz / l * 11); const lim = G.yard.size / 2 - 8; v1.x = clamp(v1.x, -lim, lim); v1.z = clamp(v1.z, -lim, lim); const q = G.yard.nav.random(v1, 4); this.goal = q ? new THREE.Vector3(q.x, q.y, q.z) : v1.clone(); } if (this.fearT <= 0) { this.hp = Math.min(this.maxHp, this.hp + 8); this.enter(this.raid ? 'raid' : 'patrol'); if (this.aw >= .9) this.aw = .5; } break; }
      case 'yield': w.wish.set(0, 0, 0); this.idleK = this.st < 2.4 ? 'hurt' : 'crouch'; if (this.st > 2.6) { if (this.willJoin) { this.willJoin = false; this.oldHome = this.home; this.befriend(); } else { this.enter('leave'); if (r() < .5) this.say(this.line('flee')); } } break;
      case 'leave': { if (!this.goal) { const lim = G.yard.size / 2 - 12, a = Math.atan2(this.pos.x - P.pos.x, this.pos.z - P.pos.z) + (r() - .5); v1.set(clamp(this.pos.x + Math.sin(a) * 45, -lim, lim), 0, clamp(this.pos.z + Math.cos(a) * 45, -lim, lim)); const q = G.yard.nav.nearest(v1) || v1; this.goal = new THREE.Vector3(q.x, q.y, q.z); } const done = w.go(this.goal, 7.5, 1.5); if (done || this.dp > 34 && this.st > 3 || this.st > 14 && (this.dp > 18 || this.st > 25)) A.vanish(this); break; }
      case 'rest': w.wish.set(0, 0, 0); this.idleK = this.st < 11 ? 'sleep' : 'idle'; if (this.st > 12) { this.alive = true; this.hp = this.maxHp * .65; this.enter(this.escort ? 'follow' : 'patrol'); } break;
      case 'eat': if (this.st < 12 && !w.go(this.goal, 4, .6)) { this.wait = 1.6; if (w.blocked) this.enter('patrol'); break; } w.wish.set(0, 0, 0); this.idleK = 'crouch'; if ((this.wait -= dt) < 0) { A.eatDrop(this.goal); this.rec.fed = (this.rec.fed || 0) + 1; this.feel({ like: .34, fear: -.2, grudge: -.3, loyal: -.12 }); this.note('fed', 1.2); this.hp = Math.min(this.maxHp, this.hp + 25); this.snd('eat', .7); this.G.fx?.burst('heart', this.rig.headPos(v1), { n: 5 }); this.angry = null; const f = this.rec; if (f.like > (f.faction === 'scar' ? 1 - (1 - f.loyal) * .5 : .55)) { this.oldHome = this.home; this.befriend(); } else { this.say(this.line('fed'), 3, true); this.aw = 0; this.truce = G.time.t + 25; this.enter('patrol'); this.wait = 3; } } break;
      case 'raid': { const z = A.zone(this.raid.id); if (!this.goal || this.st > 9) { this.st = 0; const q = flat(this.pos, z.center) < z.radius ? G.yard.nav.random(z.center, z.radius * .5) : z.center; this.goal = new THREE.Vector3(q.x, q.y, q.z); } w.go(this.goal, flat(this.pos, z.center) < z.radius ? 3 : 6.4, 1.2); break; }
      case 'follow': { const o = A.orderK; if (o === 'hold') { if (w.go(this.holdP || (this.holdP = this.pos.clone()), 5, .8)) this.idleK = 'crouch'; break; } this.holdP = null; const i = this.gi || 0, side = i % 2 ? 1 : -1, back = 1.7 + (i >> 1) * 1.3; v2.set(P.pos.x - Math.sin(P.yaw) * back + Math.cos(P.yaw) * side * (1 + (i >> 1) * .5), P.pos.y, P.pos.z - Math.cos(P.yaw) * back - Math.sin(P.yaw) * side * (1 + (i >> 1) * .5)); const d = flat(this.pos, P.pos), ps = Math.hypot(P.vel.x, P.vel.z);
        if ((d > 38 || (w.blocked && d > 12)) && P.grounded !== false) { const c = G.camera, q = G.yard.nav.nearest(v1.set(P.pos.x - Math.sin(P.yaw) * 13, P.pos.y, P.pos.z - Math.cos(P.yaw) * 13)); if (q) { v2.subVectors(q, c.position); c.getWorldDirection(v1); if (v2.dot(v1) < 0) { w.setPos(q); w.blocked = false; } } break; }
        if (d < 3.2 && ps < .6) { w.wish.set(0, 0, 0); this.social(dt); if (this.st > 9 && r() < dt * .3) this.groomT = 3; this.idleK = (this.groomT = (this.groomT || 0) - dt) > 0 ? 'groom' : 'idle'; } else { this.st = Math.min(this.st, 5); w.go(v2, d > 7 ? Math.max(9, ps * 1.1) : clamp(ps + d * .6, 2, 9.5), .9); if (w.blocked && d < 12) w.blocked = false; } break; }
    }
  }
  social(dt) { const P = this.G.player, d = this.dp, r = this.A.r; if (d > 6 || !P.alive) { this.lookT = 0; return; } this.lookT = .5; if (this.state === 'patrol') { this.wait = Math.max(this.wait, .6); if (d < 4) this.w.face = P.pos; } if (r() < dt * .11) { const e = !this.met && recall(this.rec, r, this.A.night); if (e && this.faction !== 'player') { this.met = true; for (const x of this.rec.ev) x.said = 1; this.say(e, 3.4); this.G.events.emit('memory', { actor: this, text: e }); } else this.say(this.line(this.faction === 'player' ? 'ally' : 'idle_n'), 3); this.snd('meow' + r.int(1, 4), .4); } }

  update(dt) {
    const G = this.G, A = this.A, P = G.player; if (this.gone) { A.tryReturn(this, dt); return; }
    this.dp = this.pos.distanceTo(P.pos); const near = this.dp < 26, w = this.w; this.hurtT = Math.max(0, (this.hurtT || 0) - dt); this.stunT = Math.max(0, this.stunT - dt); this.animT -= dt; if (this.lookT > 0) this.lookT -= dt; if (this.atk > 0) { this.atk += dt / .28; if (this.atk >= 1) this.atk = 0; }
    if (this.alive && (this.think -= dt) <= 0) { const k = near ? .12 : this.dp < 45 ? .3 : .9; this.think = k * (.85 + Math.random() * .3); if (this.stunT <= 0 && this.state !== 'eat' && this.state !== 'flee' && !(this.truce > G.time.t)) this.sense(k); }
    if (this.stunT > 0 && this.state !== 'fight') w.wish.set(0, 0, 0); else if (this.state === 'fight') this.fight(dt); else this.act(dt);
    // не слипаться
    if (this.dp < 45) for (const c of A.cats) if (c !== this && !c.gone) { const dx = this.pos.x - c.pos.x, dz = this.pos.z - c.pos.z, q = dx * dx + dz * dz; if (q < .8 && q > 1e-4 && Math.abs(this.pos.y - c.pos.y) < 1) { const k = (.9 - Math.sqrt(q)) * dt * 34; w.push.x += dx * k; w.push.z += dz * k; } } 
    if (this.dp < 1 && P.alive && !w.leap && !w.arc && this.mode !== 'leap') { const dx = this.pos.x - P.pos.x, dz = this.pos.z - P.pos.z, l = Math.hypot(dx, dz) || 1; if (l < .75) { w.push.x += dx / l * dt * 60 * (.75 - l); w.push.z += dz / l * dt * 60 * (.75 - l); } }
    w.update(dt, this.dp); const sp = Math.hypot(this.vel.x, this.vel.z); if (sp > 5) this.heard = Math.max(this.heard, .45); else if (sp > 1) this.heard = Math.max(this.heard, .15);
    if (near && w.grounded && sp > 1 && (this.stepT = (this.stepT || 0) - dt * sp) < 0) { this.stepT = 1.5; if (this.dp < 13) this.snd('step_' + (G.yard.surfaceAt?.(this.pos) || 'asphalt'), .16 + sp * .02, 1.2); }
    track(this, dt); this.draw(dt, sp, near);
  }
  draw(dt, sp, near) {
    const m = this.m, w = this.w, g = this.rig.group, vis = this.dp < 95; if (g.visible !== vis) g.visible = vis; if (!vis) return; this.rigT += dt; if (this.dp > 50 && (this.frame = (this.frame || 0) + 1) % 3) { return; } else if (this.dp > 28 && (this.frame = (this.frame || 0) + 1) % 2) return; dt = this.rigT; this.rigT = 0;
    let s; const air = w.arc || w.leap && !w.grounded; m.crouch = 0; m.fear = this.state === 'flee' || this.state === 'leave' ? .8 : this.state === 'yield' ? 1 : 0; m.sleep = 0; m.wet = G_wet(this.G, this); m.hurt = this.hurtT > 0 ? this.hurtT / .3 : this.state === 'leave' ? .3 : 0; m.attack = 0; m.windup = this.windup;
    if (this.mode === 'leap') { s = 'pounce'; m.attack = .6; m.attackType = 'pounce'; } else if (air) s = this.vel.y > 0 ? 'jump' : 'fall'; else if (this.atk > 0) { s = 'swipe'; m.attack = this.atk; m.attackType = 'swipe'; } else if (this.windup > 0) { s = 'crouch'; m.crouch = 1; } else if (this.stunT > 0) { s = 'hurt'; m.hurt = .6; } else if (this.mode === 'block') { s = 'hiss'; m.crouch = .6; } else if (this.animT > 0 && this.anim) s = this.anim; else if (w.landed > 0) s = 'land'; else if (sp > 9.5) s = 'sprint'; else if (sp > 4.4) s = 'run'; else if (sp > .35) s = this.state === 'alert' ? 'crouch' : 'walk'; else { s = this.idleK; if (s === 'sleep') m.sleep = 1; if (s === 'crouch') m.crouch = .8; }
    if (this.state === 'alert') m.crouch = .5; m.state = s; m.yaw = w.yaw; m.yawRate = w.yawRate; m.grounded = w.grounded; m.ground = this.dp < 12 && !air ? this.gfn : null; const T = this.target; m.look = this.state === 'fight' && T ? LOOK.copy(T.pos).setY(T.pos.y + .45) : this.state === 'alert' ? LOOK.copy(this.last).setY(this.last.y + .3) : this.lookT > 0 ? LOOK.copy(this.lookP && this.faction !== 'player' && this.dp > 6 ? this.lookP : this.G.player.pos).setY(this.G.player.pos.y + .4) : null;
    this.rig.update(dt, m);
  }
  dispose() { this.w.dispose(); this.rig.group.removeFromParent(); this.rig.dispose?.(); }
}
const DOWN = new THREE.Vector3(0, -1, 0), G_wet = (G, c) => (c.dp < 30 ? G.rain * .8 : 0);
const A_leave = (c) => c.A.release(c);
export { retitle };
