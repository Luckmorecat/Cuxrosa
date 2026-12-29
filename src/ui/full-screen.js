"use strict";

/* Full screen: the buttons and the key F. It is not one of the SETTINGS, because browsers allow it only right after a click or
   a key, so it could not be put back at the next start. Where they do not allow it at all, as on iPhones, nobody gets to see
   the buttons.
   This file must not be called fullscreen.js: uBlock Origin blocks that name on github.io, and the game would not start. */

// Safari before 16.4 has names of its own for everything, and its functions return no promise
const FULLSCREEN = "fullscreenEnabled" in document
  ? { allowed: "fullscreenEnabled", element: "fullscreenElement", enter: "requestFullscreen", leave: "exitFullscreen", change: "fullscreenchange" }
  : { allowed: "webkitFullscreenEnabled", element: "webkitFullscreenElement", enter: "webkitRequestFullscreen", leave: "webkitExitFullscreen", change: "webkitfullscreenchange" };
const SVG_FULL_ENTER = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 4h6v2.5H6.5V10H4V4zm10 0h6v6h-2.5V6.5H14V4zM4 14h2.5v3.5H10V20H4v-6zm13.5 0H20v6h-6v-2.5h3.5V14z"/></svg>`;
const SVG_FULL_LEAVE = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 4H10v6H4V7.5h3.5V4zM14 4h2.5v3.5H20V10h-6V4zM4 14h6v6H7.5v-3.5H4V14zm10 0h6v2.5h-3.5V20H14v-6z"/></svg>`;

let leavingFullScreen = false; // with the button or the key of the game

function toggleFullScreen() {
  if (!document[FULLSCREEN.allowed]) return;
  leavingFullScreen = Boolean(document[FULLSCREEN.element]);
  // The whole page, so that the HUD and all screens come along
  const done = leavingFullScreen ? document[FULLSCREEN.leave]() : document.documentElement[FULLSCREEN.enter]({ navigationUI: "hide" });
  if (done) done.catch(() => { leavingFullScreen = false; }); // the browser refuses: everything stays as it is, the buttons, too
}

function showFullScreen() {
  const on = Boolean(document[FULLSCREEN.element]);
  $("btn-full").innerHTML = on ? SVG_FULL_LEAVE : SVG_FULL_ENTER;
  for (const id of ["btn-start-full", "btn-pause-full"]) $(id).textContent = `Full Screen: ${on ? "On" : "Off"}`;
}

document.addEventListener(FULLSCREEN.change, () => {
  showFullScreen();
  // Esc and the gestures of phones belong to the browser then, and the game is not told. Whoever used them wants a break
  if (!document[FULLSCREEN.element] && !leavingFullScreen) pauseRun();
  leavingFullScreen = false;
});
showFullScreen();
for (const el of document.querySelectorAll(".full-only")) el.hidden = !document[FULLSCREEN.allowed];
