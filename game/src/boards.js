// Board generation. Each board is built around a designed solution route
// from the IN terminal to the OUT terminal: conductor tiles along the route
// get shapes that join their neighbours, capacitor and resistor branches
// hang off it, insulated blockers and decoy conductors fill the rest, and
// then most route tiles are scrambled so the player must rotate the copper
// back into a live circuit. Fixed seeds make every board reproducible.

import { DIRS, LEVELS, SHAPE_MASKS, rotateMask } from './config.js';
import { createPrng, pickRandom, randomInt, shuffleInPlace } from './prng.js';
import { computePoweredTiles, exitIsPowered } from './circuit.js';

function key(x, y) {
  return `${x},${y}`;
}

function directionBetween(from, to) {
  return DIRS.find((d) => from.x + d.dx === to.x && from.y + d.dy === to.y);
}

// Find the rotation that turns a shape's base mask into the desired mask.
function rotationForMask(shape, desiredMask) {
  for (let rot = 0; rot < 4; rot++) {
    if (rotateMask(SHAPE_MASKS[shape], rot) === desiredMask) return rot;
  }
  return 0;
}

function shapeForMask(mask) {
  const ports = [1, 2, 4, 8].filter((bit) => (mask & bit) !== 0).length;
  if (ports >= 4) return 'cross';
  if (ports === 3) return 'tee';
  if (ports === 1) return 'end';
  return mask === 5 || mask === 10 ? 'straight' : 'elbow';
}

// A route that only ever moves east or sideways, so it can never revisit a
// cell or trap itself, but still snakes enough to feel like a maze.
function designSolutionRoute(rng, cols, rows) {
  const start = { x: 0, y: Math.floor(rows / 2) };
  const route = [start];
  const visited = new Set([key(start.x, start.y)]);
  let { x, y } = start;
  let sidewaysRun = 0;
  const step = (nx, ny) => {
    x = nx;
    y = ny;
    visited.add(key(x, y));
    route.push({ x, y });
  };
  step(1, y); // first step is always east, off the IN terminal
  while (x < cols - 1) {
    const sideways = [];
    for (const dy of [-1, 1]) {
      const ny = y + dy;
      if (ny < 0 || ny >= rows || visited.has(key(x, ny))) continue;
      // Bias back toward the middle row so the route uses the whole board.
      const towardMiddle = Math.abs(ny - rows / 2) < Math.abs(y - rows / 2);
      sideways.push({ ny, weight: towardMiddle ? 3 : 1 });
    }
    const wantSideways = sideways.length > 0 && sidewaysRun < 3 && rng() < 0.46;
    if (wantSideways) {
      const total = sideways.reduce((sum, s) => sum + s.weight, 0);
      let roll = rng() * total;
      let chosen = sideways[0];
      for (const option of sideways) {
        roll -= option.weight;
        if (roll <= 0) {
          chosen = option;
          break;
        }
      }
      step(x, chosen.ny);
      sidewaysRun++;
    } else {
      step(x + 1, y);
      sidewaysRun = 0;
    }
  }
  return route;
}

function makeTile(x, y) {
  return {
    x,
    y,
    shape: 'elbow',
    rot: 0,
    solutionRot: 0,
    kind: 'wire',
    onPath: false,
    pathIndex: -1,
    collected: false,
    diodeDir: -1,
    animFrom: 0,
    animT: 1,
  };
}

// Hang capacitor / resistor / decoy branches off the solution route. Each
// branch claims one off-route cell and adds a port to its route tile, so
// reaching it is always possible once that tile is rotated home — at the
// price of the detour.
function placeBranches(rng, board, route, level) {
  const claimed = new Set(route.map((c) => key(c.x, c.y)));
  const branchKinds = [
    'fuse', // one gold fuse key per board: OUT stays locked without it
    ...Array(level.capacitors).fill('capacitor'),
    ...Array(level.resistors).fill('resistor'),
    'wire',
    'wire',
    'wire',
  ];
  shuffleInPlace(rng, branchKinds);
  const anchors = shuffleInPlace(
    rng,
    route.slice(2, -2).map((cell, i) => ({ cell, index: i + 2 })),
  );
  let placedCapacitors = 0;
  for (const kind of branchKinds) {
    let done = false;
    for (const { cell, index } of anchors) {
      if (done) break;
      const dirs = shuffleInPlace(rng, [...DIRS]);
      for (const dir of dirs) {
        const bx = cell.x + dir.dx;
        const by = cell.y + dir.dy;
        if (bx <= 0 || by < 0 || bx >= board.cols - 1 || by >= board.rows) continue;
        if (claimed.has(key(bx, by))) continue;
        claimed.add(key(bx, by));
        const branch = board.tiles[by][bx];
        branch.kind = kind;
        const backBit = dir.opposite;
        if (kind === 'capacitor' || kind === 'fuse') {
          branch.shape = 'end';
          branch.solutionRot = rotationForMask('end', backBit);
          if (kind === 'capacitor') placedCapacitors++;
          else board.fuse = { x: bx, y: by, anchorIndex: index };
        } else {
          // Resistor and decoy branches bend onward, tempting a shortcut.
          const onward = pickRandom(rng, DIRS.filter((d) => d.bit !== backBit));
          branch.shape = 'elbow';
          branch.solutionRot = rotationForMask('elbow', backBit | onward.bit);
        }
        branch.rot = branch.solutionRot;
        board.branchPorts.set(index, (board.branchPorts.get(index) ?? 0) | dir.bit);
        done = true;
        break;
      }
    }
  }
  board.capacitorsTotal = placedCapacitors;
  return claimed;
}

