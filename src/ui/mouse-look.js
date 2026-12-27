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

let mouseSpeed = MOUSE_SPEEDS[0]; // see settings.js
let hovers = 0;          // moves without a button since the last click
let realMouse = false;   // some browsers report fingers as a mouse, but no finger moves without touching
let givingMouseBack = false; // the game has asked for it, not the player
let mouseRefused = false;    // the browser does not want to, for example for a page in a frame
let mouseFreedAt = -Infinity, takeLater = 0;

const mouseIsHeld = () => document.pointerLockElement === document.body;
// Not while the buttons for fingers are there: somebody without a keyboard needs the pointer for them
const mouseShouldSteer = () => CAN_HOLD_MOUSE && mouseSpeed.turn > 0 && realMouse && appMode === "play" && document.body.classList.contains("keyboard");
const mouseSteers = () => mouseShouldSteer() && (mouseIsHeld() || !mouseRefused);

function takeMouse() {
  clearTimeout(takeLater);
  if (!mouseShouldSteer() || mouseIsHeld()) return;
  const rest = mouseFreedAt + REST_AFTER_ESC - performance.now();
  if (rest > 0) { takeLater = setTimeout(takeMouse, rest); return; }
  if (navigator.userActivation && !navigator.userActivation.isActive) return; // it would be refused. The next key asks again
  const done = document.body.requestPointerLock();
  if (done) done.catch(() => {}); // there is an event for it, too, also in browsers that return no promise
}

function giveMouseBack() {
  clearTimeout(takeLater);
  if (!mouseIsHeld()) return;
  givingMouseBack = true;
  document.exitPointerLock();
}

document.addEventListener("pointerlockchange", () => {
  if (mouseIsHeld()) {
    mouseRefused = false;
    if (!mouseShouldSteer()) giveMouseBack(); // it took a while, and there is a menu now
    return;
  }
  // Firefox also frees it when the game leaves full screen
  const wanted = givingMouseBack || leavingFullScreen;
  givingMouseBack = false;
  if (wanted) { takeMouse(); return; } // a card may have been picked before the browser was done
  mouseFreedAt = performance.now();
  pauseRun();
});
document.addEventListener("pointerlockerror", () => { mouseRefused = true; });

window.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse" && !e.buttons && (e.movementX || e.movementY) && ++hovers >= 3) realMouse = true;
}, { capture: true, passive: true });
window.addEventListener("pointerdown", (e) => {
  hovers = 0;
  if (e.pointerType !== "mouse") { realMouse = false; giveMouseBack(); }
}, { capture: true, passive: true });

// Not pointermove: not every browser tells there how far a mouse has moved
window.addEventListener("mousemove", (e) => {
  if (!mouseSteers()) return;
  camYaw -= e.movementX * mouseSpeed.turn;
  camPitch = clamp(camPitch + e.movementY * mouseSpeed.turn * 0.7, 0.22, 0.92);
  camManualCooldown = Infinity; // whoever steers with the mouse does not want AUTO to turn it back, see resetActiveInputs()
}, { passive: true });

$("btn-pause-mouse").addEventListener("click", () => choose("mouse", MOUSE_SPEEDS[(MOUSE_SPEEDS.indexOf(mouseSpeed) + 1) % MOUSE_SPEEDS.length].id));
$("row-mouse").hidden = !CAN_HOLD_MOUSE;
