# Adding content

This guide shows how to add a hero, a foe, a boss, a map, a prop, a weapon with its own shot, and an effect. You need simple
JavaScript and no knowledge of the engine. The examples fit together: at the end a witch fights beetles and a toad king in a marsh.
They are not part of the game, but a test runs every one of them, so you can copy them as they are.

The guide shows one way for each kind. Everything else that you can write is listed in
[`src/game/definitions.js`](../src/game/definitions.js), with a comment for each field. Keep that file open beside this one.

## The way

1. **Make one file** below `src/content`, in the folder of its kind. It calls `defineFoe({ ... })`, `defineMap({ ... })` and so on.
2. **Add one line** with its path to [`src/manifest.js`](../src/manifest.js), next to the files of the same kind and with a comma at the
   end: `"src/content/foes/beetle.js",`. A file without that line is not loaded.
3. **Look at it.** Open `sandbox.html` with a double click. New things appear there by themselves. After a change, reload the page.

   | what you want to see | address |
   |---|---|
   | a model, in all its poses | `sandbox.html?model=beetle&pose=windup` |
   | foes that attack | `sandbox.html?scene=crowd&mix=beetle&foes=5` |
   | a weapon | `sandbox.html?scene=effects&show=hex` |
   | a map from above, and from the ground | `sandbox.html?scene=valley&map=marsh`, `sandbox.html?scene=empty&map=marsh` |
   | a boss, from its second phase on | `sandbox.html?scene=boss&map=marsh&phase=2` |
   | a run, 60 seconds after its start | `sandbox.html?scene=run&hero=witch&map=marsh&time=60` |
   | its last seconds on Hard. The sandbox itself is on Easy | `sandbox.html?scene=run&hero=witch&map=marsh&difficulty=hard&time=170` |

   With an id that is not there, for example `scene=x`, the page lists all that are. With `&god=1` the hero cannot die.

4. **Play it.** The start screen always begins with the usual hero and map. For others open `index.html`, then the console of the
   browser (F12), and type:

   ```js
   __GAME__.start({ hero: "witch", map: "marsh" })
   ```

   Both are optional, and so is `difficulty: "hard"`: without it the run has the difficulty chosen on the screen.
   `__GAME__.summonMainBoss()`, `__GAME__.damageBossToPhase(2)`, `__GAME__.clearAltars()` and `__GAME__.killBoss()` take you through a boss
   fight without playing five minutes for it.
5. **Run `node tests/version.js`** when you are done. It gives the files a new version, so that no browser keeps old ones. It also names
   the files that you forgot in the manifest.
