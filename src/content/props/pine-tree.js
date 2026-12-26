"use strict";

defineProp({
  id: "tree",
  radius: () => 1.15, // the trunk; the branches are above the player
  model(mb) {
    mb.addPrism(0, 1.1, 0, 0.42, 0.32, 2.2, 5, "#78350f");
    mb.addPyramid(0, 3.2, 0, 2.2, 3.0, 6, "#166534");
    mb.addPyramid(0, 4.9, 0, 1.65, 2.6, 6, "#15803d");
    mb.addPyramid(0, 6.3, 0, 1.05, 2.0, 6, "#22c55e");
  },
});
