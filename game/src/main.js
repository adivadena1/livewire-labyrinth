// Livewire Labyrinth — game state and rules. A spark rides lit copper across
// four circuit-board mazes: rotate conductor tiles to connect IN to OUT,
// spend charge on every step and rotation, detour for capacitors, and avoid
// draining resistors. Rendering lives in render.js, input in input.js,
// board generation in boards.js and circuit maths in circuit.js.

import { COLORS, COSTS, LEVELS, SCORE } from './config.js';
import { generateBoard } from './boards.js';
import { canStep, computePoweredTiles, exitIsPowered, isPowered, isRotatable, rotateTile, tileAt } from './circuit.js';
import { attachInput } from './input.js';
import { boardGeometry, drawGame, pointToTile, tileCenter } from './render.js';
import { isMuted, sounds, toggleMute, unlockAudio } from './audio.js';
import { exitUnlocked, wardenCaught, wardenStep } from './warden-and-fuse.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');

const game = {
  state: 'start', // start | play | paused | clear | complete | failed
  levelIndex: 0,
  board: null,
  powered: new Map(),
  spark: { x: 0, y: 0 },
  sparkPixel: { x: 0, y: 0 },
  hover: null,
  visited: new Set(),
  trail: [],
  charge: 0,
  moves: 0,
  rotations: 0,
  boardMoves: 0,
  boardRotations: 0,
  capsCollected: 0,
  totalCaps: 0,
  boardTime: 0,
  totalTime: 0,
  score: 0,
  bonusPoints: 0,
  retries: 0,
  hints: 0,
  undos: 0,
  hintTile: null,
  hintTimer: 0,
  hasFuse: false,
  wardenIndex: 0,
  wardenActions: 0,
  wardenHits: 0,
  history: [],
  boardStats: [],
  particles: [],
  message: '',
  messageKind: 'info',
  messageTimer: 0,
  shake: 0,
  muted: false,
};

function setMessage(message, kind = 'info', seconds = 3.2) {
  game.message = message;
  game.messageKind = kind;
  game.messageTimer = seconds;
}

function recomputeScore() {
  game.score =
    game.boardStats.length * SCORE.boardClear +
    game.totalCaps * SCORE.capacitor +
    game.bonusPoints -
    game.totalTime * SCORE.perSecond -
    game.moves * SCORE.perMove -
    game.rotations * SCORE.perRotation -
    game.retries * SCORE.retryPenalty -
    game.hints * SCORE.hintPenalty -
    game.undos * SCORE.undoPenalty;
}

function refreshPower() {
  game.powered = computePoweredTiles(game.board);
}

function snapshot() {
  game.history.push({
    tiles: game.board.tiles.flat().map((t) => ({ rot: t.rot, collected: t.collected })),
    spark: { ...game.spark },
    charge: game.charge,
    moves: game.moves,
    rotations: game.rotations,
    boardMoves: game.boardMoves,
    boardRotations: game.boardRotations,
    capsCollected: game.capsCollected,
    totalCaps: game.totalCaps,
    visited: [...game.visited],
    hasFuse: game.hasFuse,
    wardenIndex: game.wardenIndex,
    wardenActions: game.wardenActions,
    bonusPoints: game.bonusPoints,
  });
  if (game.history.length > 60) game.history.shift();
}

function undo() {
  if (game.state !== 'play' || game.history.length === 0) return;
  const snap = game.history.pop();
  game.board.tiles.flat().forEach((t, i) => {
    t.rot = snap.tiles[i].rot;
    t.collected = snap.tiles[i].collected;
    t.animFrom = t.rot;
    t.animT = 1;
  });
  game.spark = snap.spark;
  game.charge = snap.charge;
  game.moves = snap.moves;
  game.rotations = snap.rotations;
  game.boardMoves = snap.boardMoves;
  game.boardRotations = snap.boardRotations;
  game.capsCollected = snap.capsCollected;
  game.totalCaps = snap.totalCaps;
  game.visited = new Set(snap.visited);
  game.hasFuse = snap.hasFuse;
  game.wardenIndex = snap.wardenIndex;
  game.wardenActions = snap.wardenActions;
  game.bonusPoints = snap.bonusPoints;
  game.undos++;
  refreshPower();
  snapSparkToCell();
  setMessage(`Undone (-${SCORE.undoPenalty} score).`, 'info', 1.8);
  recomputeScore();
}

