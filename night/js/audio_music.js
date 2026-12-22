// Генеративная музыка двора: даб/трип-хоп, ре минор, 82 BPM. Слои сменяются по границе такта.
const BPM = 82, STEP = 60 / BPM / 4, BAR = STEP * 16;
const rngOf = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const PROG = [38, 38, 34, 31, 38, 29, 31, 33];           // Dm Dm Bb Gm Dm F Gm A: бас
const STAB = [62, 62, 58, 67, 62, 65, 67, 57];
const BOSS = [38, 38, 39, 38, 38, 34, 39, 33];           // фригийская ступень: ми-бемоль давит
const WIN = [[38, [62, 66, 69, 73]], [31, [62, 67, 71, 74]], [35, [62, 66, 71, 73]], [33, [61, 64, 69, 73]]];
const MOTIF = [[2, 74], [5, 77], [8, 76], [11, 69], [16, 74]]; // ре фа ми ля ре
const LINES = [[[0, 69], [6, 74], [8, 76], [12, 78]], [[0, 79], [6, 78], [8, 74]], [[0, 74], [6, 78], [8, 81], [12, 78]], [[0, 76], [6, 73], [8, 69]]];

export function createMusic({ ctx, bank, out, wet }) {
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  // даб-эхо: пунктирная восьмая, каждый повтор глуше
  const dIn = G(1), dl = ctx.createDelay(1.5), fb = G(.52), lp = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter(); dl.delayTime.value = STEP * 3; lp.type = 'lowpass'; lp.frequency.value = 1700; hp.type = 'highpass'; hp.frequency.value = 260;
  dIn.connect(dl); dl.connect(lp); lp.connect(hp); hp.connect(fb); fb.connect(dl); hp.connect(G(.55, out)); hp.connect(G(.2, wet));
  const bus = {}; for (const k of ['groove', 'calm', 'tension', 'danger', 'boss', 'win']) bus[k] = G(0, out);
  const vinyl = G(0, out); let vsrc = null;
  const L = { tension: 0, danger: 0, boss: 0, calm: 1, win: 0 }, on = { ...L };
  let bar = 0, tBar = -1, ev = [], ei = 0, live = 0; const stat = { events: 0, skipped: 0, mode: 'calm' };

  function hit(name, t, vol, o = {}) {
    const all = bank.get(name); if (!all || !all.length || vol < .01) return; if (live >= 16 && (o.low || live >= 20)) { stat.skipped++; return; }
    let i = o.i ?? Math.floor(Math.random() * all.length), rate = o.rate || 1;
    if (o.note) { let best = 99; all.forEach((b, k) => { const d = Math.abs(o.note - b.root); if (b && d < best) { best = d; i = k; } }); if (!all[i]) return; rate = 2 ** ((o.note - all[i].root) / 12); }
    if (!all[i]) return;
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = all[i].buf; s.playbackRate.value = rate; t = Math.max(t, ctx.currentTime);
    g.gain.setValueAtTime(vol * all[i].lv, t); let end = t + all[i].buf.duration / rate; if (o.dur && t + o.dur < end) { g.gain.setValueAtTime(vol * all[i].lv, t + o.dur); g.gain.linearRampToValueAtTime(0, t + o.dur + .06); end = t + o.dur + .07; }
    s.connect(g); let n = g; if (o.pan && ctx.createStereoPanner) { n = ctx.createStereoPanner(); n.pan.value = o.pan; g.connect(n); }
    n.connect(bus[o.bus || 'groove']); if (o.echo) { const e = G(o.echo, dIn); n.connect(e); } if (o.wet) { const e = G(o.wet, wet); n.connect(e); }
    s.start(t); s.stop(end); live++; stat.events++; s.onended = () => { live--; n.disconnect(); g.disconnect(); };
  }
  const add = (s, name, vol, o) => ev.push({ s, name, vol, o });

  function compose(n) { // партитура одного такта
    ev = []; ei = 0; const r = rngOf(n * 7919 + 13), c = n % 8, q = (a, b) => a + (b - a) * r(), p = (k) => r() < k;
    if (on.win > .5) {
      const [b, ch] = WIN[n % 4]; for (const m of ch.slice(0, 3)) add(0, 'm_pad', .34, { note: m - 12, bus: 'win', wet: .3 });
      add(0, 'm_bass', .75, { note: b, bus: 'win' }); add(10, 'm_bass', .5, { note: b + 7, bus: 'win' });
      [0, 2, 4, 6, 8, 10, 12, 14].forEach((s, i) => { if (p(.82)) add(s, 'm_piano', q(.3, .46), { note: ch[[0, 1, 2, 3, 2, 1, 3, 2][i]], bus: 'win', echo: .12, wet: .18, dur: 1.6, low: 1 }); });
      for (const [s, m] of LINES[n % 4]) add(s, s % 8 === 0 ? 'm_acc' : 'm_accS', .42, { note: m, bus: 'win', wet: .35, dur: s % 8 === 0 ? 1.1 : .5 });
      add(0, 'm_kick', .5, { bus: 'win' }); add(10, 'm_kick', .35, { bus: 'win' }); for (const s of [4, 12]) add(s, 'm_snare', .32, { bus: 'win' }); for (const s of [0, 8]) add(s, 'm_brush', .6, { bus: 'win' }); for (let s = 2; s < 16; s += 4) add(s, 'm_shaker', .7, { bus: 'win' });
    } else if (on.boss > .5) {
      const b = BOSS[c], B = { bus: 'boss' };
      for (const s of [0, 4, 8, 12]) add(s, 'm_anvil', s % 8 ? .5 : .85, { ...B, wet: .25, pan: s % 8 ? .35 : -.3 });
      for (const s of [0, 6, 8, 14, 15]) add(s, 'm_tom', s % 8 ? .6 : 1, { ...B, i: s === 15 ? 1 : 0, wet: .1 }); for (const s of [4, 12]) add(s, 'm_snare2', .75, { ...B, wet: .15 });
      if (c % 4 === 3) for (const s of [9, 10, 11, 13, 14, 15]) add(s, 'm_snare2', .22 + s * .02, B);
      for (const [s, m] of [[0, 0], [3, 0], [6, 12], [8, 0], [11, 1], [14, -2]]) add(s, 'm_bassd', .6, { note: b + m, ...B, dur: .28 });
      add(0, 'm_choir', .85, { note: b, ...B, wet: .5 }); add(0, 'm_choir', .6, { note: b + 7, ...B, wet: .5 }); if (c % 2) add(8, 'm_choir', .4, { note: b + 12, ...B, wet: .6 });
      if (c % 4 === 0) for (const [s, m] of MOTIF) for (const k of [-24, -12]) add(s, 'm_piano', .6, { note: m + k, ...B, wet: .3 });
      for (let s = 2; s < 16; s += 4) add(s, 'm_hat', .8, B);
    } else {
      const b = PROG[c], T = on.tension, D = on.danger, drop = c === 7 && D < .5; // в 8-м такте ударные проваливаются в эхо
      if (D > .5) { // бой: всё вдвое чаще
        const O = { bus: 'danger' }; for (const s of c % 2 ? [0, 3, 8, 11, 13] : [0, 3, 6, 8, 11]) add(s, 'm_kick', s ? .75 : 1, O); for (const s of [2, 6, 10, 14]) add(s, 'm_snare2', s % 4 === 2 ? .62 : .5, O); for (const s of [5, 9, 15]) if (p(.6)) add(s, 'm_snare', .2, O);
        for (let s = 0; s < 16; s++) add(s, s % 8 === 7 ? 'm_hatO' : 'm_hat', s % 2 ? .45 : .8, { ...O, pan: .2, low: 1 });
        for (const [s, m] of c % 2 ? [[0, 0], [2, 0], [4, 12], [6, 0], [8, 6], [10, 5], [12, 3], [14, 0]] : [[0, 0], [2, 0], [3, 12], [6, 0], [8, 0], [10, 3], [11, 0], [14, -2]]) add(s, 'm_bassd', .72, { note: b + m, ...O, dur: .2 });
        add(0, 'm_stab', .5, { note: STAB[c], ...O, echo: .3 }); add(7, 'm_stab', .4, { note: STAB[c], ...O, echo: .3 }); if (c % 4 === 3) for (const s of [12, 13, 14, 15]) add(s, 'm_tom', .5 + (s - 12) * .1, { ...O, i: s % 2 });
        add(0, 'm_trem', .7, { note: b + 12, ...O, wet: .15 });
      } else {
        if (!drop) { add(0, 'm_kick', .85); add(10, 'm_kick', .6); if (c % 2) add(7, 'm_kick', .4); for (const s of [4, 12]) add(s, 'm_snare', q(.5, .62), { wet: .12, echo: s === 12 && p(.3) ? .5 : 0 }); if (p(.4)) add(15, 'm_snare', .13); }
        else { add(0, 'm_kick', .8); add(4, 'm_snare', .6, { echo: .8 }); }
        add(0, 'm_brush', .7, { pan: -.25 }); add(8, 'm_brush', .6, { pan: -.25 }); for (let s = 2; s < 16; s += 4) add(s, 'm_shaker', q(.5, .8), { pan: .3, low: 1 });
        const B = [[[0, 0, .9], [7, 0, .5], [10, 7, .7]], [[0, 0, .9], [3, 0, .4], [8, 10, .6], [14, 7, .6]], [[0, 0, .9], [6, 12, .5], [10, 0, .7], [13, -2, .45]]][Math.floor(r() * 3)];
        for (const [s, m, v] of B) add(s, 'm_bass', v, { note: b + m, dur: s ? .9 : 1.15 });
        if (T > .3) { const O = { bus: 'tension' }; add(0, 'm_trem', .8, { note: 38, ...O, wet: .2 }); add(0, 'm_trem', .45, { note: c % 2 ? 51 : 50, ...O }); for (let s = 0; s < 16; s += 2) add(s, 'm_hat', s % 4 ? .7 : .4, { ...O, pan: .25, low: 1 }); for (const s of [3, 6, 11]) add(s, 'm_rim', .6, { ...O, pan: -.4, echo: .25 }); if (p(.45)) for (const m of [74, 75]) add(10, 'm_piano', .22, { note: m, ...O, echo: .5, wet: .4 }); for (const s of [8, 11]) add(s, 'm_tom', .3, { ...O, i: 0 }); }
        const O = { bus: 'calm' };
        if (c % 4 === 0 && (c === 0 || p(.5))) for (const [s, m] of MOTIF) add(s, 'm_piano', q(.42, .55), { note: m - (c ? 12 : 0), ...O, echo: .35, wet: .35 });
        else if (p(.5)) add([3, 6, 11][Math.floor(r() * 3)], 'm_piano', q(.25, .4), { note: STAB[c] + [0, 3, 7, 10][Math.floor(r() * 4)], ...O, echo: .45, wet: .4 });
        if (c === 2 || c === 5) { add(4, 'm_acc', .3, { note: c === 2 ? 69 : 72, ...O, wet: .7, echo: .15, pan: -.5 }); add(12, 'm_acc', .22, { note: c === 2 ? 65 : 69, ...O, wet: .7, pan: -.5 }); }
        if (c === 3 || c === 6) for (const [s, m] of [[8, 74], [10, 72], [12, 70], [14, 69]]) add(s, 'm_accS', .24, { note: m, ...O, wet: .7, pan: -.5 });
        if (p(.6)) add(6, 'm_stab', .42, { note: STAB[c], ...O, echo: .5, pan: .2 }); if (p(.4)) add(14, 'm_stab', .32, { note: STAB[c], ...O, echo: .6, pan: .2 });
      }
    }
    ev.sort((a, b) => a.s - b.s);
  }
  function latch(t, force) { // переход слоёв на границе такта
    const was = stat.mode; Object.assign(on, L); stat.mode = L.win > .5 ? 'win' : L.boss > .5 ? 'boss' : L.danger > .5 ? 'danger' : L.tension > .3 ? 'tension' : 'calm'; const m = stat.mode, set = (g, v, k = .35) => { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(v, t, v ? .04 : k); };
    set(bus.groove, m === 'calm' || m === 'tension' ? .85 : 0); set(bus.calm, m === 'calm' ? .9 * L.calm : m === 'tension' ? .35 : 0); set(bus.tension, m === 'tension' ? .5 + .5 * L.tension : 0); set(bus.danger, m === 'danger' ? .7 + .2 * L.danger : 0); set(bus.boss, m === 'boss' ? .82 : 0); set(bus.win, m === 'win' ? .95 : 0); vinyl.gain.setTargetAtTime(m === 'win' ? .5 : m === 'boss' ? .4 : 1, t, .5);
    if (was !== m && (m === 'danger' || m === 'boss') || force) { hit('m_tom', t, .8, { bus: m, i: 0, wet: .4 }); hit('m_hatO', t, .9, { bus: m, wet: .3 }); }
  }
  const urgent = () => { const m = L.boss > .5 ? 'boss' : L.danger > .5 ? 'danger' : ''; return m && m !== stat.mode && stat.mode !== 'boss'; };
  let step8 = false;
  return {
    stat, BAR, get live() { return live; }, set(o) { for (const k in o) if (k in L) L[k] = o[k]; },
    // вызывать часто: ставит ноты до момента until (упреждение)
    schedule(until) {
      const now = ctx.currentTime; if (!bank.has('m_kick')) return;
      if (!vsrc && bank.has('m_vinyl')) { const v = bank.get('m_vinyl')[0]; vsrc = ctx.createBufferSource(); vsrc.buffer = v.buf; vsrc.loop = true; const g = G(v.lv, vinyl); vsrc.connect(g); vsrc.start(); }
      if (tBar < 0) { tBar = now + .08; latch(tBar); compose(bar); }
      if (tBar + BAR < now - .3) { tBar = now + .05; bar++; latch(tBar); compose(bar); step8 = false; } // вкладка спала: не догоняем
      for (;;) {
        if (!step8 && tBar + STEP * 8 < until) { step8 = true; if (urgent()) { while (ei < ev.length && ev[ei].s < 8) play1(); tBar += STEP * 8; bar += 8 - bar % 8; latch(tBar, true); compose(bar); step8 = false; continue; } } // бой врывается с середины такта
        while (ei < ev.length && at(ev[ei].s) < until) play1();
        if (tBar + BAR < until) { while (ei < ev.length) play1(); tBar += BAR; bar++; step8 = false; latch(tBar); compose(bar); } else break;
      }
    },
  };
  function at(s) { return tBar + (s + (s % 2 && on.boss < .5 && on.danger < .5 ? .2 : 0)) * STEP; }
  function play1() { const e = ev[ei++]; hit(e.name, at(e.s) + Math.random() * .006, e.vol * (.93 + Math.random() * .14), e.o); }
}
