# Project notes

The working memory for this project. Read this first instead of re-reading the code. **Update it with every change:** add a changelog entry, and fix any section that the change makes out of date.

## What it is

A top-down 2D battle simulator for historical battles (ancient, medieval, and since 2026-12-20 the Serbo-Bulgarian War of 1885), running in the browser on WebGPU (TypeScript + Vite). Battles are watched, TABS-style: the player sets up or picks a battle and presses Play, with no direct unit control. The goal is premade historical battles built from real elevation data and historical troop numbers, plus an in-browser battle creator.

Owner: Boyan. Local folder: `D:\Projects\2dBattleSimulator`. Run it with `npm install` then `npm run dev`, in Chrome or Edge.

## Rules

- **History first.** Premade battles follow the sources: troop numbers, positions and the order of events. Where the sources disagree or exaggerate, use modern estimates and say so in the battle's `notes`. Legends get their own variant, for example "Battle on the Ice: the legend".
- **Real terrain.** Heightmaps come from the Copernicus GLO-30 DEM via `tools/build_terrain.py`. Changes for the period, such as the ancient coastline, are made in that script and documented there.
- **Everything visual or audible must be replaceable** by dropping in files. Code must never overwrite assets in `public/art/` or `public/audio/`, because Boyan replaces them.
- **Keep the simulation separate from rendering.** `src/sim/` has no browser or GPU code, so battles can be tested headlessly in Node.
- **Test every battle after a change to the AI or the scenarios.** Run it headlessly to the end and check the outcome is still historical (see Testing).
- **No temp files or old backups in the project folder** (Boyan, 2026-12-20). Put scratch work and downloads outside it; there is no `.archive/`.
- **Every soldier has exactly two hands.**

## Art style

