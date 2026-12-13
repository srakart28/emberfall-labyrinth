// Run state and rules: depths, the keeper, shards, wisps, tools, scoring.
// Pure logic with no DOM access, so the same module can be exercised from
// Node in tests. Rendering reads this state; input feeds it intentions.

import {
  DEPTHS, DIRS, SHARDS_PER_DEPTH, START_EMBERS, START_FLARES,
  LANTERN_RADIUS, FLARE_RADIUS, FLARE_SECONDS, WISP_PENALTY_SECONDS,
  PLAYER_SPEED, WISP_SPEED, SCORE_SHARD, SCORE_DEPTH,
  SCORE_PAR_BONUS_PER_SECOND, SCORE_OVERTIME_DRAIN_PER_SECOND, SCORE_LOOT,
} from './config.js';
import { makeRng, depthSeed, shuffle } from './random.js';
import {
  generateMaze, bfsDistances, bfsPath, farthestCell, deadEnds,
  openWall, cellAt, key, inBounds,
} from './maze.js';

export function createRun(seed) {
  const run = {
    seed,
    phase: 'title', // title | play | clear | finish
    animTime: 0,
    time: 0,        // total run clock, seconds
    steps: 0,       // total cells entered
    score: 0,
    shardsTotal: 0,
    embers: START_EMBERS,
    flares: START_FLARES,
    depthIndex: 0,
    depth: null,
    clearTimer: 0,
    events: [],     // sound cues, drained by main each frame
    floaters: [],   // rising text in the field
    banner: null,   // {text, sub, until} centre-screen announcement
    shake: 0,
    lastDepthSnapshot: null, // for the finish screen's traced route
    grade: null,
  };
  prepareDepth(run, 0);
  return run;
}

export function startRun(run) {
  run.time = 0;
  run.steps = 0;
  run.score = 0;
  run.shardsTotal = 0;
  run.embers = START_EMBERS;
  run.flares = START_FLARES;
  run.depthIndex = 0;
  run.floaters = [];
  run.banner = null;
  run.grade = null;
  prepareDepth(run, 0);
  run.phase = 'play';
  announce(run, `DEPTH 1 — ${DEPTHS[0].name.toUpperCase()}`, 'Find 3 sun shards. Unseal the gold gate.', 2.6);
}

