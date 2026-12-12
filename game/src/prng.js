// Deterministic pseudo-random generator (mulberry32). Boards are generated
// from fixed seeds, so the same level is identical on every load, in every
// browser, and in the Node verification script — no Math.random anywhere.

export function createPrng(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomInt(rng, exclusiveMax) {
  return Math.floor(rng() * exclusiveMax);
}

export function pickRandom(rng, items) {
  return items[randomInt(rng, items.length)];
}

export function shuffleInPlace(rng, items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(rng, i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
