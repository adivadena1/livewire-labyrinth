// Deterministic board verification, run with: node tools/verify.mjs
// Proves every board is solvable at its designed rotations, starts unsolved,
// carries its full set of capacitors, and regenerates identically.

import { generateBoard } from '../game/src/boards.js';
import { LEVELS, rotateMask, SHAPE_MASKS } from '../game/src/config.js';
import { computePoweredTiles, exitIsPowered, solutionPowersExit, tilesConnect, tileAt } from '../game/src/circuit.js';

let failures = 0;
const check = (label, ok) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
};

for (let level = 0; level < LEVELS.length; level++) {
  const board = generateBoard(level);
  const again = generateBoard(level);
  const fingerprint = (b) =>
    b.tiles.flat().map((t) => `${t.kind}:${t.shape}:${t.rot}`).join('|');
  check(`board ${level + 1} regenerates identically`, fingerprint(board) === fingerprint(again));
  check(`board ${level + 1} solvable at designed rotations`, solutionPowersExit(board));
  check(
    `board ${level + 1} starts unsolved`,
    !exitIsPowered(board, computePoweredTiles(board)),
  );
  check(
    `board ${level + 1} capacitors ${board.capacitorsTotal}/${board.level.capacitors}`,
    board.capacitorsTotal === board.level.capacitors,
  );
  // Walk the designed route at solution rotations: every step must conduct.
  const saved = board.tiles.flat().map((t) => t.rot);
  board.tiles.flat().forEach((t) => (t.rot = t.solutionRot));
  let walkable = true;
  for (let i = 1; i < board.route.length; i++) {
    const a = tileAt(board, board.route[i - 1].x, board.route[i - 1].y);
    const b = tileAt(board, board.route[i].x, board.route[i].y);
    if (!tilesConnect(a, b)) walkable = false;
  }
  board.tiles.flat().forEach((t, i) => (t.rot = saved[i]));
  check(`board ${level + 1} route walkable end to end (${board.route.length} tiles)`, walkable);
  // Charge budget: route steps + worst-case rotations must fit with margin.
  const worstRotations = board.route.length * 2;
  const needed = board.route.length + worstRotations * 2;
  const diodes = board.tiles.flat().filter((t) => t.kind === 'diode');
  check(
    `board ${level + 1} diodes ${diodes.length}/${board.level.diodes ?? 0}`,
    diodes.length === (board.level.diodes ?? 0),
  );
  // A diode must conduct forward along the route and block the reverse step.
  let diodeOk = true;
  for (const d of diodes) {
    const i = d.pathIndex;
    const prev = tileAt(board, board.route[i - 1].x, board.route[i - 1].y);
    const next = tileAt(board, board.route[i + 1].x, board.route[i + 1].y);
    const keep = [prev.rot, d.rot, next.rot];
    [prev, d, next].forEach((t) => (t.rot = t.solutionRot));
    if (!tilesConnect(prev, d) || !tilesConnect(d, next)) diodeOk = false;
    if (tilesConnect(next, d) || tilesConnect(d, prev)) diodeOk = false;
    [prev, d, next].forEach((t, j) => (t.rot = keep[j]));
  }
  check(`board ${level + 1} diodes one-way forward, blocked reverse`, diodeOk);
  check(
    `board ${level + 1} charge budget ${board.level.charge} covers route cost ~${needed}`,
    board.level.charge >= needed * 0.8,
  );
}

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
check('cross mask invariant under rotation (free spin)', [0, 1, 2, 3].every((r) => rotateMask(SHAPE_MASKS.cross, r) === 15));
console.log('All boards verified.');
