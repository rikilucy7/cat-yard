// Ввод: клавиатура+мышь, геймпад, тач → единые действия. Раскладка по e.code (русская не мешает).
import { clamp } from './core.js';
const KEY = { Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'crouch', ControlLeft: 'crouch', KeyQ: 'sense', KeyF: 'dodge', KeyE: 'act', KeyG: 'grab', KeyX: 'mark', KeyR: 'echo', KeyV: 'groom', Digit1: 'meow1', Digit2: 'meow2', Digit3: 'meow3', Digit4: 'meow4' };
const PAD = { 0: 'jump', 1: 'dodge', 2: 'attack', 3: 'act', 4: 'crouch', 5: 'pounce', 6: 'sense', 7: 'sprint', 10: 'mark', 11: 'echo', 12: 'meow1', 13: 'meow2', 14: 'meow3', 15: 'meow4' };
const LABEL = {
  kb: { jump: 'Пробел', sprint: 'Shift', crouch: 'C', attack: 'ЛКМ', sense: 'Q', dodge: 'F', act: 'E', grab: 'G', mark: 'X', echo: 'R', groom: 'V', map: 'Tab', pause: 'Esc', pounce: 'C + ЛКМ', meow: '1–4' },
  pad: { jump: 'A', sprint: 'RT', crouch: 'LB', attack: 'X', sense: 'LT', dodge: 'B', act: 'Y', grab: 'RB', mark: 'L3', echo: 'R3', groom: 'LB + Y', map: 'Back', pause: 'Start', pounce: 'RB', meow: 'D-pad' },
  touch: { jump: '⤒', sprint: 'стик до упора', crouch: '⤓', attack: '🐾', sense: '👁', dodge: '↷', act: '✋', grab: '✋', mark: '✋', echo: '👻', groom: '👅', map: '🗺', pause: 'II', pounce: '⤓ + 🐾', meow: '🗣' },
};
export function createInput(G) {
  const cv = G.canvas, real = () => performance.now() / 1000, now = () => I.clock, keys = new Set(), src = { kb: new Set(), pad: new Set(), touch: new Set() }, t0 = new Map(), tR = new Map();
  let mx = 0, my = 0, px = 0, py = 0, uiEsc = 0, lastTap = {}, padPrev = [], tMove = { x: 0, y: 0 };
  const I = {
    clock: 100, device: G.touch ? 'touch' : 'kb', move: { x: 0, y: 0, len: 0 }, look: { x: 0, y: 0 }, lookIdle: 9, tapDodge: 0,
    label: (a) => LABEL[I.device][a] || a,
    down: (a) => src.kb.has(a) || src.pad.has(a) || src.touch.has(a),
    // нажатие с буфером: сработает, если нажали не позже buf секунд назад; use=true гасит
    pressed(a, buf = .12, use = true) { const t = t0.get(a); if (t === undefined || now() - t > buf) return false; if (use) t0.delete(a); return true; },
    released(a) { const t = tR.get(a); if (t === undefined || now() - t > .1) return false; tR.delete(a); return true; },
    held: (a) => I.down(a) ? now() - (I.since.get(a) || now()) : 0, since: new Map(),
    clear() { t0.clear(); tR.clear(); for (const k in src) src[k].clear(); keys.clear(); mx = my = 0; tMove.x = tMove.y = 0; },
    press(dev, a) { if (!I.down(a)) { I.since.set(a, now()); } if (!src[dev].has(a)) t0.set(a, now()); src[dev].add(a); setDev(dev); },
    release(dev, a) { if (src[dev].delete(a) && !I.down(a)) tR.set(a, now()); },
    setTouchMove(x, y) { tMove.x = x; tMove.y = y; }, addLook(x, y) { mx += x; my += y; },
    // раз в кадр из игрока
    poll(raw) { I.clock += raw;
      let x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0), y = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0); let l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      if (Math.hypot(px, py) > .01) { x = px; y = py; } if (Math.hypot(tMove.x, tMove.y) > .01) { x = tMove.x; y = tMove.y; } I.move.x = x; I.move.y = y; I.move.len = Math.min(1, Math.hypot(x, y));
      const sens = G.saveData?.sens ?? 1, inv = G.saveData?.invY ? -1 : 1, rx = I._rx || 0, ry = I._ry || 0; I.look.x = (mx * .0024 + rx * raw * 3.3) * sens; I.look.y = (my * .0021 + ry * raw * 2.3) * sens * inv; I.lookIdle = Math.abs(I.look.x) + Math.abs(I.look.y) > .0008 ? 0 : I.lookIdle + raw; mx = my = 0;
    },
  };
  function setDev(d) { if (I.device !== d) { I.device = d; G.events.emit('input:device', d); } }
  const pause = () => { if (real() - uiEsc < .3) return; uiEsc = real(); G.events.emit('ui:pause'); }, map = () => { G.events.emit('ui:map'); };
  const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '');
  addEventListener('keydown', (e) => {
    if (typing(e)) return; if (e.code === 'Escape') return pause(); if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) map(); return; }
    if (e.metaKey || G.state !== 'play') return; if (KEY[e.code] || e.code.startsWith('Arrow')) e.preventDefault(); if (e.repeat) return; setDev('kb'); keys.add(e.code);
    if (KEY[e.code]) I.press('kb', KEY[e.code]); if (e.code === 'KeyA' || e.code === 'KeyD') { if (real() - (lastTap[e.code] || -9) < .24) t0.set('dodge', now()); lastTap[e.code] = real(); }
  });
  addEventListener('keyup', (e) => { keys.delete(e.code); const a = KEY[e.code]; if (a && !Object.keys(KEY).some(k => KEY[k] === a && keys.has(k))) I.release('kb', a); });
  addEventListener('blur', () => I.clear());
  const MB = { 0: 'attack', 1: 'dodge', 2: 'sense' };
  cv.addEventListener('mousedown', (e) => {
    if (G.state !== 'play' || e.sourceCapabilities?.firesTouchEvents) return; e.preventDefault(); G.audio?.unlock?.();
    if (!G.touch && document.pointerLockElement !== cv) { try { cv.requestPointerLock({ unadjustedMovement: false })?.catch?.(() => { }); } catch { } if (!I.wasLocked) { I.wasLocked = true; if (e.button === 0) return; } } I.press('kb', MB[e.button]);
  });
  addEventListener('mouseup', (e) => { if (MB[e.button]) I.release('kb', MB[e.button]); });
  addEventListener('contextmenu', (e) => { if (G.state === 'play') e.preventDefault(); });
  addEventListener('mousemove', (e) => { if (G.state !== 'play') return; const lock = document.pointerLockElement === cv; if (lock || e.buttons) { const m = 220; mx += clamp(e.movementX, -m, m); my += clamp(e.movementY, -m, m); if (Math.abs(e.movementX) > 1 && I.device !== 'touch') setDev('kb'); } });
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === cv) { I.locked = true; return; } if (I.locked) { I.locked = false; I.clear(); I.wasLocked = false; uiEsc = real(); } });
  // геймпад опрашиваем всегда: пауза и меню должны работать и вне игры
  const curve = (x, y) => { const l = Math.hypot(x, y); if (l < .16) return [0, 0]; const k = Math.min(1, (l - .16) / .8); return [x / l * k, y / l * k]; };
  function pad() {
    requestAnimationFrame(pad); const gp = navigator.getGamepads && [...navigator.getGamepads()].find(p => p && p.connected && p.mapping === 'standard'); if (!gp) return;
    const play = G.state === 'play', b = gp.buttons.map((q, i) => i === 6 || i === 7 ? q.value > .35 : q.pressed);
    const [lx, ly] = curve(gp.axes[0], gp.axes[1]); let [rx, ry] = curve(gp.axes[2], gp.axes[3]); const rl = Math.hypot(rx, ry); rx *= rl; ry *= rl; if (lx || ly || rx || ry) setDev('pad');
    px = play ? lx : 0; py = play ? -ly : 0; I._rx = play ? rx : 0; I._ry = play ? ry : 0;
    b.forEach((v, i) => { const was = padPrev[i]; if (v === was) return; if (v) setDev('pad'); if (i === 9 && v) pause(); else if (i === 8 && v) map(); else if (PAD[i]) { if (v && play) { let a = PAD[i]; if (a === 'act' && b[4]) a = 'groom'; I.press('pad', a); if (a === 'pounce') t0.set('grab', now()); } else if (!v) { I.release('pad', PAD[i]); if (i === 3) I.release('pad', 'groom'); } } if (v && !play) { const n = { 0: 'ok', 1: 'back', 12: 'up', 13: 'down', 14: 'left', 15: 'right' }[i]; if (n) G.events.emit('ui:nav', n); } });
    if (!play) { const n = Math.abs(gp.axes[1]) > .6 ? (gp.axes[1] > 0 ? 'down' : 'up') : Math.abs(gp.axes[0]) > .6 ? (gp.axes[0] > 0 ? 'right' : 'left') : ''; if (n !== I._nav && n) G.events.emit('ui:nav', n); I._nav = n; }
    padPrev = b;
  }
  if (navigator.getGamepads) requestAnimationFrame(pad);
  if (G.touch) touchUI(G, I);
  return I;
}

