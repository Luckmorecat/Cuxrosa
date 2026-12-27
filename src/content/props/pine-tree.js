"use strict";

{
  // Dark greens with some blue, so that goblins and the grass both differ from them
  const LOW = "#2c7f62", MIDDLE = "#379a6a", HIGH = "#5cbd72", UNDER = "#246a5c", TRUNK = "#8a5432";

  // One layer of branches with a wavy hem. lean: how far its top is moved to the left, per metre
  function branches(mb, x, y, z, radius, height, waves, low, high, turn = 0, lean = 0) {
    const place = (px, py, pz) => [x + px + (y + py) * lean, y + py, z + pz];
    const hem = (i) => { const a = i / (waves * 2) * Math.PI * 2 + turn, r = radius * (i % 2 ? 0.8 : 1); return place(Math.cos(a) * r, i % 2 ? 0.16 * height : 0, -Math.sin(a) * r); };
    // The light sees a smooth cone, only its edge is wavy
    const out = (i, up) => { const a = i / (waves * 2) * Math.PI * 2 + turn; return [Math.cos(a) * height, up, -Math.sin(a) * height]; };
    const top = place(0, height, 0), middle = place(0, 0.3 * height, 0), down = [0, -1, 0];
    mb.solid(undefined, () => {
      for (let i = 0; i < waves * 2; i++) {
        const a = hem(i), b = hem(i + 1);
        mb.addTri(a, b, top, [low, low, high], out(i, radius * 0.9), out(i + 1, radius * 0.9), out(i, height * 1.5));
        mb.addTri(b, a, middle, UNDER, down, down, down);
      }
    });
  }

  defineProp({
    id: "tree",
    radius: () => 1.15, // the trunk; the branches are above the player
    model(mb) { // tall
      mb.addTurned(0, 0, 0, [[0.62, 0], [0.4, 0.45], [0.33, 2.2]], 6, TRUNK);
      branches(mb, 0, 1.55, 0, 1.95, 2.7, 7, LOW, MIDDLE);
      branches(mb, 0, 3.1, 0, 1.55, 2.4, 6, LOW, MIDDLE, 0.5);
      branches(mb, 0, 4.65, 0, 1.1, 2.4, 5, MIDDLE, HIGH, 0.2);
    },
    others: [
      (mb) => { // stout
        mb.addTurned(0, 0, 0, [[0.7, 0], [0.46, 0.4], [0.4, 1.9]], 6, TRUNK);
        branches(mb, 0, 1.4, 0, 2.05, 2.7, 7, LOW, MIDDLE, 0.3);
        branches(mb, 0, 2.95, 0, 1.45, 2.5, 6, MIDDLE, HIGH);
      },
      (mb) => { // leaning, with a little one beside it
        mb.addTube([[0, 0, 0], [0.32, 1.95, 0]], [0.52, 0.32], 6, TRUNK);
        branches(mb, 0, 1.5, 0, 1.75, 2.5, 7, LOW, MIDDLE, 0.1, 0.16);
        branches(mb, 0, 2.95, 0, 1.25, 2.6, 6, MIDDLE, HIGH, 0.6, 0.16);
        mb.addTube([[-0.55, 0, 0.4], [-0.62, 0.8, 0.45]], [0.2, 0.14], 5, "#6b3d2a");
        branches(mb, -0.62, 0.62, 0.45, 0.85, 1.5, 5, MIDDLE, HIGH, 0.4);
      },
    ],
  });
}
