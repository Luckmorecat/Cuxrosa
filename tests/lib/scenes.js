/* In-page: takes the scenes of src/sandbox/scenes.js for the pictures of tests/shots.js. The clock stands still, so the
   same game gives the same picture. */
(() => {
  "use strict";
  const T = window.__T;
  T.scenes = Object.fromEntries(Object.entries(makeScenes(T.begin)).filter(([, s]) => !s.noPicture));

  T.stageScene = function (name, quality) {
    const s = T.scenes[name];
    if (quality) __GAME__.setQuality(quality);
    s.stage();
    for (let i = 0; i < (s.steps || 0); i++) {
      G.player.hp = G.stats.maxHp;
      stepGameplay(1 / 60);
      T.now += 1000 / 60;
    }
    shakeAmt = 0;
    const hide = ["announce-banner", "relic-toast"];
    if (s.hud) updateHUD(60);
    else { G.floats = []; hide.push("hud", "touch-controls", "btn-interact"); }
    for (const id of hide) document.getElementById(id).style.display = "none";
    T.now = 5000; // drives glows, spins and pulses in the renderer
    // Draw inside real browser frames, so the picture reaches the screen however the canvas is set up.
    return new Promise((done) => {
      let left = 3;
      const draw = () => { renderScene(); if (--left) T.realRaf(draw); else T.realRaf(() => done()); };
      T.realRaf(draw);
    });
  };
})();
