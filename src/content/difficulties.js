"use strict";

/* How hard a run gets. The format is in game/definitions.js. The order is that of the buttons; DEFAULT_RUN in game/state.js says
   which one is for players who have not chosen. */

defineDifficulty({
  id: "easy", name: "Easy",
  help: "A calm valley, good for a first run.",
  foes: 1, foeHp: 1, elites: 1, bossHp: 1, damage: 1,
  eliteChests: 0.65,
});

defineDifficulty({
  id: "normal", name: "Normal",
  help: "Grows harder with every minute.",
  foes: 1.75, foeHp: 2, elites: 1.5, bossHp: 2.5, damage: 1.6, // with more, a late elite golem could kill at one blow
  eliteChests: 0.3,
});

defineDifficulty({
  id: "hard", name: "Hard",
  help: "More elites, tougher bosses, fewer chests.",
  foes: 2.5, foeHp: 3, elites: 2.5, bossHp: 3, damage: 2.5,
  eliteChests: 0.1,
});
