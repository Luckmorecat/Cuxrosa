"use strict";

/* Time. The game moves on in steps of always the same length, whatever the display does, so that it plays the same on every
   device: see advance() in main.js. The clock below says how much time each picture has to show. */

const TICK = 1 / 60; // seconds of one step
const MOST_TIME = 0.1; // seconds that one picture catches up at most. A game that hangs for longer loses the rest

/* Displays show their pictures at an even pace, but the times that browsers report for them scatter by a millisecond or
   more. To move everything by exactly these times would make the whole world tremble. So this clock learns the pace of the
   display, moves on by whole pictures of it, and corrects the difference to the reported times in small portions. */
class FrameClock {
  constructor(ts) {
    this.last = ts;            // ms, as reported
    this.shown = ts;           // ms, evened out
    this.period = 1000 * TICK; // ms from one picture of the display to the next, an average
    this.known = 4;            // over so many pictures
  }
  // ts: what requestAnimationFrame() reports. Returns the seconds since the picture before.
  next(ts) {
    const gap = ts - this.last, before = this.shown;
    this.last = ts;
    if (gap <= 0) { this.shown = ts; return 0; }
    const pictures = Math.max(1, Math.round(gap / this.period)); // more than one: some were left out
    this.known = Math.min(30, this.known + 1);
    this.period += (gap / pictures - this.period) / this.known;
    const even = pictures * this.period, off = ts - (before + even);
    if (Math.abs(off) > this.period * 0.4) { // that is not scattering, but a hiccup or another pace: learn it quickly
      this.shown = ts;
      this.known = 4;
    } else {
      this.shown += even + off * 0.1;
      // "60 Hz" can be 59.9 or 60.8. One step per picture then looks best, and nobody sees that the game runs 1% faster
      const ticks = Math.round(even / 1000 / TICK);
      if (Math.abs(even / 1000 - ticks * TICK) < TICK * 0.015) return Math.min(ticks * TICK, MOST_TIME);
    }
    return clamp((this.shown - before) / 1000, 0, MOST_TIME);
  }
}