function hint() {
  if (game.state !== 'play') return;
  const next = game.board.route
    .map((c) => tileAt(game.board, c.x, c.y))
    .find((t) => t.kind !== 'start' && t.kind !== 'exit' && t.rot !== t.solutionRot);
  if (!next) {
    setMessage('Route copper is home — ride it to OUT!', 'info', 2.4);
    return;
  }
  game.hints++;
  game.charge -= COSTS.hint;
  game.hintTile = { x: next.x, y: next.y };
  game.hintTimer = 4;
  setMessage(`Hint: pulse marks the next tile (-${COSTS.hint} charge).`, 'info', 2.6);
  recomputeScore();
  checkCharge();
}

function snapSparkToCell() {
  const geo = boardGeometry(game.board);
  game.sparkPixel = tileCenter(geo, game.spark.x, game.spark.y);
}

function loadBoard(levelIndex) {
  game.levelIndex = levelIndex;
  game.board = generateBoard(levelIndex);
  game.spark = { ...game.board.start };
  game.visited = new Set([`${game.spark.x},${game.spark.y}`]);
  game.trail = [{ ...game.spark }];
  game.charge = game.board.level.charge;
  game.capsCollected = 0;
  game.boardMoves = 0;
  game.boardRotations = 0;
  game.boardTime = 0;
  game.hover = null;
  game.particles = [];
  game.history = [];
  game.hintTile = null;
  game.hintTimer = 0;
  game.hasFuse = false;
  game.wardenIndex = game.board.wardenSpawnIndex;
  game.wardenActions = 0;
  refreshPower();
  snapSparkToCell();
  setMessage(game.board.level.blurb, 'info', 5);
  recomputeScore();
}

function resetRun() {
  game.moves = 0;
  game.rotations = 0;
  game.totalCaps = 0;
  game.totalTime = 0;
  game.bonusPoints = 0;
  game.retries = 0;
  game.hints = 0;
  game.undos = 0;
  game.wardenHits = 0;
  game.boardStats = [];
  loadBoard(0);
}

function burst(x, y, color, count = 16, speed = 130) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const velocity = speed * (0.35 + Math.random() * 0.85);
    game.particles.push({
      x,
      y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - 30,
      life: 0.55 + Math.random() * 0.4,
      maxLife: 0.95,
      color,
      size: 2 + Math.random() * 3,
    });
  }
}

function checkCharge() {
  if (game.charge <= 0 && game.state === 'play') {
    game.state = 'failed';
    game.shake = 7;
    sounds.failed();
    burst(game.sparkPixel.x, game.sparkPixel.y, COLORS.danger, 26, 170);
    recomputeScore();
    return true;
  }
  return false;
}

function clearBoard() {
  game.boardStats.push({
    time: game.boardTime,
    moves: game.boardMoves,
    rotations: game.boardRotations,
    caps: game.capsCollected,
    capsTotal: game.board.capacitorsTotal,
    charge: game.charge,
  });
  game.bonusPoints += Math.max(0, game.charge) * 3;
  game.message = '';
  const geo = boardGeometry(game.board);
  const exitPx = tileCenter(geo, game.board.exit.x, game.board.exit.y);
  burst(exitPx.x, exitPx.y, COLORS.exit, 42, 210);
  burst(exitPx.x, exitPx.y, COLORS.powered, 28, 150);
  if (game.levelIndex >= LEVELS.length - 1) {
    game.state = 'complete';
    sounds.gameComplete();
  } else {
    game.state = 'clear';
    sounds.boardClear();
  }
  recomputeScore();
}

// Every few spark actions the warden rides one route cell closer. A catch
// drains charge and score, then the warden recoils to its spawn so the run
// stays recoverable — pressure, not a hard fail.
function wardenTick() {
  if (game.state !== 'play') return;
  game.wardenActions++;
  if (game.wardenActions % COSTS.wardenEvery !== 0) return;
  game.wardenIndex = wardenStep(game.board, game.wardenIndex, game.spark);
  if (!wardenCaught(game.board, game.wardenIndex, game.spark)) return;
  game.wardenHits++;
  game.charge -= COSTS.wardenHit;
  game.bonusPoints -= SCORE.wardenPenalty;
  game.shake = Math.max(game.shake, 7);
  game.wardenIndex = game.board.wardenSpawnIndex;
  setMessage(`Warden catch! -${COSTS.wardenHit} charge, -${SCORE.wardenPenalty} score.`, 'bad', 2.8);
  sounds.resistor();
  burst(game.sparkPixel.x, game.sparkPixel.y, COLORS.warden, 24, 170);
  recomputeScore();
  checkCharge();
}

