// Звук: банк синтезированных семплов, пространство, среда, адаптивная музыка. Игра звучит сама, по событиям.
import { R, render, SR } from './audio_synth.js';
import { createMusic } from './audio_music.js';
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// ── банк ── Map имя → [{buf, lv, root}]
export function createBank(quality = 2) {
  const m = new Map(); m.done = false;
  m.put = (name, i, ch, root) => { const buf = new AudioBuffer({ numberOfChannels: ch.length, length: ch[0].length, sampleRate: SR }); ch.forEach((c, k) => buf.copyToChannel(c, k)); let a = m.get(name); if (!a) m.set(name, a = []); a[i] = { buf, lv: R[name].lv, root }; };
  m.jobs = () => { const l = [], late = (n) => /^(m_|sc_|city|victory|defeat|capture|thunder)/.test(n) ? 1 : 0; for (const late0 of [0, 1]) for (let i = 0; i < 6; i++) for (const n in R) if (late(n) === late0 && i < R[n].v && (quality || i < 2 || R[n].root)) l.push([n, i]); return l; };
  m.now = (names) => { for (const [n, i] of m.jobs()) if (!names || names(n)) { const s = render(n, i); m.put(n, i, s.ch, s.root); } m.done = true; };
  m.bake = () => { // фоновый воркер, запасной путь: по одному звуку в паузах
    const jobs = m.jobs(); let w = null; const slow = () => { const j = jobs.shift(); if (!j) return void (m.done = true); if (!m.get(j[0])?.[j[1]]) { const s = render(...j); m.put(...j, s.ch, s.root); } setTimeout(slow, 25); };
    try { w = new Worker(new URL('./audio_worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => { if (e.data.done) { m.done = true; w.terminate(); } else m.put(e.data.name, e.data.i, e.data.ch, e.data.root); }; w.onerror = () => { w.terminate(); slow(); }; w.postMessage(jobs); } catch { slow(); }
  };
  return m;
}

// ── пульт ── общий для игры и для OfflineAudioContext-проверок
export function createMix(ctx, bank, quality = 2) {
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; to && g.connect(to); return g; }, F = (type, f, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = .5; to && b.connect(to); return b; };
  const clip = ctx.createWaveShaper(), N = 2049, cv = new Float32Array(N); for (let i = 0; i < N; i++) { const x = i / (N - 1) * 2 - 1, a = Math.abs(x); cv[i] = Math.sign(x) * (a < .7 ? a : .7 + .26 * Math.tanh((a - .7) / .26)); } clip.curve = cv; clip.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -9; comp.knee.value = 6; comp.ratio.value = 14; comp.attack.value = .002; comp.release.value = .18; comp.connect(clip);
  const master = G(.9, comp), ui = G(1, master), scent = G(1, master), sfxLP = F('lowpass', 20000, master), musG = G(.7, master), musLP = F('lowpass', 20000, musG);
  const dry = G(1, sfxLP), amb = G(1, sfxLP), rev = G(1), revOut = G(1, sfxLP), music = G(1, musLP), musWet = G(.5, rev); scent.connect(G(.35, rev));
  // длинное эхо чутья
  const sTap = G(0), sD = ctx.createDelay(1), sF = G(.6), sL = F('lowpass', 900); sD.delayTime.value = .46; sfxLP.connect(sTap); musLP.connect(sTap); sTap.connect(sD); sD.connect(sL); sL.connect(sF); sF.connect(sD); sL.connect(G(.7, master));
  const x = { ctx, master, ui, scent, sfxLP, musG, musLP, dry, amb, rev, revOut, music, musWet, sTap, yardG: null, boilG: null };
  x.reverb = () => { if (x.yardG || !bank.has('ir_yard') || !bank.has('ir_boiler')) return; for (const [k, n] of [['yardG', 'ir_yard'], ['boilG', 'ir_boiler']]) { const c = ctx.createConvolver(); c.normalize = false; let b = bank.get(n)[0].buf; if (!quality) { const L = Math.floor(SR * 1.1), z = new AudioBuffer({ numberOfChannels: 1, length: L, sampleRate: SR }), d = b.getChannelData(0).slice(0, L); for (let i = 0; i < 8000; i++) d[L - 1 - i] *= i / 8000; z.copyToChannel(d, 0); b = z; } c.buffer = b; x[k] = G(k === 'yardG' ? 1 : 0, revOut); rev.connect(c); c.connect(x[k]); } };
  x.reverb(); return x;
}

export function createAudio(G) {
  const T = G.THREE, bank = createBank(G.quality), E = G.events, vol = { master: G.saveData?.vol ?? .8, music: G.saveData?.musicVol ?? .6 };
  let ctx = null, X = null, mus = null, dead = false; bank.bake();
  const voices = [], loops = new Set(), recent = new Map(), warned = new Set(), lastV = new Map(), queue = [];
  const v1 = new T.Vector3(), v2 = new T.Vector3(), fw = new T.Vector3(), up = new T.Vector3(); let tNow = 0, inBoiler = 0, inside = 0, slowK = 1;
  const MAXV = 24, MAXL = 16;
  const HOLD = { victory: 5, defeat: 5, capture: 2.5, sense_on: .7, sense_off: .5, sting: 2, thunder: .8, yowl: .5, echo: .6 }, NOPAN = new Set(['ui', 'ui_ok', 'sense_on', 'sense_off', 'heart', 'victory', 'defeat', 'sting', 'capture', 'thunder', 'dodge_perfect']), NOPITCH = new Set(['victory', 'defeat', 'capture', 'ui_ok', 'sense_on', 'sense_off']);
  const FAR = { alarm: 13, bark: 9, thunder: 60, crash_metal: 8, crash_glass: 8, yowl: 8, meow1: 6 }; // дальность слышимости (refDistance)
  const ALIAS = { fight: 'yowl', meow: 'meow1', voice: 'granny', petrovich: 'janitor', crash: 'crash_metal', step: 'step_asphalt', noise: 'thud', heartbeat: 'heart', step_fur: 'step_cloth' };
  const resolve = (n) => { if (R[n]) return n; if (ALIAS[n]) return ALIAS[n]; if (n?.startsWith?.('step_')) return 'step_asphalt'; if (!warned.has(n)) { warned.add(n); console.warn('[audio] нет звука', n); } return null; };
  const pick = (n) => { const a = bank.get(n); if (!a) return null; let i = Math.floor(Math.random() * a.length); if (a.length > 1 && i === lastV.get(n)) i = (i + 1) % a.length; lastV.set(n, i); return a[i] || a.find(Boolean); };

  function unlock() {
    if (dead) return; if (ctx) { if (ctx.state === 'suspended' && !document.hidden) ctx.resume().catch(() => { }); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SR, latencyHint: 'interactive' }); } catch (e) { dead = true; console.warn('[audio]', e); return; }
    X = createMix(ctx, bank, G.quality); mus = createMusic({ ctx, bank, out: X.music, wet: X.musWet }); X.master.gain.value = 0; api.setVolume(vol.master, vol.music); ctx.resume?.()?.catch?.(() => { });
  }
  for (const n of ['pointerdown', 'keydown', 'touchend']) addEventListener(n, unlock, { passive: true });
  document.addEventListener('visibilitychange', () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });

  const occluded = (p) => { if (!G.phys?.los || !G.player?.pos) return 0; v1.copy(G.player.pos).y += .9; v2.copy(p).y += .6; const d = v1.distanceTo(v2); if (d < 2.5) return 0; try { return G.phys.los(v1, v2) ? 0 : 1; } catch { return 0; } };
  // цепочка голоса: фильтр → громкость → (паннер) → сухой + посыл в реверберацию
  function chain(pos, bus, far = 4) {
    const f = ctx.createBiquadFilter(), g = ctx.createGain(), w = ctx.createGain(); f.type = 'lowpass'; f.Q.value = .3; g.gain.value = 0; f.connect(g); g.connect(w); w.connect(X.rev); let p = null;
    if (pos) { p = ctx.createPanner(); p.panningModel = G.quality >= 1 && G.camera.position.distanceTo(pos) < 28 ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = far; p.rolloffFactor = 1.25; g.connect(p); p.connect(bus); place(p, pos, 0); } else g.connect(bus);
    return { f, g, w, p, far, free() { f.disconnect(); g.disconnect(); w.disconnect(); p?.disconnect(); } };
  }
  function place(p, q, k) { if (p.positionX) { const t = ctx.currentTime; for (const [a, v] of [[p.positionX, q.x], [p.positionY, q.y + .4], [p.positionZ, q.z]]) k ? a.setTargetAtTime(v, t, k) : a.value = v; } else p.setPosition(q.x, q.y, q.z); }
  function tone(c, pos, occ, k) { // дистанция, стены
    const t = ctx.currentTime, d = pos ? G.camera.position.distanceTo(pos) : 0, cut = Math.min(19000, 19000 * Math.exp(-d / 48)) * (occ ? .09 : 1) + 160, att = c.far / (c.far + 1.25 * Math.max(0, d - c.far)), wet = (.1 + .5 * Math.min(1, d / 35)) * Math.pow(att, .75) * (1 + inBoiler * 1.4) * (occ ? .7 : 1);
    if (k) { c.f.frequency.setTargetAtTime(cut, t, k); c.w.gain.setTargetAtTime(wet, t, k); } else { c.f.frequency.value = cut; c.w.gain.value = wet; }
  }
  const api = {
    bank, get ctx() { return ctx; }, get mix() { return X; }, get voices() { return voices.length; }, get music() { return mus; }, unlock,
    play(name, o = {}) {
      name = resolve(name); if (!name) return null; const pos = NOPAN.has(name) ? null : o.pos || null, now = performance.now() / 1000;
      const hold = HOLD[name] ?? .045, last = recent.get(name); if (last && now - last.t < hold && (HOLD[name] || !pos || !last.p || last.p.distanceToSquared(pos) < 4)) return null;
      recent.set(name, { t: now, p: pos ? pos.clone() : null }); api.log?.push(name);
      if (!ctx || ctx.state !== 'running') return null; const s = pick(name); if (!s) return null;
      const far = FAR[name] || 4, d = pos ? G.camera.position.distanceTo(pos) : 0; if (d > far * 22) return null; let v = clamp(o.vol ?? 1, 0, 2) * s.lv;
      if (voices.length >= MAXV) { let k = -1, m = v * far / (far + d); voices.forEach((a, i) => { if (a.eff < m) { m = a.eff; k = i; } }); if (k < 0) return null; const a = voices[k]; voices.splice(k, 1); const t = ctx.currentTime; a.c.g.gain.cancelScheduledValues(t); a.c.g.gain.setTargetAtTime(0, t, .012); a.src.stop(t + .07); }
      const occ = pos && d > 3 ? occluded(pos) : 0, c = chain(pos, /^(ui|sense|heart|victory|defeat)/.test(name) ? X.ui : X.dry, far); tone(c, pos, occ, 0); if (occ) v *= .6; if (NOPAN.has(name)) c.w.gain.value = /^(ui|heart)/.test(name) ? 0 : .25;
      const src = ctx.createBufferSource(); src.buffer = s.buf; src.playbackRate.value = clamp((o.pitch || 1) * (NOPITCH.has(name) ? 1 : 1 + (Math.random() - .5) * .11) * (c.p ? slowK : 1), .25, 4); src.connect(c.f); const t = ctx.currentTime; c.g.gain.setValueAtTime(v, t); src.start(t);
      const e = { src, c, eff: v * far / (far + d) }; voices.push(e); src.onended = () => { const i = voices.indexOf(e); if (i >= 0) voices.splice(i, 1); c.free(); };
      return { stop(k = .05) { const t = ctx.currentTime; c.g.gain.setTargetAtTime(0, t, k / 3); try { src.stop(t + k * 2); } catch { } } };
    },
    // петля живёт с любого момента: до unlock ждёт контекст
    loop(name, o = {}) {
      name = resolve(name); const L = { name, vol: o.vol ?? 1, pitch: o.pitch ?? 1, pos: o.pos || null, bus: o.bus, lp: 0, c: null, src: null, occ: 0, next: 0, dead: !name, set(a) { if (a.vol != null) L.vol = a.vol; if (a.pitch != null) L.pitch = a.pitch; if (a.pos) L.pos = a.pos; if (a.lp != null) L.lp = a.lp; return L; }, stop() { L.dead = true; if (L.src) { const t = ctx.currentTime, { src, c } = L; c.g.gain.setTargetAtTime(0, t, .09); src.stop(t + .6); src.onended = () => c.free(); L.src = null; } loops.delete(L); } };
      if (name) { loops.add(L); while (loops.size > MAXL + 8) loops.values().next().value.stop(); } return L;
    },
    // синестезия: {имя аккорда: сила 0..1}, k — чутьё; null — всё стихло
    scent(m, k = 1) { for (const n in sc) if (!m || !(m[n] > .02)) sc[n].set({ vol: 0 }); if (!m) return; for (const n in m) if (m[n] > .02) (sc[n] ||= api.loop(n, { bus: 'scent', vol: 0 })).set({ vol: Math.min(1, m[n]) * k * 1.3 }); },
    mood(m) { for (const k in m) if (k in ext) ext[k] = m[k]; },
    setVolume(a, b) { if (a != null) vol.master = clamp(a, 0, 1); if (b != null) vol.music = clamp(b, 0, 1); if (X) { const t = ctx.currentTime; X.master.gain.setTargetAtTime(vol.master * vol.master * 1.25, t, .06); X.musG.gain.setTargetAtTime(vol.music * vol.music * 1.5, t, .06); } },
    update,
  };

  // ── музыка: настроение снаружи + своё чутьё на драку ──
  const sc = {}, ext = { tension: 0, danger: 0, boss: 0, calm: 0, sense: 0, win: 0 }, auto = { danger: 0, tension: 0, boss: 0, win: 0 }, cur = { tension: 0, danger: 0, boss: 0, calm: 1, win: 0 };
  setInterval(() => { if (ctx?.state === 'running' && mus && !document.hidden) mus.schedule(ctx.currentTime + .22); }, 45);

  // ── среда ──
  const env = {}; let cityT = 25, heartT = 0, losT = 0, lastSense = 0, prevState = '', purr = null; const alarms = [];
  function ambient(dt) {
    if (!env.wind) { env.wind = api.loop('wind', { bus: 'amb' }); env.rain = api.loop('rain', { bus: 'amb', vol: 0 }); env.road = api.loop('highway', { bus: 'amb' }); env.room = api.loop('inside', { bus: 'amb', vol: 0 }); }
    if (!env.hum && G.yard) { const p = G.yard.npc?.shopkeeper || G.yard.zones?.find(z => z.id === 'shop')?.center; if (p) env.hum = api.loop('hum', { pos: p.clone().setY(p.y + 2.5), vol: .5 }); }
    const h = clamp((G.camera.position.y - 4) / 40, 0, 1), rain = G.rain || 0; // на крыше ветер сильнее
    env.wind.set({ vol: (.28 + .3 * rain + .75 * h) * (1 - inside * .75), pitch: 1 + h * .12, lp: inside > .5 ? 500 : 0 }); env.rain.set({ vol: rain * 1.05 * (1 - inside * .5), lp: inside > .5 ? 650 : 0 }); env.road.set({ vol: (.3 + h * .35) * (1 - inside * .8) * (1 - rain * .4) }); env.room.set({ vol: inBoiler * .9 });
    cityT -= dt; if (cityT < 0) { cityT = 22 + Math.random() * 45; const a = Math.random() * 6.28, n = ['city_train', 'city_door', 'city_car', 'city_car', 'bark', 'meow1'][Math.floor(Math.random() * 6)]; const s = ctx?.state === 'running' && pick(n); if (s) { const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner?.() || ctx.createGain(); src.buffer = s.buf; f.type = 'lowpass'; f.frequency.value = 750; g.gain.value = s.lv * .22 * (1 - inBoiler); if (p.pan) p.pan.value = Math.sin(a) * .8; src.connect(f); f.connect(g); g.connect(p); p.connect(X.amb); g.connect(X.rev); src.start(); src.onended = () => { g.disconnect(); p.disconnect(); }; } }
  }
  function runLoops(raw) {
    const t = ctx.currentTime; let n = 0; losT -= raw;
    for (const L of loops) {
      const d = L.pos ? G.camera.position.distanceTo(L.pos) : 0, heard = L.vol > .004 && d < (FAR[L.name] || 4) * 22;
      if (!L.src) { if (!heard || n >= MAXL) continue; const s = pick(L.name); if (!s) continue; L.c = chain(L.pos, L.bus === 'scent' ? X.scent : L.bus ? X.amb : X.dry, FAR[L.name] || 4); L.lv = s.lv; if (!L.pos) L.c.w.gain.value = 0; L.src = ctx.createBufferSource(); L.src.buffer = s.buf; L.src.loop = true; L.src.connect(L.c.f); L.src.start(t, Math.random() * s.buf.duration * (L.name === 'alarm' ? 0 : 1)); L.next = 0; }
      n++; if (!heard && L.pos) { const { src, c } = L; c.g.gain.setTargetAtTime(0, t, .1); src.stop(t + .5); src.onended = () => c.free(); L.src = null; continue; }
      if (L.pos && L.next < tNow) { L.next = tNow + .3 + Math.random() * .1; L.occ = occluded(L.pos); }
      L.c.g.gain.setTargetAtTime(L.vol * L.lv * (L.occ ? .6 : 1), t, .08); L.src.playbackRate.setTargetAtTime(L.pitch * (L.pos ? slowK : 1), t, .08);
      if (L.pos) { place(L.c.p, L.pos, .05); tone(L.c, L.pos, L.occ, .12); } else L.c.f.frequency.setTargetAtTime(L.lp || 19000, t, .2);
    }
  }
  function update(raw) {
    tNow += raw; const S = G.sense || 0, P = G.player, play = G.state === 'play', st = G.state;
    // чутьё вошло/вышло
    if (S > .12 && lastSense <= .12 && play) api.play('sense_on'); if (S < .75 && lastSense >= .75 && play) api.play('sense_off'); lastSense = S;
    // игрок: взмах и прыжок-удар узнаём по состоянию
    if (P && P.state !== prevState) { if (play && /swipe|pounce|slam/.test(P.state || '')) api.play('swipe', { pos: P.pos, pitch: P.state === 'swipe' ? 1 : .78 }); const z = /sleep|groom/.test(P.state || ''); if (z && !purr) purr = api.loop('purr', { pos: P.pos, vol: .7 }); if (!z && purr) { purr.stop(); purr = null; } prevState = P.state; }
    for (let i = queue.length - 1; i >= 0; i--) if ((queue[i].t -= raw) <= 0) { queue[i].f(); queue.splice(i, 1); }
    for (let i = alarms.length - 1; i >= 0; i--) if ((alarms[i].t -= G.time?.dt ?? raw) < 0) { alarms[i].l.stop(); alarms.splice(i, 1); }
    // своё ощущение опасности гаснет само
    auto.danger = Math.max(0, auto.danger - raw / 7); auto.tension = Math.max(0, auto.tension - raw / 9); auto.win = st === 'win' ? 1 : Math.max(0, auto.win - raw / 40);
    if (st === 'dead' || st === 'menu') auto.danger = 0;
    for (const k of ['tension', 'danger', 'boss', 'win']) { const v = st === 'menu' || st === 'dead' ? 0 : Math.max(ext[k], auto[k], k === 'win' && ext.calm > .5 ? 1 : 0); cur[k] = damp(cur[k], v, v > cur[k] ? 5 : 1.1, raw); } mus?.set(cur);
    if (!ctx || ctx.state !== 'running') return; X.reverb();
    const t = ctx.currentTime, cam = G.camera, l = ctx.listener, sn = Math.max(S, ext.sense, st === 'dead' ? .8 : 0); cam.getWorldDirection(fw); up.set(0, 1, 0).applyQuaternion(cam.quaternion); const c = cam.position;
    if (l.positionX) { const k = .02; l.positionX.setTargetAtTime(c.x, t, k); l.positionY.setTargetAtTime(c.y, t, k); l.positionZ.setTargetAtTime(c.z, t, k); l.forwardX.setTargetAtTime(fw.x, t, k); l.forwardY.setTargetAtTime(fw.y, t, k); l.forwardZ.setTargetAtTime(fw.z, t, k); l.upX.setTargetAtTime(up.x, t, k); l.upY.setTargetAtTime(up.y, t, k); l.upZ.setTargetAtTime(up.z, t, k); } else { l.setPosition(c.x, c.y, c.z); l.setOrientation(fw.x, fw.y, fw.z, up.x, up.y, up.z); }
    const p = P?.pos || c, B = G.yard?.boss, isIn = !!G.yard?.inside?.(p); inside = damp(inside, isIn ? 1 : 0, 5, raw); inBoiler = damp(inBoiler, isIn && B && Math.hypot(p.x - B.center.x, p.z - B.center.z) < B.radius * 1.5 ? 1 : 0, 4, raw); slowK = 1 - .28 * clamp((.75 - (G.time?.scale ?? 1)) / .6, 0, 1);
    if (X.yardG) { X.yardG.gain.setTargetAtTime(1 - inBoiler, t, .15); X.boilG.gain.setTargetAtTime(inBoiler, t, .15); }
    const pause = st === 'pause', w = Math.exp(Math.log(20000) + (Math.log(520) - Math.log(20000)) * sn); X.sfxLP.frequency.setTargetAtTime(Math.max(w, sn > .01 ? 900 : 0), t, .08); X.musLP.frequency.setTargetAtTime(pause ? 480 : w * .85, t, .1); X.sTap.gain.setTargetAtTime(sn * .55, t, .1);
    X.dry.gain.setTargetAtTime(pause ? 0 : 1, t, .05); X.amb.gain.setTargetAtTime(pause ? .25 : 1, t, .1);
    // сердце: в чутьё и на последнем издыхании
    const low = play && P && P.alive !== false && P.hp < P.maxHp * .3; if ((sn > .3 && st !== 'dead') || low) { heartT -= raw; if (heartT < 0) { heartT = low ? .62 : 1.02; api.play('heart', { vol: low ? 1 : .8 * sn }); } } else heartT = .25;
    ambient(raw); runLoops(raw);
  }

  // ── события игры ──
  const surf = (p) => { try { return G.yard?.surfaceAt?.(p) || 'asphalt'; } catch { return 'asphalt'; } }, on = (n, f) => E.on(n, (d) => f(d || {})), PP = () => G.player?.pos, heardNear = (p) => { const n = performance.now() / 1000; for (const [k, r] of recent) if (n - r.t < .12 && r.p && !k.startsWith('step_') && r.p.distanceToSquared(p) < 9) return true; return false; };
  on('player:step', ({ surface = 'asphalt', speed = 3, pos }) => { const q = G.player?.crouching ? .35 : 1; api.play('step_' + surface, { pos: pos || PP(), vol: clamp(.3 + speed * .07, .3, 1.1) * q }); if (G.wet > .6 && /asphalt|concrete/.test(surface)) api.play('step_water', { pos: pos || PP(), vol: .32 * q }); });
  on('player:jump', () => api.play('jump', { pos: PP() })); on('player:wallrun', () => api.play('step_wood', { pos: PP(), vol: .8, pitch: 1.2 }));
  on('player:land', ({ speed = 6, surface = 'asphalt', pos }) => { const s = Math.abs(speed), p = pos || PP(); api.play('land', { pos: p, vol: clamp(s / 14, .25, 1.4), pitch: 1.2 - clamp(s / 60, 0, .35) }); api.play('step_' + surface, { pos: p, vol: clamp(s / 9, .4, 1.4), pitch: .85 }); if (surface === 'water' || (G.wet > .6 && s > 9 && surface === 'asphalt')) api.play('splash', { pos: p, vol: clamp(s / 16, .3, 1) }); });
  on('player:dodge', ({ perfect }) => { api.play('dodge', { pos: PP() }); if (perfect) api.play('dodge_perfect'); });
  on('player:meow', ({ kind = 1 }) => api.play('meow' + clamp(kind | 0, 1, 4), { pos: PP(), vol: 1.15 }));
  on('hit', (h) => { const heavy = /pounce|slam/.test(h.type || '') || h.dmg > 25 || h.res === 'killed'; if (h.res === 'dodged') return api.play('dodge', { pos: h.pos, vol: .7, pitch: 1.15 }); if (h.res === 'blocked') return api.play('step_metal', { pos: h.pos, vol: 1.6 }); api.play(heavy ? 'hit_heavy' : 'hit', { pos: h.pos, vol: h.to === G.player ? 1.15 : 1 }); if (h.from === G.player || h.to === G.player) auto.danger = 1.25; if (h.res === 'killed' && /cat|boss/.test(h.to?.kind || '')) api.play('yowl', { pos: h.pos, vol: .8 }); });
  const BREAK = { pot: 'clay', bottle: 'crash_glass', can: 'crash_metal', bin: 'crash_metal', bucket: 'crash_metal', crate: 'crash_wood', box: 'bag', bag: 'bag', cone: 'thud', ball: 'thud' };
  on('prop:break', ({ type, pos }) => { api.play(BREAK[type] || 'crash_wood', { pos, vol: type === 'can' ? .7 : 1, pitch: type === 'can' ? 1.5 : 1 }); });
  on('noise', ({ pos, loud = .3, kind, source }) => {
    if (kind === 'crash') queue.push({ t: .035, f: () => { if (!heardNear(pos)) api.play('thud', { pos, vol: clamp(loud * 1.6, .15, 1) }); } });
    else if (kind === 'fight') api.play('yowl', { pos, vol: .4 + loud * .6 });
    else if (kind === 'step' && source && source !== G.player) { if (G.camera.position.distanceTo(pos) < 45) source.kind === 'human' ? api.play('step_human', { pos, vol: .8 }) : api.play('step_' + surf(pos), { pos, vol: source.kind === 'dog' ? .9 : source.kind === 'boss' ? 1.3 : .5, pitch: source.kind === 'boss' ? .7 : source.kind === 'dog' ? .8 : 1 }); }
  });
  on('alarm', ({ pos, on: go }) => { if (!pos) return; const i = alarms.findIndex(a => a.p.distanceTo(pos) < 3); if (go === false) { if (i >= 0) { alarms[i].l.stop(); alarms.splice(i, 1); } } else if (i < 0) { if (alarms.length > 3) alarms.shift().l.stop(); alarms.push({ p: pos.clone(), t: 24, l: api.loop('alarm', { pos: pos.clone(), vol: .9 }) }); } else alarms[i].t = 24; });
  on('zone:capture', () => api.play('capture')); on('raid:start', () => { api.play('sting'); auto.tension = 1.5; }); on('zone:cleared', () => { auto.danger = 0; });
  on('prey:caught', ({ kind }) => api.play(kind === 'pigeon' ? 'flap' : 'squeak', { pos: PP() })); on('cat:befriended', ({ actor }) => { api.play('meow3', { pos: actor?.pos || PP() }); }); on('memory', () => api.play('echo', { vol: .7 }));
  on('boss:phase', () => { auto.boss = 1; api.play('sting', { pitch: .84 }); }); on('boss:dead', () => { auto.boss = 0; auto.danger = 0; auto.win = 1.5; }); on('player:death', () => { auto.boss = auto.danger = 0; api.play('defeat'); }); on('player:respawn', () => { auto.boss = auto.danger = 0; api.play('echo'); });
  return api;
}