- Based on Boyan's reference image (surviv.io-like): flat colours and thick dark outlines (`#2a1f17`).
- Each soldier is a big white body circle (`#f6f2e6`) with two small hand circles holding the weapon. Weapons, shields, mounts and equipment use the same style.
- Vehicles, aircraft, guns and projectiles are cartoony but accurate (Boyan's second reference, 2026-12-21): thick outline, flat colour, a shaded lower half, a light rim, blue glass, visible hatches, grilles and markings. Each is modelled on top-view drawings of the real thing.
- Faction colour goes on shields and horse cloths: SVG parts with `class="tint"`. Seen from far away, units fade to their faction colour.
- Terrain is coloured by height with hillshading and contour lines on land. Water is blue. Frozen lakes are pale ice with soft mottling, and broken ice shows as ragged dark holes with a white rim.
- Flags hang from a pole behind each regiment and ripple. Greek cities had no flags, so their banners carry the city's shield or coin emblem.

## Architecture

| Path | What it does |
| --- | --- |
| `src/sim/types.ts` | Data types: unit types, regiments, orders, factions, scenarios, terrain. |
| `src/sim/unitTypes.ts` | Unit catalogue: stats, weapons, shields, mounts, weight (for ice). |
| `src/sim/damage.ts` | What a hit does: the missile table and vehicle armour penetration. See "Damage". |
| `src/sim/terrain.ts` | Heights, slopes (`maxSlope`), water, fords, breakable ice, walls, trenches (`inTrench`), A* path finding on a grid of 8 m or coarser on big maps (`navCell`). |
| `src/sim/view.ts`, `protocol.ts`, `simWorker.ts`, `remote.ts` | The simulation runs in a Web Worker. `WorldView` is what the renderer, audio and UI read; `WorkerSim` (worker, default) and `LocalSim` (main thread, `?noworker`) both implement `Sim`. See "Performance". |
| `src/sim/history.ts` | Going back in time: keyframes of the whole battle, and the jump. See "Timeline". |
| `src/sim/works.ts` | Breakable walls, palisades and gates. |
| `src/scenarios/carry.ts` | Survivors of one battle who start the next (`Scenario.carryTo`). |
| `src/scenarios/scale.ts` | `withMenPerCircle` re-draws a battle at fewer men per circle, and `DETAIL` lists the validated levels and default per battle. |
| `src/sim/world.ts` | The battle, at a fixed 30 steps per second. Regiment AI (orders, formations, reserves relieving spent regiments, morale, rout and rally, scripted orders), soldier AI (melee, missiles, shields, rear attacks), ice breaking, victory. Events (`Ev`) go to the audio. |
| `src/gpu/renderer.ts`, `shaders.ts` | WebGPU terrain and instanced sprites. `?offscreen` is a dev-only mode for headless screenshots. |
| `src/gpu/atlas.ts` | Builds the sprite atlas at startup from the SVGs in `public/art/` (and PNG flags). |
| `src/audio/audio.ts` | Sounds: recordings from `public/audio/sounds.json`, otherwise synthesised placeholders. |
| `src/audio/music.ts` | Battle music: a YouTube link (saved per battle) or a local mp3. |
| `src/scenarios/` | The battles as data: factions, regiments with timed `orders`, captions (`events`), `timeLimit`, camera. |
| `src/map/provinces.ts` | Named provinces and regions (HOI4 style): which province a point is in, and the curved region labels fitted to each region's shape. |
| `src/map/labels.ts` | Draws the region names on the `#labels` 2D canvas over the WebGPU view. |
| `src/scenarios/custom.ts`, `src/ui/editor.ts`, `src/ui/store.ts` | The battle creator: the saved battle document (validation, share codes), its panel and map gestures, and localStorage. See "Battle creator". |
| `src/ui/timeline.ts`, `src/ui/report.ts`, `src/scenarios/aftermath.ts` | The bar of key moments, the "What really happened" card, and its texts. See "Timeline" and "Lesson texts". |
| `src/map/aids.ts` | Overview map, scale bar, height colours, march arrows. `RAMP` mirrors `ramp` in `gpu/shaders.ts`: change both. |
| `src/map/director.ts`, `src/map/weather.ts` | The automatic camera; drawing of weather, night and goals. |
| `src/ui/regCard.ts`, `src/ui/battleCards.ts` | The card of a clicked regiment; the battle menu with pictures. |
| `src/scenarios/variants.ts` | "What if" switches. See "What if". |
| `src/i18n.ts`, `src/lang/` | Languages. See "Languages". |
| `src/ui/oob.ts` | Order of battle panel, commander markers on the map, commander hover cards, commanders in the briefing. |
| `src/main.ts` | UI: battle menu, Play, speed, briefing, HUD, camera controls, settings saved in localStorage under `abd:`. |
| `tools/build_terrain.py` | Rebuilds `public/data/*.bin/json` from the DEM tiles: `python tools/build_terrain.py slivnitsa campaign1885` builds only the named maps. |

Formations (`formation` on a regiment, see `FORM` in `world.ts` for spacing, speed, shield bonus and leash):
- line (default), phalanx (tight, deep, +shield, slower), shieldwall (tightest, best frontal defence, slowest), crescent (wings forward), wedge, loose (skirmishers).
- column: automatic on marches over 250 m with no enemy within 200 m; the regiment deploys back to its battle formation when the enemy is near. This is skipped for wedge, loose and followers.
- orb: automatic for disciplined infantry (discipline 0.8 or more) attacked from 3 or more sides; it breaks up 20 s after the danger has passed.

Useful AI concepts:
- **Keeping formation:** each soldier only steps a "leash" distance out of his place to fight (1 m in a phalanx, 4 m for levies). Every 3 s each file closes up from behind, so men step forward into gaps, not sideways. After heavy losses the block is re-laid smaller.
- **Pressing:** advancing infantry in contact keeps pushing its anchor forward slowly.
- **Flank attacks:** cavalry, and infantry with `flank: true`, swing round to the enemy's side or rear when he is busy fighting someone else in front, then charge.
- **Orders:** hold, defend (keep the line, fight only what reaches you), advance, charge, skirmish, withdraw (optionally leave the field), surrender, shoot.
- **Line limits:** long lines holding their start position wheel at most about 20°, so their ends don't swing open.
- **Never break:** units with `discipline >= 1` (Spartans) never rout.
- **Fighting retreat:** units withdrawing while in contact back away, facing the enemy.
- **Rout:** a broken regiment plans one escape route (`planFlight`): its scripted exit (a withdraw-with-leave waypoint) if it has one, otherwise towards its own side's rear, bent away from nearby enemies, along an A* path. Each man runs it in his own lane and at his own pace, facing the way he runs, veering away from pursuers within 7 m. Fleeing men pass through their own formed ranks but jostle each other.
- **Return to plan:** routed regiments that rally go back to their latest scripted order. A scripted charge or advance also rallies a routed regiment (officers driving the men back).
- **Aftermath:** once a battle is decided, routers keep fleeing for 120 s.
- **Thin ice:** `terrain.thinIce` patches give way only under armoured riders (weight of 700 or more).

## Damage

- **Missiles against men** (`World.missileHit`, table `MISSILES`): a round arriving at a man first has to strike him (`hit`; a miss just lands, no red flash). A shield (from the front) or armour then stops it or not. What gets through disables him at once (`down`) or wounds him (`WOUND`), and a second wound finishes him. So no man survives two penetrating hits (a commander has 3x hp). Wounded men stay faintly red.
- **Melee against men** still wears down hit points, reduced by armour and shields.
- **Vehicles** (`UnitType.turret`): never worn down. `penetrationChance(missile, gun damage, armour, frontal)` says if a round gets through; then it knocks the vehicle out (75%) or damages it (a second finishes it). Small arms and arrows never do; infantry at arm's length rarely (grenade through a hatch). Bombs and aircraft guns beat almost any armour on a direct hit. A shell or bomb within half its blast radius is a direct hit; a near miss only troubles thin armour (< 0.5).
- **Balance:** the `hit` column and a scenario's `damageFactor` (chance to strike, for missiles; damage, for melee) set how fast a battle bleeds. Re-run every battle after touching either.
- Heavy and light missiles are told apart by `Missile` (`src/sim/damage.ts`): arrow, javelin, stone and bullet are small arms; shell, tank-shell, rocket, air-gun and bomb are heavy.

## Naval combat

Added 2026-12-24 for Salamis. A unit type with a `ship` entry (`unitTypes.ts`: `greek-trireme`, `phoenician-trireme`, `ionian-trireme`) is a warship: one circle is one ship, a regiment is a squadron. All of it is in `src/sim/naval.ts` (`Fleet`), called from `World.step`; ships skip the soldier AI, the soldiers' spatial hash and collision.

- **Movement:** limited turn rate, look-ahead to keep off the shore, ease off behind friends. Orders: `hold`/`defend` keep station, `advance` moves the line and fights what comes near, `charge` hunts out to 450 m, `withdraw` backs water (stern first), `withdraw` with `leave` or a rout runs along `naval.flee[side]` and leaves the field.
- **Ram:** beak into a hull at 2.2 m/s closing or more; damage grows with closing speed and how square it is (bow to bow does little and hurts both). `hp` is the hull. Afterwards she backs off (`backs`) or stays locked.
- **Oar shear:** hulls sliding past near-parallel: the slower loses most of her oars (slow, turns badly).
- **Boarding:** locked ships are decided by marines (`marines`, `fight`); the beaten ship is a prize (`State.Surrendered`, drawn in the captor's colour). Arrows thin out marines.
- **Sinking:** holed ships founder (`State.Drowned`), stay awash as obstacles for 90 s; men in the water swim to `naval.shore[side]` (speed 0.15 = can't swim).
- **Swell** (`naval.swell`): `tall` ships turn and row worse and are pushed downwind.
- **Morale:** per squadron; a squadron breaks on losses and shakes those near it. A side that has ships is beaten when its ships are (men on an islet don't count), and the HUD counts ships.
- **Balance levers:** `hp`, `ramPower`, `backs`, `fight`, `discipline` in `unitTypes.ts`; the ram damage line in `Fleet.ram`.
- **Art** (`public/art/units`): `<ship>.svg` (viewBox `-21 -21 42 42`, bow to +x, oars not included), `oars-1.svg`, `oars-2.svg` (stroke frames), `oars-broken.svg`, `wake.svg`, `swimmer.svg`, `swell.svg`. Sound: `ram`.
- **Creator:** triremes can be placed on water; a ship placed there fights with these rules (no flee routes or swell).

## Performance

Method: profile first (`node --cpu-prof`, a headless run with per-step timing), change one thing, re-run all battles. Sources: the mjgdev devlog "How I Optimized Huge Battles" (web workers, zones, halo exchange) and Simon Schaep's Research_Optimizing_Battle_Simulators (grid partitioning, finding targets per cell, agent pooling).

- **Spatial hash** (`world.ts`): buckets are sized by soldier count, not by map area, and each soldier keeps his real cell (`cellKey`), so a bucket shared by far-apart cells costs nothing. The old grid was folded onto 1024 x 1024 buckets and cleared every step, which was 56% of a Slivnitsa step. Cells are 2 m.
- **Coarse enemy cells** (Schaep's "target finding in cells"): 16 m cells record which sides stand in them. `chooseEnemy` returns at once when no enemy is in range, which is most soldiers most of the time.
- **Collision pass**: neighbours are read from copies in bucket order (`gX`, `gY`, ...), so memory access is contiguous. Neighbour positions are those at the start of the pass, so the result no longer depends on processing order. Soldiers who barely moved skip the walkability test (not on ice). `slotPos` caches sin and cos per regiment.
- **Worker thread**: `simWorker.ts` runs `World.step()`; each frame the main thread asks for the steps it is owed and draws the last snapshot (`RemoteWorld`, buffers recycled). A slow step can no longer freeze drawing or the camera, and the battle just runs slower than 1x if the machine can't keep up. Not done: splitting one battle across several workers (zones with halo exchange). It would be next if a single worker is too slow; soldiers fight in one continuous front, so it needs border exchange.
- **Measured** (this cloud box, one core, ms per step): Slivnitsa 10 men per circle 5.1 -> 2.1, Slivnitsa 5 per circle (12,400 circles) 4.1, 1 per circle (61,648) 20 -> about 13 before further tuning (45 in a browser sharing the CPU with a software GPU). Thermopylae days 1-2 at 5 per circle 4.3 -> 2.6.
- **Men per circle** (top bar): `DETAIL` in `scale.ts` lists, per battle, the levels that were run to the end with the historical winner and the expected casualties (`ok`), levels that end with the right winner but wrong losses (`rough`, marked in the menu), and the default. A level not listed isn't offered. The choice is saved per battle (`abd:per:<id>`). The simulation worker applies the same `withMenPerCircle`.
- **Why fine detail changes the casualties**: with 1 to 2 men per circle every bullet finds a man, and blocks are deeper than the trench cover. At Slivnitsa with 2 men per circle the Bulgarians lose about 8,000 and the Serbs 3,600 (authored 680 and 3,080); halving the damage doesn't fix the ratio. The campaign map is 1:250, so one man per circle means nothing there and it stays at 25: at 10 and 5 men per circle the Serbs are wiped out. If you retune, test it with `PER=<n> npx tsx simtest.mts <id>` (see Testing).

- **Drawing** (2026-12-29): the map is drawn into its own texture (`Renderer.ground`) and only copied while the camera rests. Call `updateHeights` or clear `groundKey` when something changes the look of the ground. Each pixel tries only the 4 nearest province seeds (`Provinces.near`), not all 64. On the test machine (software graphics, Thermopylae) a resting frame went from 414 to 190 ms and a moving one from 461 to 348 ms, half of which is the test's own read-back.
- **Graphics crash:** `Renderer.onLost`; `main.ts` starts the graphics again once, and shows a message with a Reload button if that fails or it happens again within a minute.

## Provinces and regions

- Each scenario can have `provinces: { regions, provinces, wiggle? }` (see `ProvinceMapDef` in `types.ts`). A province is a **named seed point**; every spot belongs to the nearest seed of the same kind (land or water, from the heightmap), so coasts are always borders. Borders are bent by noise (`wiggle`, default 40 m). Up to 64 provinces per map.
- Regions with `water: true` hold the water provinces and get italic blue names.
- The terrain shader draws the borders (faint between provinces, darker between regions) and brightens the hovered province. `provinces.ts` mirrors the same maths in JS (integer `pcg` hash noise so GPU and JS agree) for hover and labels. **Change both together.**
- Hover card: province name, region, and the men of each faction standing in it. Region names are spaced capitals curved along the region, shown only while their on-screen letters are about 9–110 px tall, so they appear as you zoom out. The Provinces checkbox hides all of it (saved as `abd:provinces`).
- Boyan's decisions (2026-12-20): names only, no gameplay effect (they're for knowing where armies are); two levels (provinces, regions); borders always on but faint, with a toggle; Claude draws them for premade battles, drawing them in the creator comes later.
- Thermopylae regions: Malis, The Hot Gates, Eastern Locris, Mount Kallidromos, Malian Gulf. Battle on the Ice: Lake Teploe, Sigovets, Kobylye Gorodishche. Positions are approximate.

## Divisions and commanders
Each battle can list its order of battle: armies (one per side), divisions, regiments and named commanders. All fields are optional and live in `src/sim/types.ts`.

- `Scenario.armies?: { side, name, commander? }[]`: overall command of each side, e.g. `{ side: 1, name: 'Army of Xerxes', commander: 'Xerxes I' }`.
- `Scenario.divisions?: DivisionDef[]`, with `DivisionDef { id, name, faction, commander?, commanderTitle?, note? }`. `faction` is a faction id, and the division is listed under that faction's side.
- `RegimentDef.division?: string`: the division id a regiment belongs to. Regiments without one are listed under their faction.
- `RegimentDef.commander?: string`: a named commander marching with that regiment. He is drawn on the map with a name label and has 3x hp. He is only ever wounded unless `commanderFalls: true` is set (only for commanders who died in that battle in history, e.g. Leonidas). Then his death is announced. `commanderFallsAt` (seconds) fixes when: he is only wounded before it and falls at it.
- `Scenario.commanders?: CommanderDef[]`, with `CommanderDef { name, title?, life?, bio?, fate? }`. Armies, divisions and regiments name commanders by plain string, and the string is looked up here by exact `name` for the hover card. An unlisted name still shows, using `commanderTitle` when given.
- Keep facts sourced. Mark uncertain or legendary names in the bio (e.g. "name not recorded; traditionally...").

UI (`src/ui/oob.ts`): an Order of battle panel (sides > divisions > regiments with live strength and the commander), commander markers on the map with names and a hover bio card, and the commanders in the briefing. A mouse shows a card on hover; a tap opens it until the next tap (`cardOn`). Names that would overlap on the map shrink to a dot. The panel starts folded below 1200 x 600 (`roomy`), phones included.

**Losses** are counted in one place, `tally` in `src/sim/view.ts`: killed or wounded, drowned, left the field, captured. The simulation does not tell killed from wounded, so never label `State.Dead` as "killed" alone. Men who run or withdraw are not losses.

**Opening view:** `camera.span` is the ground in metres that must be visible in the part of the screen the panels leave free (`frameView` in `main.ts`); `camera.zoom` is the closest it goes. **Carry-over:** `Scenario.carryTo` names regiments whose survivors start another battle at their remaining strength (`src/scenarios/carry.ts`, saved in localStorage under `abd:carry:<battle>`). **Notes:** write `{men}` for the men per circle; it becomes the chosen level.

Gunpowder era (1885), added for the Serbo-Bulgarian War:
- **Scenario factors:** `speedFactor` (time compression: marches run this many times faster), `rangeFactor` and `damageFactor` (scale every missile's range and chance to strike), `spriteScale` (draw soldiers and gun smoke bigger or smaller; the campaign uses 0.15, about true size at 1:250). On maps with `mapScale` > 1, rout distances shrink (`routScale`) and the routed stop a few kilometres back instead of leaving the field; soldier-AI distances for shooting scale with `rangeFactor` (`rangeK`). `terrain.mapScale` says how many real metres one world metre is (the campaign map is 1:250), so slopes and shading stay right.
- **Weapons:** `rifle`, `cannon`, `sabre`. Missile kinds `PK.Bullet` (flat, fast) and `PK.Shell` (arcs, `ranged.blast` metres of splash on enemies only). Rifles and guns fire under `defend` too. Riflemen on `advance` halt at 0.55 of their range and keep firing; only `charge` sends them in with the bayonet.
- **Smoke:** every shot leaves a puff (ring buffer of `MAX_PUFFS`, `PUFF_LIFE` s).
- **Trenches:** `terrain.trenches` polylines. Men in them take 0.3 of missile damage (0.4 from cannon) unless their regiment is advancing or charging.
- **Fast moves:** `OrderChange.speed` (m/s before `speedFactor`) for railway moves and forced marches.

## Battle creator
- **✎ Create** in the top bar. Tabs: Map (name, description, YouTube music, size, men per circle, march speed, save/open files), Terrain (raise, lower, set height, smooth, random hills; below 0 m is water), Factions (colour, flag, side), Units (place, drag, edit, commander name), Build (stone wall, palisade, gate, sandbags, trench, wire, ready-made fort), Regions (provinces and region names). Structures and siege machines are placed in the Units tab.
- A custom battle is a `BattleDoc`; `toScenario` turns it into a normal `Scenario`, so the simulation and renderer treat it like a premade one. The worker is sent the document itself.
- Saved in localStorage (`abd:custom`) on every change. Shared as a `#b=<code>` link (gzip + base64url) or a `.battle` file. Codes are untrusted: everything goes through `check` in `custom.ts`. **A new field must be added there too**, or it is dropped on load.
- **Story tab:** captions, time limit with a winner, places to hold (goals), weather. A regiment can have later orders with their own destination and target. The Terrain tab paints forest, road, bridge and marsh and can freeze the water; the Build tab places houses.
- **Start from a real battle:** `fromScenario` in `custom.ts` turns a premade battle into a document with its real ground, armies and orders. A copy keeps its map size. When a scenario gets a new field, `fromScenario`, `toScenario` and `check` all need it, and **a new flag file needs its name in `FLAGS`**, or copies lose that flag.

## Timeline
- The simulation only runs forwards. `History` (`sim/history.ts`) copies the whole state every 12 s (0.3-0.6 MB each, at most 220 MB; then every second one is dropped). `Sim.seek(time)` loads the last keyframe before the moment and steps on from there. The same seed always gives the same battle, so **anything that changes during a battle must be a plain field, a typed array or a list on `World`, a regiment or `Fleet`** (they are saved by themselves), or be added to `World.save`/`load` by hand (terrain ice and walls, `announced`). Random numbers only through `World.rand`.
- In the worker a second copy of the battle (`scout`) runs ahead when the thread is idle, only to leave keyframes, so jumps forwards are quick too.
- The ticks are the scenario's `events`. A key moment within 14 px of a click wins. "Pause at key moments" stops the battle at each one.

## How a battle ends
- `World.checkVictory`: a side is beaten when no regiment of it still stands (`stands`). Aircraft only count for a side that has nothing else.
- **Time limit:** the named winner has to have earned it: a quarter of his men still standing, and at most `timeLimit.enemyBelow` of the other side (set it where he has to take something: Jerusalem, the last stand, Desert Sabre). Otherwise the other side wins, and the text says that history went differently.
- **Stalemate** (`STALEMATE`, only without a time limit): a minute in which nobody was hurt, no regiment moved and nothing is still to come. The banner says "No decision".

- **Goals** (`Scenario.goals`): a side wins by holding a place for some seconds without a break. Omaha Beach is won this way.

## Ground, weather and special orders
- `TerrainDef.ground` holds one `GROUND` value per height sample: forest (slower, half the shots stopped), road (faster), bridge (crosses water), marsh (slower).
- `Scenario.weather`: rain, fog, snow, night, sandstorm, each from one moment to another. They shorten sight and shooting and slow the march. **`look: true` only draws it**; use it in battles whose numbers were balanced without weather (Slivnitsa, Shipka).
- `OrderChange.vigour` (0 to 1): from then on the regiment strikes and shoots less. Used for the Romans in the ring at Cannae and for the pinned companies at Omaha.
- `UnitType.art`: drawn this many metres across, never turned to aim, and field guns do not wear it down (the destroyers).

## What if
- `VARIANTS` in `scenarios/variants.ts`: each battle's switches in the briefing. A variant returns a changed copy of the scenario and must drop the captions that would no longer be true (`without`). The report then says that history was changed.

## Languages
- English text is the key: `tr('Play')`, with `{0}` for values. **Every visible text goes through `tr`**, and every new or changed text needs its Bulgarian line in `src/lang/bg/ui.ts` or `src/lang/bg/<battle>.ts`. A missing one shows in English.
- The simulation always works with the English names. `localize(scenario)` translates a copy for the screen; `RegimentDef.key` keeps the English name.
- Messages that arrive filled in ("Leonidas has fallen.") are matched against the entries with `{0}`, and the parts are translated too. Bulgarian wordings avoid grammar that depends on the name ("Пробив: северната стена!").
- The first visit follows the browser's language; the choice is in the settings row.

## Lesson texts
- `ScenarioEvent.kind`: leave out for agreed history, `'source'` for something only a source tells, `'legend'` for stories historians doubt. The caption shows it. What the simulation itself announces is tagged "In this simulation".
- `AFTERMATH` in `src/scenarios/aftermath.ts`: real losses per side, what followed, where the game differs, sources. **Every new premade battle needs one**, a year at the start of its menu title and an era in `scenarios/index.ts` (oldest first).
- Texts are for pupils and teachers: no file paths, no words from the code.

## Structures and siege machines
- **Lines** (`TerrainDef.works`, `sim/works.ts`): stone wall, palisade, gate. Cut into pieces of at most 16 m with their own hit points; a fallen piece opens a way (nav grid is rebuilt). Men can't walk or strike through a standing piece, and are hard to hit close behind one. Infantry that find no way to the enemy hack at the piece in the way: quick on gates and palisades, very slow on stone. `TerrainDef.sandbags` is cover like a trench. The older `terrain.walls` stay indestructible.
- **Units** (`static`, `siege`, `fortified`, `arc`, `minRange` on `UnitType`): bunker, MG bunker, MG nest, archer tower, trebuchet, catapult, ballista, battering ram, siege tower. One circle is one structure or machine (`crewServed`). Their AI is `World.machine` (aim and fire) and `World.siegeMove` (rams go for the gate, towers bridge the wall after 6 s, stone throwers aim at a wall in the way first).
- **Damage** (`World.structureHit`): `fortified` is [arrows and bullets, melee]. Small arms rarely do anything; a few shells, bombs or boulders wreck a structure.
- A work can name the `side` that holds it (that side's stone throwers neither aim at it nor damage it) and its own `hp`.
- Used by the `jerusalem` battle, the Phocian wall at Thermopylae and the fort ramparts at Osowiec. Bunkers and machine-gun nests are not in any premade battle yet.
- Not done: no ladders, no fire, gates can't be opened by their defenders, and a breach made by a siege tower counts for both sides.

## Swapping assets

- **Units:** `public/art/units/<unit-id>.svg`. The viewBox is `-3 -3 6 6` (1 unit = 1 metre), facing right, with `class="tint"` for faction colour.
- **Missiles and smoke:** `public/art/units/bullet.svg`, `shell.svg`, `smoke.svg` (plus the older arrow, javelin and stone).
- **Flags:** `public/art/flags/<name>.svg`, any proportions. For a picture, use `<name>.png` and set the faction's `flag: '<name>.png'`. `flagTint: true` replaces the colour `#7d1f5a` with the faction colour.
- **Sounds:** files in `public/audio/`, listed in `sounds.json` by sound name, with optional `volume`. Names are listed in `public/audio/README.md`.
- **Walls:** `public/art/works/{wall,palisade,gate,rubble,bridge,sandbags}.svg`, viewBox `0 0 64 64`, stretched along the line (x along, y across).
- **Buildings:** `public/art/works/{house,dome-house,hut,church,mosque,dome-of-the-rock,citadel}.svg`, seen from above. Placed with `TerrainDef.buildings`; men walk round them.
- **Music:** a YouTube link in the top bar, or `public/music/<file>.mp3` as named by the scenario's `music`.

## Battles

| Id | Battle | One circle = | Expected outcome in tests |
| --- | --- | --- | --- |
| `thermopylae-1` | Thermopylae, days 1–2 | 2 men (5 as authored) | The Greeks hold until the time limit (570 s). The Medes and Cissians leave the field; the Immortals lose about 900 and are called back at 440 s. About 50 of the 300 Spartans are lost (about 150 at 5 men per circle, so that level is marked unbalanced). |
| `thermopylae-3` | Thermopylae, last stand | 2 men (4 authored) | Leonidas falls in the open at 130 s, the Immortals arrive at 170 s, the Greeks go back through the wall to the hillock (about 1500, 930), the Thebans surrender, and the rest die there. The Persians win at the time limit (560 s) at the latest. |
| `salamis` | Salamis, Sept 480 BC | 1 ship (Psyttaleia: 2 men) | The Greeks win at nightfall (620 s). About 100 Greek ships sunk or taken and 210 Persian, the rest of the King's fleet partly in flight. The Psyttaleia garrison is wiped out. |
| `gaugamela` | Gaugamela, 1 Oct 331 BC | 50 men (map 1:5) | Darius flees and Macedon wins at 420 s. About 7,000 Macedonian and 22,000-25,000 Persian losses. |
| `cannae` | Cannae, 2 Aug 216 BC | 50 men (map 1:4) | The ring closes at about 290 s; Carthage wins at the time limit (600 s). About 15,000 Carthaginian and 50,000-58,000 Roman losses. |
| `omaha` | Omaha Beach, 6 June 1944 | 10 men (map 1:2.5) | The Americans win by holding Saint-Laurent at about 455 s. 1,500-1,900 American and about 1,500 German losses. |
| `jerusalem` | Storming of Jerusalem, 13-15 July 1099 | 5 men (1 per engine) | The crusaders win by the time limit (720 s). The ram opens the outer wall, the north towers bridge at about 280 s, a south tower or ram gets in by about 370 s. About 1,600-2,000 crusaders and 3,500-4,200 defenders lost. No commander dies. Raymond's tower is often wrecked. |
| `ice` | Battle on the Ice, 1242 | 1 man (2 authored) | The Rus win by about 440 s after the flank charges at 200 and 212 s. No one drowns. |
| `ice-legend` | Battle on the Ice, legend | 1 man (2 authored) | As above, plus about 140 crusaders drowned. Almost no Rus drown. |
| `desert-sabre` | Desert Sabre, 24-28 Feb 1991 | 100 men | Coalition wins at the ceasefire (400 s). About 900-1,300 coalition men lost, most of them Marines hit by the III Corps artillery; about 80,000 Iraqis surrender and 60,000 are lost. |
| `osowiec` | Osowiec, Attack of the Dead Men, 6 Aug 1915 | 2 men (5 authored; 1 available) | Russia wins at 480 s (11:00). The Germans flee from about 278 s. About 1,200 Russian and 230 German losses. Kotlinsky falls at 335 s at the latest, never before it. |
| `shipka` | Defence of the Shipka Pass, 21–26 Aug 1877 (1 day = 115 s) | 10 men (guns 20) | The defenders hold to the time limit (710 s). The 4th Rifle Brigade reaches the Central Battery about 75 s into 23 August. About 4,500 Russian and Bulgarian and 7,500 Ottoman losses. No commander dies. |
| `slivnitsa` | Slivnitsa, 17–19 Nov 1885 | 5 men (10 authored, 2 and 1 available, losses unbalanced at those; guns 20) | Bulgaria wins at the time limit (680 s, night of 19 Nov). About 2,200 Bulgarian and 2,600 Serbian losses. No commander dies. |
| `campaign1885` | The whole war, 14–28 Nov 1885 (1 day = 40 s) | 25 men | Bulgaria wins at the ceasefire (560 s). Plovdiv and Haskovo battalions reach Slivnitsa about 150–160 s; the Serbs are thrown back to Pirot. About 4,500 Bulgarian and 5,200 Serbian losses. No commander dies. |

## Testing

- **Headless battle run:** `npx tsx simtest.mts <battle-id>` (`PER=<n>` runs it at n men per circle; `CAL=<x>` multiplies the damage factor) in a scratch folder, with `fetch` patched to read `public/`. It prints regiment strengths every 30 s and the winner.
- **Screenshots:** Chrome with SwiftShader WebGPU and Playwright, opening `http://localhost:5173/?offscreen` and calling `window.__snap()`.
- **Type check:** `npx tsc --noEmit`. **Build:** `npm run build`.

## Changelog

### 2026-12-29: New features (group 4 of the testers' ideas)
- **Bulgarian** for the whole site: interface, creator, all battles. See "Languages".
- **Three battles:** Gaugamela, Cannae, Omaha Beach, with real ground (`build_terrain.py`), new units, flags and "What if" switches. Many strengths and places are estimates; each briefing says which.
- **Watching:** automatic camera, regiment cards on click, march arrows, overview map with scale and heights, battle menu with pictures (`public/art/battles/<id>.jpg`, 480 x 270; a new battle needs one), "What if" switches.
- **Creator:** start from a real battle, later orders, captions, time limit, places to hold, weather, forests, roads, bridges, marsh, ice, houses.
- **Weather** in Slivnitsa (rain, fog, nights) and Shipka (nights) is only drawn.
- All 14 battles run headless at default detail: historical winners in all. The older 11 end as before.

### 2026-12-29: Bugs and speed (group 3 of the testers' findings)
- Aircraft-only armies fight on and hunt over the whole map; battles in which nobody can reach the other end with "No decision"; preset winners must earn it. See "How a battle ends".
- Faster drawing, slower redraw while paused, and a message (with one automatic restart) when the graphics crash. See "Performance".
- Arrows are shorter close up, and the fallen are paler, so they no longer pile up into dark bands.
- **Creator:** unit picker with pictures, eras, kinds, strengths and search (`scenarios/unitCatalog.ts`: **a new unit needs its id in `LISTS`** unless it is ancient); vehicles and aircraft are called that, not "Guns"; aircraft can stand anywhere; changed ground offers to move stranded regiments (also before Play); the right mouse button always moves the map, with a "Move map" tool for phones and a hint about W A S D; the flag preview is smaller, a new emblem takes a free spot, Undo stays in the flag creator.

### 2026-12-29: Good for a lesson (group 2 of the testers' findings)
- **What really happened:** a report opens when a battle ends: losses in the game beside those in history, what followed (Jerusalem's names the massacre), where the game differs, losses by division, the commanders' fates.
- **Timeline** with jumps in both directions, and "Pause at key moments".
- **Terrain:** Thermopylae is a real narrow pass (`build_terrain.py` raises the cliff at the mountain's foot, about 100 m from the sea at x = 1400). Slopes too steep to climb are drawn as grey rock. Inland maps are coloured from their own lowest ground. Jerusalem has houses, churches, the Dome of the Rock and al-Aqsa, and thicker walls.
- **Texts:** captions say when they are only a source's story, a legend, or an event of the simulation. Each breach is announced once, with the wall's name. Shipka has a caption on the rocks and bodies thrown from the Eagle's Nest. Notes about files are gone from the briefings. The battle list is sorted by date.
- **Briefing:** opening it pauses the battle, and its button says "Back to the battle".

### 2026-12-29: Accuracy and visibility (group 1 of the testers' findings)
- **Losses:** withdrawn, fleeing and captured men no longer count as dead, in the side totals or the order of battle. See "Losses" under Divisions and commanders.
- **Thermopylae:** Spartans, Thespians and Thebans who survive the first two days start the last stand at that strength. Days 1-2 use `damageFactor` 0.3; the Mantineans now stand behind the Thespians, because crossing behind the Spartans they pushed them out of the line. The last stand follows Herodotus 7.223-225 (see Battles). Men now find a gateway between two separate walls (`openings` in `works.ts`); before, some stayed stuck outside.
- **Shipka:** the 4th Rifle Brigade arrives in the afternoon of 23 August, at the crisis, not before the assault. Bald Mountain and Wooded Hill are west of the road, on the Russian right; the eastern height is Maly Bedek. The Minsk Regiment attacks Wooded Hill on the 25th.
- **Casualties:** `damageFactor` 1885 campaign 0.04 -> 0.08, Slivnitsa 1.1 -> 0.68, Osowiec 1 -> 0.45. Desert Sabre has a new Iraqi `III Corps artillery`. Sources: Wikipedia (Serbo-Bulgarian War, Battle of Slivnitsa), the battle notes for Osowiec and the Gulf War.
- **Men per circle:** the briefing states the level in use, and crewed machines no longer count as the authored level (Jerusalem's menu said 20).
- **View:** the opening view fits the free part of any screen; panels start folded on small screens; flags are 26 px (were 40) and one stands for overlapping regiments of a faction; overlapping commander tags shrink to dots.
- **Phones:** commander cards stay open after a tap; the order of battle is available; sideways phones have their own compact layout.
- All 11 battles run headless at default detail, two seeds: historical winners in all.

### 2026-12-24: Stone walls in older battles
- The Phocian wall (both Thermopylae days) and the Osowiec fort ramparts are now `works` walls instead of the plain indestructible `walls`, so they are drawn as masonry and can be broken. Winners unchanged over two seeds; no piece fell.
- Left as they were: Osowiec already has the trenches, wire and Maxims the sources mention, and they name no concrete bunkers on the Sosnenskaya position.

### 2026-12-24: Jerusalem 1099, the siege showcase
- Boyan asked for battles that show the new siege machines and structures. New battle `jerusalem` (`src/scenarios/jerusalem.ts`): stone walls and gates, an outer wall, two siege towers and a small third one, a ram, mangonels on both sides and wall turrets. New units `crusader-knight`, `crusader-foot`, `fatimid-infantry`, `fatimid-archer`, `fatimid-cavalry`; flags `lorraine`, `toulouse`, `normandy-flanders`, `tancred`, `fatimid` (heraldry is later than 1099, so stand-ins). Terrain box `jerusalem` in `build_terrain.py` (the surface model is smoothed to lose the modern city).
- `WorkDef` gained `side` and `hp` (see Structures). No other battle used works at the time, so their behaviour was unchanged. The battle creator does not set either yet.
- History: worldhistory.org article 1254 and the Wikiwand article on the 1099 massacre; numbers and positions as in the battle's `notes`.

### 2026-12-24: Salamis and naval combat
- Boyan left the choice of battle and new mechanic to Claude for the holidays. New battle `salamis` (366 Greek and 650 Persian triremes on real GLO-30 terrain, 8 m cells, modern harbour piers removed) and ships: see "Naval combat". New flags `athens.svg`, `aegina.svg`.
- Losses run higher on the Greek side than Diodorus reports (more than 40 ships against more than 200): captures by boarding are the lever.

### 2026-12-24: Structures and siege machines
- Boyan: add bunkers, bunker machine guns, siege machines, trebuchets, forts and so on. See "Structures and siege machines". All are placeable in the battle creator (Units and Build tabs) and saved in share links.
- The nine premade battles run headless with results identical to before this change.

### 2026-12-24: Realistic damage
- Boyan: soldiers took 10-30 arrows without dying, and tanks took hundreds of bullets and bombs. New model, see "Damage" (`src/sim/damage.ts`). Before, a hoplite took about 70 arrows from the front and an M1A1 about 240 bombs; now two hits that get through put anyone down, and a tank is either penetrated or untouched.
- Slivnitsa `damageFactor` 1.6 -> 1.1.
- All nine battles run headless to the end (two seeds, default detail): same winners as before. Losses are close to before, except: Germans at Osowiec about 460 (was 110; sources disagree), Iraq about 60,000 killed or knocked out (was 49,000), coalition under 200 (was 500), Immortals in the Thermopylae last stand vary a lot between runs (350-1,900).

### 2026-12-21: Sprites redrawn in a cartoon style
- All vehicle, aircraft, gun and projectile SVGs redrawn: cel shading, per-vehicle details checked against top-view references found online (skirts, hatches, turret boxes, drums, stores, rotor blades), spoked-wheel gun carriages with shot boxes. Gun crews are unchanged in number.

### 2026-12-21: Turrets, and new vehicle, aircraft and projectile art
- **Turrets** (`UnitType.turret`: the tanks, IFVs, M109 and MLRS): `facing` is now the hull, which turns towards where it is driving (0.8 rad/s, backs up rather than spin round, slows while turning). `World.turret` turns at 1.2 rad/s onto its own target (`World.layGun`) and fires only when it bears, on the move and while withdrawing too. Muzzle flash from `World.muzzle`. To add one: set `turret` and provide `<id>.svg` (hull) and `<id>-turret.svg` (turret, pivot at the centre of the viewBox).
- **Projectiles:** tank guns fire `PK.TankShell` (flat, finned dart), MLRS `PK.Rocket`; shells, bombs and tracers have their own art (`tank-shell`, `rocket`, `shell`, `bomb`, `tracer`, `muzzle-flash`, `blast`.svg), with a flash and fireball on impact.
- **Art redrawn** top-down from each type's proportions and layout (all 11 turreted vehicles, A-10, F-15E, Apache). Dimensions were partly checked online (M60, Bradley, MLRS, A-10, Apache); the rest are from general knowledge.
- Desert Sabre still ends with a coalition win at 400 s. Losses moved: coalition about 800 (was under 100), Iraq killed or knocked out about 49,000 (was 31,000-38,500).

### 2026-12-21: Flag creator
- In the battle creator: Factions tab, **Make flag**. Layouts, three colours (or the faction colour, marked `class="tint"`), up to 12 emblems (stars, crescent, crosses, eagle, sun, shapes, lambda, letters) with position, size, turn and colour, live preview, SVG download. Works on phones.
- `src/scenarios/flagDesign.ts` (design data and `flagSvg`), `src/ui/flagEditor.ts` (the pane). A faction's `design` is saved in the battle and share link and checked in `custom.ts`; only the data is stored, never SVG. A downloaded SVG dropped into `public/art/flags/` works as a normal flag.

### 2026-12-21: Regiments keep their own ground
- **Why they mixed:** fewer men per circle made every block wider by the square root of the extra circles, but the regiments stayed where they were, so neighbours stood inside each other (Spartans and Thespians at 2 men per circle).
- **Now:** a phalanx keeps its authored frontage and gets deeper instead; follower offsets grow with the blocks (the ice wedge). `World.separate` edges apart any two same-side blocks that overlap, at deployment and during the battle, for every formation except loose, column and orb (followers, routed, engaged and withdrawing regiments are left alone). Some Desert Sabre 24th Infantry vehicles still overlap, and a sliver of the sergeants and Dorpat knights on the ice.
- Re-ran every battle at its default level: all winners unchanged.

### 2026-12-21: Battle creator and UI tidy-up
- **Battle creator** in the browser, on PC and phone (see "Battle creator").
- **UI:** settings row folds away behind ⚙ (closed by default on phones, where it was unreachable before); compact phone top bar; side totals fold on tap; the briefing scrolls with Begin always in view; **Hide UI** (⛶ button or H; ☰ or Esc brings it back).
- No simulation or premade battle changes, so the battles were not re-run.

### 2026-12-20: Planes fly like planes
- Boyan: the A-10s and jets looked like VTOL, and strikes should be visible. `UnitType.jet` ('gun' or 'bombs'): `World.flyJet` keeps the flight moving, turning with a wide radius (30 m A-10, 45 m strike jet) onto the enemy nearest its waypoint, running over him, extending and coming round again. Apaches still hover.
- Strikes (`World.strike`, projectile kinds `PK.Gun` / `PK.Bomb`): a line of 9 cannon hits or a stick of 5 bombs per aircraft, with tracers, fireballs (`public/art/units/blast.svg`, a negative puff size) that turn to dust. Wings narrow while banking. Damage is 0.12 of the unit's, or strikes wipe out whole garrisons before they surrender.
- Each Desert Sabre air regiment is now a third as many circles, spread wider. Result: coalition wins; Iraq about 31,600 killed or knocked out, 115,000 surrendered, 45,000 left the field. All other battles keep their winners.

### 2026-12-20: Shipka Pass (1877)
- **New battle `shipka`:** the second battle of Shipka (21–26 Aug 1877, Russo-Turkish War) on real GLO-30 terrain (8 m cells, 9.8 × 12.2 km: the saddle, Mount St Nicholas 1,326 m, the Shipka road to Gabrovo in the north and the Ottoman camp at Shipka village in the south). Six days run in about 11.5 minutes, marches sped up ten times.
- **History:** about 5,500 Russians and Bulgarian volunteers (36th Orel Regiment, five druzhinas, Cossacks, 29 guns in the Steel, Big, Little, Central and Round batteries) against Suleiman Pasha's 12,000, growing to about 26,000. Reinforcements come on the timeline: Bryansk Regiment on 21 Aug, the 4th Rifle Brigade on 23 Aug (it retakes the Central Battery), Dragomirov's 14th Division overnight on 23/24 Aug. Ottoman waves on 21 and 23 Aug and the flank columns round Bald Mountain and towards Wooded Hill; Russian counterattacks on 24-25 Aug, the Wooded Hill lost again, last Ottoman assault on 26 Aug. Casualties follow the sources (about 3,500-4,000 defenders and 6,500 to almost 10,000 Ottomans). Sources: Wikipedia (Battle of Shipka Pass, Nikolai Stoletov, Samara flag), the Great Russian Encyclopedia (Оборона Шипки 1877) and Warfare History Network (The Siege of Shipka Pass).
- **New units and art:** `imperial-infantry` (Krnka), `opalchenets` (1877 volunteer), `ottoman-infantry` (Peabody-Martini), `imperial-gun`, `ottoman-gun` (Krupp), `cossack`, `circassian`: SVGs in `public/art/units/`. Flags: `russia-1877.svg` (the black-yellow-white imperial colours of 1858-83), `samara.svg` (red-white-blue with a gold cross; replace with a picture of the real flag if you have one) and `ottoman.svg`. Three factions: `russia` and `opalchentsi` on side 0, `ottoman` on side 1.
- **Commanders:** Radetzky, Stoletov, Derozhinsky, Dragomirov, Süleyman Pasha and Hulusi Pasha (the Ottoman column commanders and the 4th Rifle Brigade's commander are not named in the sources used). Nobody can die; Dragomirov's wound and Derozhinsky's mortal wound are in their fate texts and the captions.
- **Positions of the batteries and battalions are approximate** (the sources name the hills, not exact coordinates). The Samara flag colours come from Wikipedia and FOTW and are worth checking against a photograph.
- `tools/build_terrain.py` has a `shipka` map (needs tile N42 E025): `python tools/build_terrain.py <tiles> shipka`.
- Added as new files (`shipka.ts`, the art, `public/data/shipka.*`) plus one line in `scenarios/index.ts` and seven unit types at the end of `unitTypes.ts`. No engine changes.
- Re-tested the older battles headless: thermopylae-1 Greeks hold, thermopylae-3 Persians win (528 s), ice and ice-legend Rus win (457 s, 484 s), slivnitsa Bulgaria. All as before.

### 2026-12-20: The Attack of the Dead Men (Osowiec, 1915)
- **New battle** `osowiec` (`src/scenarios/osowiec.ts`): 7 hours compressed into 8 minutes, 6x marches.
- **Terrain:** real, GLO-30 N53 E022 (`python tools/build_terrain.py <tiles> osowiec`). The DEM barely shows the Biebrza, so the script carves it along an approximate course.
- **Engine:** `Scenario.gas` (`src/sim/gas.ts`: cloud position is a function of time, shared by sim and renderer; men without `UnitType.gasMask` lose hp, unevenly), `terrain.wire` (slows to 0.4), `OrderChange.panic` (scripted rout), `UnitType.crewServed` (machine guns are never split by men-per-circle).
- **Units and art:** Russian infantry, militia, gassed infantry (rag, blood), German Landwehr, Maxim and MG 08, fortress gun, German howitzer, gas and wire sprites. Flags russia and german-empire.
- **History, uncertain:** German numbers (about 7,000 usual; some Russian studies say only patrols engaged, about 200 casualties); which companies led (13th, or 8th and 13th, plus 14th and reserves); blood-coughing imagery and the trampling on their own wire are later or popular accounts; company positions, forts and river course are approximate. Sources: en and ru Wikipedia (Attack of the Dead Men), en Wikipedia (Osowiec Fortress).
- **Tuning is game balance:** gassed men have armour 0.75 so the counterattack survives contact.

### 2026-12-20: Operation Desert Sabre (1991)
- **New battle** `desert-sabre` (`src/scenarios/desertsabre.ts`): the 100-hour ground war, 1:250, 1 hour = 4 s, 1 circle = 100 men with their vehicles (air circles are flights). Coalition and Iraqi order of battle, provinces, captions, ceasefire at 400 s.
- **Terrain:** real Copernicus GLO-90 (N28-N30 x E044-E048), built by `desertsabre()` in `tools/build_terrain.py`. The downloaded tiles were removed afterwards; fetch them again to rebuild.
- **Units and art:** M1A1, Challenger, AMX-30, M60, T-72, T-55, Bradley, Warrior, BMP, M109, MLRS, Iraqi artillery, A-10, strike jet, Apache, US / Arab / Iraqi infantry. Flags: usa, uk, france, egypt, saudi, iraq.
- **Engine:** `UnitType.flies` (aircraft ignore terrain and collisions; nothing can hit or target them; drawn on top with a shadow) and `standoff` (halts at firing range on advance). Tank guns are weapon `cannon`.
- **Headless result:** coalition wins at 400 s with under 100 coalition dead (historically a few hundred); Iraq about 38,500 killed or knocked out, 115,000 surrendered, 45,000 left the field (game estimates). Other battles keep their winners.

### 2026-12-20: Engine optimization
- **Why:** Boyan wants soldier counts close to real, and 60,000+ circles ran too slowly. Guides: the mjgdev video, Simon Schaep's research repo, plus profiling. Details under "Performance".
- **Faster:** the spatial hash was most of every step on big maps (now sized by soldiers), enemy search skips empty areas, collision reads contiguous copies. Slivnitsa at authored detail 5.1 -> 2.1 ms per step.
- **Worker thread:** the simulation runs in a Web Worker; drawing, camera and UI no longer wait for it. `?noworker` runs it on the main thread. Verified in Chrome: same positions both ways.
- **More soldiers:** new "Men per circle" menu. Defaults now: Slivnitsa 5 (12,400 circles, was 10), Thermopylae 2 (13,600 circles, was 5), Battle on the Ice 1 (5,300 circles, was 2). Slivnitsa can go to 1 (61,648 circles) but the losses are unbalanced; the campaign stays at 25.
- **Re-tested all six battles to the end** at authored detail and at the new defaults: thermopylae-1 Greeks hold (600 s); thermopylae-3 Persians win (461 s authored, 347 at 2 per circle); ice Rus win (353 s, 411 at 1 per circle); ice-legend Rus win (341 s); slivnitsa Bulgaria wins at the time limit (680 s; losses 680 Bulgarian and 3,080 Serbian at 10 per circle, 2,970 and 4,140 at 5); campaign1885 Bulgaria wins at the ceasefire (560 s). Collisions no longer depend on processing order, so numbers differ slightly from before (the old Slivnitsa figures were 900 and 3,600).

### 2026-12-20: Closer to real soldier counts in 1885
- Boyan asked for real soldier counts like Thermopylae (5 men per circle). Slivnitsa is now 10 men per circle (about 6,300 circles, 40 before) and the campaign 25 (about 2,900 circles, 250 before), each step about 5 ms like Thermopylae. At 10 men, the campaign took 15 ms per step, too slow.
- The campaign draws soldiers and smoke at about true size (`spriteScale` 0.15), so armies are blocks of small dots.
- **Fixes found on the way:** rifles never fired on the campaign map (the soldier AI's 50 m minimum range and 6 m, 4 m and 30 m distances now scale with `rangeFactor`). Broken regiments on the campaign ran up to 375 km and vanished (rout distances now scale with `mapScale`, and the routed stop and rally instead of leaving the field). Trenches added at Slivnitsa, at Popov's position and on the Visker heights on the campaign map.
- Damage: campaign `damageFactor` 0.04, Slivnitsa 1.6, tuned to the historical ratio of losses.
- Re-tested all six battles; the four older ones are unchanged.

### 2026-12-20: Smaller soldiers on the 1885 campaign map
- Boyan saw giant soldiers on the campaign map. Its `spriteScale` went from 4 to 1, so each circle (250 men) is now about 1.5 km across at the map's 1:250 scale, and a division's block roughly matches a real division's front. Boyan chose to keep the soldier circles rather than HOI4-style counters. Render-only change, so battle outcomes are unchanged.

### 2026-12-20: Believable rout
- **Why it looked chaotic:** routed men never turned round (they ran backwards, still facing the enemy), and each man fled from whichever enemy was nearest to him, so the crowd scattered in all directions and flickered as that enemy changed.
- **Now:** a broken regiment runs together along one escape route to its own rear (or its scripted exit), as a loose crowd spread across the route, each man facing where he runs and at his own pace. They pass through their own formed troops instead of shoving them. See "Rout" under the AI concepts.
- **Commanders:** a regiment's named commander can only die if `commanderFalls` is set (Leonidas, Demophilus, Abrocomes). Testing showed Alexander Nevsky could fall at Lake Peipus.
- Re-tested all six battles: same winners (thermopylae-1 Greeks hold; thermopylae-3 Persians; ice and ice-legend Rus; slivnitsa and campaign1885 Bulgaria). In the legend more fleeing crusaders run across the broken ice and drown (about 300 instead of 170).

### 2026-12-20: Serbo-Bulgarian War (1885)
- **Two new battles:** `slivnitsa` (the decisive three-day battle on a real 11×12 km map, 8 m cells) and `campaign1885` (the whole war on a 1:250 map from Pirot to Plovdiv and Stara Zagora, GLO-90). The campaign shows the troop movements that decided the war: the Rumelian battalions rushed west by rail and forced march to reach Slivnitsa in time, then the counter-offensive to Pirot and the ceasefire.
- **Divisions and commanders** for both armies (Prince Alexander I, Racho Petrov, Guchev, Benderev, Popov, Tantilov, Panitsa, Nikolaev, Uzunov; King Milan I, Jovanović, Topalović, Mišković, Praporčetović, Binički, Lešjanin), all as division commanders because all survived.
- **New unit types and art:** Bulgarian infantry (Berdan), Serbian infantry (šajkača, Mauser–Milovanović), Bulgarian volunteers, Krupp and La Hitte guns with crews, hussars. Flags of Bulgaria and Serbia.
- **Engine:** rifles, cannon and shells with splash, gun smoke, trenches with cover, scenario time and scale factors, `mapScale`, fast moves for railways, adaptive nav grid and spatial hash for big maps. See "Gunpowder era" under Architecture.
- **Sounds:** `rifle`, `cannon`, `shell-burst` (synthesised placeholders, swappable like the rest).
- Re-tested: thermopylae-1 Greeks hold; thermopylae-3 Persians win at 432 s; ice 357 s; ice-legend 332 s; identical to the code before this change. Sources: Wikipedia (Serbo-Bulgarian War, Battle of Slivnitsa) and the works cited there; strengths and casualties are disputed, see each battle's notes.

### 2026-12-20: Divisions and commanders
- **Data format:** `armies`, `divisions`, `commanders` on Scenario and `division` on RegimentDef. See "Divisions and commanders".
- **Order of battle panel** under the forces panel: each side's overall commander, its divisions with commanders and live strength, and (click a division) a note and its regiments with status (formation, fighting, routing, surrendered, destroyed, not yet arrived). Clicking a regiment or name moves the camera there. The forces panel shows only side totals when a battle has divisions.
- **Commanders on the map:** name tags above commanders fighting in a regiment (`RegimentDef.commander`), and dashed tags behind the division for commanders who led from the rear. A fallen commander gets a † and is struck through in the panel. A Commanders checkbox hides the tags.
- **Hover cards** with title, dates, a short bio and the commander's fate in that battle. The briefing lists each side's commanders.
- **Historical commanders** for all four battles, sourced from Herodotus (Thermopylae) and the Novgorod First, Laurentian and Livonian Rhymed chronicles (Peipus). Unrecorded leaders are marked as such.
- On Thermopylae days 1-2 all commanders are division commanders, so Leonidas cannot fall before day 3. On day 3, Xerxes' brother Abrocomes leads the levies (he fell over Leonidas' body, 7.224). Re-tested: outcomes unchanged (day 1 Greeks hold; day 3 Persians win about 520 s; ice Rus win about 477 s; legend 167 drowned).

### 2026-12-20: Formations and manoeuvres
- **Formations:** phalanx (Greek hoplites), shieldwall (Novgorod militia), crescent (Persian levies on day 3), column, orb, plus the existing line, wedge and loose.
- **Keeping formation:** soldiers hold their places while fighting, and ranks close up from behind instead of the block melting into a crowd.
- **Manoeuvres:** marching in column and deploying near the enemy, flank attacks by cavalry, orb when surrounded, and the rear ranks pressing forward in contact.
- All four battles re-tested; the outcomes are unchanged.

### 2026-12-20
- **Provinces:** HOI4-style named provinces and regions on both maps. Faint borders, the province name and the troops in it on hover, big curved region names when zoomed out, and a Provinces toggle. See "Provinces and regions".
- **Sounds:** all sounds can be replaced with recordings via `public/audio/sounds.json`, with random variants and a volume per sound. The synth stays as the fallback.
- **Flags:** flags keep their own proportions and can be PNG, JPG or WebP pictures.
- **Units:** fixed spearmen with a shield having three hands. They now hold the spear one-handed.
- **HUD:** the helots are a separate faction in the last stand, so Sparta shows 300 instead of counting the helots too.
- Added this file.

### 2026-12-19: Real battles, sound, flags, AI
- **Terrain:** real terrain from the Copernicus DEM for Thermopylae and Lake Peipus. The ancient coast is restored at Thermopylae, and false ponds from the modern data are removed.
- **Battles:** Thermopylae days 1–2, Thermopylae last stand, Battle on the Ice, and Battle on the Ice (legend), each with a briefing, captions and sources.
- **Art:** units and flags as SVG files in the reference style. Real emblems: Λ for Sparta, the Achaemenid falcon, the Teutonic cross, the Dannebrog, the Novgorod banner and others.
- **Sound:** synthesised battle sound. Music on battle start, from a YouTube link or an mp3.
- **AI:** formations (line, wedge, loose), terrain-aware marching, reserves taking turns in the line, cavalry charge cycles, morale, rout and rally, fighting retreats, surrender, archers avoiding friendly fire.

### 2026-12-19: Step 1, engine foundation
- WebGPU renderer (height-coloured terrain, instanced sprites), simulation core, first test battles, camera controls.

## Next up
- Nothing is planned. Not tested yet: a real phone and a real graphics card (all checks used software graphics and an emulated phone).
