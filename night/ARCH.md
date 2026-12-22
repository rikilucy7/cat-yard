# «Дворовый Кот: Ночь» — контракт модулей

3D-игра от третьего лица. Ты кот в огромном ночном дворе панелек. Браузер, без сборки, без сети: three.js 0.188 (`import * as THREE from 'three'`), Rapier 0.21 через `G.phys`, `three/bgu` = BufferGeometryUtils. Никаких внешних файлов, шрифтов, текстур, CDN: ВСЁ процедурно (canvas-текстуры, шейдеры, WebAudio). Тексты русские, имена персонажей: Мурзик, Буся, Шрам, Рыжик-Бандит, пёс Полкан, бабушка Люба, дворник Петрович.

**Масштаб: 1 единица = 0,5 м.** Y вверх. Кот: длина тела ~1, холка ~0,55, радиус коллайдера 0,28. Человек 3,4. Машина 9x3,6x3. Девятиэтажка ~54 в высоту. Двор ~170x170, центр (0,0,0), земля y=0 плоская (бордюры 0,25 и т. п. коллайдерами).
Скорости: шаг 3, бег 8, рывок 13 ед/с. Прыжок кота вверх ~4, гравитация 26. «Вперёд» у всех моделей = +Z локально; yaw = atan2(dir.x, dir.z).

Качество: `G.quality` 0 (телефон) / 1 / 2. Цель 60 к/с на MacBook M4 в 1440p, ≤ 350 draw calls, ≤ 900 тыс. треугольников, ≤ 8 точечных ламп без теней + 1 направленный свет с тенью. Инстансинг и слияние геометрии обязательны. В update() не создавать объекты без нужды.

Свет линейный HDR, тонмап (ACES) и блум делает main (post.js): неон/лампы/глаза = emissive или MeshBasicMaterial с цветом > 1 (2…8). Ночь должна быть КИНО: контраст тёплых окон/фонарей и холодной луны, туман, мокрый асфальт. Но игрок всегда читается: не чернота.

## Общий объект G (передаётся в каждый createX(G))
- `G.THREE, G.scene, G.camera, G.renderer, G.quality, G.touch (bool), G.rng (сид), G.canvas, G.uiRoot`
- `G.overlay` — отдельная THREE.Scene, рисуется ПОВЕРХ кадра после цветокоррекции, без глубины: чутьё, метки сквозь стены.
- `G.phys` — см. js/core.js (addBox, addCylinder, addMesh, addBody, raycast, los, createCharacter). surface: concrete|asphalt|grass|metal|wood|glass|cloth|water|gravel. Точные сигнатуры ЧИТАЙ в core.js.
- `G.events` on/emit. `G.actors` — массив живых существ (см. ниже). `G.combat.strike(from,o)` — core.js.
- `G.state`: 'menu'|'play'|'pause'|'dead'|'win'. Логика крутится только в 'play' (в 'menu' update зовётся у yard, fx, audio, ai).
- `G.time = {t, dt, raw, scale}`: dt уже умножен на замедление, raw — реальный. `G.setSlow(scale, seconds)` короткое замедление (удар, идеальный уворот). `G.shake(амплитуда 0..1)`, `G.hitStop(сек)`, `G.rumble(сила 0..1, мс)`.
- `G.clock` — часы игры 0..24 (старт 21.0), `G.rain` 0..1, `G.wet` 0..1 (сохнет медленно), `G.lightning` 0..1 вспышка. Ведёт main, все читают.
- `G.noise(pos, loud 0..1, source actor|null, kind)` — звук в мире: emit 'noise'; слышно на радиусе loud*45. kind: step|meow|crash|hiss|bark|alarm|voice|fight.
- `G.sense` 0..1 — насколько включено чутьё (плавно; ведёт player, гасит цвет post).
- `G.say(actor, text, sec=2.5)` — облачко реплики. `G.toast(text, icon)`. (ui.js)
- `G.yard, G.player, G.ai, G.fx, G.senseFx, G.audio, G.ui, G.props, G.echo, G.story` — модули.

## Actor (игрок, коты, пёс, люди, босс, призраки)
`{id, name, kind:'player'|'cat'|'dog'|'human'|'boss'|'echo', faction:'player'|'scar'|'neutral'|..., pos:Vector3 (у ног), vel:Vector3, yaw, radius, hp, maxHp, alive, hit(info)->'hit'|'dodged'|'blocked'|'killed'|false, rig}`. У игрока сверх того: `stam, maxStam, hunger 0..100, wetness, lives, bravery, crouching, hidden (bool), noiseLevel, grounded, state (строка)`, `teleport(pos)`, `heal(n)`, `resetForRespawn(pos)`.

