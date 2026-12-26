"use strict";

/* Graphics and sound settings and the buttons that show them. */

// In the order in which the buttons step through them. The sandbox and the benchmark offer every entry.
const QUALITIES = {
  high: { label: "High", short: "HI" },
  low: { label: "Low", short: "LO" },
};

function toggleQuality() {
  const ids = Object.keys(QUALITIES);
  useQuality(ids[(ids.indexOf(engine.quality) + 1) % ids.length]);
}

function useQuality(id) {
  engine.setQuality(id);
  resizeFx();
  const { label, short } = QUALITIES[id];
  $("btn-gfx").textContent = short;
  $("btn-start-gfx").textContent = `Graphics: ${label}`;
  $("btn-pause-gfx").textContent = `Graphics: ${label}`;
}

const SVG_SFX_ON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1A9 9 0 0 0 14 3.2z"/></svg>`;
const SVG_SFX_OFF = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3l3.3-3.3-1.4-1.4L15.1 10.6l-3.3-3.3-1.4 1.4 3.3 3.3-3.3 3.3 1.4 1.4 3.3-3.3 3.3 3.3 1.4-1.4L16.5 12z"/></svg>`;

function toggleMute() {
  sfx.unlock();
  sfx.muted = !sfx.muted;
  const lbl = sfx.muted ? "Off" : "On";
  $("btn-sfx").innerHTML = sfx.muted ? SVG_SFX_OFF : SVG_SFX_ON;
  $("btn-start-sfx").textContent = `Sound: ${lbl}`;
  $("btn-pause-sfx").textContent = `Sound: ${lbl}`;
}
