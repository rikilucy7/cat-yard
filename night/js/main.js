import * as THREE from 'three';
import { createEvents, makeRng, createPhysics, createCombat, damp, clamp } from './core.js';
import { createPost } from './post.js';
import { stubs } from './stubs.js';
import { createProps } from './props.js';
import { createEcho } from './echo.js';
import { createStory } from './story.js';
import { createUI } from './ui.js';
import { createGPU } from './gpu.js';

const params = new URLSearchParams(location.search);
const bootMsg = document.getElementById('boot-msg');
const tick = (t) => { bootMsg.textContent = t; return new Promise(r => setTimeout(r, 16)); };

async function boot() {
  const canvas = document.getElementById('gl'), touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
  const G = window.G = { THREE, canvas, uiRoot: document.getElementById('ui'), touch, params, events: createEvents(), actors: [], interact: new Map(), rng: makeRng(+params.get('seed') || 20261222), state: 'menu', time: { t: 0, dt: 0, raw: 0, scale: 1 }, clock: 21, rain: 0, wet: 0.55, lightning: 0, sense: 0 };
  const save = JSON.parse(localStorage.getItem('catnight') || '{}'); G.saveData = save;
  G.quality = params.has('q') ? +params.get('q') : save.quality ?? (touch ? 0 : 2);
  G.save = () => localStorage.setItem('catnight', JSON.stringify(save));

  const renderer = G.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('shot') });
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = G.quality >= 1 ? THREE.PCFShadowMap : THREE.BasicShadowMap;
  renderer.info.autoReset = false;
  G.scene = new THREE.Scene(); G.overlay = new THREE.Scene();
  G.camera = new THREE.PerspectiveCamera(62, 1, 0.12, 600);
  const post = G.post = createPost(G);
  let resScale = G.quality === 0 ? 0.7 : 1;
  const resize = () => { const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, G.quality === 2 ? 1.5 : G.quality === 1 ? 1.25 : 1) * resScale; renderer.setPixelRatio(1); renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false); post.resize(Math.round(w * dpr), Math.round(h * dpr)); G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();

  // замедление, стоп-кадр, тряска, вибрация
  let slow = 1, slowT = 0, stop = 0; G.trauma = 0;
  G.setSlow = (s, sec) => { slow = s; slowT = sec; };
  G.hitStop = (s) => { stop = Math.max(stop, s); };
  G.shake = (a) => { G.trauma = Math.min(1, G.trauma + a); };
  G.rumble = (a, ms = 120) => { const gp = navigator.getGamepads?.()[0]; gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: a, weakMagnitude: Math.min(1, a * 1.3) }).catch?.(() => { }); if (touch && a > .3) navigator.vibrate?.(ms * a); };
  G.noise = (pos, loud, source = null, kind = 'step') => G.events.emit('noise', { pos: pos.clone(), loud, source, kind });
  G.say = () => { }; G.toast = () => { };

  await tick('Включаю физику…'); G.phys = await createPhysics(G); G.combat = createCombat(G);
  const load = async (file, exp, key) => {
    if (!(params.get('stub') || '').split(',').includes(key)) try { const m = await import('./' + file); const o = m[exp](G); return o instanceof Promise ? await o : o; } catch (e) { console.error('[модуль ' + file + ']', e); }
    return stubs[key](G);
  };
  G.fx = await load('fx.js', 'createFx', 'fx'); G.audio = await load('audio.js', 'createAudio', 'audio');
  await tick('Строю панельки…'); G.yard = await load('yard.js', 'createYard', 'yard'); G.phys.step(1 / 60);
  await tick('Расставляю горшки по краям…'); G.props = createProps(G);
  await tick('Бужу кота…'); G.player = await load('player.js', 'createPlayer', 'player'); if (!G.actors.includes(G.player)) G.actors.push(G.player);
  G.ui = createUI(G); G.echo = createEcho(G);
  await tick('Коты занимают крыши…'); G.ai = await load('ai.js', 'createAI', 'ai'); G.senseFx = await load('sense.js', 'createSense', 'sense');
  G.gpu = createGPU(G); G.story = createStory(G); G.ai.spawnAll();
  await tick('Включаю дождь…'); try { await renderer.compileAsync(G.scene, G.camera); } catch { }

  const weather = { next: 60, on: false, zap: 12 }; const ears = new THREE.Vector3();
  let last = performance.now(), acc = 0, frames = 0, slowFrames = 0; G.stats = { fps: 0, ms: 0, calls: 0, tris: 0 };
  let hurt = 0; G.events.on('hit', (h) => { if (h.to === G.player && h.res === 'hit') { hurt = 1; G.shake(.45); G.rumble(.8, 160); G.hitStop(.05); } else if (h.from === G.player) { G.hitStop(h.type === 'pounce' ? .09 : .05); G.shake(h.type === 'pounce' ? .35 : .16); G.rumble(.45, 90); } });
  const guard = (n, f) => { try { f(); } catch (e) { if (!guard[n] || guard[n]++ < 3) { guard[n] = guard[n] || 1; console.error('[' + n + ']', e); } } };

  function sim(raw) {
    if (slowT > 0) { slowT -= raw; if (slowT <= 0) slow = 1; }
    if (stop > 0) stop -= raw;
    const target = (stop > 0 ? 0.03 : 1) * slow * (1 - G.sense * 0.62), T = G.time;
    T.scale = stop > 0 ? target : damp(T.scale, target, 16, raw); T.raw = raw; const dt = T.dt = raw * T.scale; T.t += dt;
    const play = G.state === 'play', live = play || G.state === 'menu' || G.state === 'win' || G.state === 'dead';
    if (play) {
      G.clock = (G.clock + dt / 75) % 24; // ночь ≈ 11 минут
      weather.next -= dt; if (weather.next < 0) { weather.on = !weather.on; weather.next = weather.on ? 70 + G.rng() * 60 : 80 + G.rng() * 90; }
    } else if (G.state === 'menu') weather.on = true;
    G.rain = damp(G.rain, weather.on ? (G.weatherForce ?? 0.8) : (G.weatherForce ?? 0), .35, dt); G.wet = clamp(G.wet + (G.rain > .1 ? dt * .03 * G.rain : -dt * .0035), .3, 1);
    G.lightning = Math.max(0, G.lightning - raw * 2.6); if (G.rain > .55 && (weather.zap -= dt) < 0) { weather.zap = 14 + G.rng() * 22; G.lightning = 1; setTimeout(() => G.audio.play('thunder', { vol: .8 }), 500 + G.rng() * 1400); }
    G.trauma = Math.max(0, G.trauma - raw * 1.6);
    if (live) {
      if (G.state !== 'menu' && G.state !== 'win') guard('player', () => G.player.update(dt));
      if (play || G.state === 'menu') guard('ai', () => G.ai.update(dt));
      if (play) { guard('echo', () => G.echo.update(dt)); guard('story', () => G.story.update(dt)); }
      guard('phys', () => G.phys.step(dt)); guard('props', () => G.props.update(dt));
      guard('yard', () => G.yard.update(dt)); guard('fx', () => G.fx.update(dt)); guard('sense', () => G.senseFx.update(dt)); G.gpu.ambient?.(dt);
    }
    guard('audio', () => G.audio.update(raw)); guard('ui', () => G.ui.update(raw));
  }
  G.advance = (sec) => { for (let i = 0; i < sec * 60; i++) sim(1 / 60); }; // для тестов
  function draw() {
    const p = G.player, U = post.U, T = G.time; if (G.state === 'menu' || G.state === 'win' || G.photo) G.ui.menuCam(T.raw);
    hurt = Math.max(0, hurt - T.raw * 2.2); U.time.value = T.t % 1000; U.sense.value = G.sense; U.hurt.value = hurt; U.low.value = damp(U.low.value, G.state === 'dead' ? 1 : p.hp < p.maxHp * .3 ? .55 : 0, 4, T.raw);
    U.rain.value = damp(U.rain.value, G.yard.inside(G.camera.position) ? 0 : G.rain, 2, T.raw); U.slow.value = damp(U.slow.value, slow < .9 ? 1 : 0, 10, T.raw); U.flash.value = G.lightning * G.lightning;
    U.pulse.value = G.sense > .01 ? (U.pulse.value + T.raw * .55) % 1 : 0;
    G.scene.updateMatrixWorld(); G.camera.updateMatrixWorld(); renderer.info.reset();
    guard('prerender', () => G.yard.prerender?.(renderer, G.camera)); guard('gpu', () => G.gpu.update(T.dt)); post.render(); G.gpu.after?.(); G.stats.calls = renderer.info.render.calls; G.stats.tris = renderer.info.render.triangles;
  }
  G.draw = draw;
  function frame(now) {
    requestAnimationFrame(frame); if (document.hidden) { last = now; return; }
    const real = now - last; last = now; const raw = clamp(real / 1000, .001, .05);
    const t0 = performance.now(); if (!G.frozen) { sim(raw); draw(); } G.stats.ms = damp(G.stats.ms, performance.now() - t0, 3, raw);
    acc += real; frames++; if (real > 24) slowFrames++;
    if (acc > 2000) { G.stats.fps = Math.round(frames * 1000 / acc); // авто-разрешение, чтобы держать плавность
      if (slowFrames > frames * .35 && G.state !== 'menu') { if (resScale > .65) { resScale -= .1; resize(); } else if (G.quality > 0) { G.quality--; resScale = .85; resize(); } else if (resScale > .5) { resScale -= .1; resize(); } } acc = frames = slowFrames = 0; }
  }
  await tick('Готово'); sim(1 / 60); draw(); document.getElementById('boot').classList.add('gone'); setTimeout(() => document.getElementById('boot').remove(), 900);
  if (params.has('auto')) G.story.start({ skipIntro: true });
  G.ready = true; requestAnimationFrame(frame);
}
boot().catch((e) => { console.error(e); bootMsg.textContent = 'Не завелось: ' + e.message + '. Нужен свежий браузер с WebGL2.'; });
