// Circuit logic: which tiles are powered, where the spark may step, and what
// rotating a tile does. Pure functions over a board object — no DOM, no
// canvas — so the Node verifier exercises exactly the code the game runs.

import { DIRS, tileMask } from './config.js';

export function tileAt(board, x, y) {
  if (x < 0 || y < 0 || x >= board.cols || y >= board.rows) return null;
  return board.tiles[y][x];
}

export function diodeArrow(tile) {
  // Direction index the diode currently points: its designed forward
  // direction, carried around by however far the tile has been rotated
  // away from its solution rotation.
  return (((tile.diodeDir + tile.rot - tile.solutionRot) % 4) + 4) % 4;
}

export function tilesConnect(a, b) {
  // Two neighbouring tiles conduct only when both grow a port toward each
  // other; a one-sided port is a dead stub against insulation. Diodes add
  // direction: current may enter a diode only at its tail and leave only
  // at its arrow head, so a reversed diode is a wall.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dir = DIRS.find((d) => d.dx === dx && d.dy === dy);
  if (!dir) return false;
  if ((tileMask(a) & dir.bit) === 0 || (tileMask(b) & dir.opposite) === 0) return false;
  const dirIndex = DIRS.indexOf(dir);
  if (a.kind === 'diode' && diodeArrow(a) !== dirIndex) return false;
  if (b.kind === 'diode' && diodeArrow(b) !== dirIndex) return false;
  return true;
}

// Breadth-first flood of power from the IN terminal. Returns a Map keyed by
// "x,y" with the distance (in tiles) from the source, which the renderer
// uses to animate pulses travelling along lit copper.
export function computePoweredTiles(board) {
  const powered = new Map();
  const start = tileAt(board, board.start.x, board.start.y);
  const queue = [start];
  powered.set(`${start.x},${start.y}`, 0);
  while (queue.length > 0) {
    const tile = queue.shift();
    const dist = powered.get(`${tile.x},${tile.y}`);
    for (const dir of DIRS) {
      const next = tileAt(board, tile.x + dir.dx, tile.y + dir.dy);
      if (!next || powered.has(`${next.x},${next.y}`)) continue;
      if (!tilesConnect(tile, next)) continue;
      powered.set(`${next.x},${next.y}`, dist + 1);
      queue.push(next);
    }
  }
  return powered;
}

export function isPowered(powered, tile) {
  return powered.has(`${tile.x},${tile.y}`);
}

export function exitIsPowered(board, powered) {
  return powered.has(`${board.exit.x},${board.exit.y}`);
}

// The spark rides lit copper only: the destination must connect back to the
// tile it stands on (which is powered, so the destination lights too).
export function canStep(board, from, dirIndex) {
  const dir = DIRS[dirIndex];
  const target = tileAt(board, from.x + dir.dx, from.y + dir.dy);
  if (!target || target.kind === 'blocker') return null;
  return tilesConnect(from, target) ? target : null;
}

export function isRotatable(tile, spark) {
  if (!tile) return false;
  if (tile.kind === 'blocker' || tile.kind === 'start' || tile.kind === 'exit') return false;
  if (spark && tile.x === spark.x && tile.y === spark.y) return false;
  return true;
}

export function rotateTile(tile, steps) {
  tile.animFrom = tile.rot;
  tile.animT = 0;
  tile.rot = (((tile.rot + steps) % 4) + 4) % 4;
}

// Would the board be solvable with every tile at its designed rotation?
// Used by the verifier; also the guarantee behind each generated board.
export function solutionPowersExit(board) {
  const saved = [];
  for (const row of board.tiles) {
    for (const tile of row) {
      saved.push(tile.rot);
      tile.rot = tile.solutionRot;
    }
  }
  const powered = computePoweredTiles(board);
  const ok = exitIsPowered(board, powered);
  let i = 0;
  for (const row of board.tiles) {
    for (const tile of row) tile.rot = saved[i++];
  }
  return ok;
}
