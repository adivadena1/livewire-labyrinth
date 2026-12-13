// Rendering: the whole game on one 1280x480 canvas — copper maze on the
// left, a big readable HUD panel on the right. Everything is drawn with
// canvas paths and text; there are no image or font assets.

import { COLORS, COSTS, DIRS, LEVELS, MAZE_AREA, PANEL, SHAPE_MASKS, VIEW } from './config.js';
import { diodeArrow, isPowered, isRotatable } from './circuit.js';

export function boardGeometry(board) {
  const tile = Math.floor(Math.min(MAZE_AREA.width / board.cols, MAZE_AREA.height / board.rows));
  return {
    tile,
    ox: MAZE_AREA.x + Math.floor((MAZE_AREA.width - tile * board.cols) / 2),
    oy: MAZE_AREA.y + Math.floor((MAZE_AREA.height - tile * board.rows) / 2),
  };
}

export function tileCenter(geo, x, y) {
  return { x: geo.ox + (x + 0.5) * geo.tile, y: geo.oy + (y + 0.5) * geo.tile };
}

export function pointToTile(board, geo, px, py) {
  const x = Math.floor((px - geo.ox) / geo.tile);
  const y = Math.floor((py - geo.oy) / geo.tile);
  if (x < 0 || y < 0 || x >= board.cols || y >= board.rows) return null;
  return board.tiles[y][x];
}

