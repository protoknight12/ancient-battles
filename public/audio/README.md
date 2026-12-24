# Your own sounds

Every battle sound has a built-in synthesised placeholder. To replace one, put your
recording in this folder and list it in `sounds.json` under the sound's name, then reload the page.

```json
{
  "bow": ["bow1.ogg", "bow2.ogg", "bow3.ogg"],
  "horn": ["horn.mp3"],
  "volume": { "bow": 0.8, "horn": 1.3 }
}
```

- List several files for one sound and a random one plays each time (with a slight pitch change), so repeats don't sound identical.
- Leave a list empty (`[]`) to keep the placeholder for that sound.
- `volume` is optional: 1 is normal, 0.5 half as loud, 2 twice as loud.
- Use `.ogg`, `.mp3` or `.wav`. Subfolders work too: `"hoof": ["horses/hoof1.ogg"]`.
- If a file is missing or broken, the placeholder plays and the browser console (F12) says which file.

| Name | When it plays | Tip |
| --- | --- | --- |
| `clash` | Weapon strikes armour or weapon | short, under 0.5 s |
| `block` | A blow lands on a shield | short thud |
| `bow` | An archer shoots | twang plus whoosh |
| `crossbow` | A crossbowman shoots | |
| `sling` | A slinger throws | |
| `javelin` | A javelin is thrown | |
| `arrow-hit` | A missile hits a man | |
| `arrow-shield` | A missile hits a shield | |
| `arrow-miss` | A missile hits the ground | quiet |
| `rifle` | A rifle shot (1885) | sharp crack, under 0.4 s |
| `cannon` | A field gun fires | deep boom |
| `shell-burst` | A shell bursts | |
| `ram` | A warship's ram strikes a hull | wood crunching |
| `death` | A soldier falls | short grunts and cries |
| `shout` | Random shouts from men in the melee | |
| `war-cry` | A regiment charges | a crowd roaring |
| `horn` | Orders, reinforcements arriving | |
| `trumpet` | Greek trumpet (salpinx) signals | |
| `hoof` | One hoofbeat of galloping horses | one hit, under 0.2 s; it is repeated fast |
| `step` | One footstep of marching men | one step, very short |
| `ice-crack` | Lake ice breaks | |
| `splash` | A man falls through the ice | |
| `battle-din` | Background roar of the fighting (loops; louder the more men fight) | 10 s or longer, loops cleanly |
| `march-rumble` | Low rumble of moving masses (loops) | |
| `ambience-sea` | Background at Thermopylae (loops) | |
| `ambience-wind` | Background wind (loops) | |
| `ambience-ice` | Background on the frozen lake (loops) | |

Recordings must be ones you are allowed to use (your own, CC0 or licensed). Freesound.org and similar sites list each file's licence.
