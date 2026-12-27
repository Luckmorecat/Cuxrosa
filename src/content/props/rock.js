"use strict";

{
  const STONE = "#93a0ba", STONE_DARK = "#7886a6", MOSS = "#7ccc38", MOSS_LIGHT = "#a4e64e";

  defineProp({
    id: "rock",
    radius: (scale) => 1.35 * scale,
    model(mb) { // lying
      mb.addStone(0, 0.62, 0, 1.25, 1.02, 1.1, STONE, 4, STONE, 0.12);
      mb.addStone(0.86, 0.3, 0.55, 0.62, 0.52, 0.58, STONE_DARK, 7, STONE_DARK, 0.14);
      mb.addStone(-0.1, 1.38, -0.04, 0.86, 0.26, 0.76, MOSS, 5, MOSS_LIGHT, 0.12);
    },
    others: [
      (mb) => { // two that stand
        mb.style({ crease: 0, round: 0.5 });
        mb.addBox(-0.25, 0.95, 0, 1.15, 2.2, 1, STONE, 0.06, 0.4, 0.14, [0.62, 0.66]);
        mb.addBox(0.62, 0.5, 0.3, 0.85, 1.25, 0.8, STONE_DARK, 0, -0.3, -0.22, 0.7);
        mb.addStone(-0.42, 2, 0, 0.44, 0.18, 0.42, MOSS, 3, MOSS_LIGHT, 0.12);
      },
    ],
  });
}
