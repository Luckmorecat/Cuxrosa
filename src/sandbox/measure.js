"use strict";

/* Makes the numbers of a benchmark result out of what was measured. Only maths, so that tests/compare.test.js can check it
   without a browser.

   A run visits every scene several times. Each visit gives one value, the result holds { value, noise } of them. */
{
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  function quantile(list, q) {
    if (!list.length) return 0;
    const sorted = [...list].sort((a, b) => a - b), i = (sorted.length - 1) * q, k = Math.floor(i);
    return sorted[k] + (sorted[Math.min(k + 1, sorted.length - 1)] - sorted[k]) * (i - k);
  }
  const median = (list) => quantile(list, 0.5);

  /* noise: how far the value would move if everything were measured again. (Largest - smallest) / number of visits is a
     common rule of thumb for that. floor: what the clock alone can be wrong. After a single visit nothing is known: null. */
  function noiseOf(values, floor = 0) {
    if (values.length < 2) return null;
    return Math.max(floor, (Math.max(...values) - Math.min(...values)) / values.length);
  }
  const middle = (values, floor) => ({ value: median(values), noise: noiseOf(values, floor) });

  const LATE = 1.05; // pictures do not come perfectly evenly, so 5% more is still in time
  const share = (frames, ms) => frames.filter((t) => t > ms * LATE).length / frames.length;
  // Share of the display's pictures for which the game had nothing new
  function dropped(frames, display) {
    const pictures = sum(frames.map((t) => Math.max(1, Math.round(t / display))));
    return 1 - frames.length / pictures;
  }

  /* visits: [{ frames: [ms from picture to picture], step, render: total ms of all frames, full: total ms of `waits` pictures
     that were drawn one after the other, each until the graphics card was done }]
     display: ms from picture to picture when there is nothing to do, 0: the run did not wait for the display.
     clock: smallest step of the browser's clock in ms. */
  function summarize(visits, display, clock) {
    const values = {}, frames = visits.flatMap((v) => v.frames), n = frames.length;
    const reading = clock * 0.4; // how far a time scatters because it is read twice from a clock with such steps
    if (display) {
      const each = (get) => visits.map((v) => get(v.frames));
      // An average over all frames is the true number of pictures per second. A middle value would hide every second dropped one
      const average = (list) => sum(list) / list.length;
      values.frame = { value: average(frames), noise: noiseOf(each(average), reading / n) };
      for (const [id, get] of Object.entries({
        dropped: (list) => dropped(list, display),
        over16: (list) => share(list, 1000 / 60),
        over33: (list) => share(list, 1000 / 30),
      })) {
        const value = get(frames);
        values[id] = { value, noise: noiseOf(each(get), Math.sqrt(value * (1 - value) / n)) }; // chance alone scatters a share that much
      }
      values.middle = { value: median(frames), noise: null };
      values.p95 = { value: quantile(frames, 0.95), noise: null };
      values.worst = { value: Math.max(...frames), noise: null };
    }
    // The clock is read twice in every single frame, so that its errors partly cancel out
    for (const id of ["step", "render"]) {
      values[id] = middle(visits.map((v) => v[id] / v.frames.length), reading / Math.sqrt(n / visits.length));
    }
    // ... but only twice for all pictures of `full`
    values.full = middle(visits.map((v) => v.full / v.waits), reading / Math.min(...visits.map((v) => v.waits)));
    return { frames: n, visits: visits.length, capped: Boolean(display) && values.frame.value < display * 1.03, values };
  }

  /* One result out of several from fresh pages (tests/bench.js). The browser compiles the code a little differently every time,
     which moves all times of a page by some percent, so here a whole page counts as one visit. Counts have to be the same
     everywhere. session: the same text for results that were measured in turns. */
  function mergeResults(parts, session) {
    const [first] = parts;
    if (parts.length === 1) return { ...first, pages: 1, session };
    return {
      ...first, pages: parts.length, session, disturbed: [...new Set(parts.flatMap((p) => p.disturbed))],
      cells: first.cells.map((cell, i) => {
        const all = parts.map((p) => p.cells[i]), exact = (x) => JSON.stringify([x.counts, x.objects]);
        if (all.some((x) => exact(x) !== exact(cell))) {
          throw new Error(`${cell.quality}/${cell.scene}: the counts differ from page to page, something in the scene is left to chance.`);
        }
        const values = {};
        for (const id in cell.values) values[id] = middle(all.map((x) => x.values[id].value));
        return { ...cell, frames: sum(all.map((x) => x.frames)), visits: sum(all.map((x) => x.visits)), values };
      }),
    };
  }

  Object.assign(Sandbox, { median, summarize, mergeResults });
}
