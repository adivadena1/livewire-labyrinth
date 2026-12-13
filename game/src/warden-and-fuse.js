// Fuse key, locked OUT gate and the short-circuit warden. Every board
// hides one gold fuse on a dead-end branch: OUT is barred until the spark
// carries it home. The warden rides the designed route toward the spark,
// one cell every few spark actions — wrong turns and wasteful spinning
// give it time to close in, and a catch drains charge and score.

export function exitUnlocked(hasFuse) {
  return hasFuse === true;
}

// Route index nearest to a cell (the spark may detour off-route for the
// fuse or a capacitor; the warden still hunts the closest route cell).
export function nearestRouteIndex(board, cell) {
  let best = 0;
  let bestDist = Infinity;
  board.route.forEach((c, i) => {
    const d = Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

// One warden step along the route toward the spark. Deterministic: same
// board + same spark actions always produce the same hunt.
export function wardenStep(board, wardenIndex, spark) {
  const target = nearestRouteIndex(board, spark);
  if (wardenIndex === target) return wardenIndex;
  return wardenIndex + Math.sign(target - wardenIndex);
}

export function wardenCaught(board, wardenIndex, spark) {
  const cell = board.route[wardenIndex];
  return cell.x === spark.x && cell.y === spark.y;
}