function tryStep(dirIndex) {
  if (game.state !== 'play') return;
  unlockAudio();
  const from = tileAt(game.board, game.spark.x, game.spark.y);
  if (!isPowered(game.powered, from)) {
    setMessage('No current here — rotate copper to reconnect!', 'bad');
    sounds.blocked();
    return;
  }
  const target = canStep(game.board, from, dirIndex);
  if (!target) {
    const ahead = tileAt(game.board, from.x + [0, 1, 0, -1][dirIndex], from.y + [-1, 0, 1, 0][dirIndex]);
    if (ahead && ahead.kind === 'diode') {
      setMessage('Diode blocks reverse current — rotate its arrow.', 'bad', 2);
      sounds.blocked();
      return;
    }
    setMessage('Insulation. Rotate a tile to open that way.', 'bad', 1.6);
    sounds.blocked();
    game.shake = Math.max(game.shake, 2.5);
    return;
  }
  snapshot();
  game.spark = { x: target.x, y: target.y };
  game.moves++;
  game.boardMoves++;
  game.charge -= COSTS.move;
  game.visited.add(`${target.x},${target.y}`);
  game.trail.push({ x: target.x, y: target.y });
  sounds.step();
  if (target.kind === 'capacitor' && !target.collected) {
    target.collected = true;
    game.capsCollected++;
    game.totalCaps++;
    game.charge = Math.min(game.board.level.charge + COSTS.capacitor, game.charge + COSTS.capacitor);
    setMessage(`Capacitor! +${COSTS.capacitor} charge`, 'info', 2.2);
    sounds.capacitor();
    burst(game.sparkPixel.x, game.sparkPixel.y, COLORS.capacitor, 20, 140);
  } else if (target.kind === 'fuse' && !target.collected) {
    target.collected = true;
    game.hasFuse = true;
    game.bonusPoints += SCORE.fuseBonus;
    setMessage('FUSE KEY! OUT gate unlocked — ride home!', 'info', 3);
    sounds.capacitor();
    burst(game.sparkPixel.x, game.sparkPixel.y, COLORS.fuse, 26, 160);
  } else if (target.kind === 'resistor') {
    game.charge -= COSTS.resistor;
    setMessage(`Resistor drain! -${COSTS.resistor} charge`, 'bad', 2.2);
    sounds.resistor();
    game.shake = Math.max(game.shake, 5);
    burst(game.sparkPixel.x, game.sparkPixel.y, COLORS.resistor, 18, 150);
  }
  recomputeScore();
  if (target.kind === 'exit') {
    if (!exitUnlocked(game.hasFuse)) {
      setMessage('OUT is LOCKED — grab the gold fuse first!', 'bad', 2.8);
      sounds.blocked();
      game.shake = Math.max(game.shake, 4);
      wardenTick();
      return;
    }
    clearBoard();
    return;
  }
  if (!checkCharge()) wardenTick();
}

function tryRotate(tile, steps) {
  if (game.state !== 'play' || !tile) return;
  unlockAudio();
  if (!isRotatable(tile, game.spark)) {
    if (tile.x === game.spark.x && tile.y === game.spark.y) {
      setMessage('Cannot rotate the tile you stand on.', 'bad', 1.8);
    }
    return;
  }
  if (tile.shape === 'cross') {
    // A cross junction conducts all four ways at any rotation, so spinning
    // it changes nothing — and must not drain charge or score.
    rotateTile(tile, steps);
    setMessage('Cross junction: conducts every way, rotation is free.', 'info', 1.8);
    sounds.rotate();
    return;
  }
  snapshot();
  rotateTile(tile, steps);
  game.rotations++;
  game.boardRotations++;
  game.charge -= COSTS.rotate;
  refreshPower();
  sounds.rotate();
  const geo = boardGeometry(game.board);
  const px = tileCenter(geo, tile.x, tile.y);
  burst(px.x, px.y, isPowered(game.powered, tile) ? COLORS.powered : COLORS.copperBright, 7, 80);
  if (exitIsPowered(game.board, game.powered)) {
    setMessage('OUT IS LIVE — ride the current home!', 'info', 4);
  } else if (!isPowered(game.powered, tileAt(game.board, game.spark.x, game.spark.y))) {
    setMessage('You cut your own current! Rotate it back.', 'bad', 2.6);
  }
  recomputeScore();
  if (!checkCharge()) wardenTick();
}

function retryBoard() {
  game.totalCaps -= game.capsCollected;
  game.retries++;
  loadBoard(game.levelIndex);
  game.state = 'play';
  setMessage('Fresh charge. Same board — smarter route.', 'info', 3);
  recomputeScore();
}

