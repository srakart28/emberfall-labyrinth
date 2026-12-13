// Boot and glue: canvas, the frame loop, and translating clicks into
// keeper intentions (walk, chalk, crack). Rules live in world.js,
// drawing in render.js, keys and pointer in input.js.

import { VIEW_W, VIEW_H, FIELD_W, DIRS } from './config.js';
import { createRun, startRun, update, walkTo, crackAdjacent, crackWall, toggleChalk, useFlare, announce } from './world.js';
import { cellAt } from './maze.js';
import { draw, cellFromPixel } from './render.js';
import { createInput } from './input.js';
import { unlockAudio, playCue } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') || '', 10);
let seed = Number.isFinite(seedParam) ? seedParam : 1000 + Math.floor(Math.random() * 899000);

let run = createRun(seed);
if (shotName) stageShot(run, shotName);

const view = { tile: 52, ox: 0, oy: 0 };

function newDescent() {
  seed = 1000 + Math.floor(Math.random() * 899000);
  run = createRun(seed);
  startRun(run);
}

function handleClick(px, py, button) {
  if (shotName) return;
  if (run.phase === 'title') {
    startRun(run);
    return;
  }
  if (run.phase === 'finish') {
    newDescent();
    return;
  }
  if (run.phase !== 'play' || px >= FIELD_W) return;
  const d = run.depth;
  const cell = cellFromPixel(view, px, py);
  if (cell.x < 0 || cell.y < 0 || cell.x >= d.maze.cols || cell.y >= d.maze.rows) return;
  const p = d.player;

  if (button === 2) { // right-click chalks any explored floor
    if (d.explored.has(`${cell.x},${cell.y}`)) toggleChalk(run, cell.x, cell.y);
    return;
  }
  if (cell.x === p.cx && cell.y === p.cy) { // clicking your own boots chalks
    toggleChalk(run, cell.x, cell.y);
    return;
  }
  const dx = cell.x - p.cx;
  const dy = cell.y - p.cy;
  const dir = DIRS.findIndex((v) => v.dx === dx && v.dy === dy);
  if (dir >= 0) {
    const here = cellAt(d.maze, p.cx, p.cy);
    if (here.walls[dir]) {
      if (here.cracked[dir]) crackWall(run, p.cx, p.cy, dir);
      else {
        p.facing = dir;
        run.events.push('bump');
      }
      return;
    }
    walkTo(run, cell.x, cell.y);
    return;
  }
  if (d.explored.has(`${cell.x},${cell.y}`)) {
    walkTo(run, cell.x, cell.y);
  } else {
    announce(run, 'UNEXPLORED STONE', 'Click explored floor to walk there — or trust your lantern.', 1.3);
  }
}

const input = createInput(canvas, {
  anyInput: unlockAudio,
  confirm() {
    if (shotName) return;
    if (run.phase === 'title') startRun(run);
    else if (run.phase === 'finish') newDescent();
    else if (run.phase === 'clear') run.clearTimer = Math.min(run.clearTimer, 0.05);
  },
  crack() {
    if (run.phase === 'play') crackAdjacent(run);
  },
  flare() {
    if (run.phase === 'play') useFlare(run);
  },
  chalkHere() {
    if (run.phase === 'play') toggleChalk(run, run.depth.player.cx, run.depth.player.cy);
  },
  restart() {
    if (!shotName) newDescent();
  },
  click: handleClick,
});

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (shotName) {
    // Staged scenes hold still; only the lantern shimmer moves, and
    // banners/floaters are kept fresh for the camera.
    run.animTime += dt;
    if (run.banner) run.banner.until = run.animTime + 10;
    for (const f of run.floaters) f.born = run.animTime - 0.25;
    if (run.depth && run.animTime < run.depth.flareUntil) {
      run.depth.flareUntil = run.animTime + 10;
    }
  } else {
    update(run, dt, { dir: input.dir });
  }
  for (const event of run.events) playCue(event);
  run.events = [];
  draw(ctx, run, view);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
