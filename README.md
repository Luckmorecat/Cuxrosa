# Cuxrosa

A self-contained, zero-dependency, low-poly 3D browser survival roguelike engineered for mobile touch controls and low-end devices.

## Play

- **Play online (GitHub Pages):** [https://luckmorecat.github.io/Cuxrosa/](https://luckmorecat.github.io/Cuxrosa/)
- **Play locally:** Open `index.html` directly in any modern mobile or desktop browser (no build step, server, or external CDN required).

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
