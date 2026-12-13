# Emberfall Labyrinth

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![make.fun rank](https://make.fun/badge/best-maze-game-20261212-1200/srakart28/emberfall-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![make.fun reward](https://make.fun/badge/best-maze-game-20261212-1200/srakart28/emberfall-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

Entry for the make.fun bounty **"Make the best maze game"**:
https://make.fun/bounty/best-maze-game-20261212-1200

A lantern-keeper descends a flooded crystal labyrinth. Three seeded depths
(21×15, 27×19, 33×23), fog of war lit only by your lantern, and a side map
that fills in cell by cell as you explore. Each depth hides **3 sun shards**
in far dead ends; collect them to unseal the **gold EXIT gate**, then reach
it before the rising water eats your score. Every run is timed and counted —
clock, steps, shards, score, and a final grade with your route traced on the
map.

## How to play

Open `game/index.html` in a desktop browser (offline, no build step), or run
`node serve.ts` and visit the printed address.

- **WASD / arrow keys** — move (instant, held-key steering)
- **Click explored floor** — walk there by the shortest open route
- **SPACE / click a cracked wall** — spend an ember charge to blow open a
  shortcut through orange-cracked stone
- **C / click your own cell / right-click floor** — chalk marks, shown on the map
- **F** — light a flare: brief, wide lantern light
- **ENTER** — start / descend · **R** — new run with a fresh seed

Wrong turns cost: the water clock runs against par and drains score in
overtime, violet wisps patrol the corridors (a touch steals 10 seconds,
knocks you back and dims your lantern), and dead ends are only sometimes
worth it — some hide ember charges and flares. The gate is marked on your
map once seen, with a compass bearing in the ledger panel.

## Layout

- `game/index.html` + `game/src/*.js` — the game, one job per file:
  `config` (layout/depths/palette), `random` (seeded RNG), `maze`
  (generation + pathfinding), `world` (run state and rules), `input`,
  `audio` (synthesised cues, no files), `render` (field, fog, map panel),
  `shots` (deterministic screenshot scenes), `main` (boot and loop).
- `main.ts` — hands the entry in: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
- `serve.ts` — tiny local static server for development.
- `screenshots/` — four real renders (`?shot=start|play|tools|finish&seed=1`).

MIT licensed; see `LICENSE`.
