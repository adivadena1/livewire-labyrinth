// Livewire Labyrinth — shared constants: board definitions, directions, tile
// shapes, costs, palette and layout. Every other module reads from here so the
// numbers that balance the game live in exactly one place.

export const VIEW = { width: 1280, height: 480 };
// Full-bleed chamber: the maze owns the frame. Only a slim status strip
// above it and a one-line control strip below it remain outside the board.
export const MAZE_AREA = { x: 10, y: 50, width: 1260, height: 410 };

// Direction order is clockwise from north; bit flags let a tile's ports be a
// 4-bit mask that rotates with a shift.
export const DIRS = [
  { name: 'N', dx: 0, dy: -1, bit: 1, opposite: 4 },
  { name: 'E', dx: 1, dy: 0, bit: 2, opposite: 8 },
  { name: 'S', dx: 0, dy: 1, bit: 4, opposite: 1 },
  { name: 'W', dx: -1, dy: 0, bit: 8, opposite: 2 },
];

// Base port masks at rotation 0 (N=1, E=2, S=4, W=8).
export const SHAPE_MASKS = {
  end: 1, //        N
  straight: 5, //   N + S
  elbow: 3, //      N + E
  tee: 7, //        N + E + S
  cross: 15, //     all four
  blocker: 0, //    insulated plate, no copper at all
};

export function rotateMask(mask, steps) {
  const s = ((steps % 4) + 4) % 4;
  return ((mask << s) | (mask >> (4 - s))) & 15;
}

export function tileMask(tile) {
  return rotateMask(SHAPE_MASKS[tile.shape] ?? 0, tile.rot);
}

// Four boards, each bigger, denser and meaner than the last. Seeds are fixed
// so every player (and every screenshot) sees the same boards.
export const LEVELS = [
  {
    name: 'COPPER YARD',
    cols: 20,
    rows: 7,
    seed: 12072026,
    blockers: 11,
    capacitors: 3,
    resistors: 2,
    pathResistors: 0,
    charge: 165,
    parSeconds: 90,
    blurb: 'Grab the gold fuse, light the route, unlock OUT.',
    theme: { plateA: '#11334a', plateB: '#0e2b40', glow: '#0a2438', accent: '#2ee6c8' },
  },
  {
    name: 'RESISTOR ROW',
    cols: 23,
    rows: 8,
    seed: 48151623,
    blockers: 21,
    capacitors: 4,
    resistors: 4,
    pathResistors: 1,
    charge: 195,
    parSeconds: 120,
    blurb: 'Resistors on the route, a warden on your trail. Fuse first.',
    theme: { plateA: '#0f3a2e', plateB: '#0b2f28', glow: '#07332a', accent: '#7dff9a' },
  },
  {
    name: 'SHORT-CIRCUIT SPIRE',
    cols: 25,
    rows: 9,
    seed: 99887766,
    blockers: 31,
    capacitors: 5,
    resistors: 6,
    pathResistors: 2,
    charge: 210,
    parSeconds: 155,
    blurb: 'Dense board, hunting warden, locked OUT. Plan the fuse detour.',
    theme: { plateA: '#2c1e4a', plateB: '#241842', glow: '#1d1240', accent: '#c792ff' },
  },
  {
    name: 'OVERCLOCK VAULT',
    cols: 27,
    rows: 9,
    seed: 77700113,
    blockers: 39,
    capacitors: 6,
    resistors: 8,
    pathResistors: 3,
    diodes: 3,
    charge: 240,
    parSeconds: 190,
    blurb: 'Diodes one way, warden hunting, OUT locked. Fuse, then home.',
    theme: { plateA: '#3d1e33', plateB: '#33182c', glow: '#2a0f2e', accent: '#ff7ab8' },
  },
];

export const COSTS = {
  move: 1, //        charge per step along lit copper
  rotate: 2, //      charge per quarter-turn of a conductor tile
  resistor: 12, //   extra charge drained stepping on a resistor
  capacitor: 26, //  charge restored by collecting a capacitor
  hint: 5, //        charge spent asking the board to pulse the next tile
  wardenHit: 18, //  charge drained when the short-circuit warden catches you
  wardenEvery: 4, // spark actions between warden steps along the route
};

export const SCORE = {
  boardClear: 1000,
  capacitor: 200,
  perSecond: 2,
  perMove: 2,
  perRotation: 5,
  retryPenalty: 300,
  hintPenalty: 150,
  undoPenalty: 25,
  fuseBonus: 350,
  wardenPenalty: 200,
};

export const COLORS = {
  bg: '#06121e',
  bgGlow: '#0a2438',
  panel: '#0b2236',
  panelEdge: '#1d4a66',
  plateA: '#11334a',
  plateB: '#0e2b40',
  plateEdge: '#1a4258',
  blocker: '#050d16',
  blockerStripe: '#12283a',
  copperDark: '#96602f',
  copper: '#c98a45',
  copperBright: '#e8a558',
  powered: '#ffd34d',
  poweredCore: '#fff3c4',
  teal: '#2ee6c8',
  exit: '#39ff88',
  exitDark: '#0c3d24',
  capacitor: '#38d6ff',
  resistor: '#ff5470',
  diode: '#c792ff',
  spark: '#ffe45e',
  text: '#eef7ff',
  muted: '#9fc3d8',
  faint: '#5f87a0',
  danger: '#ff5470',
  visitedWash: 'rgba(46, 230, 200, 0.10)',
  fuse: '#ffe45e',
  warden: '#ff3860',
};