function advance() {
  unlockAudio();
  if (game.state === 'start') {
    game.state = 'play';
    setMessage(game.board.level.blurb, 'info', 4);
  } else if (game.state === 'clear') {
    loadBoard(game.levelIndex + 1);
    game.state = 'play';
  } else if (game.state === 'complete') {
    resetRun();
    game.state = 'play';
  } else if (game.state === 'failed') {
    retryBoard();
  } else if (game.state === 'paused') {
    game.state = 'play';
  }
}

attachInput(canvas, {
  onMove: tryStep,
  onHover(px, py) {
    if (px < 0) {
      game.hover = null;
      return;
    }
    const tile = pointToTile(game.board, boardGeometry(game.board), px, py);
    game.hover = tile ? { x: tile.x, y: tile.y } : null;
  },
  onClick(px, py, steps) {
    unlockAudio();
    if (game.state !== 'play') {
      advance();
      return;
    }
    const tile = pointToTile(game.board, boardGeometry(game.board), px, py);
    if (tile) {
      game.hover = { x: tile.x, y: tile.y };
      tryRotate(tile, steps);
    }
  },
  onRotateHovered(steps) {
    if (!game.hover) return;
    tryRotate(tileAt(game.board, game.hover.x, game.hover.y), steps);
  },
  onRestart() {
    if (game.state === 'play' || game.state === 'failed' || game.state === 'paused') retryBoard();
  },
  onPause() {
    if (game.state === 'play') game.state = 'paused';
    else if (game.state === 'paused') game.state = 'play';
  },
  onMute() {
    game.muted = toggleMute();
    setMessage(game.muted ? 'Sound off (M)' : 'Sound on (M)', 'info', 1.6);
  },
  onAdvance: advance,
  onHint: hint,
  onUndo: undo,
});

