"use strict";

/* Automatic resolution: fewer pixels on a device that cannot keep up, more again as soon as it can. It only changes the size of
   the canvas, never another setting, and it only looks at the time from picture to picture. The rules move on in fixed steps
   (see advance() in main.js) and do not notice.

   Fewer pixels only help where the graphics card is the limit. It is not when the processor is, or when the display asks for 30
   pictures per second to save the battery. That shows only at the smallest size: a display with 60 Hz goes from 30 pictures to
   60 at once or not at all, so two steps may change nothing although the third one does. If the smallest size brings nothing
   either, the sharp picture comes back. There it is measured once more, because the swarm may have grown since.

   It cannot go up and down forever: after each attempt that failed it waits longer until the next one. A new run may
   try again at once. */
const PACE = {
  pictures: 60,             // judged together, by their average. A middle value would not see that every third one is late
  slow: 21, slowFor: 2000,  // ms per picture, and ms in a row: then one step down
  fast: 17.5, fastFor: 20000, // one step up
  step: 0.85, least: 0.6,   // of the width and height that the settings allow
  gain: 0.08,               // two steps down have to save that share of the time
  pause: 4 * 60000,         // ms of play after an attempt that failed, and three times as long after the next one
  sure: 45000,              // but the first time that smaller pictures did not help it looks again so soon: the swarm may still have been growing
  hitch: 100,               // ms: a single one is no sign of a slow device, for example when the page was in the background
  settle: 2000,             // ms after a screen was closed or a setting was changed: they take a moment themselves
};

class AutoResolution {
  // use(scale) is called for every change, with 1 for all pixels that the settings allow
  constructor(use) {
    this.use = use;
    this.allowed = true; // tests switch it off, because their pictures have to be the same every time
    this.on = false;     // does the player want it?
    this.scale = 1;
    this.restart();
  }
  // Everything is open again, because the settings have changed. keep: it goes on from the size that it has found
  restart(on = this.on, keep = false) {
    this.on = on && this.allowed;
    /* "usual"    step by step
       "smallest" does the smallest size help at all?
       "compare"  it did not seem so: back at the size from before, to compare both
       "useless"  no. It stays as it is until the next attempt */
    this.state = "usual";
    this.clock = 0;            // ms of play
    this.again = 0;            // when it may try again
    this.pause = PACE.pause;
    this.risen = false;        // did it go up? If it gets slow then, that was too much
    this.sure = false;         // that smaller pictures do not help
    this.steps = 0;            // down, since the picture before them was judged
    this.before = { scale: 1, pace: 0 };
    this.best = Infinity;      // the shortest time per picture: a display with 50 Hz never gets to PACE.fast
    this.slowTime = this.fastTime = 0;
    this.settle();
    if (!this.on || !keep) this.change(1);
  }
  // A new run: what failed in the last one may be tried again
  startRun() {
    this.again = 0;
    this.pause = PACE.pause;
    this.risen = false;
    this.settle();
  }
  settle() {
    this.quiet = PACE.settle;
    this.late = false;
    this.count = this.time = 0;
  }
  change(scale) {
    this.slowTime = this.fastTime = this.count = this.time = 0;
    if (scale === this.scale) return;
    this.scale = scale;
    this.use(scale);
  }
  waitLonger() {
    this.again = this.clock + this.pause;
    this.pause *= 3;
  }

  // Called for every picture, before it is drawn. ms: since the one before. playing: nothing but the run is on the screen
  next(ms, playing) {
    if (!this.on || !(ms > 0)) return;
    if (!playing) { this.settle(); return; }
    this.clock += Math.min(ms, PACE.hitch);
    if (this.quiet > 0) { this.quiet -= Math.min(ms, PACE.hitch); return; }
    const late = ms > PACE.hitch, alone = late && !this.late; // a device that is always that slow needs it most
    this.late = late;
    if (alone) return;
    this.time += ms;
    if (++this.count === PACE.pictures) this.judge(this.time / this.count);
  }
  judge(pace) {
    const { time } = this;
    this.count = this.time = 0;
    this.best = Math.min(this.best, pace);
    if (this.state === "compare") {
      if (this.smallest < pace * (1 - PACE.gain)) { this.state = "usual"; this.steps = 0; this.change(PACE.least); } // it does help
      else {
        this.state = "useless";
        if (this.sure) this.waitLonger(); else this.again = this.clock + PACE.sure;
        this.sure = true;
      }
      return;
    }
    const fast = Math.max(PACE.fast, Math.min(PACE.slow - 0.5, this.best * 1.02));
    this.slowTime = pace > PACE.slow ? this.slowTime + time : 0;
    this.fastTime = pace < fast ? this.fastTime + time : 0;
    if (!this.slowTime) { this.steps = 0; if (this.state === "smallest") this.state = "usual"; } // that was enough
    if (this.slowTime >= PACE.slowFor) this.lower(pace);
    else if (this.fastTime >= PACE.fastFor && this.scale < 1 && this.clock >= this.again) {
      this.risen = true;
      this.state = "usual";
      this.change(Math.min(1, this.scale / PACE.step));
    }
  }
  lower(pace) {
    if (this.risen) { this.risen = false; this.waitLonger(); }
    const { state, scale, before } = this, helps = pace < before.pace * (1 - PACE.gain);
    if (state === "useless") {
      if (this.clock < this.again) return;
      if (scale <= PACE.least) return;
      this.before = { scale, pace };
      this.state = "smallest";
      this.change(PACE.least);
      return;
    }
    if (state === "smallest" || this.steps === 2) {
      this.steps = 0;
      if (helps) this.state = "usual";
      else if (scale > PACE.least) { this.state = "smallest"; this.change(PACE.least); return; }
      else { this.state = "compare"; this.smallest = pace; this.change(before.scale); return; }
    }
    if (scale <= PACE.least) return;
    if (!this.steps) this.before = { scale, pace };
    this.steps++;
    this.change(Math.max(PACE.least, scale * PACE.step));
  }
}