## Модули (файл → экспорт). Каждый возвращает объект с `update(dt)`.
1. **yard.js** `createYard(G)` (+ любые yard_*.js, weather.js): геометрия, коллайдеры, свет, небо, погода, туман, лужи. Отдаёт:
   `size, spawn:Vector3, zones:[6x {id, name, center:Vector3, radius, mark:Vector3 (где метить), guards:[Vector3]}]` id: garages, playground, shop, pipes, roofs, kiosk;
   `boss:{center:Vector3, radius, door:Vector3, open()/close(), spawn:Vector3}` котельная с ареной внутри (вход закрыт до open());
   `propSpawns:[{type, pos, rotY}]` type: pot (горшок на подоконнике/парапете), bottle, can, crate, box, bag, bin (мусорный бак), bucket, ball, cone. ≥120 штук, много на высоте на краях, чтобы скидывать;
   `cars:[{pos, rotY, size}]` (модель и коллайдер делает yard, сигналку — props.js; `yard.carBlink(i, on)`),
   `hides:[{pos, radius}]` (кусты, под машинами, коробки), `perches:[Vector3]`, `food:[{pos,name,kind}]`, `water:[{pos,name}]`, `npc:{granny, janitor[], dog, shopkeeper}` точки/маршрут, `preySpots:[{pos,kind:'mouse'|'pigeon'|'rat'}]`, `secrets:[{pos,name}]` ≥9 «рыбьих скелетов» в труднодоступных местах,
   `nav:{path(from,to)->[{p:Vector3, jump:bool}]|null, random(center,radius)->Vector3, nearest(pos)->Vector3}` A* по сетке земли + узлы крыш/козырьков со ссылками-прыжками,
   `prerender(renderer,camera)` (плоское отражение в мокром асфальте, вызывает main до кадра), `surfaceAt(pos)`, `inside(pos)` (котельная/подвал/под козырьком — нет дождя), `setZoneOwner(id, 'player'|'scar'|'neutral')` (неоновая подсветка зоны/флаг меняет цвет).
2. **cat.js** `createCatRig(G,{color, color2, pattern, eye, size, fluff, scar, ghost})` → `{group, update(dt, m), dispose(), headPos(out), mouth:Object3D, setGhost(alpha), flash()}`; `m = {pos, vel, yaw, yawRate, grounded, normal, state, attack:0..1, attackType, crouch, look:Vector3|null, hurt, sleep, fear, wet, ground(x,y,z)->y|null}`. Состояния: idle walk run sprint crouch jump fall land wallrun climb swipe pounce hiss groom sleep hurt dead carry. Плюс **player.js** `createPlayer(G)`: контроллер, камера (сама ставит G.camera), ввод (клавиатура/мышь, геймпад, тач) → `G.input`. НИ ОДИН другой модуль не трогает камеру, кроме `G.player.camera.cine(fn|null)` (катсцены).
3. **ai.js** `createAI(G)` (+ ai_*.js, people.js, dog.js, boss.js): `spawnAll(), reset(), update(dt), cats[], dog, people[], prey[], boss, startRaid(zoneId), raid, startBoss(), relation(actor) , aliveEnemiesIn(zone), gang[] (союзники), order('follow'|'attack'|'hold')`. События: 'zone:cleared'{id}, 'raid:start'{id}, 'raid:end'{id,won}, 'boss:phase'{n}, 'boss:dead', 'prey:caught'{kind}, 'cat:befriended'{actor}, 'cat:defeated'{actor}, 'memory'{actor,text}.
4. **sense.js** `createSense(G)`, **fx.js** `createFx(G)`, **audio.js** `createAudio(G)`:
   fx: `burst(kind,pos,opts)` kind: dust|splash|spark|fur|shard|hit|smoke|heart|steam|leaf|ghost|blood НЕТ; `ring(pos,color,r)`, `trail(...)`, `pawprint(pos,yaw,wet)`. audio: `unlock(), play(name,{pos,vol,pitch}), loop(name)->{set({vol,pitch,pos}),stop()}, mood({tension,sense,boss,danger,calm})`, `setVolume(master,music)`; имена: step_<surface>, jump, land, swipe, hit, hit_heavy, dodge, hiss, meow1..4, purr, growl, bark, crash_glass, crash_metal, crash_wood, clay, alarm, thunder, ui, ui_ok, capture, sense_on, sense_off, echo, victory, defeat, eat, drink, scoop, broom, granny, step_human.
5. main.js, core.js, post.js, props.js, echo.js, story.js, ui.js, save — делает ведущий. НЕ ТРОГАТЬ.

События, которые шлёт ведущий/игрок: 'hit'{from,to,res,type,dmg,pos}, 'player:dodge'{perfect}, 'player:land'{speed,surface,pos}, 'player:step'{surface,speed,pos}, 'player:jump', 'player:wallrun', 'player:meow'{kind:1..4}, 'player:interact'{pos} (кто-то может вернуть реакцию), 'player:death'{by}, 'player:respawn', 'noise'{pos,loud,source,kind}, 'prop:break'{type,pos,by}, 'zone:capture'{id,by}, 'alarm'{pos,on}, 'story:*'.
Взаимодействие (E): модули кладут в `G.interact` (Map id → {pos:Vector3|()=>Vector3, radius, label:string|()=>string, enabled?:()=>bool, use(player)}). Игрок находит ближайший и зовёт use().

## Правила
- Только свои файлы. Ошибка в чужом модуле → написать в отчёт, не чинить.
- Модуль обязан работать, если соседних модулей ещё нет (G.fx?.burst…). В main есть заглушки: игра запускается с любым набором готовых файлов.
- Комментарии по-русски, коротко. Код плотный, но читаемый.
- Проверка: `node $SCRATCH/shot.mjs …` (headless, без звука, под общим замком: один браузер на всех). Прогон ≤ 20 с, запускать редко и по делу: пользователь на этой машине работает.
