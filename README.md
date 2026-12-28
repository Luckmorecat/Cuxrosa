# Cuxrosa

A self-contained, zero-dependency, low-poly 3D browser survival roguelike engineered for mobile touch controls and low-end devices.

## Play

- **Play online (GitHub Pages):** [https://luckmorecat.github.io/Cuxrosa/](https://luckmorecat.github.io/Cuxrosa/)
- **Play locally:** Download the whole folder and open `index.html` in any modern mobile or desktop browser (no build step, server, or external CDN required). `index.html` needs the `css` and `src` folders next to it.

## Features

- **Single Level**: *Sunlit Pine Valley* — low-poly rolling-hills arena, 220 m across, with pine trees, mossy boulders, breakable clay pots, 4 Charge Shrines, 6 escalating-cost Treasure Chests, and the **Boss Skull Portal** on the hilltop in the far north.
- **Single Playable Character**: *Sir Bonk* — starts with the **Bonk Sword**, double jump, and the **Reinforced Bonk** passive (+2% Armor and +2% Damage per level).
- **3 Difficulties**: *Easy*, *Normal* and *Hard*, chosen on the start screen and again at the end of each run. With every minute, foes on
  Normal and Hard come faster, hold out longer and hit harder than on Easy, and more of them are elites, which leave fewer free chests. The
  king hits hardest of all and rests less between his attacks. How fast foes move and how they warn of their attacks is always the same, and
  on Normal and Hard no single blow kills a hero who has full health.
- **3 Unique Foes** (plus crowned **Elite** variants):
  1. **Goblin Bonker** — fast melee pack chaser.
  2. **Bone Archer** — keeps distance and fires telegraphed bone arrows.
  3. **Moss Golem** — heavy slate brute with a red-lane telegraphed bull rush.
- **2 Unique Mini-Bosses** (guaranteed **Free Golden Chest** on defeat):
  1. **Grommash the Iron Boar** (spawns at `3:45` remaining) — red-lane tusk charge + jumpable tremor shockwave.
  2. **Pyro-Lich Vex** (spawns at `1:45` remaining) — 5-orb ember volley, 3 meteor strike zones, and goblin summons.
- **1 Main Boss** (summoned at the **Boss Skull Portal**):
  - **The Obsidian King** — 3-phase altar fight with invulnerability shield domes at 66% and 33% HP requiring players to capture **Runic Altars** (2 in Phase 2, 3 in Phase 3) to shatter his shield and stun him.
- **Roguelike Mechanics**:
  - **5 Auto-Attacking Weapons** (up to 4 equipped): Bonk Sword, Firestaff, Bananarang, Lightning Rod, Bonk Aura.
  - **7 Stat Tomes** (up to 4 slots): Might, Haste, Size, Quantity, Agility, Luck & Crit (supports >100% Mega-Crits), Vitality.
  - **5 Rarity Tiers** (Common → Legendary) scaled by Luck.
  - **8 Stackable Chest Relics**: Springy Boots, Magnet Ring, Spiky Pauldrons, Turbo Greaves, Vampiric Fang, Bonk Charm, Lucky Clover, Aegis Bubble.
  - **Slope Sliding & Multi-Jump**: Downhill acceleration, bunny-hop momentum preservation, and airborne damage bonuses.
  - **Power-Ups & Final Swarm**: Magnet, Overcharge (2× attack speed), Mega Nuke, Roast Meat, and the endless Final Swarm when the 5:00 timer hits `0:00`.
  - **Cartoon Look**: Bands of light, dark outlines, soft shadows, stylised ground and clouds in pure WebGL. Light and colours change with the final swarm and the boss fight. Foes right in front of the camera become like glass, and so does everything that stands between it and the hero: the portal, trees, a boss. So he never gets lost, nor does a danger zone.
  - **Low-End Friendly**: Low-poly models and instanced drawing: a crowd of 100 foes takes about 60 draw calls, no more than one of 20. Of the ground only the pieces in sight are drawn. Procedural Web Audio SFX.
  - **Minimap**: Round and turned like the camera, 76 m to each side of the hero. What is further away sits at its rim, with a point in its direction: the portal, unused shrines, bosses, altars and free golden chests.
  - **Graphics Settings**: Low, Medium and High, or your own mix of resolution, smooth edges, shading, outlines, shadows and effects, with the running game next to the menu. The first choice fits the device, and the resolution drops by itself while the game stutters. How far you see, foes and everything that warns of danger are the same in every setting.
  - **Same Game Everywhere**: The rules run in fixed steps of 1/60 s with smooth motion in between, so 30, 60, 90 or 144 Hz play alike, with the same foe limits in every graphics setting.
  - **Considerate**: Remembers graphics, sound, camera mode, mouse speed and difficulty in the browser, pauses when the page is hidden or loses the focus, and picks the run up again after the browser has lost the graphics.

## Controls

- **Mobile / Touch**:
  - Left floating / smart-anchor virtual joystick: Move (camera-relative; anchors near the resting ring or follows your thumb)
  - `AUTO` / `FREE` camera button (top right): Toggle steering-follow camera (**AUTO** by default on touch devices) vs. manual camera orbit
  - `LOW` / `MED` / `HIGH` button next to it: The graphics presets, and `OWN` for your own mix. All options: `Graphics` on the start and the pause screen
  - `JUMP`: Multi-jump (pips show remaining jumps)
  - `SLIDE`: Dash / slope-slide downhill
  - Drag open right side: Orbit camera manually
  - Stick and buttons make room while you play with a keyboard. The next touch brings them back
  - Contextual button appears near Chests or the Boss Skull Portal
  - Full screen button (top right, start and pause screens): not on iPhones, whose browsers do not allow it
- **Desktop**:
  - `WASD` / Arrow Keys: Move
  - `Space`: Jump (double/multi-jump)
  - `Shift` / `C`: Slide
  - Mouse: Orbit camera, no button needed. The pointer is hidden while you play; menus, cards and `Esc` bring it back
  - Click: Open the Chest nearby. For the Boss Skull Portal, stand in front of it for a moment
  - `Q` / `E`: Orbit camera with the keys
  - `Mouse Look` on the pause screen: Slow, Normal, Fast or Off. With Off the pointer stays free, and dragging the right side orbits. Blocked: the browser does not allow it for this page
  - `Camera` next to it: Free, or Auto to turn with the hero. Auto waits for 4 seconds after you have moved the mouse
  - `1` / `2` / `3`: Choose upgrade / shrine cards
  - `P` / `Esc`: Pause
  - `F`: Full screen (`Esc` leaves it and pauses)

## Recording the speed of a run

If the game is slower than the display of a device, it can record why. Pause a run, press **Record Speed**, let the thin line at the
top of the screen finish, and play on; the FPS counter is red meanwhile. For a comparison, play a minute with `HIGH` and a minute
with `LOW`, or with mixes of your own: the report keeps all of them apart, and also every size of the picture that the automatic
resolution has chosen. Then pause and press **Copy Recording** (it is also on the screen at the end of a run). The report is plain
text: how evenly the pictures came, how much time the rules, the HUD, the 3D picture, the 2D layer, the browser and, if it tells,
the graphics card took, how fast the display is when nothing is drawn, whether late pictures are scattered or come in stretches,
whether that has to do with touching the screen, and the longest gaps. It names the browser, the graphics chip, the size of the
window and the graphics options. Nothing is sent anywhere. See `src/ui/recorder.js`.

## Sandbox and benchmark

`sandbox.html` opens the game with a panel for trying things out. Open the file, or, on a phone and once it is published,
[https://luckmorecat.github.io/Cuxrosa/sandbox.html](https://luckmorecat.github.io/Cuxrosa/sandbox.html).

- **Scenes**: crowds of 0 to 200 foes, every phase of the boss fight, the final swarm, two galleries with all effects, the map.
  **View** shows basic, rich and max effects beside each other, or how many see-through layers lie on top of each other.
- **Models**: every hero, foe, boss, prop and pickup on a turntable, in its poses, as a whole or part by part, with its size
  and triangles.
- **Run**: pause, single steps, slow motion, foes that stand still, a hero who cannot be hurt, any foe or boss on demand,
  another hero, map, difficulty or seed, and a jump to any moment of a run. The sandbox is on Easy unless one chooses
  another, the benchmark always.
- **Stats**: frame times, processor time, draw calls, triangles, everything that is alive, and every single graphics option.
- **Benchmark**: the same seven scenes in every graphics preset, several times, in about 75 seconds (or 30). It compares
  the result with an earlier one and marks what is clearly better or worse. Times are marked only when both runs had the same
  conditions: device, window, display, length, and nobody touched or turned the device or left the page. Draw calls and
  triangles are exact and can be compared between devices, too, if the window has the same size. A preset that has other
  settings now than in the earlier result is left out, and the text says what is different.

New heroes, foes, bosses, maps, props, weapons and effects appear in it by themselves. On a phone, close the panel with ✕; the little
button with the pictures per second brings it back. The address always describes what is on screen, so it can be copied,
reloaded and sent:

```
sandbox.html?scene=crowd&foes=60&quality=high      sandbox.html?model=goblin&pose=windup&elite=1
sandbox.html?scene=boss&phase=2&shield=1&ui=0      sandbox.html?scene=effects&show=firestaff&view=levels
sandbox.html?scene=final-swarm&view=layers         sandbox.html?bench=short
sandbox.html?scene=boss-swarm&quality=low&shade=full&outline=off
sandbox.html?scene=run&difficulty=hard&time=200
```

All options are listed at the top of `src/sandbox/main.js`. `node tests/bench.js` runs the benchmark from the command line.

## Code

Plain scripts that share one global scope, loaded in the order of `src/manifest.js`:

| folder | holds |
|---|---|
| `src/content` | heroes, foes, bosses, maps, difficulties, props, weapons, shots, hazards, effects, upgrades, models |
| `src/game` | rules: state, stats, combat, spawning, the step of 1/60 s |
| `src/render`, `src/audio` | WebGL engine and shaders, graphics options and presets (`looks.js`), automatic resolution, models, ground, light, marks on the ground, effects, motion between two steps, 2D overlay, minimap, sounds |
| `src/ui` | HUD, screens, settings and the menu for the graphics, full screen, input, what interrupts a run, the recorder for the speed |
| `src/core` | maths, the clock, checks of the content definitions |
| `src/sandbox` | the sandbox and its benchmark, see above. Not loaded by the game |

**To add a hero, foe, boss, map, prop, weapon or effect**, create one file below `src/content` with a `define...()` call and add one
line to `src/manifest.js`. [docs/adding-content.md](docs/adding-content.md) shows how, with a complete example of each kind. The formats
are described in `src/game/definitions.js`, building blocks for foe behaviour are in `src/game/behaviors.js`, shapes for models in
`src/render/mesh-builder.js`. Mistakes are reported on the screen and in the console with file, id and field.

A model is a function that adds a few boxes and balls; outline, shading, a swaying walk and the place of its health bar come by
themselves. For legs that walk and arms that swing it can have parts and a function that moves them, see "Models" in
`src/game/definitions.js` and `src/content/foes/goblin.js`. There is a limit for triangles and parts, because there can be a hundred
foes; the model viewer of the sandbox says when a model is above it. `node tests/run.js models:` measures every new character: whether
it is closed, can be told from the others and from the ground, and shows its attacks. A map brings its own ground, light, sky and fog.

An effect is a list of rows, one for each flame, ring or handful of sparks, with a level from which it is there: 0 always, 1 Rich,
2 Max. Large and bright ones say `flash`: more than three flashes in a second can harm people, so they share a brake. Shots and hazards are one definition each, with their rule and their look. A foe can shoot in a colour of its own,
and a weapon with new shots and effects fits into one file: see the examples at "Effects" and "Shots" in
`src/game/definitions.js`. What hurts the hero looks the same at every level, and red, orange and yellow on the ground always mean
danger.

How hard Normal and Hard are stands in one file, `src/content/difficulties.js`: a few factors on the numbers of Easy, which are those of
the foes, bosses and maps themselves.

A new foe or boss appears once a map lists it. The start screen has no choice of hero and map yet:
`__GAME__.start({ hero: "id", map: "id" })` in the console starts a run with others than the default. With `difficulty: "hard"` in it,
that run has another difficulty than the one chosen on the screen.

After changing anything in `css` or `src`, run `node tests/version.js`. It writes a new version into `index.html`, so that
browsers do not mix the new files with older ones that they have kept. Tests: see `tests/README.md`.
