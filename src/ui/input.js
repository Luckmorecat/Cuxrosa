"use strict";

/* Multi-touch mobile & desktop controls. */

const keys = {};
const inputState = { joyX: 0, joyY: 0, slideHeld: false, jumpQueue: 0 };

/* A short press can begin and end before the game takes its next step. It must not get lost, so letting go waits until a step
   has seen the press. `id`: the code of a key, or "slide" for the button. */
const unread = new Set();    // pressed since the last step
const letGoLater = new Map(); // id -> function
function pressed(id) { unread.add(id); letGoLater.delete(id); }
function released(id, letGo) {
  if (appMode === "play" && unread.has(id)) letGoLater.set(id, letGo); else letGo();
}
// Called by every step after it has read keys and inputState.
function inputWasRead() {
  unread.clear();
  if (!letGoLater.size) return;
  for (const letGo of letGoLater.values()) letGo();
  letGoLater.clear();
}

/* Stick, SLIDE and JUMP on the screen, or the keys on the cards? At first a guess: a device that knows touch gets the buttons. Then
   it is what the player really uses, so laptops with a touch screen and tablets with a keyboard follow their player. In doubt the
   buttons are there: nobody without a keyboard may be left without them. */
const showTouchControls = (on) => document.body.classList.toggle("keyboard", !on);
showTouchControls(navigator.maxTouchPoints > 0 || Boolean(window.matchMedia && window.matchMedia("(any-pointer: coarse)").matches));
const PLAY_KEYS = /^(Key[WASDCQE]|Arrow\w+|Space|Shift\w+|Digit[123])$/; // others also come from phones, for example for the volume

