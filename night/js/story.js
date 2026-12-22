// Ход ночи: обучение делом, захват зон, набеги, навыки, котельная, рассвет.
import * as THREE from 'three';
import { clamp } from './core.js';
export const PERKS = [
  { id: 'paws', n: 'Мягкие лапы', d: 'Шума вдвое меньше, враги замечают позже.', i: '🐾', f: m => { m.stealth *= .55; } },
  { id: 'spring', n: 'Пружина', d: 'Прыжок выше на четверть.', i: '🦘', f: m => { m.jump *= 1.25; } },
  { id: 'claws', n: 'Наточенные когти', d: 'Удары сильнее на треть.', i: '🗡️', f: m => { m.dmg *= 1.35; } },
  { id: 'wind', n: 'Тыгыдык', d: 'Бег быстрее, выносливости больше.', i: '⚡', f: m => { m.speed *= 1.1; m.stam *= 1.4; } },
  { id: 'nose', n: 'Нюх охотника', d: 'Чутьё держится вдвое дольше.', i: '👃', f: m => { m.focus *= 2; } },
  { id: 'spider', n: 'Бег по стенам', d: 'По стене бежишь почти вдвое дольше.', i: '🧱', f: m => { m.climb *= 1.8; } },
  { id: 'liquid', n: 'Кот есть жидкость', d: 'Окно уворота шире: идеальный уворот проще.', i: '💧', f: m => { m.dodge *= 1.5; } },
  { id: 'echo', n: 'Громкое эхо', d: 'Призраки возвращаются вдвое быстрее.', i: '👻', f: m => { m.echo *= 2; } },
  { id: 'boss', n: 'Авторитет', d: 'В банду помещается ещё двое.', i: '👑', f: m => { m.gang += 2; } },
  { id: 'thick', n: 'Толстая шкура', d: '+40 к здоровью, лечит сейчас.', i: '🛡️', f: (m, G) => { m.hp += 40; G.player.heal(200); } },
];
const NAMES = { garages: 'Гаражи', playground: 'Детская площадка', shop: 'Магазин 24 часа', pipes: 'Теплотрасса', roofs: 'Крыши', kiosk: 'Киоск' };
export function createStory(G) {
  const E = G.events, s = G.saveData, zones = G.yard.zones; const own = {}; let step = null, stepT = 0, cap = null, raidT = 110, raidNow = null, dead = 0, bossOn = false, stats = null, dawned = false, hintT = 0, bossDone = false;
  const baseMods = () => ({ speed: 1, jump: 1, dmg: 1, stam: 1, focus: 1, stealth: 1, climb: 1, dodge: 1, echo: 1, gang: 0, hp: 0 }); G.mods = baseMods(); let hpBase = null;
  const zname = z => z.name && z.name !== z.id ? z.name : NAMES[z.id] || z.id, mine = () => zones.filter(z => own[z.id] === 'player').length;
  const applyPerks = () => { Object.assign(G.mods, baseMods()); hpBase ??= G.player.maxHp; for (const id of run.perks) PERKS.find(p => p.id === id)?.f(G.mods, G); G.player.maxHp = hpBase + G.mods.hp; };
  let run = null; const L = (a) => G.input?.label?.(a) || { jump: 'Пробел', sense: 'ПКМ', act: 'E', attack: 'ЛКМ', mark: 'X', echo: 'R', dodge: 'F', crouch: 'C', sprint: 'Shift' }[a] || a;
  const persist = () => { s.run = { ...run, own: { ...own }, clock: G.clock, lives: G.player.lives, step: step?.id }; G.save(); };
  // шаги обучения: каждый учит одному действию и сразу даёт его применить
  const steps = [
    { id: 'high', t: () => 'Заберись повыше', h: () => `${L('jump')} — прыжок. Держи дольше — выше. Беги на стену и прыгай от неё.`, done: () => G.player.pos.y > 3.4 && G.player.grounded },
    { id: 'sense', t: () => 'Включи кошачье чутьё', h: () => `Держи ${L('sense')}: запахи станут лентами, звуки — волнами сквозь стены.`, done: () => G.sense > .8 && stepT > 1.2 },
    { id: 'smash', t: () => 'Скинь что-нибудь с высоты. Ты же кот', h: () => `${L('attack')} — лапой по горшку или банке. Шум отвлекает врагов.`, on: 'prop:break', alt: () => stepT > 100, pos: () => near(G.props.list.filter(o => o.alive && o.type === 'pot')) },
    { id: 'friend', t: () => 'Найди Мурзика и познакомься', h: () => `Подойди к нему и нажми ${L('act')} или мурлыкни (3). Друзья дерутся рядом.`, on: 'cat:befriended', alt: () => stepT > 150, pos: () => G.ai.cats.find(c => c.name === 'Мурзик' && c.alive)?.pos },
    { id: 'first', t: () => 'Отбей первую территорию', h: () => `Прогони чужаков и удерживай ${L('mark')} у метки. Уворот ${L('dodge')} в последний миг замедляет время.`, done: () => mine() >= 1, pos: () => nearestFoe()?.mark },
    { id: 'echo', t: () => 'Позови своё эхо', h: () => `${L('echo')}: призрак повторит твои последние секунды и отвлечёт врагов. Каждая потерянная жизнь добавляет ещё одного.`, on: 'echo:call' },
    { id: 'war', t: () => `Захвати район: ${mine()} из 4`, h: () => 'Чужие будут приходить отбивать своё. Банда держит оборону сама, но с тобой сильнее.', done: () => mine() >= 4, pos: () => raidNow ? zones.find(z => z.id === raidNow)?.mark : nearestFoe()?.mark },
    { id: 'boiler', t: () => 'Котельная открыта. Спускайся к Котельщику', h: () => 'Он держит тепло всего двора. Соберись: обратно дороги не будет.', enter: () => { G.yard.boss.open(); E.emit('story:boiler'); G.ui.banner('Котельная открыта', 'Из трубы пошёл красный дым'); }, done: () => bossOn, pos: () => G.yard.boss.door },
    { id: 'boss', t: () => 'Потуши Котельщика', h: () => 'Прыгай через волны, роняй на него тяжёлое. Погаснет свет — смотри чутьём.', on: 'boss:dead', pos: () => null },
    { id: 'dawn', t: () => 'Рассвет', h: () => '', enter: win },
  ];
  const near = l => { let b = null, d = 1e9; for (const o of l) { const k = o.pos.distanceTo(G.player.pos); if (k < d) { d = k; b = o; } } return b?.pos; };
  const nearestFoe = () => { let b = null, d = 1e9; for (const z of zones) if (own[z.id] !== 'player') { const k = z.mark.distanceTo(G.player.pos); if (k < d) { d = k; b = z; } } return b; };
  let ev = null; steps.forEach(x => x.on && E.on(x.on, () => { if (step === x) ev = x; }));
  function go(id) { step = steps.find(x => x.id === id) || steps[0]; stepT = 0; ev = null; step.enter?.(); if (G.state === 'play') { G.audio.play('ui_ok', { vol: .4 }); persist(); } }
  const next = () => go(steps[steps.indexOf(step) + 1].id);
  function setOwner(id, who) { own[id] = who; G.yard.setZoneOwner(id, who); }
  function capture(z) { setOwner(z.id, 'player'); E.emit('zone:capture', { id: z.id, by: 'player' }); G.fx.ring?.(z.mark, 0x59ff9a, 9); G.setSlow(.4, 1); G.player.heal(35); stats.zones++; G.ui.banner(zname(z), 'теперь твоя территория'); persist(); setTimeout(() => G.state === 'play' && choose(), 1700); }
  function choose() { const pool = PERKS.filter(p => !run.perks.includes(p.id)); if (!pool.length) return; const three = []; while (three.length < 3 && pool.length) three.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]); G.ui.perks(three, p => { run.perks.push(p.id); applyPerks(); G.toast(p.n, p.i); persist(); }); }
  E.on('zone:cleared', e => { if (own[e.id] !== 'player' && G.state === 'play') G.toast(`Чисто. Метка: держи ${L('mark')}`, '🚩'); });
  E.on('raid:end', e => { raidNow = null; raidT = 120 + Math.random() * 50; const z = zones.find(q => q.id === e.id); if (e.won) { setOwner(e.id, 'scar'); E.emit('zone:capture', { id: e.id, by: 'scar' }); G.ui.banner(zname(z), 'отбита бандой Шрама'); } else { G.ui.banner('Набег отбит', zname(z) + ' остаётся твоей'); G.player.heal(25); } persist(); });
  E.on('player:death', e => { if (dead) return; dead = 3.4; G.state = 'dead'; G.player.lives--; stats.deaths++; G.setSlow(.25, 2.2); G.audio.play('defeat', { vol: .7 }); G.ui.death(G.player.lives, e?.by?.name); });
  E.on('prey:caught', () => { stats.prey++; }); E.on('prop:break', e => { if (e.by === G.player) stats.broken++; }); E.on('cat:befriended', e => { stats.friends++; G.toast(`${e.actor?.name || 'Кот'} теперь с тобой`, '🤝'); }); E.on('cat:defeated', () => { stats.wins++; }); E.on('player:dodge', e => { if (e.perfect) stats.dodges++; });
  E.on('memory', e => e?.text && G.toast(e.text, '🧠')); E.on('boss:phase', e => { G.ui.banner(['', 'Котельщик', 'Он в трубах', 'Свет погас'][e.n] || 'Котельщик', ['', 'хозяин тепла', 'слушай пар и уходи с вентилей', 'настоящего выдаст только чутьё'][e.n] || ''); });
  E.on('boss:dead', () => { bossDone = true; });
  // тайники
  const found = new Set(); (G.yard.secrets || []).forEach((q, i) => G.interact.set('secret' + i, { pos: q.pos, radius: 1.5, label: 'Забрать рыбий скелет', enabled: () => run && !found.has(i), use: () => { found.add(i); q.taken = true; run.secrets = [...found]; G.fx.ring?.(q.pos, 0x55ffe0, 3); G.audio.play('capture', { vol: .5 }); G.toast(`Рыбий скелет ${found.size} из ${G.yard.secrets.length}`, '🐟'); G.player.heal(20); if (found.size % 3 === 0) choose(); persist(); } }));
  (G.yard.water || []).forEach((q, i) => G.interact.set('water' + i, { pos: q.pos, radius: 1.8, label: 'Попить', enabled: () => G.player.stam < G.player.maxStam - 5 || G.player.hp < G.player.maxHp, use: () => { G.player.stam = G.player.maxStam; G.player.heal(6); G.audio.play('drink', { pos: q.pos }); } }));
  const eaten = {}; (G.yard.food || []).forEach((q, i) => G.interact.set('food' + i, { pos: q.pos, radius: 1.8, label: () => q.name || 'Поесть', enabled: () => !(eaten[i] > G.time.t), use: () => { eaten[i] = G.time.t + 90; G.player.hunger = clamp((G.player.hunger || 0) + 35, 0, 100); G.player.heal(18); G.audio.play('eat', { pos: q.pos }); G.toast('Сытость +35', '🍖'); } }));
  function win() { stats.time = G.time.t - stats.t0; setTimeout(() => { zones.forEach(z => setOwner(z.id, 'player')); const r = zones.find(z => z.id === 'roofs'); if (r) { G.player.resetForRespawn(r.mark); G.player.yaw = Math.PI * .5; } G.clock = 6.2; G.state = 'win'; s.wins = (s.wins || 0) + 1; delete s.run; G.save(); G.audio.play('victory', { vol: .9 }); G.ui.win(stats); }, 5200); }
  return {
    PERKS, zones, stats: () => stats, zname, owner: id => own[id] || 'scar', get mine() { return mine(); }, get cap() { return cap; }, get raid() { return raidNow; }, get run() { return run; }, get bossOn() { return bossOn; },
    get objective() { if (!step) return null; const q = step.pos?.(); return { title: step.t(), hint: step.h(), pos: q || null, fresh: stepT < 14 || (stepT % 60) < 8 }; },
    go, next, choose, setOwner,
    start({ skipIntro = false, cont = false } = {}) {
      const c = cont && s.run; run = c ? { perks: c.perks || [], secrets: c.secrets || [] } : { perks: [], secrets: [] }; found.clear(); run.secrets.forEach(i => found.add(i)); G.yard.secrets?.forEach((q, i) => { q.taken = found.has(i); }); stats = { zones: 0, deaths: 0, prey: 0, broken: 0, friends: 0, wins: 0, dodges: 0, t0: G.time.t };
      if (!c) { s.deaths && (s.deaths.length = 0); G.clock = 21; } else G.clock = c.clock > 5 && c.clock < 12 ? 21 : c.clock; G.player.lives = c ? c.lives : 9; zones.forEach(z => setOwner(z.id, c?.own?.[z.id] || 'scar')); bossOn = bossDone = dawned = false; raidNow = null; raidT = 110; dead = 0; hpBase = null; applyPerks(); G.yard.boss.close?.(); G.ai.reset?.(); G.echo.clear();
      G.player.resetForRespawn(G.yard.spawn); G.state = 'play'; G.audio.unlock(); E.emit('story:start'); go(c ? (c.step === 'boss' || c.step === 'dawn' ? 'boiler' : c.step) : 'high'); if (!skipIntro && !c) G.ui.intro();
    },
    respawn() { dead = 0; if (G.player.lives <= 0) { G.player.lives = 9; zones.forEach(z => own[z.id] === 'player' && Math.random() < .5 && setOwner(z.id, 'scar')); G.ui.banner('Десятая жизнь', 'Двор отпустил тебя, но забрал часть территории'); }
      let p = G.yard.spawn, d = 1e9; if (!bossOn) for (const z of zones) if (own[z.id] === 'player') { const k = z.mark.distanceTo(G.player.pos); if (k < d) { d = k; p = z.mark; } } if (bossOn) { bossOn = false; G.yard.boss.open(); p = G.yard.boss.door; go('boiler'); }
      G.player.resetForRespawn(p); G.ai.reset(); G.state = 'play'; E.emit('player:respawn'); persist(); },
    update(dt) {
      if (!step) return; stepT += dt; const p = G.player;
      if (p.alive && (ev === step || step.done?.() || step.alt?.())) next();
      // захват: удерживай метку в центре зоны
      cap = null; for (const z of zones) { if (own[z.id] === 'player') continue; const d = z.mark.distanceTo(p.pos); if (d < 3.2) { const foes = G.ai.aliveEnemiesIn(z); cap = { z, foes, k: z._k || 0 }; if (foes) z._k = Math.max(0, (z._k || 0) - dt * .3); else if (G.input?.held?.('mark') || G.input?.mark || G.params.has('automark')) { z._k = (z._k || 0) + dt / 2.6; if (z._k >= 1) { z._k = 0; capture(z); } } else z._k = Math.max(0, (z._k || 0) - dt * .5); cap && (cap.k = z._k); } }
      if (mine() >= 2 && !raidNow && !bossOn && !bossDone && (raidT -= dt) < 0) { const l = zones.filter(z => own[z.id] === 'player'); const z = l[Math.floor(Math.random() * l.length)]; raidNow = z.id; G.ai.startRaid(z.id); G.ui.banner('Набег!', 'Банда Шрама идёт на «' + zname(z) + '»'); G.audio.play('alarm', { vol: .25 }); }
      if (step.id === 'boiler' && !bossOn && p.pos.distanceTo(G.yard.boss.center) < G.yard.boss.radius * .75) { bossOn = true; G.yard.boss.close(); G.ai.startBoss(); }
      // настроение музыки
      let danger = 0, tension = 0; for (const c of G.ai.cats) if (c.alive && c.faction === 'scar') { const d = c.pos.distanceTo(p.pos); if (d < 26) { tension = Math.max(tension, 1 - d / 26); if (c.state === 'fight' || c.state === 'attack' || c.alert >= 1 || c.target === p) danger = Math.max(danger, 1 - d / 30); } }
      G.audio.mood({ tension, danger, boss: bossOn && !bossDone ? 1 : 0, sense: G.sense, calm: bossDone ? 1 : 0 });
      if (G.clock > 5.8 && G.clock < 12 && !bossDone) { G.clock = 21; run.night = (run.night || 1) + 1; G.ui.banner('Ночь ' + run.night, 'День прошёл под батареей'); }
      if (bossDone) G.clock = G.clock > 12 || G.clock < 4.2 ? 4.2 : Math.min(6.4, G.clock + dt * .22);
    },
    tickDead(raw) { if (dead > 0 && (dead -= raw) <= 0) this.respawn(); },
  };
}