// Build one depth: maze, gate at the far end, shards in far dead ends,
// loot in the dead ends nobody needed, wisps on patrol between far cells.
export function prepareDepth(run, index) {
  const spec = DEPTHS[index];
  const rng = makeRng(depthSeed(run.seed, index));
  const maze = generateMaze(spec.cols, spec.rows, rng, spec.loops, spec.cracked);
  const start = { x: 0, y: spec.rows - 1 };
  const exitCell = farthestCell(maze, start.x, start.y);
  const exit = { x: exitCell.x, y: exitCell.y };
  const distFromStart = bfsDistances(maze, start.x, start.y);

  const ends = deadEnds(maze)
    .filter((c) => !(c.x === start.x && c.y === start.y) && !(c.x === exit.x && c.y === exit.y))
    .sort((a, b) => (distFromStart.get(key(b.x, b.y)) || 0) - (distFromStart.get(key(a.x, a.y)) || 0));

  // Shards: far dead ends, greedily spread so collecting all three means
  // crossing the labyrinth, not sweeping one corner.
  const shards = [];
  const pool = ends.slice(0, Math.max(10, ends.length));
  while (shards.length < SHARDS_PER_DEPTH && pool.length > 0) {
    let best = null;
    let bestScore = -1;
    for (const cand of pool) {
      let nearest = distFromStart.get(key(cand.x, cand.y)) || 0;
      for (const chosen of shards) {
        nearest = Math.min(nearest, Math.abs(chosen.x - cand.x) + Math.abs(chosen.y - cand.y) * 2);
      }
      if (nearest > bestScore) { bestScore = nearest; best = cand; }
    }
    shards.push({ x: best.x, y: best.y, taken: false });
    pool.splice(pool.indexOf(best), 1);
  }
  // Extremely defensive: a maze with too few dead ends still gets shards.
  while (shards.length < SHARDS_PER_DEPTH) {
    const far = farthestCell(maze, shards.length ? shards[shards.length - 1].x : start.x,
      shards.length ? shards[shards.length - 1].y : start.y);
    shards.push({ x: far.x, y: far.y, taken: false });
  }

  const shardKeys = new Set(shards.map((s) => key(s.x, s.y)));
  const lootEnds = shuffle(rng, ends.filter((c) => !shardKeys.has(key(c.x, c.y))));
  const loot = lootEnds.slice(0, 4).map((c, i) => ({
    x: c.x, y: c.y, kind: i % 2 === 0 ? 'ember' : 'flare', taken: false,
  }));

  const wisps = [];
  for (let i = 0; i < spec.wisps; i++) {
    const a = farCellFrom(maze, rng, start, 10);
    const b = farCellFrom(maze, rng, a, 12);
    const path = bfsPath(maze, a.x, a.y, b.x, b.y) || [a, b];
    wisps.push({
      path, seg: 0, t: rng(), sign: 1,
      x: path[0].x, y: path[0].y,
      speed: WISP_SPEED * (0.9 + rng() * 0.3),
    });
  }

  run.depthIndex = index;
  run.depth = {
    spec,
    maze,
    start,
    exit,
    exitSeen: false,
    shards,
    loot,
    wisps,
    player: {
      x: start.x, y: start.y,       // smooth position, in cell units
      cx: start.x, cy: start.y,     // cell the keeper stands in
      tx: null, ty: null,           // cell being stepped into
      facing: 1,
      prevX: start.x, prevY: start.y,
    },
    pathQueue: [],
    explored: new Set(),
    chalk: new Set(),
    rubble: [],                     // cracked walls blown open: {x, y, dir}
    route: [{ x: start.x, y: start.y }],
    time: 0,
    steps: 0,
    shardsGot: 0,
    gateOpen: false,
    flareUntil: -1,
    dimUntil: -1,
    hurtUntil: -1,
  };
  revealAround(run, LANTERN_RADIUS);
}

function farCellFrom(maze, rng, from, minDist) {
  const dist = bfsDistances(maze, from.x, from.y);
  const far = [];
  for (const [k, d] of dist) {
    if (d >= minDist) {
      const [x, y] = k.split(',').map(Number);
      far.push({ x, y });
    }
  }
  if (far.length === 0) return { x: from.x, y: from.y };
  return far[Math.floor(rng() * far.length)];
}

// The lantern (or a flare) marks cells as explored; explored cells stay
// on the map forever. Seeing the gate marks it for the compass.
export function revealAround(run, radius) {
  const d = run.depth;
  const px = d.player.cx;
  const py = d.player.cy;
  const r = Math.ceil(radius);
  for (let y = py - r; y <= py + r; y++) {
    for (let x = px - r; x <= px + r; x++) {
      if (!inBounds(d.maze, x, y)) continue;
      if (Math.hypot(x - px, y - py) <= radius) d.explored.add(key(x, y));
    }
  }
  if (d.explored.has(key(d.exit.x, d.exit.y))) d.exitSeen = true;
}

export function lanternRadius(run) {
  const d = run.depth;
  if (run.animTime < d.flareUntil) return FLARE_RADIUS;
  if (run.animTime < d.dimUntil) return LANTERN_RADIUS * 0.55;
  return LANTERN_RADIUS;
}

export function announce(run, text, sub, seconds = 2.2) {
  run.banner = { text, sub, until: run.animTime + seconds };
}

function floater(run, x, y, text, color) {
  run.floaters.push({ x, y, text, color, born: run.animTime });
}

// ------------------------------------------------------------- tools