window.addEventListener("keydown", (e) => {
  if (!e.repeat && PLAY_KEYS.test(e.code)) { // a key that is held does not take them away from a finger
    showTouchControls(false);
    keys.Escape = false; // in case the browser has kept it to itself that it was let go
    takeMouse();
  }
  if (e.code === "KeyF" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleFullScreen(); // Ctrl+F is the search of the browser
  const back = !e.repeat && (e.code === "KeyP" || e.code === "Escape"); // once per press, or the screens would flicker
  if (graphicsMenuIsOpen()) { // it has keys of its own: Tab, arrows, Space
    if (back) closeGraphicsMenu();
    return;
  }
  keys[e.code] = true;
  if (!e.repeat) pressed(e.code);
  if (appMode === "play") {
    if (e.code === "Space") { e.preventDefault(); inputState.jumpQueue = 0.14; }
    if (back) setModeUI("pause");
  } else if (appMode === "upgrade") {
    if (e.code === "Digit1") pickUpgrade(0, true);
    if (e.code === "Digit2") pickUpgrade(1, true);
    if (e.code === "Digit3") pickUpgrade(2, true);
  } else if (appMode === "pause") {
    // Not with the same press of Esc that has just freed the mouse, in case the browser tells about it after all
    if (back && (e.code === "KeyP" || performance.now() - mouseFreedAt > 300)) setModeUI("play");
  }
});
window.addEventListener("keyup", (e) => {
  released(e.code, () => {
    keys[e.code] = false;
    if (e.code === "Escape") takeMouse(false); // it has waited for that
  });
});

// Suppress browser long-press menus, selection, and pinch/callout gestures during gameplay
window.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("selectstart", (e) => e.preventDefault());
window.addEventListener("dragstart", (e) => e.preventDefault());
window.addEventListener("wheel", (e) => { if (e.ctrlKey || appMode === "play") e.preventDefault(); }, { passive: false });

// Unified per-pointerId W3C Pointer Events Router (no shared TouchList pruning)
let joyPtrId = null, joyPtrType = null, joyCx = 0, joyCy = 0, joyLastX = 0, joyLastY = 0;
let slidePtrId = null, jumpPtrId = null;
let camPtrId = null, camLastX = 0, camLastY = 0, camLastEndAt = 0;
let lastCanceledJoy = null;
let touchDebug = false;
const touchDebugEvents = [];
const joyBase = $("joy-base"), joyKnob = $("joy-knob");
const btnJump = $("btn-jump"), btnSlide = $("btn-slide");
const touchDebugEl = $("touch-debug");

function logTouch(tag) {
  touchDebugEvents.push(tag);
  if (touchDebugEvents.length > 10) touchDebugEvents.shift();
  if (touchDebug) {
    touchDebugEl.textContent = `J=${joyPtrId ?? "-"} C=${camPtrId ?? "-"} | ${touchDebugEvents.slice(-6).join(" ")}`;
  }
}

function joyMetrics() {
  const w = joyBase.offsetWidth || 134;
  return { halfR: w * 0.5, maxR: w * 0.39 };
}

// The middle of the resting ring. Measured, because the CSS also keeps it clear of a camera cutout, for example in full screen
function joyHomeCenter(halfR) {
  return { cx: joyBase.offsetLeft + halfR, cy: joyBase.offsetTop + halfR };
}

function clampJoyCenter(cx, cy, halfR) {
  const minX = halfR + 14, maxX = Math.max(minX, window.innerWidth - halfR - 14);
  const minY = halfR + 14, maxY = Math.max(minY, window.innerHeight - halfR - 14);
  return { cx: clamp(cx, minX, maxX), cy: clamp(cy, minY, maxY) };
}

function positionJoyBase(cx, cy, halfR) {
  joyBase.style.left = `${cx - halfR}px`;
  joyBase.style.top = `${cy - halfR}px`;
  joyBase.style.bottom = "auto";
}

function joyStart(cx, cy) {
  const { halfR } = joyMetrics();
  const home = joyHomeCenter(halfR);
  // Smart anchor: tapping near/on the visible resting ring keeps it anchored so rim taps move immediately
  if (Math.hypot(cx - home.cx, cy - home.cy) <= halfR * 1.25) {
    joyCx = home.cx;
    joyCy = home.cy;
  } else {
    const c = clampJoyCenter(cx, cy, halfR);
    joyCx = c.cx;
    joyCy = c.cy;
  }
  joyLastX = cx;
  joyLastY = cy;
  positionJoyBase(joyCx, joyCy, halfR);
  joyBase.classList.add("active");
  joyMove(cx, cy);
}

function joyResume(cx, cy, anchorCx, anchorCy) {
  const { halfR } = joyMetrics();
  const c = clampJoyCenter(anchorCx, anchorCy, halfR);
  joyCx = c.cx;
  joyCy = c.cy;
  joyLastX = cx;
  joyLastY = cy;
  positionJoyBase(joyCx, joyCy, halfR);
  joyBase.classList.add("active");
  joyMove(cx, cy);
}

function joyMove(cx, cy) {
  joyLastX = cx;
  joyLastY = cy;
  const { halfR, maxR } = joyMetrics();
  const leash = maxR * 1.15;
  let dx = cx - joyCx, dy = cy - joyCy;
  let d = Math.hypot(dx, dy);
  if (d > leash) {
    const shift = d - leash;
    const nx = dx / d, ny = dy / d;
    const c = clampJoyCenter(joyCx + nx * shift, joyCy + ny * shift, halfR);
    joyCx = c.cx;
    joyCy = c.cy;
    positionJoyBase(joyCx, joyCy, halfR);
    dx = cx - joyCx;
    dy = cy - joyCy;
    d = Math.hypot(dx, dy);
  }
  const kd = Math.min(d, maxR);
  const kx = d > 0.001 ? (dx / d) * kd : 0;
  const ky = d > 0.001 ? (dy / d) * kd : 0;
  joyKnob.style.transform = `translate(${kx}px, ${ky}px)`;
  const dead = maxR * 0.06;
  if (d < dead) {
    inputState.joyX = 0;
    inputState.joyY = 0;
  } else {
    const mag = clamp((d - dead) / (maxR * 0.72), 0, 1);
    inputState.joyX = (dx / d) * mag;
    inputState.joyY = (dy / d) * mag;
  }
}

function joyResetVisuals() {
  inputState.joyX = 0;
  inputState.joyY = 0;
  joyBase.classList.remove("active");
  joyBase.style.left = "";
  joyBase.style.top = "";
  joyBase.style.bottom = "";
  joyKnob.style.transform = "translate(0px, 0px)";
}

function joyEnd() {
  joyPtrId = null;
  joyPtrType = null;
  joyResetVisuals();
}

function slideEnd() {
  slidePtrId = null;
  released("slide", () => { inputState.slideHeld = false; });
  btnSlide.classList.remove("pressed");
}

function resetActiveInputs() {
  inputWasRead(); // there will be no step for a while
  inputState.joyX = 0;
  inputState.joyY = 0;
  inputState.slideHeld = false;
  inputState.jumpQueue = 0;
  slidePtrId = null;
  jumpPtrId = null;
  camPtrId = null;
  lastCanceledJoy = null;
  joyEnd();
  btnJump.classList.remove("pressed");
  btnSlide.classList.remove("pressed");
}

function isUiControl(el) {
  return Boolean(el && el.closest && el.closest(".util-btn, #btn-interact, .modal-screen, .content-note"));
}

function isActionBtn(el) {
  return Boolean(el && el.closest && el.closest("#btn-jump, #btn-slide"));
}

function targetAt(x, y, fallback) {
  try { return document.elementFromPoint(x, y) || fallback; } catch (_) { return fallback; }
}

// Passive touch event observer used strictly when Touch Debug is enabled (rely on CSS touch-action: none + Pointer Events)
window.addEventListener("touchend", (e) => {
  if (touchDebug) logTouch(`te(c${e.changedTouches.length},t${e.touches.length})`);
}, { passive: true, capture: true });
window.addEventListener("touchcancel", (e) => {
  if (touchDebug) logTouch(`tc(c${e.changedTouches.length},t${e.touches.length})`);
}, { passive: true, capture: true });

// Unified capture-phase Pointer Events router (independent per pointerId across touch, pen, and mouse)
window.addEventListener("pointerdown", (e) => {
  let el = targetAt(e.clientX, e.clientY, e.target);
  if (e.pointerType !== "mouse" && appMode !== "upgrade") { // there the cards would move below the finger
    showTouchControls(true);
    // The first touch counts for the small buttons, where they were, and for the large ones, where they are now
    if (!isActionBtn(el) && !isUiControl(el)) el = targetAt(e.clientX, e.clientY, e.target);
  }
  if (appMode !== "play") return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (mouseIsHeld()) {
    // Nobody can point at the button. The portal waits for whoever stays there: no boss by accident
    if (G.interactTarget && G.interactTarget.kind === "chest") interact();
    return;
  }
  // Chromium says of this finger that it is where the mouse was. It gets the stick with its next move, see below
  if (e.pointerId === freedByFinger) return;
  if (isUiControl(el)) return;
  if (e.pointerType === "mouse") {
    if (mouseSteers()) { takeMouse(); return; }
    e.preventDefault();
  }
  const splitX = window.innerWidth * 0.50;
  if (el && el.closest && el.closest("#btn-jump")) {
    sfx.unlock();
    jumpPtrId = e.pointerId;
    inputState.jumpQueue = 0.16;
    btnJump.classList.add("pressed");
    logTouch(`D#${e.pointerId}(JMP)`);
  } else if (el && el.closest && el.closest("#btn-slide")) {
    sfx.unlock();
    slidePtrId = e.pointerId;
    inputState.slideHeld = true;
    pressed("slide");
    btnSlide.classList.add("pressed");
    logTouch(`D#${e.pointerId}(SLD)`);
  } else if (e.clientX < splitX) {
    if (joyPtrId === null) {
      showTouchControls(true); // also for a mouse: some browsers report fingers as one
      sfx.unlock();
      joyPtrId = e.pointerId;
      joyPtrType = e.pointerType;
      lastCanceledJoy = null;
      joyStart(e.clientX, e.clientY);
      logTouch(`D#${e.pointerId}(J)`);
    }
  } else if (camPtrId === null) {
    camPtrId = e.pointerId;
    camLastX = e.clientX;
    camLastY = e.clientY;
    camManualCooldown = 1.4;
    logTouch(`D#${e.pointerId}(C)`);
  }
}, { capture: true });

// When the bars of the browser come or go, for example with full screen, the page moves below fingers that lie still. The next
// move of each only tells where it is now: the stick keeps its angle and the camera does not jump.
const shifted = new Set(); // pointer ids
window.addEventListener("resize", () => {
  for (const id of [joyPtrId, camPtrId]) if (id !== null) shifted.add(id);
});
function followShift(e) {
  if (!shifted.delete(e.pointerId)) return;
  if (e.pointerId === joyPtrId) {
    joyCx += e.clientX - joyLastX;
    joyCy += e.clientY - joyLastY;
    positionJoyBase(joyCx, joyCy, joyMetrics().halfR);
  } else if (e.pointerId === camPtrId) {
    camLastX = e.clientX;
    camLastY = e.clientY;
  }
}

window.addEventListener("pointermove", (e) => {
  if (appMode !== "play") return;
  // Mouse-only stuck-button guard (NEVER apply e.buttons check to touch/pen on Android WebView)
  if (e.pointerType === "mouse" && (e.buttons & 1) === 0) {
    if (joyPtrType === "mouse") joyEnd();
    if (e.pointerId === slidePtrId) slideEnd();
    if (e.pointerId === camPtrId) camPtrId = null;
    if (e.pointerId === jumpPtrId) {
      jumpPtrId = null;
      btnJump.classList.remove("pressed");
    }
    return;
  }
  if (e.pointerType === "mouse" && mouseSteers()) return; // see mouse-look.js
  const splitX = window.innerWidth * 0.50;
  // Auto-acquire recovery on left half if a transient cancel dropped joyPtrId while thumb is still moving
  if (
    joyPtrId === null &&
    e.pointerId !== camPtrId &&
    e.pointerId !== slidePtrId &&
    e.pointerId !== jumpPtrId &&
    e.clientX < splitX &&
    (e.pointerType !== "mouse" || (e.buttons & 1) !== 0)
  ) {
    const el = targetAt(e.clientX, e.clientY, e.target);
    if (!isUiControl(el) && !isActionBtn(el)) {
      joyPtrId = e.pointerId;
      joyPtrType = e.pointerType;
      if (
        lastCanceledJoy &&
        (performance.now() - lastCanceledJoy.time) < 1500 &&
        Math.hypot(e.clientX - lastCanceledJoy.x, e.clientY - lastCanceledJoy.y) < 180
      ) {
        joyResume(e.clientX, e.clientY, lastCanceledJoy.cx, lastCanceledJoy.cy);
        lastCanceledJoy = null;
        logTouch(`R#${e.pointerId}(J)`);
      } else {
        joyStart(e.clientX, e.clientY);
        logTouch(`A#${e.pointerId}(J)`);
      }
    }
  }
  followShift(e);
  if (e.pointerId === joyPtrId) {
    joyMove(e.clientX, e.clientY);
  } else if (e.pointerId === camPtrId) {
    const dx = e.clientX - camLastX, dy = e.clientY - camLastY;
    camLastX = e.clientX;
    camLastY = e.clientY;
    camYaw -= dx * 0.0065;
    camPitch = clamp(camPitch + dy * 0.0045, 0.22, 0.92);
    camManualCooldown = 1.4;
  }
}, { capture: true });

function handlePointerEnd(e) {
  const isCancel = e.type === "pointercancel";
  shifted.delete(e.pointerId); // a mouse keeps its id
  const now = performance.now();
  if (e.pointerId === joyPtrId) {
    let deltaTag = "";
    if (isCancel) {
      lastCanceledJoy = { cx: joyCx, cy: joyCy, x: joyLastX, y: joyLastY, time: now };
      if (camLastEndAt > 0 && (now - camLastEndAt) < 2000) {
        deltaTag = `+${Math.round(now - camLastEndAt)}ms`;
      }
    } else {
      lastCanceledJoy = null;
    }
    logTouch(`${isCancel ? "X" : "U"}#${e.pointerId}(J)${deltaTag}`);
    joyEnd();
  }
  if (e.pointerId === camPtrId) {
    camPtrId = null;
    camLastEndAt = now;
    logTouch(`${isCancel ? "X" : "U"}#${e.pointerId}(C)`);
  }
  if (e.pointerId === slidePtrId) {
    slideEnd();
    logTouch(`${isCancel ? "X" : "U"}#${e.pointerId}(SLD)`);
  }
  if (e.pointerId === jumpPtrId) {
    jumpPtrId = null;
    btnJump.classList.remove("pressed");
    logTouch(`${isCancel ? "X" : "U"}#${e.pointerId}(JMP)`);
  }
}
window.addEventListener("pointerup", handlePointerEnd, { capture: true });
window.addEventListener("pointercancel", handlePointerEnd, { capture: true });

// Contextual Interact button
function interact() {
  if (appMode !== "play" || !G || !G.interactTarget) return;
  if (G.interactTarget.kind === "chest") openChest(G.interactTarget.obj);
  else if (G.interactTarget.kind === "portal") summonMainBoss();
}
$("btn-interact").addEventListener("click", interact);

// UI Buttons
// Those of the HUD do not take the keyboard when they are clicked. Otherwise Space would press them again on the next screen
document.querySelector(".util-row").addEventListener("mousedown", (e) => e.preventDefault());
$("btn-play").addEventListener("click", () => restartRun());
$("btn-play-again").addEventListener("click", () => restartRun());
$("btn-restart-pause").addEventListener("click", () => restartRun(G.difficulty.id)); // the choice is for a new run, not for this one
$("btn-touch-debug").addEventListener("click", () => {
  touchDebug = !touchDebug;
  $("btn-touch-debug").textContent = `Touch Debug: ${touchDebug ? "On" : "Off"}`;
  touchDebugEl.classList.toggle("active", touchDebug && appMode === "play");
  logTouch("DBG");
});
$("btn-resume").addEventListener("click", () => setModeUI("play"));
$("btn-pause").addEventListener("click", () => setModeUI(appMode === "pause" ? "play" : "pause"));
for (const id of ["btn-cam", "btn-pause-cam"]) $(id).addEventListener("click", () => choose("autoCam", !autoCam));
$("btn-gfx").addEventListener("click", nextQuality);
$("btn-start-gfx").addEventListener("click", openGraphicsMenu);
$("btn-pause-gfx").addEventListener("click", openGraphicsMenu);
$("btn-graphics-done").addEventListener("click", closeGraphicsMenu);
$("btn-sfx").addEventListener("click", toggleMute);
$("btn-start-sfx").addEventListener("click", toggleMute);
$("btn-pause-sfx").addEventListener("click", toggleMute);
for (const id of ["btn-full", "btn-start-full", "btn-pause-full"]) $(id).addEventListener("click", toggleFullScreen);
