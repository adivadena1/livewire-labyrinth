// Livewire Labyrinth — game state and rules. A spark rides lit copper across
// three circuit-board mazes: rotate conductor tiles to connect IN to OUT,
// spend charge on every step and rotation, detour for capacitors, and avoid
// draining resistors. Rendering lives in render.js, input in input.js,
// board generation in boards.js and circuit maths in circuit.js.

import { COLORS, COSTS, LEVELS, SCORE } from './config.js';
import { generateBoard } from './boards.js';
import { canStep, computePoweredTiles, exitIsPowered, isPowered, isRotatable, rotateTile, tileAt } from './circuit.js';
import { attachInput } from './input.js';
import { boardGeometry, drawGame, pointToTile, tileCenter } from './render.js';
import { isMuted, sounds, toggleMute, unlockAudio } from './audio.js';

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
    game.retries * SCORE.retryPenalty;
}

function refreshPower() {
  game.powered = computePoweredTiles(game.board);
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
  game.charge = game.board.level.charge;
  game.capsCollected = 0;
  game.boardMoves = 0;
  game.boardRotations = 0;
  game.boardTime = 0;
  game.hover = null;
  game.particles = [];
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
    setMessage('Insulation. Rotate a tile to open that way.', 'bad', 1.6);
    sounds.blocked();
    game.shake = Math.max(game.shake, 2.5);
    return;
  }
  game.spark = { x: target.x, y: target.y };
  game.moves++;
  game.boardMoves++;
  game.charge -= COSTS.move;
  game.visited.add(`${target.x},${target.y}`);
  sounds.step();
  if (target.kind === 'capacitor' && !target.collected) {
    target.collected = true;
    game.capsCollected++;
    game.totalCaps++;
    game.charge = Math.min(game.board.level.charge + COSTS.capacitor, game.charge + COSTS.capacitor);
    setMessage(`Capacitor! +${COSTS.capacitor} charge`, 'info', 2.2);
    sounds.capacitor();
    burst(game.sparkPixel.x, game.sparkPixel.y, COLORS.capacitor, 20, 140);
  } else if (target.kind === 'resistor') {
    game.charge -= COSTS.resistor;
    setMessage(`Resistor drain! -${COSTS.resistor} charge`, 'bad', 2.2);
    sounds.resistor();
    game.shake = Math.max(game.shake, 5);
    burst(game.sparkPixel.x, game.sparkPixel.y, COLORS.resistor, 18, 150);
  }
  recomputeScore();
  if (target.kind === 'exit') {
    clearBoard();
    return;
  }
  checkCharge();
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
  checkCharge();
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
    game.board.route.forEach((cell, i) => {
      if (i <= lastIndex) game.visited.add(`${cell.x},${cell.y}`);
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
    loadBoard(1);
    solveRouteTo(17);
    visitRouteTo(15);
    collectCapacitors(2);
    game.spark = { ...game.board.route[15] };
    game.hover = { ...game.board.route[18] };
    game.boardStats = [{ time: 72.4, moves: 31, rotations: 17, caps: 3, capsTotal: 3, charge: 58 }];
    game.bonusPoints = 174;
    game.totalCaps = 5;
    game.moves = 55;
    game.rotations = 32;
    game.boardMoves = 24;
    game.boardRotations = 15;
    game.charge = 84;
    game.boardTime = 64.3;
    game.totalTime = 136.7;
    game.state = 'play';
    setMessage('Copper lit past the resistors — rotate the next tile!', 'info', 99);
  } else if (kind === 'play') {
    loadBoard(2);
    solveRouteTo(9);
    visitRouteTo(7);
    collectCapacitors(1);
    game.spark = { ...game.board.route[7] };
    game.hover = { ...game.board.route[11] };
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
    game.charge = 118;
    game.boardTime = 41.7;
    game.totalTime = 233.0;
    game.state = 'play';
    setMessage('Dense board, thin charge — plan every rotation.', 'info', 99);
  } else if (kind === 'clear') {
    loadBoard(0);
    solveRouteTo(game.board.route.length - 1);
    visitRouteTo(game.board.route.length - 1);
    collectCapacitors(3);
    game.spark = { ...game.board.exit };
    game.moves = 31;
    game.rotations = 17;
    game.boardMoves = 31;
    game.boardRotations = 17;
    game.charge = 58;
    game.boardTime = 72.4;
    game.totalTime = 72.4;
    game.state = 'play';
    clearBoard();
  } else if (kind === 'complete') {
    loadBoard(2);
    solveRouteTo(game.board.route.length - 1);
    visitRouteTo(game.board.route.length - 1);
    collectCapacitors(4);
    game.spark = { ...game.board.exit };
    game.boardStats = [
      { time: 72.4, moves: 31, rotations: 17, caps: 3, capsTotal: 3, charge: 58 },
      { time: 118.9, moves: 44, rotations: 26, caps: 3, capsTotal: 4, charge: 41 },
    ];
    game.moves = 118;
    game.rotations = 71;
    game.boardMoves = 43;
    game.boardRotations = 28;
    game.totalCaps = 10;
    game.charge = 36;
    game.boardTime = 154.2;
    game.totalTime = 345.5;
    game.bonusPoints = 297;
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
