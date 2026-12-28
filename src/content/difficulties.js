"use strict";

/* How hard a run gets. The format is in game/definitions.js. The order is that of the buttons; DEFAULT_RUN in game/state.js says
   which one is for players who have not chosen. */

defineDifficulty({
  id: "easy", name: "Easy",
  help: "Mild to the end, good for a first run.",
  curve: 1,
  foes: 1, foeHp: 1, elites: 1, bossHp: 1,
  damage: 1, mainBossDamage: 1, mainBossPace: 1, worstBlow: 1,
  eliteChests: 0.65,
});

defineDifficulty({
  id: "normal", name: "Normal",
  help: "Late in a run, foes and boss get tough.",
  curve: 2.5, // late, because many fall to the first mini-boss as it is
  foes: 2, foeHp: 2, elites: 2, bossHp: 2,
  damage: 2, mainBossDamage: 4.5, mainBossPace: 3, worstBlow: 0.8,
  eliteChests: 0.25,
});

defineDifficulty({
  id: "hard", name: "Hard",
  help: "Late in a run, foes and boss get brutal.",
  curve: 2.5,
  foes: 3, foeHp: 3, elites: 3, bossHp: 2.25,
  damage: 3, mainBossDamage: 5, mainBossPace: 4, worstBlow: 0.8,
  eliteChests: 0.1,
});
