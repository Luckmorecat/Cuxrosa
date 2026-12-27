/* In-page, runs BEFORE any game script: makes chance and time controllable.
   Math.random is for the rules only. What is only visual takes fxRandom() of the game, so that a change of
   an effect cannot shift every later gameplay roll.
   src/sandbox/determinism.js has the same generator for the sandbox. Change both together. */
(() => {
  const mulberry32 = (a) => () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const T = window.__T = {
    now: 1000,        // virtual performance.now(), only the harness advances it
    raf: [],          // callbacks the game asked for; run them with T.pump()
    simDraws: 0,      // how many gameplay random numbers were consumed
    forced: [],       // values to hand out before the seeded stream continues
    realRaf: window.requestAnimationFrame.bind(window),
  };
  let sim;
  T.seed = (n) => { sim = mulberry32(n); T.simDraws = 0; T.forced.length = 0; };
  T.seed(1);
  Math.random = () => {
    T.simDraws++;
    return T.forced.length ? T.forced.shift() : sim();
  };
  performance.now = () => T.now;
  Date.now = () => 1700000000000 + T.now;
  window.requestAnimationFrame = (cb) => T.raf.push(cb);
  window.cancelAnimationFrame = () => {};
  // Run the game's own frame loop for one frame that lasts `ms`.
  T.pump = (ms) => {
    T.now += ms;
    const due = T.raf.splice(0);
    for (const cb of due) cb(T.now);
  };
})();
