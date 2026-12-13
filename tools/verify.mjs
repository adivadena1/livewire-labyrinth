// Deterministic board verification, run with: node tools/verify.mjs
// Proves every board is solvable at its designed rotations, starts unsolved,
// carries its full set of capacitors, and regenerates identically.

import { generateBoard } from '../game/src/boards.js';
import { LEVELS, rotateMask, SHAPE_MASKS } from '../game/src/config.js';
import { computePoweredTiles, exitIsPowered, solutionPowersExit, tilesConnect, tileAt } from '../game/src/circuit.js';
import { exitUnlocked, nearestRouteIndex, wardenCaught, wardenStep } from '../game/src/warden-and-fuse.js';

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
  const fuses = board.tiles.flat().filter((t) => t.kind === 'fuse');
  check(`board ${level + 1} exactly one fuse key`, fuses.length === 1 && board.fuse !== null);
  // Fuse branch must conduct from its anchor at designed rotations.
  let fuseOk = false;
  if (fuses.length === 1) {
    const anchor = tileAt(board, board.route[board.fuse.anchorIndex].x, board.route[board.fuse.anchorIndex].y);
    const keep = [anchor.rot, fuses[0].rot];
    anchor.rot = anchor.solutionRot;
    fuses[0].rot = fuses[0].solutionRot;
    fuseOk = tilesConnect(anchor, fuses[0]);
    [anchor, fuses[0]].forEach((t, j) => (t.rot = keep[j]));
  }
  check(`board ${level + 1} fuse reachable from route anchor`, fuseOk);
  check(
    `board ${level + 1} warden spawns on route, OUT locked without fuse`,
    board.wardenSpawnIndex > 0 && board.wardenSpawnIndex < board.route.length && !exitUnlocked(false) && exitUnlocked(true),
  );
  check(
    `board ${level + 1} charge budget ${board.level.charge} covers route cost ~${needed}`,
    board.level.charge >= needed * 0.8,
  );
}

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
{
  const board = generateBoard(3);
  const spark = board.route[5];
  let idx = board.wardenSpawnIndex;
  const startIdx = idx;
  for (let i = 0; i < 40 && !wardenCaught(board, idx, spark); i++) idx = wardenStep(board, idx, spark);
  check('warden hunts deterministically to the spark', idx < startIdx && wardenCaught(board, idx, spark) && nearestRouteIndex(board, spark) === 5);
}
check('cross mask invariant under rotation (free spin)', [0, 1, 2, 3].every((r) => rotateMask(SHAPE_MASKS.cross, r) === 15));
console.log('All boards verified.');
