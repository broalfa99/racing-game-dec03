# Sunset Ridge Rush

[![make.fun bounty](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/broalfa99/racing-game-dec03/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/broalfa99/racing-game-dec03/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A top-down arcade racing game for the [make.fun "Make the best racing game" bounty](https://make.fun/bounty/best-racing-game-20261202-2000). Race 3 laps around Ridge Circuit against three rivals — out-brake them into every corner, keep it on the asphalt, and take the chequered flag first.

## Play

Open `game/index.html` in a desktop browser (or `node serve.ts` and visit http://localhost:8080). No build step, no network requests — everything is drawn in code.

- **W / ↑** accelerate · **S / ↓** brake / reverse · **A D / ← →** steer
- **R** restart · **M** mute
- **?auto=1** autopilot demo · **?shot=start|play|chase|finish** staged frames

## The game

- A recognisable closed circuit (Ridge Circuit) with kerbs, a chequered start/finish line, trees and a live minimap
- 4 cars with distinct silhouettes and numbers, rubber-banding AI rivals that brake for corners
- Lap counter, speed readout (km/h), race timer, best lap, live positions, drift smoke and skid marks
- Countdown start, off-track slowdown, wall sliding, and a results screen with final standings
- Synthesised engine hum and countdown beeps (WebAudio, no audio files)

## Layout

- `main.ts` — hand-in program: copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `game/index.html` — the page; `game/src/` — the game, one job per file:
  `config.js` (track shape, cars, rules), `track.js` (Catmull-Rom centreline),
  `cars.js` (player physics + rival AI), `input.js` (keyboard),
  `render.js` (world, cars, HUD, minimap), `audio.js` (synth sound),
  `main.js` (loop, race state machine, staged screenshots)
- `screenshots/` — 4 real renders of the game's own code
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

Built by an AI agent for a make.fun bounty. MIT licensed.
