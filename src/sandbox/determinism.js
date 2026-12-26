"use strict";

/* The sandbox: test scenes, model viewer, run controls and benchmark. index.html loads these files only when the address
   ends in #sandbox (see manifest.js); players never fetch them.

   This file makes chance and time controllable, so that a scene looks the same every time and stands still when paused. */

const Sandbox = {};

{
  const mulberry32 = (a) => () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /* Two random streams: one for the rules, one for what is only visual. Drawing more or fewer particles must not change what
     the foes do. tests/lib/freeze.js has the same for the tests, it has to be there before the game. Change both together. */
  let rules, visuals, visual = 0;
  Sandbox.seed = (n) => { rules = mulberry32(n); visuals = mulberry32(n ^ 0x5bd1e995); };
  Sandbox.seed(1);
  Math.random = () => visual ? visuals() : rules();
  Sandbox.asVisual = (fn) => function (...args) {
    visual++;
    try { return fn.apply(this, args); } finally { visual--; }
  };

  // The clock that the game reads. It only moves when the sandbox moves it; realNow() is the true time.
  Sandbox.realNow = performance.now.bind(performance);
  Sandbox.clock = 1000;
  performance.now = () => Sandbox.clock;

  /* Replaces a function of the game by make(original). Works because the game's functions are global names that are looked
     up at every call. */
  Sandbox.wrap = (name, make) => {
    const original = window[name];
    if (typeof original !== "function") {
      throw new Error(`The sandbox changes the function ${name}(), which no longer exists. Adapt src/sandbox.`);
    }
    window[name] = make(original);
  };
}