export function formatTime(seconds) {
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const secs = Math.floor(total % 60);
  const tenths = Math.floor((total * 10) % 10);
  return `${minutes}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, value, x, y, size, color, align = 'left', weight = '700') {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function drawBackground(ctx, game) {
  const gradient = ctx.createRadialGradient(430, 230, 80, 430, 230, 900);
  gradient.addColorStop(0, game.board.level.theme?.glow ?? COLORS.bgGlow);
  gradient.addColorStop(1, COLORS.bg);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Faint decorative traces in the corners, like a real circuit board.
  ctx.strokeStyle = 'rgba(46, 230, 200, 0.07)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const y = 24 + i * 68;
    ctx.beginPath();
    ctx.moveTo(-10, y);
    ctx.lineTo(120 + i * 37, y);
    ctx.lineTo(160 + i * 37, y + 40);
    ctx.lineTo(300 + i * 37, y + 40);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(160 + i * 37, y + 40, 4, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawHeader(ctx, game) {
  const level = game.board.level;
  text(ctx, `BOARD ${game.levelIndex + 1}/${LEVELS.length} · ${level.name}`, 18, 30, 23, COLORS.text);
  const message = game.message || 'Rotate copper tiles to light a route to OUT';
  let size = 16;
  ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
  while (ctx.measureText(message).width > 452 && size > 11) {
    size -= 1;
    ctx.font = `600 ${size}px "Segoe UI", system-ui, sans-serif`;
  }
  text(ctx, message, MAZE_AREA.x + MAZE_AREA.width, 30, size, game.messageKind === 'bad' ? COLORS.danger : COLORS.teal, 'right', '600');
}

function tileVisualAngle(tile) {
  let delta = (((tile.rot - tile.animFrom) % 4) + 4) % 4;
  if (delta === 3) delta = -1;
  const t = Math.min(1, tile.animT);
  const eased = 1 - Math.pow(1 - t, 3);
  return ((tile.animFrom + delta * eased) * Math.PI) / 2;
}

function drawBlocker(ctx, cx, cy, tile) {
  ctx.fillStyle = COLORS.blocker;
  roundedRect(ctx, cx - tile / 2 + 2, cy - tile / 2 + 2, tile - 4, tile - 4, 7);
  ctx.fill();
  ctx.save();
  roundedRect(ctx, cx - tile / 2 + 2, cy - tile / 2 + 2, tile - 4, tile - 4, 7);
  ctx.clip();
  ctx.strokeStyle = COLORS.blockerStripe;
  ctx.lineWidth = Math.max(4, tile * 0.11);
  for (let i = -2; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - tile / 2 + i * tile * 0.34, cy + tile / 2);
    ctx.lineTo(cx - tile / 2 + i * tile * 0.34 + tile * 0.5, cy - tile / 2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#274b63';
  for (const [dx, dy] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) {
    ctx.beginPath();
    ctx.arc(cx + dx * tile, cy + dy * tile, Math.max(2, tile * 0.045), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTraces(ctx, game, tile, cx, cy, size, now) {
  const powered = isPowered(game.powered, tile);
  const dist = game.powered.get(`${tile.x},${tile.y}`) ?? 0;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tileVisualAngle(tile));
  const mask = SHAPE_MASKS[tile.shape];
  const width = size * 0.22;
  ctx.lineCap = 'round';
  for (const dir of DIRS) {
    if ((mask & dir.bit) === 0) continue;
    const ex = dir.dx * size * 0.5;
    const ey = dir.dy * size * 0.5;
    ctx.strokeStyle = powered ? COLORS.powered : COLORS.copperDark;
    ctx.lineWidth = width;
    ctx.shadowColor = powered ? COLORS.powered : 'transparent';
    ctx.shadowBlur = powered ? 13 : 0;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = powered ? COLORS.poweredCore : COLORS.copper;
    ctx.lineWidth = width * 0.42;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    // Solder pad where the trace meets the tile edge.
    ctx.fillStyle = powered ? COLORS.powered : COLORS.copperBright;
    ctx.beginPath();
    ctx.arc(ex * 0.94, ey * 0.94, width * 0.34, 0, Math.PI * 2);
    ctx.fill();
    if (powered) {
      // A bright pulse travelling outward from the IN terminal.
      const phase = (now * 0.00045 + dist * 0.16) % 1;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex * phase, ey * phase, Math.max(2, size * 0.045), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Centre hub.
  ctx.fillStyle = powered ? COLORS.poweredCore : COLORS.copperBright;
  ctx.shadowColor = powered ? COLORS.powered : 'transparent';
  ctx.shadowBlur = powered ? 16 : 0;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.145, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = powered ? '#b8860b' : '#5d3c1e';
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return powered;
}

function drawCapacitorIcon(ctx, cx, cy, size, collected, now) {
  ctx.save();
  ctx.globalAlpha = collected ? 0.35 : 1;
  ctx.fillStyle = 'rgba(4, 24, 38, 0.88)';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.27, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COLORS.capacitor;
  ctx.lineWidth = 2;
  ctx.stroke();
  const bob = Math.sin(now * 0.005 + cx) * size * 0.02;
  ctx.strokeStyle = COLORS.capacitor;
  ctx.lineWidth = Math.max(2.5, size * 0.06);
  ctx.lineCap = 'round';
  for (const dx of [-0.09, 0.09]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * size, cy - size * 0.15 + bob);
    ctx.lineTo(cx + dx * size, cy + size * 0.15 + bob);
    ctx.stroke();
  }
  text(ctx, '+', cx, cy - size * 0.3 + bob, size * 0.3, COLORS.capacitor, 'center', '900');
  ctx.restore();
}

function drawResistorIcon(ctx, cx, cy, size) {
  ctx.save();
  ctx.fillStyle = 'rgba(38, 6, 16, 0.9)';
  roundedRect(ctx, cx - size * 0.34, cy - size * 0.17, size * 0.68, size * 0.34, size * 0.1);
  ctx.fill();
  ctx.strokeStyle = COLORS.resistor;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineWidth = Math.max(2.5, size * 0.055);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const points = 6;
  for (let i = 0; i <= points; i++) {
    const px = cx - size * 0.26 + (i / points) * size * 0.52;
    const py = cy + (i % 2 === 0 ? -1 : 1) * size * 0.09 * (i === 0 || i === points ? 0 : 1);
    if (i === 0) ctx.moveTo(px, cy);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

function drawDiodeIcon(ctx, tile, cx, cy, size, powered) {
  const arrow = diodeArrow(tile);
  const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const [dx, dy] = dirs[arrow];
  ctx.save();
  ctx.fillStyle = 'rgba(26, 8, 44, 0.92)';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COLORS.diode;
  ctx.lineWidth = 2.5;
  if (powered) { ctx.shadowColor = COLORS.diode; ctx.shadowBlur = 12; }
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Triangle pointing along the arrow plus the bar it pushes against:
  // the classic diode symbol, readable even in a shrunken screenshot.
  const px = -dy, py = dx;
  ctx.fillStyle = COLORS.diode;
  ctx.beginPath();
  ctx.moveTo(cx + dx * size * 0.2, cy + dy * size * 0.2);
  ctx.lineTo(cx - dx * size * 0.14 + px * size * 0.16, cy - dy * size * 0.14 + py * size * 0.16);
  ctx.lineTo(cx - dx * size * 0.14 - px * size * 0.16, cy - dy * size * 0.14 - py * size * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = COLORS.diode;
  ctx.lineWidth = Math.max(3, size * 0.07);
  ctx.beginPath();
  ctx.moveTo(cx + dx * size * 0.22 + px * size * 0.18, cy + dy * size * 0.22 + py * size * 0.18);
  ctx.lineTo(cx + dx * size * 0.22 - px * size * 0.18, cy + dy * size * 0.22 - py * size * 0.18);
  ctx.stroke();
  ctx.restore();
}

function drawTerminal(ctx, tile, cx, cy, size, powered, now) {
  const isExit = tile.kind === 'exit';
  const color = isExit ? COLORS.exit : COLORS.teal;
  const pulse = 1 + Math.sin(now * 0.006) * 0.07;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.shadowColor = color;
  ctx.shadowBlur = isExit ? 18 : 10;
  ctx.beginPath();
  ctx.arc(cx, cy, size * (isExit ? 0.46 : 0.34) * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = isExit ? COLORS.exitDark : 'rgba(4, 38, 34, 0.92)';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.3, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, isExit ? 'OUT' : 'IN', cx, cy + 1, Math.max(13, size * 0.3), color, 'center', '900');
  if (isExit) {
    // Beacon chevrons so the exit reads even in a shrunken screenshot.
    ctx.fillStyle = color;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * size * 0.44, cy - size * 0.14);
      ctx.lineTo(cx + s * size * 0.58, cy);
      ctx.lineTo(cx + s * size * 0.44, cy + size * 0.14);
      ctx.closePath();
      ctx.fill();
    }
    text(ctx, powered ? 'OUT LIVE!' : 'EXIT', cx, cy - size * 0.62, 15, COLORS.exit, 'center', '900');
  }
  ctx.restore();
}

function drawFuseIcon(ctx, cx, cy, size, collected, now) {
  if (collected) return;
  const bob = Math.sin(now * 0.006 + cx) * size * 0.03;
  ctx.save();
  ctx.shadowColor = COLORS.fuse;
  ctx.shadowBlur = 18;
  ctx.fillStyle = 'rgba(46, 34, 2, 0.95)';
  ctx.beginPath();
  ctx.arc(cx, cy + bob, size * 0.44, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = COLORS.fuse;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Gold fuse key: ring, shaft and teeth — reads as a key at any size.
  ctx.strokeStyle = COLORS.fuse;
  ctx.lineWidth = Math.max(3.5, size * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx - size * 0.14, cy + bob, size * 0.13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.02, cy + bob);
  ctx.lineTo(cx + size * 0.26, cy + bob);
  ctx.moveTo(cx + size * 0.16, cy + bob);
  ctx.lineTo(cx + size * 0.16, cy + size * 0.16 + bob);
  ctx.moveTo(cx + size * 0.26, cy + bob);
  ctx.lineTo(cx + size * 0.26, cy + size * 0.2 + bob);
  ctx.stroke();
  text(ctx, 'FUSE', cx, cy - size * 0.62 + bob, Math.max(14, size * 0.38), COLORS.fuse, 'center', '900');
  ctx.restore();
}

function drawWarden(ctx, game, geo, now) {
  const cell = game.board.route[game.wardenIndex];
  if (!cell) return;
  const { x: cx, y: cy } = tileCenter(geo, cell.x, cell.y);
  const size = geo.tile;
  const pulse = 1 + Math.sin(now * 0.01) * 0.08;
  ctx.save();
  ctx.strokeStyle = COLORS.warden;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.52 * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowColor = COLORS.warden;
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#3d0214';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.36 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = COLORS.warden;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Spikes + one hunting eye.
  ctx.fillStyle = COLORS.warden;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + now * 0.001;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * size * 0.34, cy + Math.sin(a) * size * 0.34);
    ctx.lineTo(cx + Math.cos(a + 0.22) * size * 0.34, cy + Math.sin(a + 0.22) * size * 0.34);
    ctx.lineTo(cx + Math.cos(a + 0.11) * size * 0.5, cy + Math.sin(a + 0.11) * size * 0.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.warden;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.09, 0, Math.PI * 2);
  ctx.fill();
  text(ctx, 'WARDEN', cx, cy - size * 0.68, Math.max(11, size * 0.28), COLORS.warden, 'center', '900');
  ctx.restore();
}

function drawExitGate(ctx, game, geo) {
  if (game.hasFuse) return;
  const { x: cx, y: cy } = tileCenter(geo, game.board.exit.x, game.board.exit.y);
  const size = geo.tile;
  ctx.save();
  ctx.strokeStyle = COLORS.fuse;
  ctx.lineWidth = Math.max(3, size * 0.08);
  ctx.lineCap = 'round';
  for (const dx of [-0.24, 0, 0.24]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * size, cy - size * 0.42);
    ctx.lineTo(cx + dx * size, cy + size * 0.42);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.38, cy);
  ctx.lineTo(cx + size * 0.38, cy);
  ctx.stroke();
  text(ctx, 'LOCKED', cx, cy + size * 0.66, Math.max(11, size * 0.28), COLORS.fuse, 'center', '900');
  ctx.restore();
}

function drawTiles(ctx, game, geo, now) {
  const { board } = game;
  // Board backing plate.
  ctx.fillStyle = 'rgba(5, 18, 30, 0.72)';
  roundedRect(ctx, geo.ox - 8, geo.oy - 8, board.cols * geo.tile + 16, board.rows * geo.tile + 16, 14);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();

  for (const row of board.tiles) {
    for (const tile of row) {
      const { x: cx, y: cy } = tileCenter(geo, tile.x, tile.y);
      const size = geo.tile;
      if (tile.kind === 'blocker') {
        drawBlocker(ctx, cx, cy, size);
        continue;
      }
      const theme = board.level.theme ?? {};
      ctx.fillStyle = (tile.x + tile.y) % 2 === 0 ? (theme.plateA ?? COLORS.plateA) : (theme.plateB ?? COLORS.plateB);
      roundedRect(ctx, cx - size / 2 + 2, cy - size / 2 + 2, size - 4, size - 4, 7);
      ctx.fill();
      ctx.strokeStyle = COLORS.plateEdge;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (game.visited.has(`${tile.x},${tile.y}`)) {
        ctx.fillStyle = COLORS.visitedWash;
        roundedRect(ctx, cx - size / 2 + 2, cy - size / 2 + 2, size - 4, size - 4, 7);
        ctx.fill();
        ctx.fillStyle = COLORS.teal;
        ctx.beginPath();
        ctx.arc(cx - size * 0.36, cy - size * 0.36, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      const powered = drawTraces(ctx, game, tile, cx, cy, size, now);
      if (tile.kind === 'fuse') drawFuseIcon(ctx, cx, cy, size, tile.collected, now);
      else if (tile.kind === 'capacitor') drawCapacitorIcon(ctx, cx, cy, size, tile.collected, now);
      else if (tile.kind === 'resistor') drawResistorIcon(ctx, cx, cy, size);
      else if (tile.kind === 'diode') drawDiodeIcon(ctx, tile, cx, cy, size, powered);
      else if (tile.kind === 'start' || tile.kind === 'exit') {
        drawTerminal(ctx, tile, cx, cy, size, powered, now);
      }
    }
  }

  // Exploration fog: copper the spark has never been near stays a dim
  // silhouette; lit route and explored tiles read at full brightness, so
  // the board visibly fills in as the run explores it.
  for (const row of board.tiles) {
    for (const tile of row) {
      if (tile.kind === 'exit' || tile.kind === 'start' || tile.kind === 'fuse') continue;
      const seen = game.visited.has(`${tile.x},${tile.y}`);
      const near = Math.abs(tile.x - game.spark.x) + Math.abs(tile.y - game.spark.y) <= 2;
      if (seen || near || isPowered(game.powered, tile)) continue;
      const { x: cx, y: cy } = tileCenter(geo, tile.x, tile.y);
      ctx.fillStyle = 'rgba(2, 8, 16, 0.62)';
      roundedRect(ctx, cx - geo.tile / 2 + 1, cy - geo.tile / 2 + 1, geo.tile - 2, geo.tile - 2, 7);
      ctx.fill();
    }
  }
  // Trail of the route actually travelled, glowing over the copper.
  if (game.trail && game.trail.length > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(46, 230, 200, 0.85)';
    ctx.lineWidth = Math.max(3, geo.tile * 0.1);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = COLORS.teal;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    game.trail.forEach((cell, i) => {
      const { x, y } = tileCenter(geo, cell.x, cell.y);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  }

  drawExitGate(ctx, game, geo);
  drawWarden(ctx, game, geo, now);

  // Hover highlight with rotate arrows on any tile the mouse can turn.
  if (game.hover && game.state === 'play') {
    const tile = board.tiles[game.hover.y]?.[game.hover.x];
    if (tile && isRotatable(tile, game.spark)) {
      const { x: cx, y: cy } = tileCenter(geo, tile.x, tile.y);
      const size = geo.tile;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      roundedRect(ctx, cx - size / 2 + 1, cy - size / 2 + 1, size - 2, size - 2, 8);
      ctx.stroke();
      ctx.strokeStyle = COLORS.teal;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.42, -0.4, 1.5);
      ctx.stroke();
      ctx.fillStyle = COLORS.teal;
      ctx.beginPath();
      const ax = cx + Math.cos(1.5) * size * 0.42;
      const ay = cy + Math.sin(1.5) * size * 0.42;
      ctx.moveTo(ax + 7, ay + 2);
      ctx.lineTo(ax - 5, ay - 4);
      ctx.lineTo(ax - 2, ay + 8);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawHintRing(ctx, game, geo, now) {
  if (!game.hintTile || game.hintTimer <= 0 || game.state !== 'play') return;
  const { x: cx, y: cy } = tileCenter(geo, game.hintTile.x, game.hintTile.y);
  const pulse = 1 + Math.sin(now * 0.012) * 0.08;
  ctx.save();
  ctx.strokeStyle = COLORS.diode;
  ctx.lineWidth = 4;
  ctx.shadowColor = COLORS.diode;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(cx, cy, geo.tile * 0.44 * pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawSpark(ctx, game, geo, now) {
  const { x, y } = game.sparkPixel;
  const r = geo.tile * 0.38;
  const flicker = 1 + Math.sin(now * 0.02) * 0.08;
  ctx.save();
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
  glow.addColorStop(0, 'rgba(255, 228, 94, 0.55)');
  glow.addColorStop(1, 'rgba(255, 228, 94, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.spark;
  ctx.shadowColor = COLORS.spark;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.arc(x, y, r * flicker, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, r * flicker, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fffbe8';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
  ctx.fill();
  // Little lightning core so the avatar reads as a living spark.
  ctx.fillStyle = '#b8860b';
  ctx.beginPath();
  ctx.moveTo(x + r * 0.16, y - r * 0.52);
  ctx.lineTo(x - r * 0.3, y + r * 0.12);
  ctx.lineTo(x - r * 0.02, y + r * 0.12);
  ctx.lineTo(x - r * 0.16, y + r * 0.52);
  ctx.lineTo(x + r * 0.3, y - r * 0.12);
  ctx.lineTo(x + r * 0.02, y - r * 0.12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawParticles(ctx, game) {
  for (const p of game.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawMinimap(ctx, game, x, y, width) {
  const { board } = game;
  const cell = Math.min(width / board.cols, 72 / board.rows);
  const mapW = cell * board.cols;
  const mapH = cell * board.rows;
  const ox = x + (width - mapW) / 2;
  text(ctx, 'MAP — fills as you explore', x, y - 12, 13, COLORS.muted, 'left', '700');
  const visitedCount = game.visited.size;
  text(ctx, `${visitedCount}/${board.cols * board.rows}`, x + width, y - 12, 13, COLORS.teal, 'right', '700');
  ctx.fillStyle = 'rgba(4, 16, 28, 0.9)';
  roundedRect(ctx, ox - 5, y - 5, mapW + 10, mapH + 10, 8);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.stroke();
  for (const row of board.tiles) {
    for (const tile of row) {
      const px = ox + tile.x * cell;
      const py = y + tile.y * cell;
      const seen = game.visited.has(`${tile.x},${tile.y}`);
      const powered = isPowered(game.powered, tile);
      ctx.fillStyle =
        tile.kind === 'exit'
          ? COLORS.exit
          : tile.kind === 'blocker'
            ? '#0a1a29'
            : powered
              ? COLORS.powered
              : seen
                ? '#1d7a6e'
                : '#16324a';
      roundedRect(ctx, px + 1, py + 1, cell - 2, cell - 2, 2);
      ctx.fill();
      if (tile.kind === 'capacitor' && !tile.collected && seen) {
        ctx.fillStyle = COLORS.capacitor;
        ctx.beginPath();
        ctx.arc(px + cell / 2, py + cell / 2, cell * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  if (board.fuse && !game.hasFuse) {
    ctx.fillStyle = COLORS.fuse;
    ctx.beginPath();
    ctx.arc(ox + (board.fuse.x + 0.5) * cell, y + (board.fuse.y + 0.5) * cell, cell * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }
  const wCell = board.route[game.wardenIndex];
  if (wCell) {
    ctx.fillStyle = COLORS.warden;
    ctx.beginPath();
    ctx.arc(ox + (wCell.x + 0.5) * cell, y + (wCell.y + 0.5) * cell, cell * 0.32, 0, Math.PI * 2);
    ctx.fill();
  }
  // Spark marker on the map.
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = COLORS.spark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox + (game.spark.x + 0.5) * cell, y + (game.spark.y + 0.5) * cell, cell * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  return y + mapH + 12;
}

function statBlock(ctx, label, value, x, y, color = COLORS.text) {
  text(ctx, label, x, y, 12.5, COLORS.faint, 'left', '800');
  text(ctx, value, x, y + 24, 27, color, 'left', '900');
}

function drawPanel(ctx, game) {
  const { x, y, width, height } = PANEL;
  ctx.fillStyle = 'rgba(8, 28, 44, 0.94)';
  roundedRect(ctx, x, y, width, height, 16);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  const inner = x + 18;
  const innerW = width - 36;

  text(ctx, 'LIVEWIRE', inner, y + 30, 26, COLORS.powered, 'left', '900');
  text(ctx, 'LABYRINTH', inner + 146, y + 30, 26, COLORS.teal, 'left', '900');
  text(ctx, 'Rotate the copper. Ride the current to OUT.', inner, y + 56, 13.5, COLORS.muted, 'left', '600');
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.beginPath();
  ctx.moveTo(inner, y + 70);
  ctx.lineTo(inner + innerW, y + 70);
  ctx.stroke();

  statBlock(ctx, 'TIME', formatTime(game.totalTime), inner, y + 88);
  statBlock(ctx, 'MOVES', String(game.moves), inner + 118, y + 88);
  statBlock(ctx, 'SCORE', String(Math.max(0, Math.round(game.score))), inner + 216, y + 88, COLORS.powered);
  statBlock(ctx, 'ROTATIONS', String(game.rotations), inner, y + 140);
  statBlock(
    ctx,
    'CAPACITORS',
    `${game.capsCollected}/${game.board.capacitorsTotal}`,
    inner + 118,
    y + 140,
    COLORS.capacitor,
  );
  statBlock(ctx, 'BOARD', `${game.levelIndex + 1} of ${LEVELS.length}`, inner + 216, y + 140, COLORS.teal);

  // Charge bar: the run's real budget. Steps and rotations spend it.
  const chargeFrac = Math.max(0, Math.min(1, game.charge / game.board.level.charge));
  text(ctx, 'CHARGE', inner, y + 190, 12.5, COLORS.faint, 'left', '800');
  text(
    ctx,
    `${Math.max(0, Math.ceil(game.charge))} / ${game.board.level.charge}`,
    inner + innerW,
    y + 190,
    15,
    game.charge <= 25 ? COLORS.danger : COLORS.powered,
    'right',
    '900',
  );
  ctx.fillStyle = '#0a1e30';
  roundedRect(ctx, inner, y + 200, innerW, 16, 8);
  ctx.fill();
  ctx.fillStyle = game.charge <= 25 ? COLORS.danger : COLORS.powered;
  if (chargeFrac > 0) {
    roundedRect(ctx, inner, y + 200, Math.max(14, innerW * chargeFrac), 16, 8);
    ctx.fill();
  }

  text(
    ctx,
    game.hasFuse ? 'FUSE KEY: CARRIED — OUT UNLOCKED' : 'FUSE KEY: FIND THE GOLD FUSE!',
    inner,
    y + 230,
    14.5,
    game.hasFuse ? COLORS.exit : COLORS.fuse,
    'left',
    '900',
  );
  const afterMap = drawMinimap(ctx, game, inner, y + 266, innerW);

  // Legend, two columns.
  const legendY = afterMap + 8;
  const legend = [
    [COLORS.powered, 'lit copper = route'],
    [COLORS.exit, 'OUT terminal'],
    [COLORS.capacitor, `capacitor +${COSTS.capacitor}`],
    [COLORS.resistor, `resistor -${COSTS.resistor}`],
    [COLORS.fuse, 'fuse unlocks OUT'],
    [COLORS.warden, 'warden hunts you'],
  ];
  legend.forEach(([color, label], i) => {
    const lx = inner + (i % 2) * 168;
    const ly = legendY + Math.floor(i / 2) * 19;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(lx + 6, ly, 6, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, label, lx + 18, ly, 13, COLORS.muted, 'left', '600');
  });

  const controlsY = y + height - 34;
  text(ctx, 'WASD: step · Click/Q/E: rotate · H hint · U undo', inner, controlsY, 13.5, COLORS.text, 'left', '700');
  text(
    ctx,
    `Step -${COSTS.move} · rotate -${COSTS.rotate} · R restart · P pause · M ${game.muted ? 'unmute' : 'mute'}`,
    inner,
    controlsY + 19,
    13,
    COLORS.muted,
    'left',
    '600',
  );
}

function overlayPanel(ctx, title, titleColor, w = 600, h = 308) {
  const x = MAZE_AREA.x + (MAZE_AREA.width - w) / 2;
  const y = MAZE_AREA.y + (MAZE_AREA.height - h) / 2;
  ctx.fillStyle = 'rgba(3, 12, 22, 0.45)';
  ctx.fillRect(MAZE_AREA.x, MAZE_AREA.y, MAZE_AREA.width, MAZE_AREA.height);
  ctx.fillStyle = 'rgba(8, 30, 48, 0.97)';
  roundedRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = COLORS.teal;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  text(ctx, title, x + w / 2, y + 42, 34, titleColor, 'center', '900');
  return { x, y, w, h, cx: x + w / 2 };
}

function drawStartOverlay(ctx, game) {
  const p = overlayPanel(ctx, 'LIVEWIRE LABYRINTH', COLORS.powered);
  const lines = [
    'You are a spark on a circuit board. The copper is scrambled —',
    'rotate conductor tiles to light a live route from IN to OUT,',
    'then ride the current home before your charge runs dry.',
    '',
    'WASD / arrows — step along lit copper        Click / Q / E — rotate a tile',
    `Every step costs ${COSTS.move} charge, every rotation ${COSTS.rotate}. Wrong turns cost too:`,
    `resistors drain ${COSTS.resistor}, capacitors +${COSTS.capacitor}, diodes one way. Four boards, timed.`,
    'H hint · U undo · cross junctions spin free.',
  ];
  lines.forEach((line, i) => {
    text(ctx, line, p.cx, p.y + 88 + i * 24, 16.5, i >= 4 ? COLORS.teal : COLORS.text, 'center', i >= 4 ? '700' : '600');
  });
  ctx.fillStyle = COLORS.powered;
  roundedRect(ctx, p.cx - 150, p.y + p.h - 58, 300, 40, 12);
  ctx.fill();
  text(ctx, '▶  CLICK OR PRESS ENTER', p.cx, p.y + p.h - 37, 17, '#231a02', 'center', '900');
}

function statsLines(game, stats) {
  return [
    `Time ${formatTime(stats.time)}   ·   Moves ${stats.moves}   ·   Rotations ${stats.rotations}`,
    `Capacitors ${stats.caps}/${stats.capsTotal}   ·   Charge left ${Math.max(0, Math.ceil(stats.charge))}`,
  ];
}

function drawClearOverlay(ctx, game) {
  const p = overlayPanel(ctx, `BOARD ${game.levelIndex + 1} LIT!`, COLORS.exit);
  const stats = game.boardStats[game.boardStats.length - 1];
  text(ctx, game.board.level.blurb, p.cx, p.y + 84, 16, COLORS.muted, 'center', '600');
  statsLines(game, stats).forEach((line, i) => {
    text(ctx, line, p.cx, p.y + 126 + i * 30, 20, COLORS.text, 'center', '800');
  });
  text(ctx, `SCORE ${Math.max(0, Math.round(game.score))}`, p.cx, p.y + 204, 26, COLORS.powered, 'center', '900');
  ctx.fillStyle = COLORS.exit;
  roundedRect(ctx, p.cx - 170, p.y + p.h - 58, 340, 40, 12);
  ctx.fill();
  text(ctx, '▶  NEXT BOARD — ENTER / CLICK', p.cx, p.y + p.h - 37, 17, '#03240f', 'center', '900');
}

function drawCompleteOverlay(ctx, game) {
  const p = overlayPanel(ctx, 'CIRCUIT COMPLETE!', COLORS.powered, 540, 272);
  text(ctx, `All ${LEVELS.length} boards lit. The current runs clean.`, p.cx, p.y + 72, 16.5, COLORS.muted, 'center', '600');
  game.boardStats.forEach((stats, i) => {
    text(
      ctx,
      `Board ${i + 1}   ${formatTime(stats.time)}   ·   ${stats.moves} moves   ·   ${stats.rotations} rotations   ·   ${stats.caps}/${stats.capsTotal} caps`,
      p.cx,
      p.y + 96 + i * 21,
      17,
      COLORS.text,
      'center',
      '700',
    );
  });
  text(
    ctx,
    `TOTAL ${formatTime(game.totalTime)} · ${game.moves} MOVES · ${game.rotations} ROTATIONS`,
    p.cx,
    p.y + 96 + game.boardStats.length * 21 + 6,
    17,
    COLORS.teal,
    'center',
    '800',
  );
  text(ctx, `FINAL SCORE ${Math.max(0, Math.round(game.score))}`, p.cx, p.y + p.h - 58, 30, COLORS.powered, 'center', '900');
  text(ctx, 'Press Enter or click to play again', p.cx, p.y + p.h - 26, 15, COLORS.muted, 'center', '600');
}

function drawFailedOverlay(ctx, game) {
  const p = overlayPanel(ctx, 'CHARGE DRAINED', COLORS.danger);
  text(ctx, 'The spark fizzled out on dark copper.', p.cx, p.y + 96, 17, COLORS.text, 'center', '600');
  text(ctx, 'Rotate less, detour for capacitors, fear the resistors.', p.cx, p.y + 126, 16, COLORS.muted, 'center', '600');
  text(ctx, `Retry penalty applies. Score ${Math.max(0, Math.round(game.score))}`, p.cx, p.y + 172, 18, COLORS.powered, 'center', '800');
  ctx.fillStyle = COLORS.danger;
  roundedRect(ctx, p.cx - 170, p.y + p.h - 58, 340, 40, 12);
  ctx.fill();
  text(ctx, '↻  RETRY BOARD — ENTER / CLICK', p.cx, p.y + p.h - 37, 17, '#2b020c', 'center', '900');
}

function drawPausedOverlay(ctx) {
  const p = overlayPanel(ctx, 'PAUSED', COLORS.teal);
  text(ctx, 'The current waits. Press P or Enter to resume.', p.cx, p.y + 130, 17, COLORS.text, 'center', '600');
}

export function drawGame(ctx, game, now) {
  const geo = boardGeometry(game.board);
  ctx.save();
  if (game.shake > 0) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
  }
  drawBackground(ctx, game);
  drawHeader(ctx, game);
  drawTiles(ctx, game, geo, now);
  drawHintRing(ctx, game, geo, now);
  drawParticles(ctx, game);
  drawSpark(ctx, game, geo, now);
  drawPanel(ctx, game);
  if (game.state === 'start') drawStartOverlay(ctx, game);
  else if (game.state === 'clear') drawClearOverlay(ctx, game);
  else if (game.state === 'complete') drawCompleteOverlay(ctx, game);
  else if (game.state === 'failed') drawFailedOverlay(ctx, game);
  else if (game.state === 'paused') drawPausedOverlay(ctx);
  ctx.restore();
}
