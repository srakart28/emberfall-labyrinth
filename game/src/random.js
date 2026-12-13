// Deterministic randomness. A run is fully described by its seed, which
// the finish screen shows so a good labyrinth can be replayed or shared.

// mulberry32: small, fast, good enough for maze carving and loot rolls.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Mix a run seed with a depth index so each depth gets its own stream
// while the whole run stays reproducible from the one shown seed.
export function depthSeed(runSeed, depthIndex) {
  let h = (runSeed >>> 0) ^ Math.imul(depthIndex + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

export function randInt(rng, n) {
  return Math.floor(rng() * n);
}

export function shuffle(rng, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

// Stable 2D hash for per-cell decoration (floor speckle, stone tint).
// Pure function of position + salt, so decoration never flickers.
export function cellHash(x, y, salt = 0) {
  let h = Math.imul(x + 1, 0x27d4eb2d) ^ Math.imul(y + 1, 0x165667b1) ^ Math.imul(salt + 1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
