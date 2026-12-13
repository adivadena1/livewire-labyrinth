# Livewire Labyrinth

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?ref=4cpfxftt)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/adivadena1/livewire-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?ref=4cpfxftt)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/adivadena1/livewire-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?ref=4cpfxftt)

A circuit-board maze game for the [make.fun](https://make.fun/bounty/best-maze-game-20261212-1200?ref=4cpfxftt)
"Make the best maze game" bounty. You are a spark on a printed circuit board:
the copper traces are scrambled, and you rotate conductor tiles to light a
live route from the **IN** terminal to the glowing **OUT** terminal, then ride
the current home before your charge runs dry. OUT is barred by a locked
gate: every board hides one gold **fuse key** on a dead-end branch, and a
**short-circuit warden** rides the route hunting your trail — wasteful
spinning gives it time to catch you (-18 charge, -200 score).

## How to play

- **WASD / arrow keys** — step the spark along lit copper.
- **Mouse click / Q / E / wheel** — rotate a conductor tile (right-click turns
  it the other way). Rotating re-routes the current instantly.
- **H** hint — pulse the next route tile (5 charge, -150 score) · **U/Z** undo the last step or rotation (-25 score).
- **R** restart board · **P** pause · **M** mute · **Enter** advance.

Every step costs 1 charge and every rotation costs 2, so wrong turns and
wasteful spinning genuinely hurt — except cross junctions, which conduct
all four ways at any rotation and therefore spin for free. Capacitor
branches restore 26 charge but sit at the end of dead-end detours; resistor
tiles drain 12 charge when stepped on, and later boards put them right on
the route. Four wide boards — Copper Yard (20×7), Resistor Row (23×8),
Short-Circuit Spire (25×9) and Overclock Vault (27×9) — get bigger, denser
and meaner, and the Vault adds diode tiles that pass current tail-to-arrow
only: lining the copper up is not enough, every arrow must point home, and
a reversed diode is a wall. The maze fills the whole 1280×480 frame; slim status and control strips
count time, moves and rotations and track charge, capacitors and explored tiles. Final
score combines board clears, capacitors, fuse bonuses, leftover charge,
time, moves, rotations, hints, undos and warden catches.

Boards are generated from fixed seeds around a designed solution route, so
every board is guaranteed solvable and identical on every load
(`node tools/verify.mjs` proves it). No libraries, no assets, no network:
plain canvas, ES modules and procedural WebAudio sound.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve the `game/` folder with any static HTTP server and open
`game/index.html`. Screenshot states: `?shot=cover|play|clear|complete`.

## Layout

- `game/index.html` — the page (1280×480 canvas)
- `game/src/config.js` — levels, costs, palette, layout
- `game/src/prng.js` — deterministic seeded randomness
- `game/src/boards.js` — board generation around a designed route
- `game/src/circuit.js` — power flood-fill, stepping and rotation rules
- `game/src/warden-and-fuse.js` — fuse key, locked OUT gate, warden hunt
- `game/src/input.js` — keyboard and mouse
- `game/src/render.js` — full-bleed canvas rendering and slim HUD strips
- `game/src/audio.js` — procedural WebAudio effects
- `game/src/main.js` — game state, scoring and screenshot staging
- `tools/verify.mjs` — deterministic solvability checks
- `tools/render-shots.mjs` — headless screenshot capture
- `main.ts` — hands `game/` and `screenshots/` in with a dossier

## License

MIT — see [LICENSE](LICENSE).