6. **Run the tests**, see [Tests](#tests).

If something is wrong, the game says so on the screen and in the console, with file, id and field, and often with the line. Read the
first message; the others may come from the same mistake.

Three rules for each file:

- It starts with `"use strict";`.
- Constants and functions of your own go inside `{ }`, as in the examples. All files share one scope, so a function called `face()`
  outside of the braces would replace the one of the game.
- An `id` is there only once. It is what other files, the address of the sandbox and the console use.

The order of the lines in the manifest does not matter for names: a map may stand above its foes.

## A prop

Props are the solid things that a map scatters: trees, rocks. It is the shortest kind, so it is a good first one.

```js
// src/content/props/lantern.js
"use strict";

defineProp({
  id: "lantern",
  radius: (scale) => 0.3 * scale, // of the circle that nobody can walk through

  model(mb) {
    mb.addPrism(0, 1, 0, 0.16, 0.1, 2, 6, "#6b4f3a"); // a post: its middle is 1 metre above the ground, it is 2 metres high
    mb.addBox(0, 2.05, 0, 0.6, 0.14, 0.6, "#4a3527");
    mb.style({ glow: 1 }); // what follows shines
    mb.addBall(0, 2.4, 0, 0.26, 0.3, 0.26, "#a7f3d0", 8, 5);
  },
});
```

A model stands on y = 0 and looks towards +Z. All shapes are listed at the top of
[`src/render/mesh-builder.js`](../src/render/mesh-builder.js). Dark outlines and shading come by themselves.

## A foe

This one runs at the hero, stops, shows a red lane, and charges along it. `update()` runs 60 times per second for each foe.

```js
// src/content/foes/beetle.js
"use strict";

{
  const SHELL = "#ff8a1f", DARK = "#3b2a63", HORN = "#fff0b3";
  // 0.7 seconds of warning, then 0.5 seconds with a speed of 18. That is 9 metres, so the lane has to be at least as long
  const CHARGE = { windup: 0.7, len: 9, width: 1.8, drag: 0.8, speed: 18, time: 0.5, rest: 3 };

  defineFoe({
    id: "beetle", name: "Horn Beetle",
    hp: 60, dmg: 14, speed: 6.5, radius: 0.9, xp: 16, gold: 6,
    color: SHELL, waddle: 0,

    update(e, dt, aim) {
      if (runCharge(e, dt, CHARGE)) return; // it is busy
      e.atkCd -= dt; // nobody else counts it down
      face(e, aim);
      if (e.atkCd <= 0 && aim.dist < 9) startCharge(e, aim, CHARGE);
      else chase(e, dt, aim, 5);
    },

    model: {
      parts: {
        body: {
          at: [0, 0.6, 0], // the shapes below are seen from here
          build(mb) {
            mb.addBall(0, 0.15, -0.15, 0.75, 0.6, 0.9, SHELL, 10, 6);
            mb.addBall(0, 0, 0.75, 0.42, 0.36, 0.36, DARK, 8, 5);
            mb.addTube([[0, 0.1, 1], [0, 0.4, 1.45], [0, 0.95, 1.6]], [0.2, 0.15, 0], 5, HORN);
            for (const side of [-1, 1]) mb.addEye(side * 0.22, 0.14, 1.06, 0.14, { pupil: "#7f1d1d" }, 0, side * 0.5);
          },
        },
        legsL: {
          at: [0.5, 0.5, 0],
          build(mb) {
            for (const z of [-0.6, 0, 0.5]) mb.addTube([[-0.1, 0, z], [0.35, 0.1, z], [0.5, -0.4, z]], [0.1, 0.1, 0.06], 4, DARK, DARK, 1, true);
          },
        },
        legsR: { at: [-0.5, 0.5, 0], same: "legsL", turned: true }, // the same shapes, half around
      },
      // p: the parts, s: what the foe does now. Everything starts from its place at rest in each picture
      pose(p, s) {
        const step = Math.sin(s.phase * 3) * s.speed;
        p.whole.rz = 0.07 * step;
        p.legsL.ry = p.legsR.ry = 0.3 * step;
        p.whole.squash(1 - 0.18 * s.hurt);
        if (s.windup > 0) { p.body.rx = 0.6 * s.windup; p.body.y = 0.35 * s.windup; p.body.z = -0.5 * s.windup; } // horn down
        if (s.charging) p.body.rx = 0.3;
      },
    },
  });
}
```

- A foe comes once a map lists it, see [A map](#a-map).
- The building blocks for `update()` are in [`src/game/behaviors.js`](../src/game/behaviors.js): `chase`, `keepDistance`, `startCharge`,
  `shoot`, `shootFan`, `shockwave`, `meteors`, `summonFoes`. All of them warn the player, so you do not have to.
  `summonFoes` calls nobody while 46 foes are on the field (bosses do not count), so fewer may come than you ask for.
- For one that shoots, `update()` can look like this:

  ```js
  e.atkCd -= dt;
  keepDistance(e, dt, aim, { near: 8, far: 14, back: 0.7, circle: 2, grip: 4 });
  face(e, aim);
  if (e.atkCd <= 0) { shoot(e, aim.nx, aim.nz, { kind: "ember", from: 1, speed: 11, dmg: 10, life: 2.5, r: 0.6 }); e.atkCd = 2.5; }
  ```

  In the pose `s.soon` goes from 0 to 1 in the last half second before that. Show it, so that players see the shot coming.

## A boss

A boss is a foe with a `role`. A `"mini"` boss comes at a time that the map says. A `"main"` boss waits in the portal, and beating it wins
the run. This main boss has two phases. The first ends at half of his health: a shield goes up until the player has captured two altars.

```js
// src/content/bosses/toad.js
"use strict";

{
  const SKIN = "#e8509a", BELLY = "#fff0c9", DARK = "#7b1f5c", GOLD = "#ffcf33";
  const LEAP = { windup: 1, len: 20, width: 5, drag: 0.8, speed: 24, time: 0.75, rest: 2 };
  const SPIT = { kind: "ember", color: "#22c55e", from: 1.8, speed: 13, dmg: 16, life: 3, r: 0.7 };

  defineBoss({
    id: "toad", role: "main", name: "Old King Croak",
    hp: 3200, dmg: 24, speed: 5, radius: 2.1, xp: 400, gold: 250,
    color: SKIN, waddle: 0, contactHeight: 3.5,
    phases: [{ below: 0.5, altars: 2 }], // the last phase needs no line: it ends with him

    update(e, dt, aim) {
      face(e, aim);
      if (holdStill(e, dt)) return; // while his shield is up, and while he is stunned after it
      const leap = runCharge(e, dt, LEAP);
      if (leap === "done") shockwave(e, { maxR: 18, speed: 14, dmg: 18, life: 1.6 }); // to jump over
      if (leap) return;

      chase(e, dt, aim, 4);
      e.atkCd -= dt;
      if (e.atkCd > 0) return;
      e.atkStep++;
      e.atkCd = e.phase === 1 ? 2.8 : 2.2;
      if (e.atkStep % 2) shootFan(e, aim, e.phase === 1 ? 5 : 9, 0.22, SPIT);
      else if (e.phase === 2) startCharge(e, aim, LEAP);
      else shockwave(e, { maxR: 30, speed: 13, dmg: 20, life: 2.6 });
    },

    model: {
      parts: {
        body: {
          at: [0, 1.25, 0],
          build(mb) {
            mb.addBall(0, 0, -0.2, 1.8, 1.2, 1.7, SKIN, 12, 7);
            mb.addBall(0, -0.2, 0.35, 1.4, 0.95, 1.4, BELLY, 12, 6);
            mb.shade(-1.2, 0, 0.25); // darker towards the ground
          },
        },
        head: {
          on: "body", at: [0, 0.9, 0.7], // it moves with the body
          build(mb) {
            mb.addBall(0, 0.35, 0.35, 1.5, 0.7, 1.15, SKIN, 12, 6);
            mb.addOval(0, 0.2, 1.56, 0.8, 0.12, DARK);
            for (const side of [-1, 1]) {
              mb.addBall(side * 0.8, 0.95, 0.35, 0.48, 0.5, 0.45, SKIN, 9, 5);
              mb.addEye(side * 0.82, 1, 0.82, 0.34, { pupil: "#1c1917", size: 0.6 }, 0, side * 0.2);
            }
            for (const x of [-0.35, 0, 0.35]) mb.addPyramid(x, 1.25, 0.1, 0.2, 0.7, 5, GOLD); // his crown
          },
        },
        legR: {
          at: [-1.45, 0.8, 0.6],
          build(mb) {
            mb.addTube([[0.3, 0.2, 0], [-0.3, 0, 0.2], [-0.15, -0.6, 0.35]], [0.45, 0.4, 0.25], 7, SKIN, SKIN, 1, true);
            for (const x of [-0.35, 0, 0.35]) mb.addBall(-0.15 + x, -0.62, 0.65, 0.17, 0.15, 0.4, DARK, 6, 4);
          },
        },
        legL: { at: [1.45, 0.8, 0.6], same: "legR" },
      },
      pose(p, s) {
        const hop = Math.abs(Math.sin(s.phase * 1.5)) * Math.min(1, s.speed);
        p.whole.y = 0.25 * hop;
        p.head.rx = 0.04 * Math.sin(s.time * 2);
        if (s.soon > 0) p.head.rx = -0.5 * s.soon;                                 // he looks up: an attack comes
        if (s.attack > 0) { p.head.rx = 0.5 * s.attack; p.head.z = 0.9 * s.attack; } // and snaps at you
        if (s.windup > 0) { p.whole.squash(1 - 0.35 * s.windup); p.head.rx = -0.4 * s.windup; }
        if (s.charging) { p.whole.y = 0.8; p.legL.rx = p.legR.rx = 1.1; }
        if (s.stunned) { p.whole.squash(0.75); p.head.rz = 0.25 * Math.sin(s.time * 3); }
      },
    },
  });
}
```

`e.phase` is 1, 2 and so on. `holdStill()` comes before everything that walks or attacks, otherwise he does that under his shield, too.
If the hero may stand where he appears, add `harmless: 1`: then his touch does not hurt for the first second.
For a mini-boss leave out `phases` and `holdStill()`, and name him in `miniBosses` of a map.

## An effect

An effect is a list of rows, and each row is one ingredient. Rows are written for a radius of 1 metre; `size` in `playEffect()` makes them
larger.

```js
// src/content/effects/hexburst.js
"use strict";

defineEffect({
  id: "hexburst",
  flash: "often", // it is bright, so it shares a brake with all other flashes
  rows: [
    { kind: "blast", size: 1, life: 0.22, color: "#7c3aed", bright: "#c4b5fd" }, // a circle on the ground, as large as it hits
    { kind: "puff", count: 4, size: [0.15, 0.35], life: 0.4, speed: [0.5, 1], color: "#8b5cf6", bright: "#c4b5fd" },
    { kind: "star", level: 1, count: 8, size: 0.07, life: 0.4, speed: [1, 2], up: 1, fall: 3, color: "#ede9fe" }, // from "Rich" on
  ],
});
```

`playEffect("hexburst", x, y, z, { size: 2 })` starts it, for example in the `update()` of a shot or foe.

## A weapon with its own shot

```js
// src/content/weapons/hex.js
"use strict";

defineWeapon({
  id: "hex", name: "Hex Wand", icon: "🔮",
  desc: "{hero} throws violet sparks that burst.",
  baseDmg: 30, cd: 1.5, range: 24, splash: 2, speed: 22,

  fire(w, { p, count, dmg, airborne }) {
    const foe = findNearestEnemy(p.x, p.z, this.range * G.stats.sizeMult);
    if (!foe) return false;
    const middle = Math.atan2(foe.x - p.x, foe.z - p.z);
    for (let i = 0; i < count; i++) { // upgrades add more shots
      const a = middle + (i - (count - 1) / 2) * 0.2;
      addShot({
        kind: "hexbolt", fromPlayer: true, x: p.x, y: p.y + 1.3, z: p.z,
        vx: Math.sin(a) * this.speed, vy: 0, vz: Math.cos(a) * this.speed,
        dmg, splash: weaponSize(w, this.splash), life: 1.2, airborne,
      });
    }
  },
});

defineShot({
  id: "hexbolt", hurts: "foes",
  look: [
    { kind: "flame", size: 0.45, color: "#8b5cf6", bright: "#f5f3ff" },
    { kind: "trail", size: [0.3, 0.05], long: 1.6, color: "#a78bfa", bright: "#ffffff" },
  ],
  update(pr, dt) { // pr is what addShot() got
    const over = flyOn(pr, dt, 1.2);
    if (!over && !touchesFoe(pr, 0.8)) return false; // it flies on
    playEffect("hexburst", pr.x, pr.y, pr.z, { size: pr.splash });
    hurtFoesAround(pr.x, pr.z, pr.splash, pr.dmg, 3, pr.airborne);
    return true; // it is gone
  },
});
```

A new weapon turns up on the upgrade cards of every run by itself. A shot that falls down knows the height of the ground from
`terrainHeight(x, z)`.

## A hero

The knight is not the only shape that works. A hero needs a weapon to start with, here the wand from above.

```js
// src/content/heroes/witch.js
"use strict";

{
  const ROBE = "#8b3dff", TRIM = "#ffd23f", SKIN = "#ffd2ad", HAIR = "#ff7a1a", HAT = "#5b21b6", WOOD = "#a8652f";

  defineHero({
    id: "witch", name: "Hazel", title: "Witch of the Marsh", icon: "🧙",
    perk: "Triple Jump", passive: "+3% Attack Speed / level", // what the start screen says
    weapon: "hex", radius: 0.65,
    stats: { hp: 80, regen: 0.4, speed: 13, jump: 14.5, jumps: 3, crit: 0.1, critDmg: 1.8, pickup: 6 },
    perLevel: { attackSpeed: 0.03 },

    model: {
      parts: {
        body: {
          at: [0, 0.42, 0],
          build(mb) {
            mb.addTurned(0, 0, 0, [[0, -0.32], [0.6, -0.32], [0.42, 0.25], [0.26, 0.62], [0, 0.68]], 9, ROBE); // [radius, height]
            mb.addTurned(0, 0, 0, [[0.33, 0.28], [0.44, 0.3], [0.41, 0.4], [0.3, 0.42]], 9, TRIM);
          },
        },
        head: {
          on: "body", at: [0, 0.62, 0],
          build(mb) {
            mb.addBall(0, 0.36, 0, 0.45, 0.4, 0.42, SKIN, 10, 6);
            mb.addBall(0, 0.38, -0.12, 0.5, 0.46, 0.42, HAIR, 9, 5);
            for (const side of [-1, 1]) mb.addEye(side * 0.17, 0.38, 0.41, 0.12, { pupil: "#14532d" }, 0, side * 0.3);
          },
        },
        hat: {
          on: "head", at: [0, 0.6, -0.04], loose: 0.35, // it comes a little after the head
          build(mb) {
            mb.addTurned(0, 0, 0, [[0, -0.05], [0.82, -0.02], [0.84, 0.05], [0.46, 0.1], [0, 0.12]], 10, HAT);
            mb.addTube([[0, 0.05, 0], [0, 0.5, -0.04], [0, 0.85, -0.2], [0, 1.02, -0.48]], [0.48, 0.3, 0.17, 0], 8, HAT);
          },
        },
        armR: { // the right hand is at -X
          on: "body", at: [-0.3, 0.5, 0],
          build(mb) {
            mb.addTube([[0.03, 0.03, 0], [-0.16, -0.32, 0]], [0.1, 0.17], 6, ROBE, ROBE, 1, true);
            mb.addBall(-0.18, -0.38, 0, 0.14, 0.14, 0.14, SKIN, 6, 4);
          },
        },
        armL: { on: "body", at: [0.3, 0.5, 0], same: "armR", turned: true },
        broom: {
          on: "armR", at: [-0.18, -0.38, 0], free: true, // it moves with the hand, but does not turn with it
          build(mb) {
            mb.addPrism(0, 0.25, 0, 0.05, 0.05, 1.4, 5, WOOD);
            mb.addTurned(0, 0.92, 0, [[0, -0.12], [0.1, -0.1], [0.27, 0.3], [0.2, 0.62], [0, 0.66]], 7, TRIM);
          },
        },
      },
      pose(p, s) {
        const run = Math.min(1, s.speed), step = Math.sin(s.phase * 2.5) * run;
        p.whole.y = 0.12 * Math.abs(step); p.whole.rz = 0.08 * step + 0.12 * s.turn;
        p.body.rx = 0.14 * run; p.body.sy = 1 + 0.02 * Math.sin(s.time * 2.6); // she leans, and she breathes
        p.armL.rx = -0.7 * step; p.armL.rz = 0.2;
        p.armR.rx = -0.5; p.armR.rz = -0.35;
        p.broom.rx = -0.25 + 0.1 * step; p.broom.rz = 0.15;
        if (s.airborne || s.sliding) { p.armL.rz = 1.4; p.broom.rx = 1.2; } // the broom points ahead
        p.whole.ry = 2 * Math.PI * s.flip; // a second jump turns her around
        if (s.landed > 0) p.whole.squash(1 - 0.2 * s.landed);
        if (s.attack > 0) p.broom.rx = keyed(1 - s.attack, [0, -0.8], [0.3, 1.2], [1, -0.25]); // a blow with the sword
        p.head.rx = -0.3 * s.hurt;
        if (s.fallen > 0) { p.whole.rx = -1.5 * s.fallen; p.whole.y = 0.5 * s.fallen; } // at the end she lies on her back
      },
    },
  });
}
```

## A map

```js
// src/content/maps/marsh.js
"use strict";

{
  const RADIUS = 60, PORTAL = { x: 40, z: 0, arena: 26 }; // in the east. The boss fight takes place within 26 metres around it
  const toPortal = (x, z) => Math.hypot(x - PORTAL.x, z - PORTAL.z);

  defineMap({
    id: "marsh", name: "Moonlit Marsh", label: "MOONLIT MARSH", place: "marsh",
    intro: "Survive 3:00 and wake the toad in the east!",
    duration: 180, radius: RADIUS, portal: PORTAL,

    height(x, z) {
      const r = Math.hypot(x, z);
      let h = Math.sin(x * 0.09) * Math.sin(z * 0.08) * 1.8 * clamp((r - 6) / 12, 0, 1); // low hills, flat in the middle
      h = flatten(h, toPortal(x, z), 18, 1.5); // the portal stands on flat ground, 1.5 metres high
      return rim(h, r, RADIUS); // a steep edge around the arena
    },
    groundColor: (x, y) => y > 0.8 ? "#5f9f7a" : "#4a8a72",
    path: { color: "#9a9ac0", edge: "#4c4a73", amount: (x, y, z) => (13 - toPortal(x, z)) / 5 }, // stone around the portal

    themes: {
      day: { // here it is night
        sky: "#4a6a9f", skyTop: "#18224f", sun: [-0.5, 0.75, 0.3], sunColor: "#f4f1d0", cloudColor: "#7387b5",
        light: "#bccdf2", shade: "#4d568c", skyLight: "#404c73", groundLight: "#1f2e2e", corners: 0.3,
      },
      swarm: { sky: "#7a3f7f", skyTop: "#2a1140" }, // the rest is as in `day`
      boss: { sky: "#2f6b57", skyTop: "#0b2a26" },
    },
    fog: [36, 95],

    shrines: { angles: [1, 2.6, 4.2, 5.4], jitter: 0.3, dist: [24, 40] },
    props: [
      { prop: "lantern", count: 26, dist: [8, 55], clear: 2.5, scale: [0.9, 1.2] },
      { prop: "rock", count: 20, dist: [12, 56], clear: 2.8, scale: [0.8, 1.4] },
    ],
    pots: { count: 14, dist: [10, 52], clear: 1.5 },
    chests: { count: 5, dist: [14, 50], clear: 3 },

    // The numbers say how often each foe comes, compared with the others
    waves: [
      { until: 40, foes: { goblin: 70, beetle: 30 } }, // the first 40 seconds
      { foes: { goblin: 40, beetle: 40, archer: 20 } },
    ],
    spawnEvery: { start: 1.4, end: 0.6, finalSwarm: 0.35 },
    elites: { after: 40, chance: 0.08 },
    swarms: [{ at: 100, foes: 7, text: "THE MARSH AWAKES!" }], // when the countdown shows 1:40
    miniBosses: [{ at: 60, boss: "boar" }],
    mainBoss: "toad",
  });
}
```

The angles of the shrines are in radians: 0 is east (+x), 1.57 is +z, 6.28 is once around.

The `label` stands below the countdown. On phones there is room for 14 letters, on the smallest ones (320 pixels wide) for 11.

The game checks at its start that a map can be played to the end: that all ids exist, that portal, altars and shrines stand inside the
arena, and that the times fit the duration.

## Easy, Normal and Hard

The numbers in your files are those of Easy. The other difficulties multiply them: how fast foes come and how many of them are elites, the
health of foes and bosses, and everything that hurts the hero. Elites also leave fewer free chests. These factors begin at 1 and grow until
the end of the stage, so test the last minute and the main boss on Hard, too.

Your foe needs nothing for it, and must not do it a second time: `e.dmg` and the `dmg` of shots, waves and meteors stay as you wrote them, and
the factor is added when the hero is hit.

A main boss is always as hard as the difficulty can make him, also when he is called early:

- His blows have a factor of their own, `mainBossDamage`, which is much larger than `damage`, that of all others. The king has blows of 20
  to 28. With more than that, two of them are enough for many heroes.
- No blow takes more than the share `worstBlow` of the full health. From there on a larger number changes nothing.
- He rests less between two attacks: `e.atkCd` above 1 goes down faster than you count it, see `mainBossPace`. The last second does not, so
  that the gesture before an attack stays as long. His warnings are not shorter either.

All factors are in [`src/content/difficulties.js`](../src/content/difficulties.js). For one more difficulty add one more
`defineDifficulty({ ... })` there. Its button appears by itself on the start and the end screen, and its `help` below it.

## Common mistakes

These have a message on the screen: a misspelled or missing field, an unknown id, a colour like `"red"`, a missing comma, a part that hangs on
one that comes later, a number that is missing in a shape, a lane that is shorter than the charge, a `help` that is too long, an `update()` of a shot that forgets to return
true or false, a `fire` that is an arrow function, which has no `this`.

These do not, so look here first:

| what you see | why |
|---|---|
| nothing new in the sandbox | the line in `src/manifest.js` is missing |
| the foe never comes in a run | no `waves` of that map name it. A foe is not in the game before a map lists it |
| the foe never attacks | `e.atkCd -= dt` is missing in `update()` |
| the foe attacks without a pause | `e.atkCd = 2`, the seconds until the next time, is missing after the attack |
| the boss walks and attacks under his shield | `if (holdStill(e, dt)) return;` is missing |
| fewer trees than `count` says | `clear` is so large that no place is free |
| it looks backwards or sinks into the ground | models look towards +Z and stand on y = 0. `(cx, cy, cz)` is the middle of a shape |
| the other arm waves the wrong way | `turned` changes the shapes, not the movement: give both arms their own numbers in `pose()` |
| one can see into a horn | tubes have open ends. Let them start inside of another shape, or give them lids |

## Limits

- **Triangles.** At most 700 for a foe, 1090 for a hero, 1260 for a boss and 300 for a prop, and 10 parts with 8 different shapes for
  each. A run can have a hundred foes at once, on old phones, too. The model viewer shows the number, and says in red when it is too
  much. The usual cause: the last two numbers of `addBall()` are too high; 8 and 5 are enough for something small.
- **Size of a map.** A larger one costs little, because only what can be seen is drawn: the ground in pieces, props one by one, and of what
  is lost in the fog only what stands out against the sky. So what counts is how far one can see and how close together props stand; but
  each of them is looked at for every picture, so a few hundred are fine and many thousand are not. The fog of the valley ends at 112
  metres, and it has 5 trees, rocks and pots on 1000 square metres. Nothing is left out while the sun stands lower than 32 degrees,
  because its glow lies on the horizon then. With a radius of more than 240 the squares of the ground get larger than 2 metres, so feet
  and marks fit less exactly. Foes stay with the hero on any map: they appear near him, and come back when he leaves them behind. The
  minimap shows 76 metres around him, and at its rim what is further away.
- **See-through things.** Lanes, rings and large effects that lie on top of each other make phones slow. A foe may cover as much as a
  golem, whose lane is 14 metres long and 2.4 wide. The test `effects:few-layers` puts each new foe in his place and measures a
  crowd of which it is a fifth. It does not look at your `waves`: let at most a third of the foes on a map be ones with a lane that large.
- **Colours that mean danger.** Red, orange and yellow *on the ground* always mean: here you will be hurt. Do not use them for the
  ground of a map, nor for what the hero does; his colours are blue, violet, white and green. Shots of foes keep their dark rim and
  white core, whatever their colour.
- **Warn before you hurt.** An attack that costs health shows first where it lands, for at least half a second, at every graphics setting
  (`level: 0`). A pose alone is not enough, and colour alone is not either.
- **Flashing.** More than three bright flashes per second can cause seizures. Give large bright effects `flash: "often"` or `"rare"`,
  use mid-tones in place of white, and let large areas fade over several pictures. After adding a weapon run
  `node tests/flashes.js "mostly hex"` with its id: it puts all upgrades into that weapon and counts, for a minute. If it is too much,
  a longer `cd`, a smaller `splash` and fewer rows help. It does not know new foes, so keep their effects small.
- **Contrast.** Characters have to stand out from the ground they walk on. A green toad on green grass fails the test. For a map also
  bombs, magnets, arrows and the other things that lie or fly there count, on the ground and on its `path`.
  `SHOW=1 node tests/run.js models:stand-out` prints all numbers, so that you see which colour is closest.

## Tests

You need Node and Playwright, see [`tests/README.md`](../tests/README.md).

| after adding | run |
|---|---|
| anything | `node tests/run.js load: content:` |
| a hero, foe, boss or prop | `node tests/run.js models: render:feet effects:few` |
| a map | `node tests/run.js content: render:warnings models:stand-out models:trees` |
| a weapon, shot or effect | `node tests/run.js effects: time:everything` and `node tests/flashes.js "mostly hex"` |
| at the end | `node tests/run.js`, a few minutes |

The tests named `trace:` and `options:same-rules` compare recorded runs. Three things change them on purpose: a new weapon, because it
can turn up on the cards, and a new foe or mini-boss, because `trace:foes` lets every kind fight once. In these cases, and only then,
record them again: `node tests/run.js trace: --update`. It prints the first difference of each. Everything else leaves them as they are.