function touchUI(G, I) {
  const st = document.createElement('style'); st.textContent = `
  .touch{position:absolute;inset:0;pointer-events:none;user-select:none;-webkit-user-select:none;touch-action:none;display:none;z-index:3}.touch.on{display:block}
  .touch .pad{position:absolute;inset:0;pointer-events:auto;touch-action:none}
  .touch b{position:absolute;width:var(--s,64px);height:var(--s,64px);right:calc(var(--x)*1px + env(safe-area-inset-right));bottom:calc(var(--y)*1px + env(safe-area-inset-bottom));border-radius:50%;pointer-events:auto;touch-action:none;display:grid;place-items:center;background:rgba(10,18,34,.42);border:1.5px solid rgba(190,220,255,.35);color:#e9f3ff;font:600 calc(var(--s,64px)*.38)/1 system-ui;transition:transform .08s,background .1s,opacity .2s}
  .touch b svg{width:52%;height:52%;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}.touch b.d{transform:scale(.9);background:rgba(255,166,64,.5);border-color:#ffc27a}.touch b.off{opacity:0;pointer-events:none}
  .touch .st{position:absolute;width:124px;height:124px;margin:-62px;border-radius:50%;border:2px solid rgba(190,220,255,.28);background:rgba(10,18,34,.22);opacity:0;transition:opacity .15s}.touch .st i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px;border-radius:50%;background:rgba(210,230,255,.45)}`;
  const root = document.createElement('div'); root.className = 'touch'; const pad = document.createElement('div'); pad.className = 'pad'; const stick = document.createElement('div'); stick.className = 'st'; const nub = document.createElement('i'); stick.append(nub); root.append(st, pad, stick);
  const S = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`, B = [
    ['jump', 26, 34, 82, S('<path d="M12 20V5M5 11l7-7 7 7"/>')], ['attack', 122, 26, 72, S('<path d="M6 4c0 6 1 11 3 16M12 3c0 6 .5 12 1 18M18 4c0 6-1 11-2 16"/>')], ['dodge', 34, 130, 60, S('<path d="M4 15c3-8 11-9 15-3M19 5v7h-7"/>')], ['crouch', 108, 112, 58, S('<path d="M12 4v13M5 11l7 7 7-7M5 21h14"/>')],
    ['sense', 30, 204, 56, S('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>')], ['act', 190, 92, 62, S('<path d="M8 12V6a1.6 1.6 0 013 0v5M11 11V4.6a1.6 1.6 0 013 0V11M14 11V6a1.6 1.6 0 013 0v8c0 4-2 6.500-5.500 6.500S6.500 18 5 14.500c-.6-1.600 1.400-2.500 3-.500"/>')], ['echo', 200, 24, 46, S('<path d="M5 21V11a7 7 0 0114 0v10l-3-2-2 2-2-2-2 2-2-2z"/>')], ['meow1', 104, 190, 46, S('<path d="M4 5h16v11H11l-5 4v-4H4z"/>')]];
  const el = {}; for (const [a, x, y, s, h] of B) { const b = document.createElement('b'); b.innerHTML = h; b.style.cssText = `--x:${x};--y:${y};--s:${s}px`; root.append(b); el[a] = b; const off = (e) => { b.classList.remove('d'); I.release('touch', a); if (a === 'act') { I.release('touch', 'grab'); I.release('touch', 'mark'); } }; b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); b.classList.add('d'); G.audio?.unlock?.(); const c = G.story?.cap; if (a === 'act' && c && !c.foes) I.press('touch', 'mark'); else if (a === 'act' && !G.player?.interactTarget) I.press('touch', 'grab'); else I.press('touch', a); }); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); }
  let sid = null, ox = 0, oy = 0, lid = null, lx = 0, ly = 0; const R = 56;
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); I.press('touch', '_'); I.release('touch', '_'); pad.setPointerCapture(e.pointerId); if (e.clientX < innerWidth / 2 && sid === null) { sid = e.pointerId; ox = e.clientX; oy = e.clientY; stick.style.left = ox + 'px'; stick.style.top = oy + 'px'; stick.style.opacity = 1; nub.style.transform = ''; } else if (lid === null) { lid = e.pointerId; lx = e.clientX; ly = e.clientY; } });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === sid) { let x = e.clientX - ox, y = e.clientY - oy; const l = Math.hypot(x, y); if (l > R * 1.5) { ox += x * (1 - R * 1.5 / l); oy += y * (1 - R * 1.5 / l); stick.style.left = ox + 'px'; stick.style.top = oy + 'px'; } const k = l > R ? R / l : 1; x *= k; y *= k; nub.style.transform = `translate(${x}px,${y}px)`; const n = Math.hypot(x, y) / R; if (n < .14) I.setTouchMove(0, 0); else I.setTouchMove(x / R, -y / R); if (l > R * 1.32) I.press('touch', 'sprint'); else if (l < R * 1.1) I.release('touch', 'sprint'); } else if (e.pointerId === lid) { I.addLook((e.clientX - lx) * 2.6, (e.clientY - ly) * 2.2); lx = e.clientX; ly = e.clientY; } });
  const end = (e) => { if (e.pointerId === sid) { sid = null; stick.style.opacity = 0; I.setTouchMove(0, 0); I.release('touch', 'sprint'); } if (e.pointerId === lid) lid = null; }; pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  G.uiRoot.append(root); let on = false; const chk = () => { const v = G.state === 'play'; if (v !== on) { on = v; root.classList.toggle('on', v); if (!v) I.clear(); } if (v) el.act.classList.toggle('off', !((G.story?.cap && !G.story.cap.foes) || G.player?.interactTarget || G.player?.canGrab || G.player?.carrying)); }; setInterval(chk, 120); I.touchRoot = root;
}