function shapeSolutionRoute(board, route) {
  route.forEach((cell, i) => {
    const tile = board.tiles[cell.y][cell.x];
    tile.onPath = true;
    tile.pathIndex = i;
    let mask = board.branchPorts.get(i) ?? 0;
    if (i > 0) mask |= directionBetween(cell, route[i - 1]).bit;
    if (i < route.length - 1) mask |= directionBetween(cell, route[i + 1]).bit;
    if (i === 0) {
      tile.kind = 'start';
      tile.shape = 'tee';
      mask = 1 | 2 | 4; // N + E + S: the IN terminal feeds three ways
    } else if (i === route.length - 1) {
      tile.kind = 'exit';
      tile.shape = 'end';
    } else {
      tile.shape = shapeForMask(mask);
    }
    tile.solutionRot = rotationForMask(tile.shape, mask);
    tile.rot = tile.solutionRot;
  });
}

function fillDecoysAndBlockers(rng, board, claimed, level) {
  const free = [];
  for (let y = 0; y < board.rows; y++) {
    for (let x = 0; x < board.cols; x++) {
      if (!claimed.has(key(x, y))) free.push(board.tiles[y][x]);
    }
  }
  shuffleInPlace(rng, free);
  free.forEach((tile, i) => {
    if (i < level.blockers) {
      tile.kind = 'blocker';
      tile.shape = 'blocker';
      tile.rot = 0;
      tile.solutionRot = 0;
      return;
    }
    const roll = rng();
    tile.shape =
      roll < 0.32 ? 'straight' : roll < 0.68 ? 'elbow' : roll < 0.88 ? 'tee' : roll < 0.94 ? 'cross' : 'end';
    tile.solutionRot = randomInt(rng, 4);
    tile.rot = randomInt(rng, 4);
  });
}

function markPathResistors(rng, board, route, level) {
  if (level.pathResistors <= 0) return;
  const middle = shuffleInPlace(rng, route.slice(4, -4));
  for (const cell of middle.slice(0, level.pathResistors)) {
    const tile = board.tiles[cell.y][cell.x];
    if (tile.kind === 'wire') tile.kind = 'resistor';
  }
}

// Diodes sit on straight route tiles with no branch ports: the copper is a
// plain straight, but current passes only tail-to-arrow, so the player must
// point each arrow along the route instead of merely lining the trace up.
function markDiodes(rng, board, route, level) {
  const wanted = level.diodes ?? 0;
  board.diodesTotal = 0;
  if (wanted <= 0) return;
  const candidates = [];
  route.forEach((cell, i) => {
    if (i < 3 || i > route.length - 4) return;
    const tile = board.tiles[cell.y][cell.x];
    if (tile.kind !== 'wire' || tile.shape !== 'straight') return;
    if ((board.branchPorts.get(i) ?? 0) !== 0) return;
    candidates.push({ tile, index: i });
  });
  shuffleInPlace(rng, candidates);
  const chosen = [];
  for (const cand of candidates) {
    if (chosen.length >= wanted) break;
    if (chosen.some((c) => Math.abs(c.index - cand.index) < 3)) continue;
    chosen.push(cand);
  }
  for (const { tile, index } of chosen) {
    tile.kind = 'diode';
    const forward = directionBetween(route[index], route[index + 1]);
    tile.diodeDir = DIRS.indexOf(forward);
    board.diodesTotal++;
  }
}

// Scramble route and branch tiles so the circuit starts broken, but never
// so broken that nothing lights, and never accidentally already solved.
function scrambleBoard(rng, board) {
  const scrambles = [];
  for (const row of board.tiles) {
    for (const tile of row) {
      const isBranch = tile.kind === 'capacitor' || tile.kind === 'resistor' || tile.kind === 'fuse';
      if ((tile.onPath && tile.kind !== 'start' && tile.kind !== 'exit') || isBranch) {
        scrambles.push(tile);
      }
    }
  }
  for (let attempt = 0; attempt < 80; attempt++) {
    let misrotated = 0;
    for (const tile of scrambles) {
      if (rng() < 0.74) {
        tile.rot = (tile.solutionRot + 1 + randomInt(rng, 3)) % 4;
        if (tile.onPath) misrotated++;
      } else {
        tile.rot = tile.solutionRot;
      }
      tile.animFrom = tile.rot;
      tile.animT = 1;
    }
    const powered = computePoweredTiles(board);
    if (misrotated >= 5 && !exitIsPowered(board, powered)) return;
  }
}

export function generateBoard(levelIndex) {
  const level = LEVELS[levelIndex];
  const rng = createPrng(level.seed);
  const board = {
    levelIndex,
    level,
    cols: level.cols,
    rows: level.rows,
    tiles: [],
    branchPorts: new Map(),
    capacitorsTotal: 0,
    fuse: null,
    wardenSpawnIndex: 0,
  };
  for (let y = 0; y < board.rows; y++) {
    const row = [];
    for (let x = 0; x < board.cols; x++) row.push(makeTile(x, y));
    board.tiles.push(row);
  }
  const route = designSolutionRoute(rng, board.cols, board.rows);
  board.route = route;
  board.start = route[0];
  board.exit = route[route.length - 1];
  const claimed = placeBranches(rng, board, route, level);
  shapeSolutionRoute(board, route);
  fillDecoysAndBlockers(rng, board, claimed, level);
  markDiodes(rng, board, route, level);
  markPathResistors(rng, board, route, level);
  // The short-circuit warden spawns down-route and hunts back along it.
  board.wardenSpawnIndex = Math.min(route.length - 3, Math.floor(route.length * 0.72));
  scrambleBoard(rng, board);
  delete board.branchPorts;
  return board;
}
