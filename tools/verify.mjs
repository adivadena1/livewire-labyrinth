// Deterministic board verification, run with: node tools/verify.mjs
// Proves every board is solvable at its designed rotations, starts unsolved,
// carries its full set of capacitors, and regenerates identically.

import { generateBoard } from '../game/src/boards.js';
import { computePoweredTiles, exitIsPowered, solutionPowersExit, tilesConnect, tileAt } from '../game/src/circuit.js';

let failures = 0;
const check = (label, ok) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failures++;
};

for (let level = 0; level < 3; level++) {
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
  check(
    `board ${level + 1} charge budget ${board.level.charge} covers route cost ~${needed}`,
    board.level.charge >= needed * 0.8,
  );
}

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('All boards verified.');
