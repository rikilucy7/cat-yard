// Характеры запахов и поэзия носа.
// id типа = ветка в шейдере (sense_shaders.js). col/col2 — цвет экрана, w — ширина, tau — стойкость (с), low — стелется
export const T = {
  foe: { id: 0, col: [1, .17, .07], col2: [1, .52, .1], w: 1.1, tau: 50, snd: 'sc_foe' },
  friend: { id: 1, col: [.24, 1, .5], col2: [.75, 1, .72], w: 1, tau: 50, snd: 'sc_friend' },
  stray: { id: 0, col: [1, .55, .12], col2: [1, .82, .35], w: .8, tau: 45, snd: 'sc_stray' },
  dog: { id: 2, col: [.46, .27, .13], col2: [.72, .5, .3], w: 2.1, tau: 80, low: 1, snd: 'sc_dog' },
  granny: { id: 3, col: [.76, .5, 1], col2: [1, .82, .96], w: 1.7, tau: 70, snd: 'sc_granny' },
  janitor: { id: 4, col: [.62, .8, 1], col2: [1, 1, 1], w: 1.6, tau: 90, snd: 'sc_janitor' },
  boss: { id: 5, col: [1, .4, .05], col2: [1, .8, .3], w: 2.6, tau: 90, snd: 'sc_boss' },
  mouse: { id: 6, col: [1, .8, .22], col2: [1, .96, .65], w: .9, tau: 26, snd: 'sc_mouse' },
  fish: { id: 7, col: [.35, .92, .92], col2: [.92, 1, 1], w: 1.1, tau: 60, snd: 'sc_fish' },
  trash: { id: 8, col: [.5, .74, .2], col2: [.82, .95, .42], w: 1.2, tau: 60, snd: 'sc_trash' },
  warm: { id: 3, col: [1, .62, .3], col2: [1, .9, .66], w: 1, tau: 60, snd: 'sc_warm' },
  ghost: { id: 1, col: [.5, .85, 1], col2: [.95, 1, 1], w: .8, tau: 12, snd: null },
};
export function typeOf(a, G) {
  const s = (a.id + ' ' + (a.role || '') + ' ' + (a.name || '')).toLowerCase(), k = a.kind;
  if (k === 'echo') return T.ghost; if (k === 'boss') return T.boss; if (k === 'dog') return T.dog;
  if (/mouse|rat|мыш|крыс/.test(s) || k === 'mouse' || k === 'rat') return T.mouse; if (k === 'pigeon' || k === 'prey' || /голуб|pigeon/.test(s)) return T.mouse;
  if (k === 'human') return /люба|granny|бабуш/.test(s) ? T.granny : /петрович|janitor|дворник/.test(s) ? T.janitor : T.warm;
  if (a.faction === 'player' || G.ai?.gang?.includes?.(a)) return T.friend; return a.faction === 'scar' ? T.foe : T.stray;
}
export function typeOfFood(f) { const s = (f.kind + ' ' + f.name).toLowerCase(); return /fish|рыб|сел[её]д|кильк|шпрот|минта|консерв/.test(s) ? T.fish : /trash|мусор|помо|бак|bin/.test(s) ? T.trash : T.warm; }

const NAMED = [[/мурзик/i, 'Селёдка, подвал, страх.'], [/буся/i, 'Сметана, чистый подоконник, любопытство.'], [/шрам/i, 'Ржавчина, старые драки, холодная власть.'], [/рыжик|бандит/i, 'Чужая колбаса, гаражная пыль, азарт.'], [/полкан/i, 'Мокрая шерсть, цепь, верность.'], [/люба/i, 'Сдоба, сирень, корвалол. Доброта.'], [/петрович/i, 'Хлорка, махорка, берёзовая метла.'], [/котельщик/i, 'Гарь, железо, давняя злоба.']];
const TRAIT = { coward: ['Пыль чердака, дрожь, оглядка.', 'Валенки, темнота, страх.'], psycho: ['Горелая проводка, бессонница.', 'Искры, злость, пустая миска.'], trickster: ['Валерьянка, враньё, лунный свет.', 'Чужой порог, смешок, мята.'], brute: ['Мокрый кирпич, тяжёлая лапа.', 'Угольная яма, рваное ухо.'], sniper: ['Жесть крыш, терпение, ветер.', 'Голубиный пух, высота, тишина.'], thief: ['Чужая колбаса, спешка.', 'Форточка, котлета, азарт.'], boss: ['Ржавчина, холодная власть.'], normal: ['Картон, дождь, упрямство.', 'Тёплый капот, бензин, скука.', 'Лавочка, семечки, двор.', 'Сырая земля, старый подвал.'] };
const TYPE = { friend: 'Своя шерсть, молоко, дом.', dog: 'Мокрая шерсть, кость, лай.', granny: 'Сдоба, сирень, старые письма.', janitor: 'Хлорка, махорка, утро.', boss: 'Гарь, железо, злоба.', mouse: 'Зерно, спешка, крошечное сердце.', warm: 'Кофе, табак, чужое тепло.', ghost: 'Ты сам. Минуту назад.', foe: 'Чужая метка, злость.', stray: 'Чужой, но не враг.' };
const FOOD = [[/рыб|сел[её]д|кильк|шпрот|минта/i, 'Море, которого ты не видел.'], [/молок|сметан/i, 'Белое, тёплое, из детства.'], [/мусор|бак|помо/i, 'Вчерашний суп, картошка, тайна.'], [/колбас|сосис|мяс|котлет|курин|шаур/i, 'Чеснок, дым, счастье.']];
const key = (t) => Object.keys(T).find(k => T[k] === t), hash = (s) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;
const fem = (n) => /[ая]$/i.test(n) && !/(сёма|сема|гоша|кеша|тёма|тема|лёва|лева|никита|кузя|боня|дядя|паша|миша|саша|жора)$/i.test(n);
const PREY = { mouse: 'Мышь', rat: 'Крыса', pigeon: 'Голубь' };
export function describe(a, t, age, wash, d, G) {
  const kind = a.kind === 'prey' ? a.pk : a.kind, name = a.name || PREY[kind] || 'Кто-то', k = key(t), n = NAMED.find(([r]) => r.test(name)), l = TRAIT[a.trait], notes = kind === 'pigeon' ? 'Пух, крошки, высота.' : n ? n[1] : l && t !== T.friend ? l[hash(name) % l.length] : TYPE[k] || '';
  const m = Math.round(age * .8), f = fem(name); // секунда игры ≈ 0,8 минуты часов двора
  const when = t === T.ghost ? '' : d < 7 ? (a.windup > 0 ? 'Готовится ударить!' : 'Совсем рядом.') : m < 1 ? (f ? 'Только что прошла.' : 'Только что прошёл.') : (f ? 'Прошла ' : 'Прошёл ') + (m === 1 ? 'минуту' : m + ' ' + plural(m, 'минуту', 'минуты', 'минут')) + ' назад.';
  return { title: name, text: [notes, when, wash > .5 ? 'Дождь почти смыл след.' : G.wet > .8 && t === T.dog ? 'Мокрое пахнет громче.' : ''].filter(Boolean).join(' ') };
}
export const describeFood = (f, t) => ({ title: f.name || 'Еда', text: (FOOD.find(([r]) => r.test((f.name || '') + ' ' + f.kind))?.[1] || (t === T.fish ? FOOD[0][1] : t === T.trash ? FOOD[2][1] : 'Тепло, сытость, чья-то кухня.')) });
export const describeSecret = (s) => ({ title: s.name || 'Рыбий скелет', text: 'Серебро, соль, старая тайна. Нить тянется вверх.' });