// Ember charge: blow open an adjacent cracked wall, facing first.
// Returns true when a wall actually came down.
export function crackAdjacent(run) {
  const d = run.depth;
  const order = [d.player.facing, 0, 1, 2, 3].filter((v, i, a) => a.indexOf(v) === i);
  for (const dir of order) {
    const cell = cellAt(d.maze, d.player.cx, d.player.cy);
    if (cell.walls[dir] && cell.cracked[dir]) {
      return crackWall(run, d.player.cx, d.player.cy, dir);
    }
  }
  announce(run, 'NO CRACKED WALL HERE', 'Ember charges break walls with orange cracks.', 1.4);
  return false;
}

export function crackWall(run, x, y, dir) {
  const d = run.depth;
  const cell = cellAt(d.maze, x, y);
  if (!cell.walls[dir] || !cell.cracked[dir]) return false;
  if (run.embers <= 0) {
    announce(run, 'NO EMBER CHARGES', 'Dead ends sometimes hide more.', 1.4);
    run.events.push('bump');
    return false;
  }
  run.embers--;
  openWall(d.maze, x, y, dir);
  d.rubble.push({ x, y, dir });
  run.shake = Math.max(run.shake, 0.35);
  run.events.push('crack');
  floater(run, x + DIRS[dir].dx * 0.5, y + DIRS[dir].dy * 0.5, 'SHORTCUT OPEN!', '#ffb347');
  revealAround(run, lanternRadius(run));
  return true;
}

export function toggleChalk(run, x, y) {
  const d = run.depth;
  const k = key(x, y);
  if (d.chalk.has(k)) d.chalk.delete(k);
  else d.chalk.add(k);
  run.events.push('chalk');
}

export function useFlare(run) {
  const d = run.depth;
  if (run.animTime < d.flareUntil) return false;
  if (run.flares <= 0) {
    announce(run, 'NO FLARES LEFT', 'Dead ends sometimes hide more.', 1.4);
    run.events.push('bump');
    return false;
  }
  run.flares--;
  d.flareUntil = run.animTime + FLARE_SECONDS;
  run.events.push('flare');
  floater(run, d.player.cx, d.player.cy - 0.6, 'FLARE!', '#ffe3a3');
  revealAround(run, FLARE_RADIUS);
  return true;
}

// Click-to-walk: shortest open route to a cell the keeper can plan to.
export function walkTo(run, gx, gy) {
  const d = run.depth;
  const fromX = d.player.tx === null ? d.player.cx : d.player.tx;
  const fromY = d.player.ty === null ? d.player.cy : d.player.ty;
  const path = bfsPath(d.maze, fromX, fromY, gx, gy);
  if (!path || path.length < 2) return false;
  d.pathQueue = path.slice(1);
  return true;
}

// ------------------------------------------------------------- update

// intent: {dir} — a held cardinal direction 0..3, or null.
export function update(run, dt, intent) {
  run.animTime += dt;
  run.floaters = run.floaters.filter((f) => run.animTime - f.born < 1.6);
  if (run.shake > 0) run.shake = Math.max(0, run.shake - dt);

  if (run.phase === 'clear') {
    run.clearTimer -= dt;
    if (run.clearTimer <= 0) advanceDepth(run);
    return;
  }
  if (run.phase !== 'play') return;

  const d = run.depth;
  run.time += dt;
  d.time += dt;
  if (d.time > d.spec.par) {
    run.score = Math.max(0, run.score - SCORE_OVERTIME_DRAIN_PER_SECOND * dt);
  }

  movePlayer(run, dt, intent);
  moveWisps(run, dt);
  checkWispTouch(run);
}

function movePlayer(run, dt, intent) {
  const d = run.depth;
  const p = d.player;
  let budget = PLAYER_SPEED * dt;
  let guard = 0;
  while (budget > 0 && guard++ < 8) {
    if (p.tx === null) {
      const next = nextStep(run, intent);
      if (!next) return;
      p.prevX = p.cx;
      p.prevY = p.cy;
      p.tx = next.x;
      p.ty = next.y;
      p.facing = next.dir;
    }
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= budget) {
      p.x = p.tx;
      p.y = p.ty;
      p.cx = p.tx;
      p.cy = p.ty;
      p.tx = null;
      p.ty = null;
      budget -= dist;
      onEnterCell(run);
      if (run.phase !== 'play') return;
    } else {
      p.x += (dx / dist) * budget;
      p.y += (dy / dist) * budget;
      budget = 0;
    }
  }
}

