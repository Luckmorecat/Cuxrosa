# Tests

Nothing here is loaded by the game. The tests need Node and Playwright with Chromium; the game needs neither.

```
node tests/run.js                     all tests, two to four minutes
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
| `*.fx.json` | which effects start, damage numbers, sounds, shake, foe size and mesh | effects, sounds or models change |
| `*.ui.json` | HUD texts, banners, upgrade cards, end summary | texts or balance change |

When a trace fails, find the exact tick and field by comparing with a good copy of the game:

```
git worktree add ../good HEAD
node tests/run.js trace:foes --ref ../good
```

If the change is intended, `node tests/run.js trace:foes --update` rewrites the files and prints the first difference of
each. `--kind fx` limits checking and updating to one kind, which leaves the other files as proof. A refactor updates nothing.

- The traces are played on Easy, whose numbers are those of the content files. Normal and Hard have tests of their own (`rule:*`), so
  another factor in `src/content/difficulties.js` changes no trace.
- Randomness that is only visual must not shift gameplay rolls: effects use `fxRandom()` instead of `Math.random()`.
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
the scene, or to the exceptions at the top of `time.test.js`. `robust.test.js` holds `settings:*` (kept, damaged or blocked
storage), `graphics:*` (the browser takes the graphics away), `errors:*` (a mistake in the code must not freeze the picture without a message) and `pause:*` (the page is
hidden or loses the focus). `rule:*` are decisions about the rules.

`rule:difficulty-*` work with the factors of `src/content/difficulties.js`, so other numbers there need no other test. They fail when a
factor counts twice or not at all, when an attack changes its way or its warning, when anybody but the main boss rests less than on Easy,
when Easy, Normal and Hard are no steps, when one blow on Normal or Hard could kill a hero with full health, or when
nothing can hurt him for a shorter time than on Easy: after a blow, when the king comes, and while he is stunned.
`SHOW=1 node tests/run.js rule:difficulty` prints what comes of the factors. `smoke:difficulty-*` looks whether the choice and the button that
starts a run fit on small and large screens together.

## Mouse (`mouse:*`)

The camera follows the mouse without a button, and the browser really holds the pointer meanwhile. `page.click()` moves the mouse only once,
which the game takes for a finger that the browser reports as a mouse, so all other tests keep a free pointer. Use `clickOn()` and `move()`
of `mouse.test.js` for a real mouse. The keys of Playwright do not reach the browser itself, so its Esc does not free the pointer; the tests do that
instead. A real one takes a browser with a window (Xvfb) and keys from the system (XTest).

## Layers over the 3D picture (`layers:*`)

The 2D layer, the minimap and the HUD only change when they have to. The tests count how often that is, and look for anything old
that stays on the screen because of it. Something new on the 2D layer sets `fxUsed` (`src/render/scene.js`) and gets a line in
`layers:effects-leave-nothing-behind`; a new text of the HUD goes through `setHud()` (`src/ui/hud.js`).
`layers:minimap-shows-what-is-around` puts everything that the minimap marks at every distance: what matters stays at the rim, smaller and
with a point outwards, and the rest is cut off. Several in the same direction must not hide each other, one stays calm when a boss comes to
the rim beside it (in a row of five it may still move by some pixels), and one can tell them apart without their colours. Something new to look for goes through `mark()` and gets a line there.

## Recorder (`recorder:*`)

Plays pictures with known times and costs and looks for them in the report, also with a made-up timer for the graphics card,
which the simulated one lacks. `recorder:graphics-settings` lets the automatic resolution change the size in between.
`recorder:on-a-phone` goes the way of a player, from the pause screen to the copied text.

## Loading and content (`load:*`, `content:*`)

`load:*` breaks copies of the game (missing file, syntax error, forgotten comma in the manifest...) and checks what the page
says. `load:version` fails when `css/` or `src/` changed but the version in `index.html` did not; `node tests/version.js` updates
it. `load:every-file-is-listed` finds files that nobody added to the manifest. `content:*` checks the messages about wrong
definitions, that a foe with an error leaves the run intact, that a red lane is as long as the way of the foe that charges along it,
and that a hero, foes, bosses and a map (`lib/test-content.js`) need one new file and one line in the manifest.

`guide:*` takes the examples out of `docs/adding-content.md`, puts them into a copy of the game and plays them: a run with that hero on
that map, up to the victory over that boss. They also have to pass the tests for models, for warnings on the ground and for
see-through layers, and every address of the sandbox in the guide has to open. So change the guide when one of these fails, and not
only the test.
`lib/test-content.js` has what the examples leave out.

A foe, prop, shot... that a test defines gets an id that begins with `test-`, so that it never meets one of the game. Only those that are
wrong on purpose are called after their mistake (`bad`, `no-end`).

## Renderer (`render:*`)

These compare pictures inside the page: without instancing and without the height texture (what rare devices lack), with and
without leaving out what is not in sight, before and after the graphics were lost, after a change of the graphics setting.
`render:ground-in-pieces` does so for the ground, on maps with a radius from 22 to 400 m: from the edge, over the ridge, from high, low and
the start screen. It also counts the calls, and looks for squares that are missing or stand out of the box of their piece.
`render:lost-in-the-fog` looks over the whole valley, from its rim and from behind the portal: with nearly 50 foes in front of the hero, the
lowest setting may draw 3% more triangles there than it does now, and in a forest full of marks the picture has to be the same when nothing
is left out. `render:ground-under-what-is-lost` checks the rule behind that by numbers, for thousands of places.
`render:marks-lie-on-the-ground` asks the shader for its heights and compares them with the ground that is drawn.
`render:warnings-can-be-seen` measures the contrast of every danger mark on each kind of ground of each map, in every light and setting;
`SHOW=1 node tests/run.js render:warnings` prints the numbers. Look at them before you make a map with a red or orange ground.
`render:warnings-for-every-eye` looks at them as somebody would who cannot tell red from green. In the king's light the filling has the
colour of the grass for some, so the edges, and the lines on what the clock of a circle has filled, must be there for all, and the lines only there.
The filling of lanes and shockwaves stays lost for them: lines on lanes add flashes.
`render:foes-at-the-camera` puts a golem on a danger lane right in front of the camera and measures how much of the lane, and of
arrows and embers behind him, one sees through him, and that his outline still says what he is about to do.
`render:glass-changes-nothing-elsewhere` looks at effects and shots in front of solid foes meanwhile.
`render:foes-become-glass-softly` lets every foe and boss become like glass step by step: no pixel may jump, and it must not take
more draw calls. What stands between the camera and the hero is like glass, too (`src/render/sight.js`):
`render:hero-behind-the-portal` holds W from the start, with both cameras and in three shapes of the screen, and
`render:hero-is-never-hidden` puts him behind everything that a map can have, props of a new map included, and behind the bosses.
More than half of his pixels must show; `SHOW=1` prints the numbers, and what they would be without glass.
`render:danger-behind-what-hides-the-hero` looks at warnings and shots behind it, or between two such things.
`render:only-what-hides-the-hero` makes sure that everything else stays solid, that nothing jumps or flickers when he runs along
behind a row of trees, and that what hops before him does not pulse.
`render:hits-on-glass-are-calm`: the outline of such a foe does not light up with every hit, that would flash too often.
`render:looks-change-no-rules` plays the same run with and without pictures, up to the end of the hero.
`render:zones-are-where-they-work` walks to the edge of each ring and looks whether the rules draw the line there, too.
`render:wind-up-for-every-eye` looks at foes that are about to charge as somebody would who cannot tell red from green, and
makes sure that no wind-up changes back to light more than twice per second. `render:states-can-be-seen` has a line for everything that
tells the player something: add yours when you add a new state.

- `env.open({ smooth: true })` switches smooth edges on. All other tests run without, because the simulated graphics card
  takes four times as long with them.
- The browser may throw a drawn picture away as soon as a script ends. Read pixels in the same task as `renderScene()`.

## Models (`models:*`)

Most of these measure every hero, foe and boss that is defined, so they need no new line for a new one. Not these: the poses before
an attack that is no charge are listed in `models:wind-ups`, `models:bosses-announce` only knows what the wave of the king and the
boar looks like, and `models:smooth-hero` and `models:hero-falls` play the first hero.

`models:limits` counts triangles and parts, and compares them with `MODEL_LIMITS` in `definitions.js`. `models:closed` draws each model from all sides in several poses and looks for the
back of a triangle, which would be a hole. `models:silhouettes` compares the black shapes at a height of 48 pixels.
`models:stand-out-from-the-ground` measures how much characters, pickups and shots differ from the ground of each map in the light of
day, final swarm and boss fight, with the foes of that map, as people see colours (CIE L\*a\*b\*, 1976): 25 is easy to see, the old goblin had 11 to 22.
`models:wind-ups` compares the shape before an attack with that of a walk. `models:bars-and-crowns` measures the real height,
`models:smooth-hero` how far each part of the hero moves between two pictures while he does everything that he can.
`models:come-and-go`, `models:bosses-rise` and `models:hero-falls` check that growing foes, opening chests, bosses out of the
ground and the fall at the end exist only in the picture. `models:poses-are-soft` compares the way from pose to pose with 20, 60
and 140 pictures per second, `models:in-sight` whether the ball that decides who is left out has room for every pose.
`models:bosses-announce` lets each boss touch the hero for 45 seconds: no blow may hide that an attack is coming, and what looks
like the start of a wave has to be one. `render:feet-on-the-ground` looks for parts that sink into it. `SHOW=1` prints the
numbers.

## Effects (`effects:*`)

Each effect has to be seen at every level. What hurts the hero has to look the same at all of them, with and without outlines, and
nothing of the hero may hide it: his effects are played on top of danger marks and shots, and their edges are measured; the
blade hides at most a quarter of a warning. Further: an effect is as large as it hits, a long fight with 110 foes makes nothing
anew, the rules do not notice the level, and the average pixel is not covered by more see-through layers than planned. The last one always
takes goblins, archers and golems, and then each other foe in the place of the golem: the result must not depend on how many kinds
there are. `SHOW=1` prints the numbers. The view "See-through layers" of the sandbox shows where they come from.

**Flashes.** More than three flashes in a second over a large part of the screen can harm people with epilepsy, and the strongest
heroes hit fifty times in a second. `lib/flashes.js` counts them close to the rule of WCAG 2.3.1, in fights with typical and with
the strongest builds, and with all upgrades in one weapon. `effects:calm*` are samples. After a change of anything large or bright,
or of a weapon, run all of it:

```
node tests/flashes.js                          every build, place, format and level, about 15 minutes
node tests/flashes.js strongest day portrait   only these
node tests/flashes.js "mostly hex"             a new weapon with this id, about a minute. effects:calm-one-weapon takes a sample
node tests/flashes.js --runs 3,5               whole runs that a bot plays. They find what nobody has thought of
node tests/flashes.js king --difficulty easy,normal,hard     any of them on other difficulties than Easy, --runs as well
```

A harder game must not flash more than Easy. Foes live longer there, so more of them charge at once, more are hit at once, and all their
marks lie over each other. That shows best at the end of a fight with the king and in whole runs: compare the difficulties there after a
change of foes, of their marks or of `src/content/difficulties.js`. `effects:calm-on-normal` and `effects:calm-on-hard` take a sample.
One window of 3 seconds says little, because foes and sparks do something else with each seed: use several (`--seed`), or whole runs.

Still open: strong heroes flash too often at the end of the king, and always did. So many of 16 windows (four seeds of 12 seconds, on
`desktop`) were above 3, and this was the worst one:

| | before there were difficulties | Easy | Normal | Hard |
|---|---|---|---|---|
| typical | 4, 4 | 0, 1.5 | 0, 3 | 0, 2 |
| strong | 4, 6 | 2, 4 | 0, 2.5 | 1, 4 |
| strongest | 5, 8.5 | 0, 2.5 | 2, 4 | 0, 3 |
| strongest with banana | 7, 10.5 | 3, 6 | 3, 6 | 3, 6 |
| mostly banana | 8, 8 | 6, 4 | 5, 5 | 5, 5.5 |

On `portrait` there are fewer such windows, but the worst ones are worse: with strongest and banana 9 on Normal and 10 on Hard, 12 before.

It is a sum of his marks and the hero's own light. That is why the hero makes room while many warnings are around him, see `noteCrowd()`
in `src/render/fx.js`. If a hero had no light at all there, 1 of 48 windows would be left on Hard for the builds strong and with bananas.

What helps: `flash` in `defineEffect()`, mid-tones in place of white, large areas that appear and go over several pictures, and for the
edge of a mark a thin bright line between two dark ones, which together are as light as the ground. It is
no certified test, and it leaves out the texts above the picture.

Only what is missing in the second picture is counted, see `added()`: put your own function there if you draw something new that is
large or moves fast. The solid shots of the hero were forgotten once, and thirty large bananas flashed 15 times in a second.

## Graphics settings (`options:*`)

- `options:same-rules-*` plays recorded runs in the other presets and with an option that changes every 3 seconds, with pictures
  in between. The `*.sim.json` files of the high preset have to come out.
- `options:each-changes-its-part` has a table: what the renderer is told about each option, and in which of three small scenes
  the picture changes. A new option or value needs a line there; the test says so.
- `options:danger-looks-the-same` compares how many pixels each danger mark and shot changes, in every combination of the
  options. `SHOW=1` prints the numbers of these tests.
- `options:first-launch` and `options:auto-devices` use made-up devices. Add yours when one chooses badly.

`env.open()` starts as somebody who has chosen High, because the simulated graphics card would get Low; `{ graphics: "medium" }`
or `{ graphics: null }` (the first launch) are other starts. Automatic resolution is off, `{ auto: true }` switches it on.
`chooseGraphics(page, "Outlines", "Off")` uses the menu like a player.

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

`--quality low` (or `medium`) takes them in another graphics preset; a filter after the folder limits the scenes. The scenes are those of the
sandbox (`src/sandbox/scenes.js`); one with `noPicture` is left out here.

## Benchmark

```
node tests/bench.js --compare ../good          this copy of the game against another one, about 4 minutes
node tests/bench.js --out before.json          keep a result, about 2 minutes
node tests/bench.js --compare before.json      against a kept result
node tests/bench.js --budget --short           fail if a picture takes more than planned
```

This is the benchmark of the sandbox (`src/sandbox/benchmark.js`) without a window. `--quality`, `--scenes` and `--pages` limit
or repeat it. `--budget` looks at draw calls, triangles and uploads, for each of the three presets.

- **Counts** (draw calls, all WebGL calls, triangles, bytes) are exact: the same game always gives the same numbers.
- **Processor times** depend on the moment, too: the same game measured twice differs by 5 to 10%, sometimes by 20%. Nothing else
  may run on the computer. Compared with a folder, both copies are measured in turns, which leaves about 4%, at most 11%. A
  difference is marked from 8% (folder) or 18% (kept result) on, later if the two results are noisy; `~` means no clear
  difference. The last line has the middle change over all scenes, which shows a general slowdown best.
- An older result may lack a scene, a number or a preset. The rest is compared, and the table says what is missing. If a preset has
  other options now, it is not compared; if only its canvas has another size, just the times are not.
- **Frame times** are not shown, because the graphics card is simulated by software. For those, run the benchmark in the
  sandbox on a real device, copy the JSON and compare it there.

## Files

`run.js` runner, `traces.test.js` comparison, `smoke.test.js`, `content.test.js`, `guide.test.js`, `render.test.js`, `layers.test.js`, `models.test.js`,
`effects.test.js`, `graphics.test.js`, `sandbox.test.js`, `compare.test.js`, `time.test.js`, `mouse.test.js`, `recorder.test.js`, `robust.test.js`, `bugs.test.js`,
`shots.js`, `bench.js`, `flashes.js`, `version.js`. In the page: `lib/freeze.js`
(randomness and clock, before the game loads), `lib/harness.js` (driving and recording), `lib/scenarios.js` (the recorded runs),
`lib/scenes.js` (the pictures, from `src/sandbox/scenes.js`), `lib/flashes.js` (counts flashes). Shared Node code: `lib/game.js`, `lib/copy.js` (copies of the
game that a test may break), `lib/test-content.js` (content that only tests load), `lib/results.js` (the maths of the benchmark).
