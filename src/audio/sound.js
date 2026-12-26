"use strict";

/* Sound effects, synthesised with Web Audio. */
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.xpCombo = 0;
    this.lastXpT = 0;
  }
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    } catch (_) {}
  }
  tone(freq, endFreq, dur, type, vol, delay = 0) {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(Math.max(40, freq), now);
      if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol || 0.08, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (_) {}
  }
  slash() { this.tone(420, 150, 0.11, "sawtooth", 0.045); }
  hit() { this.tone(200, 90, 0.07, "square", 0.035); }
  crit() { this.tone(540, 880, 0.12, "triangle", 0.065); }
  fireball() { this.tone(260, 110, 0.18, "sawtooth", 0.04); }
  lightning() { this.tone(920, 180, 0.14, "sawtooth", 0.055); }
  jump() { this.tone(240, 520, 0.14, "sine", 0.07); }
  slide() { this.tone(180, 95, 0.18, "triangle", 0.05); }
  potBreak() { this.tone(360, 140, 0.12, "square", 0.05); }
  hurt() { this.tone(170, 75, 0.18, "sawtooth", 0.09); }
  xp() {
    const now = performance.now();
    if (now - this.lastXpT < 380) this.xpCombo = Math.min(12, this.xpCombo + 1);
    else this.xpCombo = 0;
    this.lastXpT = now;
    this.tone(520 + this.xpCombo * 48, 720 + this.xpCombo * 52, 0.08, "sine", 0.045);
  }
  levelup() {
    this.tone(523, 523, 0.14, "triangle", 0.09, 0);
    this.tone(659, 659, 0.14, "triangle", 0.09, 0.09);
    this.tone(784, 784, 0.24, "triangle", 0.10, 0.18);
  }
  chest() {
    this.tone(440, 660, 0.14, "triangle", 0.08, 0);
    this.tone(880, 1046, 0.22, "triangle", 0.09, 0.12);
  }
  shrine() {
    this.tone(392, 587, 0.22, "sine", 0.08, 0);
    this.tone(587, 784, 0.28, "sine", 0.08, 0.14);
  }
  bossRoar() {
    this.tone(130, 58, 0.55, "sawtooth", 0.11, 0);
    this.tone(95, 50, 0.65, "square", 0.07, 0.08);
  }
  shieldBreak() {
    this.tone(820, 220, 0.28, "sawtooth", 0.1, 0);
    this.tone(1040, 520, 0.22, "triangle", 0.08, 0.05);
  }
  victory() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f * 1.01, 0.25, "triangle", 0.1, i * 0.12));
  }
  gameover() {
    [330, 294, 247, 196].forEach((f, i) => this.tone(f, f * 0.96, 0.24, "sawtooth", 0.07, i * 0.14));
  }
}