function nextStep(run, intent) {
  const d = run.depth;
  const p = d.player;
  if (intent && intent.dir !== null && intent.dir !== undefined) {
    d.pathQueue = [];
    const cell = cellAt(d.maze, p.cx, p.cy);
    if (!cell.walls[intent.dir]) {
      return { x: p.cx + DIRS[intent.dir].dx, y: p.cy + DIRS[intent.dir].dy, dir: intent.dir };
    }
    p.facing = intent.dir;
    return null;
  }
  while (d.pathQueue.length > 0) {
    const target = d.pathQueue.shift();
    const dx = target.x - p.cx;
    const dy = target.y - p.cy;
    const dir = DIRS.findIndex((v) => v.dx === dx && v.dy === dy);
    if (dir >= 0 && !cellAt(d.maze, p.cx, p.cy).walls[dir]) {
      return { x: target.x, y: target.y, dir };
    }
    d.pathQueue = []; // route went stale (a wall changed); stop cleanly
    return null;
  }
  return null;
}

function onEnterCell(run) {
  const d = run.depth;
  const p = d.player;
  run.steps++;
  d.steps++;
  d.route.push({ x: p.cx, y: p.cy });
  run.events.push('step');
  revealAround(run, lanternRadius(run));

  for (const shard of d.shards) {
    if (!shard.taken && shard.x === p.cx && shard.y === p.cy) {
      shard.taken = true;
      d.shardsGot++;
      run.shardsTotal++;
      run.score += SCORE_SHARD;
      run.events.push('shard');
      floater(run, p.cx, p.cy - 0.7, `SUN SHARD ${d.shardsGot}/3  +${SCORE_SHARD}`, '#4de8ff');
      if (d.shardsGot >= SHARDS_PER_DEPTH && !d.gateOpen) {
        d.gateOpen = true;
        run.events.push('gate');
        announce(run, 'THE GOLD GATE IS UNSEALED', 'Follow the compass to the EXIT.', 2.6);
      }
    }
  }
  for (const item of d.loot) {
    if (!item.taken && item.x === p.cx && item.y === p.cy) {
      item.taken = true;
      run.score += SCORE_LOOT;
      if (item.kind === 'ember') run.embers++;
      else run.flares++;
      run.events.push('loot');
      floater(run, p.cx, p.cy - 0.7,
        item.kind === 'ember' ? '+1 EMBER CHARGE' : '+1 FLARE', '#ffc46b');
    }
  }
  if (p.cx === d.exit.x && p.cy === d.exit.y) {
    if (d.gateOpen) completeDepth(run);
    else {
      run.events.push('bump');
      announce(run, 'THE GATE IS SEALED',
        `It needs ${SHARDS_PER_DEPTH - d.shardsGot} more sun shard${SHARDS_PER_DEPTH - d.shardsGot === 1 ? '' : 's'}.`, 1.8);
    }
  }
}

function moveWisps(run, dt) {
  for (const wisp of run.depth.wisps) {
    if (wisp.path.length < 2) continue;
    let budget = wisp.speed * dt;
    let guard = 0;
    while (budget > 0 && guard++ < 6) {
      const from = wisp.path[wisp.seg];
      const to = wisp.path[wisp.seg + wisp.sign];
      if (!to) { wisp.sign *= -1; continue; }
      const segLen = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const remain = (1 - wisp.t) * segLen;
      if (budget >= remain) {
        budget -= remain;
        wisp.seg += wisp.sign;
        wisp.t = 0;
        if (wisp.seg >= wisp.path.length - 1) { wisp.seg = wisp.path.length - 1; wisp.sign = -1; }
        if (wisp.seg <= 0) { wisp.seg = 0; wisp.sign = 1; }
        wisp.x = wisp.path[wisp.seg].x;
        wisp.y = wisp.path[wisp.seg].y;
      } else {
        wisp.t += budget / segLen;
        budget = 0;
      }
    }
    const from = wisp.path[wisp.seg];
    const to = wisp.path[wisp.seg + wisp.sign] || from;
    wisp.x = from.x + (to.x - from.x) * wisp.t;
    wisp.y = from.y + (to.y - from.y) * wisp.t;
  }
}

