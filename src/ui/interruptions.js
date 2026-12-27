"use strict";

/* What interrupts a run from outside: another app or window in front, and a graphics card that forgets everything.
   The run waits on the pause screen, it only goes on when the player is ready. */

function pauseRun() { if (appMode === "play") setModeUI("pause"); }

function lookAway() {
  for (const code in keys) keys[code] = false; // the page is not told when they are let go
  resetActiveInputs();
  pauseRun();
}
window.addEventListener("blur", lookAway);
document.addEventListener("visibilitychange", () => { if (document.hidden) lookAway(); });

/* ---------- Lost graphics ----------
   The browser may take the WebGL context away, for example when a phone runs out of memory or the driver starts again.
   All programs, buffers and textures are gone then. Once it hands the context back, all of them are made anew; the run is
   not affected, it never lived on the graphics card. Buttons work in the meantime, but nobody can fight in the dark: see
   advance() in main.js. */
let graphicsTimer = 0;
let glCanvas = null; // the one that shows the game, the engine may change it

function watchCanvas(canvas) {
  glCanvas = canvas;
  canvas.addEventListener("webglcontextlost", graphicsLost);
  canvas.addEventListener("webglcontextrestored", graphicsBack);
}

function graphicsLost(e) {
  if (e.target !== engine.canvas) return; // a canvas that the engine has put away
  e.preventDefault(); // otherwise it is lost for good
  engine.lost = true;
  pauseRun();
  $("graphics-note").textContent = "The graphics were interrupted. One moment…";
  clearTimeout(graphicsTimer);
  graphicsTimer = setTimeout(() => { $("graphics-note").textContent = "The graphics do not come back. Please reload the page."; }, 10000);
}

function graphicsBack(e) {
  if (e.target !== engine.canvas) return;
  try {
    engine.setup(); // it still has all models and the ground
    engine.useLook(); // smooth edges may have been switched on or off in the meantime
  } catch (err) {
    if (engine.gl.isContextLost()) return; // lost once more in between, both events come again
    console.error(err);
    showFatal("The graphics could not be restored", describeError(err), "Please reload the page.");
    return;
  }
  engine.lost = false;
  pauseRun(); // a card was picked in the meantime, or a run started
  clearTimeout(graphicsTimer);
  $("graphics-note").textContent = "";
}
