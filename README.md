# Cuxrosa

A self-contained, zero-dependency, low-poly 3D browser survival roguelike engineered for mobile touch controls and low-end devices.

## Play

- **Play online (GitHub Pages):** [https://luckmorecat.github.io/Cuxrosa/](https://luckmorecat.github.io/Cuxrosa/)
- **Play locally:** Download the whole folder and open `index.html` in any modern mobile or desktop browser (no build step, server, or external CDN required). `index.html` needs the `css` and `src` folders next to it.

## Features

- **Single Level**: *Sunlit Pine Valley* — low-poly rolling-hills arena with pine trees, mossy boulders, breakable clay pots, 4 Charge Shrines, 6 escalating-cost Treasure Chests, and the north hilltop **Boss Skull Portal**.
- **Single Playable Character**: *Sir Bonk* — starts with the **Bonk Sword**, double jump, and the **Reinforced Bonk** passive (+2% Armor and +2% Damage per level).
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
  - **Low-End Friendly**: Flat-shaded pure WebGL (~5,658 total asset triangles across all models), `HI`/`LO` graphics toggle adjusting DPR/fog/enemy caps, procedural Web Audio SFX, and a camera-aligned circular minimap.

## Controls

- **Mobile / Touch**:
  - Left floating / smart-anchor virtual joystick: Move (camera-relative; anchors near the resting ring or follows your thumb)
  - `AUTO` / `FREE` camera button (top right): Toggle steering-follow camera (**AUTO** by default on touch devices) vs. manual camera orbit
  - `JUMP`: Multi-jump (pips show remaining jumps)
  - `SLIDE`: Dash / slope-slide downhill
  - Drag open right side: Orbit camera manually
  - Contextual button appears near Chests or the Boss Skull Portal
- **Desktop**:
  - `WASD` / Arrow Keys: Move
  - `Space`: Jump (double/multi-jump)
  - `Shift` / `C`: Slide
  - Drag right side or `Q` / `E`: Orbit camera
  - `1` / `2` / `3`: Choose upgrade / shrine cards
  - `P` / `Esc`: Pause

## Code

Plain scripts that share one global scope, loaded in the order of `src/manifest.js`:

| folder | holds |
|---|---|
| `src/content` | heroes, foes, bosses, maps, props, weapons, upgrades, models |
| `src/game` | rules: state, stats, combat, spawning, the step of one frame |
| `src/render`, `src/audio` | WebGL engine, scene, 2D overlay, minimap, sounds |
| `src/ui` | HUD, screens, settings, input |
| `src/core` | maths, checks of the content definitions |

To add a hero, foe, boss, map or prop, create one file below `src/content` with a `define...()` call and add one line to
`src/manifest.js`. A file may define several things. Start it with `"use strict"` and wrap its own constants and functions in
`{ }`, because all files share one scope. The formats are described in `src/game/definitions.js`, building blocks for foe
behaviour are in `src/game/behaviors.js`, shapes for models in `src/render/mesh-builder.js`. Mistakes are reported on the
screen and in the console with file, id and field.

A new foe or boss appears once a map lists it. `__GAME__.start({ hero: "id", map: "id" })` in the console starts a run with
other content than the default.

After changing anything in `css` or `src`, run `node tests/version.js`. It writes a new version into `index.html`, so that
browsers do not mix the new files with older ones that they have kept. Tests: see `tests/README.md`.
