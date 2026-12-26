# Tests

Nothing here is loaded by the game. The tests need Node and Playwright with Chromium; the game needs neither.

```
node tests/run.js                     all tests, about 25 s
node tests/run.js trace:              only names containing "trace:" (several filters are allowed, --list shows all names)
node tests/run.js --game ../copy      test another copy of the game (a folder or an html file; or set CUXROSA_GAME)
node tests/shots.js out/              save pictures of staged scenes
```

If Playwright is installed globally and not found, run with `NODE_PATH="$(npm root -g)"`.

## Golden traces (`trace:*`)

Each trace replays scripted runs with seeded randomness and a frozen clock, always in steps of 1/60 s, without drawing.
Every tick, all recorded state goes into rolling hashes (4 decimals) that are stored once per second; every few seconds
the readable values are stored as well. `golden/` has up to three files per trace:

| file | holds | expected to change when |
|---|---|---|
| `*.sim.json` | player, foes, projectiles, hazards, pickups, stats, timers, random calls | gameplay changes |
| `*.fx.json` | particles, damage numbers, sounds, shake, foe size and mesh | effects, sounds or models change |
| `*.ui.json` | HUD texts, banners, upgrade cards, end summary | texts or balance change |

When a trace fails, find the exact tick and field by comparing with a good copy of the game:

```
git worktree add ../good HEAD
node tests/run.js trace:foes --ref ../good
```

If the change is intended, `node tests/run.js trace:foes --update` rewrites the files and prints the first difference of
each. `--kind fx` limits checking and updating to one kind, which leaves the other files as proof. A refactor updates nothing.

- Randomness that is only visual must not shift gameplay rolls: put new effect functions that call `Math.random` in
  `COSMETIC` in `lib/harness.js`, they then draw from a separate stream.
- New weapons, foes, relics, tomes and blessings are picked up from the game's tables. They change what can be rolled,
  so they need an update.
- The numbers depend on the browser's maths. If only a new Chromium makes all traces fail, confirm that with an old
  commit, then update.

## Known bugs (`bug:*`)

A test with an `xfail` entry is expected to fail in a specific way. Once the bug is fixed the runner reports `FIXED?` and
fails: delete the `xfail` entry and the test guards the fix.

## Pictures

`shots.js` stages seeded scenes with the clock stopped, so the same game gives byte-identical files:

```
node tests/shots.js before/ --game ../good
node tests/shots.js after/
diff -rq before after
```

`--quality low` takes them in another graphics setting; a filter after the folder limits the scenes.

## Files

`run.js` runner, `traces.test.js` comparison, `smoke.test.js`, `bugs.test.js`, `shots.js`. In the page: `lib/freeze.js`
(randomness and clock, before the game loads), `lib/harness.js` (driving and recording), `lib/scenarios.js` (the recorded
runs), `lib/scenes.js` (the pictures). Shared Node code: `lib/game.js`.
