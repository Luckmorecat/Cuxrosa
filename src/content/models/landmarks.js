"use strict";

/* Models of the places and containers that every map has. */

defineModel("clayPot", (mb) => {
  mb.addPrism(0, 0.48, 0, 0.42, 0.56, 0.72, 6, "#b45309");
  mb.addPrism(0, 0.92, 0, 0.56, 0.34, 0.24, 6, "#d97706");
  mb.addPrism(0, 1.08, 0, 0.38, 0.42, 0.14, 6, "#92400e");
});

defineModel("shrine", (mb) => {
  mb.addPrism(0, 0.3, 0, 1.8, 1.5, 0.6, 6, "#64748b");
  mb.addPrism(0, 1.65, 0, 0.72, 0.48, 2.2, 6, "#cbd5e1");
  mb.addOcta(0, 3.35, 0, 0.58, 0.92, 0.58, "#10b981");
});

defineModel("chest", (mb) => {
  mb.addBox(0, 0.45, 0, 1.5, 0.85, 1.05, "#78350f");
  mb.addBox(0, 0.98, 0, 1.56, 0.36, 1.12, "#92400e");
  mb.addBox(0, 0.58, 0, 1.58, 0.16, 1.14, "#fbbf24");
  mb.addBox(0, 0.72, 0.58, 0.26, 0.32, 0.12, "#fde047");
});

defineModel("bossPortal", (mb) => {
  mb.addBox(0, 0.4, 0, 8.6, 0.8, 5.2, "#475569"); // plinth
  mb.addBox(-3.1, 3.8, 0, 1.4, 6.4, 1.6, "#334155"); // pillar L
  mb.addBox( 3.1, 3.8, 0, 1.4, 6.4, 1.6, "#334155"); // pillar R
  mb.addBox(0, 7.1, 0, 8.4, 1.3, 2.0, "#1e293b"); // lintel
  // Horned skull crowning the arch
  mb.addBox(0, 8.6, 0.3, 1.9, 1.7, 1.5, "#f1f5f9");
  mb.addBox(-0.42, 8.65, 1.08, 0.36, 0.32, 0.1, "#ef4444");
  mb.addBox( 0.42, 8.65, 1.08, 0.36, 0.32, 0.1, "#ef4444");
  mb.addPyramid(-1.35, 9.2, 0.2, 0.32, 1.5, 4, "#94a3b8", 0, 0, 0.85);
  mb.addPyramid( 1.35, 9.2, 0.2, 0.32, 1.5, 4, "#94a3b8", 0, 0, -0.85);
  // Swirling core slab
  mb.addBox(0, 3.6, 0, 4.7, 5.5, 0.36, "#dc2626");
});

defineModel("altar", (mb) => {
  mb.addPrism(0, 0.4, 0, 1.6, 1.3, 0.8, 6, "#334155");
  mb.addBox(0, 1.9, 0, 0.9, 2.4, 0.9, "#64748b");
  mb.addOcta(0, 3.9, 0, 0.62, 0.95, 0.62, "#38bdf8");
});
