"use strict";

defineProp({
  id: "rock",
  radius: (scale) => 1.35 * scale,
  model(mb) {
    mb.addOcta(0, 0.55, 0, 1.3, 0.95, 1.15, "#64748b");
    mb.addOcta(0.6, 0.35, 0.5, 0.7, 0.55, 0.65, "#475569");
    mb.addBox(-0.2, 1.05, 0, 1.1, 0.16, 0.9, "#65a30d"); // moss top
  },
});
