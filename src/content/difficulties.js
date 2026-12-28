"use strict";

/* How hard a run gets. The format is in game/definitions.js. The order is that of the buttons; DEFAULT_RUN in game/state.js says
   which one is for players who have not chosen. */

defineDifficulty({
  id: "easy", name: "Easy",
  help: "Mild to the end, good for a first run.",
  curve: 1,
  foes: 1, foeHp: 1, elites: 1,
  bossHp: 1, bossPace: 1,
  damage: 1, mainBossDamage: 1, worstBlow: 1,
  eliteChests: 0.65,
});

defineDifficulty({
  id: "normal", name: "Normal",
  help: "Grows harder with every minute.",
  curve: 2, // most runs that fail do so in the first two minutes as it is, so these stay close to Easy
  foes: 1.75, foeHp: 2, elites: 1.5,
  bossHp: 2, bossPace: 3,
  damage: 1.6, mainBossDamage: 4, worstBlow: 0.8,
  eliteChests: 0.25,
});

defineDifficulty({
  id: "hard", name: "Hard",
  help: "Strong blows, tough foes, few free chests.",
  curve: 1.5, // so that one feels it from the first mini-boss on
  foes: 2.25, foeHp: 2.5, elites: 2,
  bossHp: 2.25, bossPace: 4,
  damage: 1.8, mainBossDamage: 4.5, worstBlow: 0.9,
  eliteChests: 0.1,
});
