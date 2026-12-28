"use strict";

/* The mouse turns the camera without a button being pressed. While a run is played with keys and mouse, the browser hides the
   pointer and holds it in the page ("pointer lock"), so that the camera can turn as far as one likes. Every screen with something
   to click on gets the pointer back.

   Browsers have rules for that. They hold the pointer only right after a click or a key, so takeMouse() is called at each of them
   until it works. Esc always frees the pointer, without a word to the page about the key: that is the break that Esc stands for.
   Until the browser holds the pointer, the camera follows it all the same, only not beyond the edge of the window. */

const MOUSE_SPEEDS = [ // of the setting, in the order of its button. turn: radians per pixel
  { id: "normal", label: "Normal", turn: 0.0025 },
  { id: "fast", label: "Fast", turn: 0.0045 },
  { id: "off", label: "Off", turn: 0 }, // drag to look, as with a finger. The pointer stays free
  { id: "slow", label: "Slow", turn: 0.0014 },
];
const CAN_HOLD_MOUSE = "requestPointerLock" in document.body && !IN_SANDBOX; // the sandbox needs the pointer for its panel
const REST_AFTER_ESC = 1300; // ms. Chromium does not hold the pointer again any sooner
const REST_AFTER_REFUSAL = 2200; // ms. Chromium also refuses if it was asked ten times in a row, and goes on until it is left alone for 2 s
const AUTO_WAITS = 4; // seconds after the last move, until AUTO turns the camera again. A trackpad is soon brushed by accident

let mouseSpeed = MOUSE_SPEEDS[0]; // see settings.js
let hovers = 0;          // moves without a button since the last click
let realMouse = false;   // some browsers report fingers as a mouse, but no finger moves without touching
let seenX, seenY;        // where the mouse was last, on the screen
let mouseWasHeld = false;    // as far as the browser has told
let givingMouseBack = false; // the game has asked for it, not the player
let mouseRefused = false;    // the browser does not want to at all, for example for a page in a frame
let refusals = 0, lastRefusal = -Infinity; // since it held the pointer
let askedOnInput = false;    // the last time
let freedByFinger = null;    // pointer id
let mouseFreedAt = -Infinity, takeLater = 0;

const mouseIsHeld = () => document.pointerLockElement === document.body;
// Not while the buttons for fingers are there: somebody without a keyboard needs the pointer for them. And not between two cards
const mouseShouldSteer = () => CAN_HOLD_MOUSE && mouseSpeed.turn > 0 && realMouse && appMode === "play" && !G.pendingLevelUps && document.body.classList.contains("keyboard");
const mouseSteers = () => mouseShouldSteer() && (mouseIsHeld() || !mouseRefused);

// onInput: a key or a click is being handled right now. Safari does not listen otherwise
function takeMouse(onInput = true) {
  clearTimeout(takeLater);
  if (!mouseShouldSteer() || mouseIsHeld() || mouseRefused || document.getElementById("fatal-error")) return;
  if (keys.Escape) return; // it goes on with the run, too. Chromium would free the pointer again when the key is let go
  const rest = Math.max(mouseFreedAt + REST_AFTER_ESC, lastRefusal + REST_AFTER_REFUSAL) - performance.now();
  if (rest > 0) { takeLater = setTimeout(takeMouse, rest, false); return; }
  if (navigator.userActivation && !navigator.userActivation.isActive) return; // it would be refused. The next key asks again
  mouseWasHeld = givingMouseBack = false; // what the browser still has to tell is about the time before
  askedOnInput = onInput;
  const done = document.body.requestPointerLock();
  if (done) done.catch(() => {}); // there is an event for it, too, also in browsers that return no promise
}

function giveMouseBack() {
  clearTimeout(takeLater);
  if (!mouseIsHeld()) return;
  givingMouseBack = true;
  document.exitPointerLock();
}

/* The browser tells this a little late. If one card follows the other, the pointer may be taken and given back in between, and
   then the game hears twice that nothing holds it. Only a pointer that was held can have been freed by the player.
   Firefox also frees it when the game leaves full screen. */
document.addEventListener("pointerlockchange", () => {
  const byPlayer = mouseWasHeld && !givingMouseBack && !leavingFullScreen;
  mouseWasHeld = mouseIsHeld();
  document.body.classList.toggle("mouse-held", mouseWasHeld);
  if (mouseWasHeld) {
    forgetRefusals();
    if (!mouseShouldSteer()) giveMouseBack(); // it took a while, and there is a menu now
    return;
  }
  givingMouseBack = false;
  if (!byPlayer) { takeMouse(false); return; } // a card may have been picked before the browser was done
  mouseFreedAt = performance.now();
  pauseRun();
});
document.addEventListener("pointerlockerror", () => {
  if (mouseIsHeld()) return; // asked twice, and once was enough
  if (!askedOnInput) return; // the next key asks again
  const now = performance.now();
  if (now - lastRefusal > REST_AFTER_REFUSAL / 2) refusals++; // two keys at once are one
  lastRefusal = now;
  // Only once more, after the rest. In a frame that forbids it, the browser writes an error into its console every time
  mouseRefused = refusals > 1;
  if (mouseRefused) showMouseSpeed(); else takeMouse(false);
});
function forgetRefusals() {
  mouseRefused = false; refusals = 0; lastRefusal = -Infinity;
  showMouseSpeed();
}

// Not every browser tells with pointermove how far a mouse has moved, but all of them tell where it is
window.addEventListener("pointermove", (e) => {
  if (realMouse || e.pointerType !== "mouse" || e.buttons || (e.screenX === seenX && e.screenY === seenY)) return;
  seenX = e.screenX; seenY = e.screenY;
  if (++hovers < 3) return;
  realMouse = true;
  takeMouse(false); // it lay still when PLAY was clicked
}, { capture: true, passive: true });
window.addEventListener("pointerdown", (e) => {
  hovers = 0;
  keys.Escape = false; // as with the other keys, see input.js
  if (e.pointerType === "mouse") return;
  if (realMouse) camManualCooldown = 0; // AUTO need not wait for the mouse any more
  realMouse = false;
  freedByFinger = mouseIsHeld() ? e.pointerId : null;
  giveMouseBack();
}, { capture: true, passive: true });

window.addEventListener("mousemove", (e) => {
  if (!mouseSteers() || !(e.movementX || e.movementY)) return; // browsers also send some that go nowhere
  camYaw -= e.movementX * mouseSpeed.turn;
  camPitch = clamp(camPitch + e.movementY * mouseSpeed.turn * 0.7, 0.22, 0.92);
  camManualCooldown = AUTO_WAITS;
}, { passive: true });

function showMouseSpeed() { $("btn-pause-mouse").textContent = `Mouse Look: ${mouseRefused ? "Blocked" : mouseSpeed.label}`; }
$("btn-pause-mouse").addEventListener("click", () => { // blocked: another chance for the same speed
  const next = mouseRefused ? mouseSpeed : MOUSE_SPEEDS[(MOUSE_SPEEDS.indexOf(mouseSpeed) + 1) % MOUSE_SPEEDS.length];
  choose("mouse", next.id);
});
$("row-mouse").hidden = !CAN_HOLD_MOUSE;
