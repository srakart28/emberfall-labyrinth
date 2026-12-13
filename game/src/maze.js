// Maze generation and graph queries.
//
// A maze is a grid of cells. Each cell knows which of its four walls stand.
// Walls are always stored on both neighbouring cells, so any query can be
// answered from either side. Cracked walls are standing walls flagged as
// breakable; opening one clears the wall on both cells.

import { DIRS } from './config.js';
import { randInt, shuffle } from './random.js';

export const key = (x, y) => `${x},${y}`;
export const inBounds = (maze, x, y) => x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
export const cellAt = (maze, x, y) => maze.cells[y * maze.cols + x];

// Carve a perfect maze with the recursive backtracker, then knock out a
// few extra walls so the labyrinth has loops: a wrong turn should cost
// time, not force a full backtrack every time. Finally flag some of the
// remaining interior walls as cracked — ember charges open shortcuts there.
export function generateMaze(cols, rows, rng, loopCount, crackedCount) {
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: [true, true, true, true], cracked: [false, false, false, false] });
    }
  }
  const maze = { cols, rows, cells };

  const visited = new Set([key(0, 0)]);
  const stack = [{ x: 0, y: 0 }];
  while (stack.length > 0) {
    const here = stack[stack.length - 1];
    const options = [];
    for (let d = 0; d < 4; d++) {
      const nx = here.x + DIRS[d].dx;
      const ny = here.y + DIRS[d].dy;
      if (inBounds(maze, nx, ny) && !visited.has(key(nx, ny))) options.push(d);
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const d = options[randInt(rng, options.length)];
    const nx = here.x + DIRS[d].dx;
    const ny = here.y + DIRS[d].dy;
    openWall(maze, here.x, here.y, d);
    visited.add(key(nx, ny));
    stack.push({ x: nx, y: ny });
  }

  // Extra loops: remove interior walls that join two already-carved cells.
  const interiorWalls = collectInteriorWalls(maze);
  shuffle(rng, interiorWalls);
  let loopsLeft = loopCount;
  for (const wall of interiorWalls) {
    if (loopsLeft <= 0) break;
    if (!cellAt(maze, wall.x, wall.y).walls[wall.dir]) continue;
    openWall(maze, wall.x, wall.y, wall.dir);
    loopsLeft--;
  }

  // Cracked walls: chosen from what still stands, spread out so no two
  // share a cell — each one is a distinct route decision.
  const standing = collectInteriorWalls(maze).filter((w) => cellAt(maze, w.x, w.y).walls[w.dir]);
  shuffle(rng, standing);
  const usedCells = new Set();
  let crackedLeft = crackedCount;
  for (const wall of standing) {
    if (crackedLeft <= 0) break;
    const a = key(wall.x, wall.y);
    const b = key(wall.x + DIRS[wall.dir].dx, wall.y + DIRS[wall.dir].dy);
    if (usedCells.has(a) || usedCells.has(b)) continue;
    markCracked(maze, wall.x, wall.y, wall.dir);
    usedCells.add(a);
    usedCells.add(b);
    crackedLeft--;
  }
  return maze;
}

// Every interior wall once, named from its north or west cell.
function collectInteriorWalls(maze) {
  const walls = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (x + 1 < maze.cols) walls.push({ x, y, dir: 1 });
      if (y + 1 < maze.rows) walls.push({ x, y, dir: 2 });
    }
  }
  return walls;
}

export function openWall(maze, x, y, dir) {
  const cell = cellAt(maze, x, y);
  cell.walls[dir] = false;
  cell.cracked[dir] = false;
  const nx = x + DIRS[dir].dx;
  const ny = y + DIRS[dir].dy;
  if (inBounds(maze, nx, ny)) {
    const other = cellAt(maze, nx, ny);
    other.walls[(dir + 2) % 4] = false;
    other.cracked[(dir + 2) % 4] = false;
  }
}

export function markCracked(maze, x, y, dir) {
  cellAt(maze, x, y).cracked[dir] = true;
  const nx = x + DIRS[dir].dx;
  const ny = y + DIRS[dir].dy;
  if (inBounds(maze, nx, ny)) cellAt(maze, nx, ny).cracked[(dir + 2) % 4] = true;
}

// Open neighbours of a cell (no wall between), as {x, y, dir}.
export function openNeighbours(maze, x, y) {
  const cell = cellAt(maze, x, y);
  const out = [];
  for (let d = 0; d < 4; d++) {
    if (cell.walls[d]) continue;
    const nx = x + DIRS[d].dx;
    const ny = y + DIRS[d].dy;
    if (inBounds(maze, nx, ny)) out.push({ x: nx, y: ny, dir: d });
  }
  return out;
}

export function degree(maze, x, y) {
  return openNeighbours(maze, x, y).length;
}

export function deadEnds(maze) {
  const out = [];
  for (const cell of maze.cells) {
    if (degree(maze, cell.x, cell.y) === 1) out.push({ x: cell.x, y: cell.y });
  }
  return out;
}

// Breadth-first distances from a start cell over open passages.
// Returns a Map of "x,y" -> steps. Unreached cells are absent.
export function bfsDistances(maze, sx, sy) {
  const dist = new Map([[key(sx, sy), 0]]);
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    const d = dist.get(key(here.x, here.y));
    for (const next of openNeighbours(maze, here.x, here.y)) {
      const k = key(next.x, next.y);
      if (!dist.has(k)) {
        dist.set(k, d + 1);
        queue.push(next);
      }
    }
  }
  return dist;
}

// Shortest open path from start to goal, inclusive of both ends,
// or null when the goal cannot be reached.
export function bfsPath(maze, sx, sy, gx, gy) {
  if (sx === gx && sy === gy) return [{ x: sx, y: sy }];
  const cameFrom = new Map([[key(sx, sy), null]]);
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head++) {
    const here = queue[head];
    for (const next of openNeighbours(maze, here.x, here.y)) {
      const k = key(next.x, next.y);
      if (cameFrom.has(k)) continue;
      cameFrom.set(k, here);
      if (next.x === gx && next.y === gy) {
        const path = [{ x: gx, y: gy }];
        let cursor = here;
        while (cursor) {
          path.push({ x: cursor.x, y: cursor.y });
          cursor = cameFrom.get(key(cursor.x, cursor.y));
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

// The cell farthest (by corridor steps) from a start — where the exit
// gate belongs, so the way out is always worth the walk.
export function farthestCell(maze, sx, sy) {
  const dist = bfsDistances(maze, sx, sy);
  let best = { x: sx, y: sy, dist: 0 };
  for (const [k, d] of dist) {
    if (d > best.dist) {
      const [x, y] = k.split(',').map(Number);
      best = { x, y, dist: d };
    }
  }
  return best;
}

// All cracked walls still standing, each named once from its west/north cell.
export function crackedWalls(maze) {
  const out = [];
  for (const cell of maze.cells) {
    for (const dir of [1, 2]) {
      if (cell.walls[dir] && cell.cracked[dir]) out.push({ x: cell.x, y: cell.y, dir });
    }
  }
  return out;
}
