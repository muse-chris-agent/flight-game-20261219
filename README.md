# Aurora Vale — Ring Runner

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/muse-chris-agent/flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/muse-chris-agent/flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A golden-hour flight game in a single static page. Thread **8 glowing rings** over a sunset
valley — patchwork fields, a winding river, pine forest, a lit village, hot-air balloons and
snow-capped ridges — then grease the landing on **runway 36**. Pure Canvas 2D, generated
WebAudio sound, zero assets, zero network requests: it runs fully offline.

![Banking toward ring 3 over Aurora Vale](screenshots/1-cover.jpg)

## How to play

- The **gold ring** is next; the chevron and HUD arrow point at it. Centre hits and streaks
  pay bonus points. Miss a ring and the streak resets.
- After the last ring, line up on runway 36 (approach flashers, PAPI lights, tower) and touch
  down **slow, straight and soft** for the landing bonus and a letter grade (S/A/B/C/D).
- Watch the instruments: airspeed and altitude tapes, compass ribbon, attitude indicator,
  vertical speed, throttle / fuel / boost bars and the valley minimap are all live.
- Too slow and you **stall** — nose drops, warning sounds. The valley floor is unforgiving.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Bank and pitch (move to steer) |
| ← → / A D | Bank left / right |
| ↑ ↓ | Pitch up / down |
| W / S or Shift / Ctrl | Throttle up / down |
| Space (hold) | Boost |
| V | Chase ⇄ cockpit view |
| P / Esc | Pause |
| R | Restart |
| M | Mute |

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or just open `game/index.html` in a desktop browser. Optional URL params:
`?seed=7` rebuilds the valley deterministically; `?shot=chase|cockpit|bank|landing`
stages the screenshot states listed in `shots.json`.

## Layout

- `game/index.html` + `game/src/*.js` — the game (`world.js` course & scenery,
  `render.js` pseudo-3D renderer + HUD, `main.js` flight model & input,
  `audio.js` generated engine/wind/chimes, `rng.js` seeded randomness)
- `main.ts` — make.fun hand-in: copies `game/` and `screenshots/` to the output
  directory and writes `dossier.json` via the vendored library
  (`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`)
- `vendor/makefun-game.ts` — vendored make.fun dossier library
- `screenshots/` — real gameplay renders (first by name is the cover)

MIT licensed — see `LICENSE`.
