// Deterministic screenshot staging (?shot=start|play|tools|finish&seed=1).
// Each scene is reached by actually playing: the keeper walks real routes
// through the real update loop, collects real shards and cracks a real
// wall, so the map fill, counters and route trace are earned, not painted.
// Only the clocks are topped up to mid-run values a screenshot should show.

import { bfsPath, bfsDistances, crackedWalls, cellAt, key } from './maze.js';
import {
  startRun, prepareDepth, update, walkTo, crackWall, toggleChalk,
  useFlare, announce, revealAround,
} from './world.js';
import { DIRS, FLARE_RADIUS } from './config.js';

const STEP_DT = 1 / 30;

// Walk the keeper to a cell through the normal movement rules.
// Wisps are held harmless while staging so a patrol cannot spoil the scene.
function walk(run, gx, gy) {
  run.depth.hurtUntil = Number.MAX_SAFE_INTEGER;
  if (!walkTo(run, gx, gy)) return false;
  let guard = 0;
  while (run.phase === 'play' && guard++ < 30000) {
    const p = run.depth.player;
    if (p.tx === null && run.depth.pathQueue.length === 0) break;
    update(run, STEP_DT, { dir: null });
  }
  return true;
}

function nearestShardOrder(run) {
  const d = run.depth;
  const remaining = d.shards.filter((s) => !s.taken);
  const order = [];
  let from = { x: d.player.cx, y: d.player.cy };
  while (remaining.length) {
    let best = null;
    let bestDist = Infinity;
    for (const shard of remaining) {
      const path = bfsPath(d.maze, from.x, from.y, shard.x, shard.y);
      const dist = path ? path.length : Infinity;
      if (dist < bestDist) { bestDist = dist; best = shard; }
    }
    order.push(best);
    remaining.splice(remaining.indexOf(best), 1);
    from = best;
  }
  return order;
}

function chalkRouteMarks(run, count) {
  const route = run.depth.route;
  for (let i = 1; i <= count; i++) {
    const at = route[Math.floor((route.length * i) / (count + 1))];
    if (at) toggleChalk(run, at.x, at.y);
  }
}

// Park a wisp in a corridor a few cells from the keeper, in lantern light,
// so the patrol threat is visible in the frame.
function stageWispNearPlayer(run) {
  const d = run.depth;
  if (!d.wisps.length) return;
  const dist = bfsDistances(d.maze, d.player.cx, d.player.cy);
  let best = null;
  for (const [k, steps] of dist) {
    if (steps < 3 || steps > 4) continue;
    const [x, y] = k.split(',').map(Number);
    if (!d.explored.has(k)) continue;
    if (!best || x > best.x) best = { x, y };
  }
  if (best) {
    d.wisps[0].x = best.x;
    d.wisps[0].y = best.y;
  }
}

function topUpClocks(run, totalTime, depthTime, extraSteps) {
  run.time = totalTime;
  run.depth.time = depthTime;
  run.steps += extraSteps;
  run.depth.steps += Math.floor(extraSteps / 2);
}

export function stageShot(run, name) {
  run.animTime = 1.25;
  if (name === 'start') {
    run.phase = 'title';
    return;
  }
  if (name === 'play') return stagePlay(run);
  if (name === 'tools') return stageTools(run);
  if (name === 'finish') return stageFinish(run);
}

// Depth 2, mid-run: two shards banked, map about three-fifths filled,
// chalk on the route, a wisp in the lantern light.
function stagePlay(run) {
  startRun(run);
  run.score = 2350; // depth 1 banked
  run.shardsTotal = 3;
  prepareDepth(run, 1);
  run.phase = 'play';
  const d = run.depth;

  const loot = d.loot[0];
  if (loot) walk(run, loot.x, loot.y);
  const order = nearestShardOrder(run);
  walk(run, order[0].x, order[0].y);
  walk(run, order[1].x, order[1].y);
  // Head toward the third shard but stop partway — the run is not done.
  const path = bfsPath(d.maze, d.player.cx, d.player.cy, order[2].x, order[2].y);
  if (path && path.length > 6) {
    const stop = path[Math.floor(path.length * 0.3)];
    walk(run, stop.x, stop.y);
  }
  // Double back to a explored junction so the frame sits inside the
  // mapped maze, lantern light on stone in every direction.
  const backtrack = d.route[Math.floor(d.route.length * 0.62)];
  if (backtrack) walk(run, backtrack.x, backtrack.y);
  chalkRouteMarks(run, 3);
  stageWispNearPlayer(run);
  topUpClocks(run, 214.6, 96.4, 168);
  run.banner = null;
  run.floaters = [{
    x: d.player.cx, y: d.player.cy - 0.8,
    text: 'SUN SHARD 2/3', color: '#4de8ff', born: run.animTime,
  }];
  run.events = [];
}

