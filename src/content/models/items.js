"use strict";

/* Models of pickups and projectiles. Each has a shape and a colour of its own: at a phone's distance nobody can read more. */

defineModel("gem", (mb) => { // experience. Mint, because the green of an emerald is the green of the grass
  mb.style({ crease: 0, glow: 0.5, gloss: 0.6 });
  mb.addTurned(0, 0, 0, [[0, -0.48, "#0aa89c"], [0.36, 0.06, "#25dcc0"], [0.23, 0.32, "#f2fffb"], [0, 0.34]], 6, "#f2fffb");
});

defineModel("coin", (mb) => {
  mb.style({ glow: 0.25, gloss: 0.8 });
  mb.addPlate(0, 0, 0, roundOutline(10, 0.4), 0.2, 0.1, "#ffcf33", "#f59a1b");
  for (const back of [0, Math.PI]) mb.addPatch(0, 0, back ? -0.105 : 0.105, starOutline(5, 0.22, 0.5), "#fff3a8", 0, back);
});

defineModel("heart", (mb) => {
  const half = [[0.34, -0.12], [0.44, 0.14], [0.34, 0.34], [0.16, 0.36]];
  mb.style({ glow: 0.3, gloss: 0.6 });
  mb.addPlate(0, 0, 0, [[0, -0.46], ...half, [0, 0.22], ...half.map(([x, y]) => [-x, y]).reverse()], 0.34, 0.17, "#ff5d86", "#e8285c");
  for (const back of [0, Math.PI]) mb.addOval(back ? 0.19 : -0.19, 0.17, back ? -0.178 : 0.178, 0.07, 0.05, "#ffffff", 0, back, 0.6, 0.01, 5);
});

defineModel("meat", (mb) => { // a drumstick
  const BONE = "#fff2d8";
  mb.addTube([[-0.62, -0.42, 0], [0.1, 0.1, 0]], [0.1, 0.1], 5, BONE);
  mb.addBall(-0.7, -0.4, 0, 0.15, 0.13, 0.13, BONE, 6, 3);
  mb.addBall(-0.6, -0.54, 0, 0.13, 0.15, 0.13, BONE, 6, 3);
  mb.style({ gloss: 0.5 });
  mb.addBall(0.16, 0.12, 0, 0.56, 0.42, 0.42, "#c65a2c", 8, 5, 0, 0, 0.6);
  mb.addOval(0.09, 0.34, 0.31, 0.2, 0.09, "#ffb26a", -0.6, 0, 0.6, 0.02, 6);
});

defineModel("magnet", (mb) => { // a red horseshoe with white tips
  const bend = Array.from({ length: 5 }, (_, i) => { const a = Math.PI + (i + 1) / 6 * Math.PI; return [Math.cos(a) * 0.36, Math.sin(a) * 0.36 - 0.05, 0]; });
  mb.style({ glow: 0.25, gloss: 0.7 });
  mb.addTube([[-0.36, 0.22, 0], ...bend, [0.36, 0.22, 0]], Array(7).fill(0.16), 6, "#ff3b57");
  mb.style({ glow: 0.25, round: 0 });
  for (const x of [-0.36, 0.36]) mb.addBox(x, 0.36, 0, 0.32, 0.3, 0.32, "#f4f8ff");
});

defineModel("bolt", (mb) => { // lightning: overcharge
  const P = [[-0.1, 0.62], [0.36, 0.62], [0.14, 0.14], [0.42, 0.14], [-0.22, -0.68], [-0.02, -0.1], [-0.36, -0.1]];
  const at = (i, z) => [...P[i], z], FACE = "#ffe14a", EDGE = "#ff9a1f";
  mb.style({ glow: 0.5, crease: 0 });
  mb.solid(0, () => {
    for (const [a, b, c] of [[0, 1, 6], [1, 2, 6], [2, 5, 6], [2, 3, 5], [3, 4, 5]]) {
      mb.addTri(at(a, 0.13), at(c, 0.13), at(b, 0.13), FACE);
      mb.addTri(at(a, -0.13), at(b, -0.13), at(c, -0.13), FACE);
    }
    for (let i = 0; i < 7; i++) { const j = (i + 1) % 7; mb.addQuad(at(i, 0.13), at(j, 0.13), at(j, -0.13), at(i, -0.13), EDGE); }
  });
});

defineModel("bomb", (mb) => { // round, with a burning fuse
  mb.style({ gloss: 0.6 });
  mb.addBall(0, -0.08, 0, 0.46, 0.46, 0.46, "#4b4390", 9, 6);
  mb.style({ gloss: 0.8 });
  mb.addTurned(0, 0.32, 0, [[0.18, 0], [0.18, 0.14], [0, 0.15]], 7, "#ffc52e");
  mb.style({});
  mb.addTube([[0, 0.44, 0], [0.06, 0.6, 0], [0.2, 0.66, 0]], [0.05, 0.05, 0.04], 4, "#fff2d8");
  mb.addOval(-0.165, 0.11, 0.385, 0.1, 0.07, "#b9b2ff", -0.4, -0.4, 0.5, 0.01, 5);
  mb.style({ glow: 1 });
  mb.addTurned(0.26, 0.68, 0, [[0, -0.16], [0.14, 0], [0, 0.19, "#ffe884"]], 5, "#ff7a1a");
});

// Flies towards +Z. Its head is larger than a real one, so that it can be seen. The archer has one in his bow, too
function addArrow(mb, k, closed = false) {
  mb.style({ glow: 0.3 }); // light, with dark feathers: so it shows on any ground, also for those who see no red
  mb.addTube([[0, 0, -0.62 * k], [0, 0, 0.55 * k]], [0.07 * k, 0.07 * k], 4, "#fff8e6", "#fff8e6", 1, closed);
  mb.style({ glow: 0.6 });
  mb.addPyramid(0, 0, 0.76 * k, 0.16 * k, 0.42 * k, 4, "#ff4b3a", Math.PI / 2);
  mb.style({});
  mb.addBox(0, 0, -0.55 * k, 0.3 * k, 0.03 * k, 0.26 * k, "#6b1f3a");
  mb.addBox(0, 0, -0.55 * k, 0.03 * k, 0.3 * k, 0.26 * k, "#6b1f3a");
}
defineModel("arrow", (mb) => addArrow(mb, 1.15, true));

// Floats above the head of an elite
defineModel("crown", (mb) => {
  mb.style({ glow: 0.35, gloss: 0.8 });
  mb.addTurned(0, 0, 0, [[0.38, 0.03], [0.44, 0], [0.47, 0.2], [0.38, 0.2], [0.38, 0.03]], 8, "#ffc52e");
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
    mb.addTube([[x * 0.42, 0.18, z * 0.42], [x * 0.52, 0.54, z * 0.52]], [0.15, 0], 4, "#ffc52e", "#fff0a0", 1, true);
  }
});
