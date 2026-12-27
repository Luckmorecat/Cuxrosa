"use strict";

/* What foes shoot. The format is in game/definitions.js. Shots of the hero are in the files of his weapons. */

defineShot({ id: "arrow", hurts: "hero", model: "arrow", update: flyAtHero(1.2) });

// A ball of evil light. Its colour can be chosen: shoot(e, x, z, { kind: "ember", color: "#22c55e", ... })
defineShot({
  id: "ember", hurts: "hero",
  look: [
    { kind: "trail", size: [0.62, 0.1], long: 2.1, color: "#ff3b2f", bright: "#ffb39a", opacity: 0.8 },
    { kind: "shot", size: 1, color: "#ff2440", bright: "#ffffff", soft: 0 },
  ],
  size: (pr) => pr.r || 0.6, // as large as it hits
  update: flyAtHero(1.5),
});