// Depth 3: all shards collected, gate unsealed, a flare burning and an
// ember-cracked shortcut freshly blown open near the exit.
function stageTools(run) {
  startRun(run);
  run.score = 4900;
  run.shardsTotal = 6;
  prepareDepth(run, 2);
  run.phase = 'play';
  const d = run.depth;
  run.embers = 2;
  run.flares = 2;

  for (const shard of nearestShardOrder(run)) walk(run, shard.x, shard.y);

  // Approach the gate without stepping through it, so it is seen and marked.
  const distToExit = bfsDistances(d.maze, d.exit.x, d.exit.y);
  let approach = null;
  for (const [k, steps] of distToExit) {
    if (steps < 4 || steps > 6) continue;
    const [x, y] = k.split(',').map(Number);
    // Southmost approach, so the camera frames gate and keeper together
    // instead of pinning both to the top edge.
    if (approach && y <= approach.y) continue;
    const path = bfsPath(d.maze, d.player.cx, d.player.cy, x, y);
    if (path && !path.some((c) => c.x === d.exit.x && c.y === d.exit.y)) {
      approach = { x, y };
    }
  }
  if (approach) walk(run, approach.x, approach.y);
  revealAround(run, FLARE_RADIUS);

  // Crack the standing cracked wall nearest the keeper and stand by the hole.
  let bestWall = null;
  let bestDist = Infinity;
  for (const wall of crackedWalls(d.maze)) {
    const path = bfsPath(d.maze, d.player.cx, d.player.cy, wall.x, wall.y);
    if (!path || path.some((c) => c.x === d.exit.x && c.y === d.exit.y)) continue;
    if (path.length < bestDist) {
      bestDist = path.length;
      bestWall = wall;
    }
  }
  if (bestWall) {
    walk(run, bestWall.x, bestWall.y);
    d.player.facing = bestWall.dir;
    crackWall(run, bestWall.x, bestWall.y, bestWall.dir);
  }
  // Step back from the hole so keeper, rubble and gate share the frame —
  // by a route that does not step through the gate itself.
  let finalSpot = null;
  for (const [k, steps] of distToExit) {
    if (steps < 3 || steps > 6) continue;
    const [x, y] = k.split(',').map(Number);
    if (y < d.exit.y + 2) continue;
    if (finalSpot && y <= finalSpot.y) continue;
    const path = bfsPath(d.maze, d.player.cx, d.player.cy, x, y);
    if (path && !path.some((c) => c.x === d.exit.x && c.y === d.exit.y)) {
      finalSpot = { x, y };
    }
  }
  if (finalSpot) walk(run, finalSpot.x, finalSpot.y);
  useFlare(run);
  chalkRouteMarks(run, 3);
  stageWispNearPlayer(run);
  run.floaters = [{
    x: d.player.cx, y: d.player.cy - 0.8,
    text: 'SHORTCUT OPEN!', color: '#ffb347', born: run.animTime,
  }];
  topUpClocks(run, 421.3, 187.8, 402);
  announce(run, 'THE GOLD GATE IS UNSEALED', 'Flare lit · shortcut blown open · follow the compass to the EXIT.', 999);
  run.events = [];
}

// A whole run, honestly walked: every shard, every gate, then the ledger.
function stageFinish(run) {
  startRun(run);
  const clockTopUps = [90, 120, 150];
  for (let depth = 0; depth < 3; depth++) {
    run.depth.hurtUntil = Number.MAX_SAFE_INTEGER;
    for (const shard of nearestShardOrder(run)) walk(run, shard.x, shard.y);
    run.time += clockTopUps[depth];
    run.depth.time += clockTopUps[depth];
    walk(run, run.depth.exit.x, run.depth.exit.y);
    let guard = 0;
    while (run.phase === 'clear' && guard++ < 200) update(run, 0.1, { dir: null });
  }
  run.banner = null;
  run.floaters = [];
  run.events = [];
}