// Screenshot staging: ?shot=cover|play|clear|complete puts the real game
// into a representative mid-run state by solving part of the designed route
// with the game's own tiles, so screenshots are honest renders of play.
function stageShot(kind) {
  const solveRouteTo = (lastIndex) => {
    game.board.route.forEach((cell, i) => {
      if (i <= lastIndex) {
        const tile = tileAt(game.board, cell.x, cell.y);
        tile.rot = tile.solutionRot;
        tile.animFrom = tile.rot;
        tile.animT = 1;
      }
    });
  };
  const visitRouteTo = (lastIndex) => {
    game.trail = [];
    game.board.route.forEach((cell, i) => {
      if (i <= lastIndex) {
        game.visited.add(`${cell.x},${cell.y}`);
        game.trail.push({ ...cell });
        // Exploration fog lifts around everywhere the spark has been.
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++)
            if (Math.abs(dx) + Math.abs(dy) <= 2) game.visited.add(`${cell.x + dx},${cell.y + dy}`);
      }
    });
  };
  const collectCapacitors = (count) => {
    let done = 0;
    for (const row of game.board.tiles) {
      for (const tile of row) {
        if (tile.kind === 'capacitor' && done < count) {
          tile.collected = true;
          tile.rot = tile.solutionRot;
          tile.animFrom = tile.rot;
          game.visited.add(`${tile.x},${tile.y}`);
          done++;
        }
      }
    }
    game.capsCollected = done;
    game.totalCaps = done;
  };

  if (kind === 'cover') {
    loadBoard(3);
    solveRouteTo(13);
    visitRouteTo(10);
    collectCapacitors(2);
    game.spark = { ...game.board.route[10] };
    game.hover = { ...game.board.route[20] };
    game.boardStats = [
      { time: 72.4, moves: 31, rotations: 17, caps: 3, capsTotal: 3, charge: 58 },
      { time: 118.9, moves: 44, rotations: 26, caps: 3, capsTotal: 4, charge: 41 },
      { time: 154.2, moves: 43, rotations: 28, caps: 4, capsTotal: 5, charge: 36 },
    ];
    game.bonusPoints = 405;
    game.totalCaps = 12;
    game.moves = 145;
    game.rotations = 86;
    game.boardMoves = 27;
    game.boardRotations = 15;
    game.charge = 176;
    game.boardTime = 88.6;
    game.totalTime = 434.1;
    game.hasFuse = false;
    game.wardenIndex = 24;
    game.visited.add(`${game.board.fuse.x},${game.board.fuse.y}`);
    game.state = 'play';
    setMessage('Grab the gold FUSE — OUT locked, warden hunting!', 'bad', 99);
  } else if (kind === 'play') {
    loadBoard(2);
    solveRouteTo(32);
    visitRouteTo(30);
    collectCapacitors(1);
    game.spark = { ...game.board.route[30] };
    game.hover = { ...game.board.route[34] };
    game.boardStats = [
      { time: 72.4, moves: 31, rotations: 17, caps: 3, capsTotal: 3, charge: 58 },
      { time: 118.9, moves: 44, rotations: 26, caps: 3, capsTotal: 4, charge: 41 },
    ];
    game.bonusPoints = 297;
    game.totalCaps = 7;
    game.moves = 87;
    game.rotations = 51;
    game.boardMoves = 12;
    game.boardRotations = 8;
    game.charge = 132;
    game.boardTime = 41.7;
    game.totalTime = 233.0;
    game.hasFuse = true;
    tileAt(game.board, game.board.fuse.x, game.board.fuse.y).collected = true;
    game.wardenIndex = 27;
    game.state = 'play';
    setMessage('Fuse carried — outrun the warden to OUT!', 'info', 99);
  } else if (kind === 'clear') {
    loadBoard(2);
    solveRouteTo(game.board.route.length - 1);
    visitRouteTo(game.board.route.length - 3);
    collectCapacitors(4);
    game.spark = { ...game.board.route[game.board.route.length - 3] };
    game.boardStats = [
      { time: 72.4, moves: 31, rotations: 17, caps: 3, capsTotal: 3, charge: 58 },
      { time: 118.9, moves: 44, rotations: 26, caps: 3, capsTotal: 4, charge: 41 },
    ];
    game.bonusPoints = 297;
    game.moves = 101;
    game.rotations = 64;
    game.boardMoves = 26;
    game.boardRotations = 21;
    game.totalCaps = 10;
    game.charge = 67;
    game.boardTime = 121.8;
    game.totalTime = 313.1;
    game.hasFuse = true;
    tileAt(game.board, game.board.fuse.x, game.board.fuse.y).collected = true;
    game.wardenIndex = 27;
    game.state = 'play';
    setMessage('FUSE IN — OUT IS LIVE, ride home!', 'info', 99);
  } else if (kind === 'complete') {
    loadBoard(3);
    solveRouteTo(game.board.route.length - 1);
    visitRouteTo(game.board.route.length - 1);
    collectCapacitors(4);
    game.spark = { ...game.board.exit };
    game.boardStats = [
      { time: 72.4, moves: 31, rotations: 17, caps: 3, capsTotal: 3, charge: 58 },
      { time: 118.9, moves: 44, rotations: 26, caps: 3, capsTotal: 4, charge: 41 },
      { time: 154.2, moves: 43, rotations: 28, caps: 4, capsTotal: 5, charge: 36 },
    ];
    game.moves = 169;
    game.rotations = 99;
    game.boardMoves = 51;
    game.boardRotations = 28;
    game.totalCaps = 15;
    game.charge = 44;
    game.boardTime = 168.4;
    game.totalTime = 513.9;
    game.bonusPoints = 405;
    game.hasFuse = true;
    tileAt(game.board, game.board.fuse.x, game.board.fuse.y).collected = true;
    game.state = 'play';
    clearBoard();
  } else {
    loadBoard(0);
    game.state = 'start';
  }
  refreshPower();
  snapSparkToCell();
  recomputeScore();
  game.messageTimer = 99;
}

resetRun();
if (shotMode) stageShot(shotMode);
game.muted = isMuted();

let lastNow = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastNow) / 1000);
  lastNow = now;
  if (!shotMode) {
    if (game.state === 'play') {
      game.boardTime += dt;
      game.totalTime += dt;
      recomputeScore();
    }
    if (game.hintTimer > 0) game.hintTimer -= dt;
    if (game.messageTimer > 0) {
      game.messageTimer -= dt;
      if (game.messageTimer <= 0) game.message = '';
    }
    for (const row of game.board.tiles) {
      for (const tile of row) {
        if (tile.animT < 1) tile.animT = Math.min(1, tile.animT + dt / 0.16);
      }
    }
    // Spark glides between cells instead of teleporting.
    const geo = boardGeometry(game.board);
    const target = tileCenter(geo, game.spark.x, game.spark.y);
    const blend = 1 - Math.pow(0.0001, dt);
    game.sparkPixel.x += (target.x - game.sparkPixel.x) * blend;
    game.sparkPixel.y += (target.y - game.sparkPixel.y) * blend;
    game.particles = game.particles.filter((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      return p.life > 0;
    });
    game.shake = Math.max(0, game.shake - dt * 26);
  }
  drawGame(ctx, game, shotMode ? 123456 : now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
