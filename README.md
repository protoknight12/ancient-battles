# Ancient Battles Dioramas

A top-down WebGPU battle simulator in the spirit of TABS: pick a historical battle, press Play and watch it unfold.

## Running it

You need [Node.js](https://nodejs.org/) 22 or newer and a browser with WebGPU (current Chrome or Edge on Windows).

```
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

## Battles

| Battle | What happens |
| --- | --- |
| Thermopylae: the first two days (480 BC) | The Greeks hold the narrows in front of the Phocian wall, taking turns in the line. The Medes and Cissians are beaten back, then the Immortals. The Spartans feign flight (Herodotus 7.211). |
| Thermopylae: the last stand | Leonidas advances into the wider pass, falls back to the hillock when the Immortals appear behind him, the Thebans surrender and the rest die under the arrows. |
| Salamis (480 BC) | The Greek fleet draws Xerxes' far larger one into the straits and rams it. Triremes row, ram, shear oars, board and founder. |
| Jerusalem (1099) | The First Crusade storms the city: siege towers, a battering ram, mangonels and breakable walls and gates. |
| Battle on the Ice (1242) | The crusader wedge crosses frozen Lake Peipus, strikes the Novgorod foot, and is surrounded by the Rus cavalry on both flanks. |
| Battle on the Ice: the legend | The same battle as told in later chronicles and Eisenstein's film: the ice gives way under the fleeing armoured knights. |

Troop numbers follow the ancient and medieval sources (and modern estimates where those are fantasy). Each battle's briefing (the ⓘ button) says how many men one circle stands for and where the details come from.

## Making your own battles

Press **✎ Create**. Sculpt the ground, set up factions and their flags, place regiments (tap a unit to edit it, drag to move it), name provinces, paste a YouTube link for music, then press Play. Battles are saved in your browser as you go; **Share** copies a link, and **Download** / **Open file** move them between devices.

## Controls

- **H** or ⛶ hides the interface; ☰ or Esc brings it back
- **Drag** to pan, **mouse wheel** to zoom, or use **WASD / arrow keys**
- **Space** or the Play button to start and pause
- Speed menu for slow motion or fast forward; Restart resets the battle
- **Hover** over the map to see the province's name and which troops stand in it; zoom out to see the region names. The Provinces checkbox hides borders and names
- Contours toggles the height lines; Sound and Music have their own volume sliders

## Sound and music

Every battle sound (hooves, footsteps, bows, crossbows, slings, javelins, clashing metal, shield hits, war cries, horns, cracking ice, the sea and the wind) has a synthesised placeholder. To use your own recordings, put them in `public/audio/` and list them in `public/audio/sounds.json`; `public/audio/README.md` lists every sound name.

Music starts with the battle. Either paste a YouTube link into the box in the top bar (it is remembered per battle and plays in the small player in the corner), or put an mp3 in `public/music/` (see `public/music/README.md`). The Battle on the Ice looks for `battle-on-the-ice.mp3` (Prokofiev, *Alexander Nevsky*).

## Terrain

The heightmaps in `public/data/` come from the Copernicus GLO-30 digital elevation model (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA). `tools/build_terrain.py` rebuilds them from the free tiles and documents the changes made for the period: at Thermopylae the coast is moved back to where it ran in 480 BC, before the Spercheios silted up the gulf.

## Art

Units, weapons, mounts and flags are SVG files in `public/art/` (`units/` and `flags/`). To replace one, save your own file over it with the same name and reload. Parts with `class="tint"` take the faction colour. Edit them in any vector editor (Inkscape, Illustrator, Figma). Unit drawings use 1 unit = 1 metre with the soldier facing right (viewBox `-3 -3 6 6`).

Flags can be any shape; they keep their proportions. A flag can also be a picture: put `sparta.png` (or .jpg/.webp) in `public/art/flags/` and change the faction's `flag: 'sparta'` to `flag: 'sparta.png'` in the battle's file in `src/scenarios/`. Greek cities had no flags, so their banners carry the emblems from their hoplite shields and coins (Λ for Sparta, the koppa for Corinth, the club for Thebes and so on).

## How it is organised

- `src/sim/` is the simulation: the unit catalogue (`unitTypes.ts`), the terrain (height, slopes, water, fords, breakable ice, walls, path finding) and the battle logic in `world.ts` (formations, orders, reserves rotating into the line, melee, missiles, morale, routing and rallying). It has no rendering code, so it can be tested on its own.
- `src/gpu/` is the WebGPU renderer: height-coloured terrain with hillshading and contours, and instanced unit sprites from an atlas built from the SVGs at startup.
- `src/audio/` is the sound engine and the music player.
- `src/scenarios/` holds the battles as plain data: heightmap, factions with flags, regiments with unit type, size, position, formation and timed orders, and the captions shown during the battle.
