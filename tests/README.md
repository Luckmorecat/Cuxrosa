# Tests

Nothing here is loaded by the game. The tests need Node and Playwright with Chromium; the game needs neither.

```
node tests/run.js                     all tests, about a minute
node tests/run.js trace:              only names containing "trace:" (several filters are allowed, --list shows all names)
node tests/run.js --game ../copy      test another copy of the game (its folder, or an html page; or set CUXROSA_GAME)
node tests/shots.js out/              save pictures of staged scenes
node tests/bench.js                   measure how much work a picture is
```

The tests run side by side, by default four at a time, each with a page of its own; `--jobs 1` runs them one by one. A test marked
`slow` starts first. One marked `alone` runs at the end with the machine to itself, because it measures time or starts a
browser itself.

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
- New weapons, foes, relics, tomes and blessings (`src/content`) are picked up from the game's tables. They change what
  can be rolled, so they need an update. Mini-bosses are numbered in the order of `src/manifest.js`.
- The numbers depend on the browser's maths. If only a new Chromium makes all traces fail, confirm that with an old
  commit, then update.

## Known bugs (`bug:*`)

A test with an `xfail` entry is expected to fail in a specific way. Once the bug is fixed the runner reports `FIXED?` and
fails: delete the `xfail` entry and the test guards the fix.

## Time, settings and interruptions

`time:*` shows pictures at 20 to 240 Hz with uneven times. It checks that the run is the same everywhere, that motion is even,
that jumps do not smear, that short key presses and look input count, and that the short stop at a big hit is rare and changes
nothing else. `time:everything-drawn-is-smooth` notes which numbers of `G` the renderer reads. It fails when one of them moves in
steps of 1/60 s, or when a list of `G` never shows up in its scenes: then add it to `SMOOTH` (`src/render/smooth.js`), to
the scene, or to the exceptions at the top of `time.test.js`. `robust.test.js` holds `settings:*` (kept, damaged or blocked storage), `graphics:*` (the browser takes the
graphics away), `errors:*` (a mistake in the code must not freeze the picture without a message) and `pause:*` (the page is
hidden or loses the focus). `rule:*` are decisions about the rules.

## Layers over the 3D picture (`layers:*`)

The 2D layer, the minimap and the HUD only change when they have to. The tests count how often that is, and look for anything old
that stays on the screen because of it. Something new on the 2D layer sets `fxUsed` (`src/render/scene.js`) and gets a line in
`layers:effects-leave-nothing-behind`; a new text of the HUD goes through `setHud()` (`src/ui/hud.js`).

## Recorder (`recorder:*`)

Plays pictures with known times and costs and looks for them in the report, also with a made-up timer for the graphics card,
which the simulated one lacks. `recorder:on-a-phone` goes the way of a player, from the pause screen to the copied text.

## Loading and content (`load:*`, `content:*`)

`load:*` breaks copies of the game (missing file, syntax error, forgotten comma in the manifest...) and checks what the page
says. `load:version` fails when `css/` or `src/` changed but the version in `index.html` did not; `node tests/version.js` updates
it. `content:*` checks the messages about wrong definitions, that a foe with an error leaves the run intact, and that a hero, a
foe and a map (`lib/test-content.js`) need one new file and one line in the manifest.

## Renderer (`render:*`)

These compare pictures inside the page: without instancing and without the height texture (what rare devices lack), with and
without leaving out what is not in sight, before and after the graphics were lost, after a change of the graphics setting.
`render:marks-lie-on-the-ground` asks the shader for its heights and compares them with the ground that is drawn.
`render:warnings-can-be-seen` measures the contrast of every danger mark on each kind of ground, in every light and setting;
`SHOW=1 node tests/run.js render:warnings` prints the numbers. Look at them before you make a map with a red or orange ground.
`render:zones-are-where-they-work` walks to the edge of each ring and looks whether the rules draw the line there, too.
`render:wind-up-for-every-eye` looks at foes that are about to charge as somebody would who cannot tell red from green, and
makes sure that nothing flashes more than three times per second. `render:states-can-be-seen` has a line for everything that
tells the player something: add yours when you add a new state.

- `env.open({ smooth: true })` switches smooth edges on. All other tests run without, because the simulated graphics card
  takes four times as long with them.
- The browser may throw a drawn picture away as soon as a script ends. Read pixels in the same task as `renderScene()`.

## Sandbox (`sandbox:*`)

Checks that players never load it, that it opens from a file and from the web, that every scene, effect and model draws in
every graphics setting, the options in the address, the controls, the panel on a phone, and the benchmark: also when it is
disturbed, and with damaged or older results. `compare:*` checks the maths of the comparison with made-up measurements: the same
game must not be marked, a slowdown must be found.

## Pictures

`shots.js` stages seeded scenes with the clock stopped, so the same game gives byte-identical files:

```
node tests/shots.js before/ --game ../good
node tests/shots.js after/
diff -rq before after
```

`--quality low` takes them in another graphics setting; a filter after the folder limits the scenes. The scenes are those of the
sandbox (`src/sandbox/scenes.js`); one with `noPicture` is left out here.

## Benchmark

```
node tests/bench.js --compare ../good          this copy of the game against another one, about 2.5 minutes
node tests/bench.js --out before.json          keep a result, about a minute
node tests/bench.js --compare before.json      against a kept result
node tests/bench.js --budget --short           fail if a picture takes more than planned
```

This is the benchmark of the sandbox (`src/sandbox/benchmark.js`) without a window. `--quality`, `--scenes` and `--pages` limit
or repeat it. `--budget` looks at draw calls, triangles and uploads.

- **Counts** (draw calls, all WebGL calls, triangles, bytes) are exact: the same game always gives the same numbers.
- **Processor times** depend on the moment, too: the same game measured twice differs by 5 to 10%, sometimes by 20%. Nothing else
  may run on the computer. Compared with a folder, both copies are measured in turns, which leaves about 4%, at most 11%. A
  difference is marked from 8% (folder) or 18% (kept result) on, later if the two results are noisy; `~` means no clear
  difference. The last line has the middle change over all scenes, which shows a general slowdown best.
- An older result may lack a scene or a number. The rest is compared, and the table says what is missing.
- **Frame times** are not shown, because the graphics card is simulated by software. For those, run the benchmark in the
  sandbox on a real device, copy the JSON and compare it there.

## Files

`run.js` runner, `traces.test.js` comparison, `smoke.test.js`, `content.test.js`, `render.test.js`, `layers.test.js`, `sandbox.test.js`,
`compare.test.js`, `time.test.js`, `recorder.test.js`, `robust.test.js`, `bugs.test.js`, `shots.js`, `bench.js`, `version.js`. In the page: `lib/freeze.js`
(randomness and clock, before the game loads), `lib/harness.js` (driving and recording), `lib/scenarios.js` (the recorded runs),
`lib/scenes.js` (the pictures, from `src/sandbox/scenes.js`). Shared Node code: `lib/game.js`, `lib/copy.js` (copies of the
game that a test may break), `lib/results.js` (the maths of the benchmark).