function checkWispTouch(run) {
  const d = run.depth;
  if (run.animTime < d.hurtUntil) return;
  const p = d.player;
  for (const wisp of d.wisps) {
    if (Math.hypot(wisp.x - p.x, wisp.y - p.y) < 0.48) {
      run.time += WISP_PENALTY_SECONDS;
      d.time += WISP_PENALTY_SECONDS;
      d.hurtUntil = run.animTime + 2.5;
      d.dimUntil = run.animTime + 3;
      run.shake = Math.max(run.shake, 0.45);
      run.events.push('wisp');
      floater(run, p.cx, p.cy - 0.8, `WISP! +${WISP_PENALTY_SECONDS}s`, '#ff6b6b');
      // Knocked back to the cell the keeper came from, route forgotten.
      p.x = p.prevX;
      p.y = p.prevY;
      p.cx = p.prevX;
      p.cy = p.prevY;
      p.tx = null;
      p.ty = null;
      d.pathQueue = [];
      revealAround(run, lanternRadius(run));
      return;
    }
  }
}

function completeDepth(run) {
  const d = run.depth;
  const parBonus = Math.max(0, Math.floor((d.spec.par - d.time) * SCORE_PAR_BONUS_PER_SECOND));
  run.score += SCORE_DEPTH + parBonus;
  run.events.push(run.depthIndex >= DEPTHS.length - 1 ? 'win' : 'clear');
  run.lastDepthSnapshot = {
    spec: d.spec, maze: d.maze, route: d.route.slice(),
    start: d.start, exit: d.exit, shards: d.shards.map((s) => ({ ...s })),
    chalk: new Set(d.chalk), rubble: d.rubble.slice(),
  };
  run.phase = 'clear';
  run.clearTimer = 2.6;
  const last = run.depthIndex >= DEPTHS.length - 1;
  announce(run,
    last ? 'YOU ARE OUT OF THE LABYRINTH' : `DEPTH ${run.depthIndex + 1} CLEARED`,
    `Depth bonus +${SCORE_DEPTH}${parBonus ? ` · under par +${parBonus}` : ''}`, 2.6);
}

function advanceDepth(run) {
  if (run.depthIndex >= DEPTHS.length - 1) {
    run.phase = 'finish';
    run.grade = gradeFor(run);
    return;
  }
  const next = run.depthIndex + 1;
  prepareDepth(run, next);
  run.phase = 'play';
  announce(run, `DEPTH ${next + 1} — ${DEPTHS[next].name.toUpperCase()}`,
    'Bigger. Darker. More wisps.', 2.6);
}

export function gradeFor(run) {
  const totalPar = DEPTHS.reduce((sum, s) => sum + s.par, 0);
  const ratio = run.time / totalPar;
  if (ratio <= 0.62 && run.score >= 7000) return 'S';
  if (ratio <= 0.85) return 'A';
  if (ratio <= 1.15) return 'B';
  return 'C';
}

// Compass bearing to the gate once it has been seen: one of 8 arrows.
export function compassToExit(run) {
  const d = run.depth;
  if (!d.exitSeen) return null;
  const dx = d.exit.x - d.player.cx;
  const dy = d.exit.y - d.player.cy;
  if (dx === 0 && dy === 0) return '◆';
  const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
  const angle = Math.atan2(dy, dx);
  const idx = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
  return arrows[idx];
}
