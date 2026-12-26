"use strict";

defineProp({
  id: "rock",
  radius: (scale) => 1.35 * scale,
  model(mb) {
    mb.style({ crease: 20 }); // hard edges
    mb.addBall(0, 0.5, 0, 1.3, 0.95, 1.15, "#64748b", 6, 4);
    mb.addBall(0.85, 0.3, 0.6, 0.65, 0.55, 0.6, "#475569", 5, 4, 0, 0.6);
    mb.style({});
    mb.addBall(-0.1, 1.22, -0.05, 0.75, 0.28, 0.68, "#84cc16", 8, 5); // moss
  },
});
