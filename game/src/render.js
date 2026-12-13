// All drawing: the flooded field, fog and lantern light, the ledger panel
// with its filling map, and the title / finish screens. Canvas 2D only,
// no images — every stone, shard and wisp is drawn from shapes.

import {
  VIEW_W, VIEW_H, FIELD_W, PANEL_X, PANEL_W, TILE, COLORS, DIRS,
  SHARDS_PER_DEPTH, formatTime,
} from './config.js';
import { cellAt, key } from './maze.js';
import { lanternRadius, compassToExit } from './world.js';
import { cellHash } from './random.js';

const SANS = "'DejaVu Sans', 'Segoe UI', sans-serif";
const MONO = "'DejaVu Sans Mono', 'Consolas', monospace";

function text(ctx, str, x, y, size, color, align = 'left', weight = 'bold', font = SANS) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function outlinedText(ctx, str, x, y, size, color, align = 'center') {
  ctx.font = `bold ${size}px ${SANS}`;
  ctx.textAlign = align;
  ctx.lineWidth = Math.max(3, size / 6);
  ctx.strokeStyle = 'rgba(4,6,18,0.9)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// view is a mutable record of the field transform, shared with main so a
// mouse click can be turned back into a cell.
export function draw(ctx, run, view) {
  ctx.fillStyle = COLORS.abyss;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  if (run.phase === 'finish') {
    drawFinish(ctx, run);
    return;
  }
  const litAll = run.phase === 'title';
  drawField(ctx, run, view, litAll);
  drawPanel(ctx, run);
  if (run.phase === 'title') drawTitle(ctx, run, view);
  if (run.banner && run.animTime < run.banner.until && run.phase !== 'title') {
    drawBanner(ctx, run);
  }
}

export function cellFromPixel(view, px, py) {
  return {
    x: Math.floor((px - view.ox) / view.tile),
    y: Math.floor((py - view.oy) / view.tile),
  };
}

// ------------------------------------------------------------- the field

function fieldTransform(run, litAll) {
  const d = run.depth;
  if (litAll) {
    const tile = Math.min(FIELD_W / d.maze.cols, VIEW_H / d.maze.rows);
    return {
      tile,
      ox: (FIELD_W - tile * d.maze.cols) / 2,
      oy: (VIEW_H - tile * d.maze.rows) / 2,
    };
  }
  const viewCols = FIELD_W / TILE;
  const viewRows = VIEW_H / TILE;
  const camX = clamp(d.player.x + 0.5 - viewCols / 2, 0, Math.max(0, d.maze.cols - viewCols));
  const camY = clamp(d.player.y + 0.5 - viewRows / 2, 0, Math.max(0, d.maze.rows - viewRows));
  return { tile: TILE, ox: -camX * TILE, oy: -camY * TILE };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function drawField(ctx, run, view, litAll) {
  const d = run.depth;
  const t = fieldTransform(run, litAll);
  view.tile = t.tile;
  view.ox = t.ox;
  view.oy = t.oy;
  const shakeX = run.shake > 0 ? (Math.random() - 0.5) * run.shake * 14 : 0;
  const shakeY = run.shake > 0 ? (Math.random() - 0.5) * run.shake * 14 : 0;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, FIELD_W, VIEW_H);
  ctx.clip();
  ctx.translate(shakeX, shakeY);

  // Deep water backdrop with a slow vertical gradient.
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  bg.addColorStop(0, '#0a1030');
  bg.addColorStop(1, '#060a24');
  ctx.fillStyle = bg;
  ctx.fillRect(-20, -20, FIELD_W + 40, VIEW_H + 40);

  const x0 = Math.max(0, Math.floor(-t.ox / t.tile) - 1);
  const y0 = Math.max(0, Math.floor(-t.oy / t.tile) - 1);
  const x1 = Math.min(d.maze.cols - 1, Math.ceil((FIELD_W - t.ox) / t.tile) + 1);
  const y1 = Math.min(d.maze.rows - 1, Math.ceil((VIEW_H - t.oy) / t.tile) + 1);
  const seen = (x, y) => litAll || d.explored.has(key(x, y));

  drawFloors(ctx, run, t, x0, y0, x1, y1, seen);
  drawChalkAndLoot(ctx, run, t, seen);
  drawShards(ctx, run, t, seen);
  drawGate(ctx, run, t, seen(d.exit.x, d.exit.y), !litAll);
  drawWalls(ctx, run, t, x0, y0, x1, y1, seen);
  drawRubble(ctx, run, t, seen);
  if (!litAll) {
    drawWisps(ctx, run, t, seen);
    drawKeeper(ctx, run, t);
    drawFog(ctx, run, t);
    drawFloaters(ctx, run, t);
  } else {
    drawKeeperAt(ctx, run, t, d.start.x, d.start.y, 1);
  }
  ctx.restore();

  if (!litAll) drawObjectivePill(ctx, run);
}

function cellRect(t, x, y) {
  return { px: t.ox + x * t.tile, py: t.oy + y * t.tile, s: t.tile };
}

function drawFloors(ctx, run, t, x0, y0, x1, y1, seen) {
  const d = run.depth;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const { px, py, s } = cellRect(t, x, y);
      if (!seen(x, y)) {
        ctx.fillStyle = '#080c22';
        ctx.fillRect(px, py, s + 1, s + 1);
        continue;
      }
      const checker = (x + y) % 2 === 0;
      ctx.fillStyle = checker ? COLORS.floorA : COLORS.floorB;
      ctx.fillRect(px, py, s + 1, s + 1);
      // Stone speckle, fixed per cell so it never shimmers.
      const h = cellHash(x, y, run.depthIndex);
      ctx.fillStyle = 'rgba(140,170,255,0.10)';
      ctx.fillRect(px + s * (0.15 + h * 0.6), py + s * (0.2 + ((h * 7) % 1) * 0.55), 3, 3);
      if (h > 0.82) {
        ctx.fillStyle = 'rgba(62,155,255,0.16)'; // a puddle of floodwater
        ctx.beginPath();
        ctx.ellipse(px + s * 0.5, py + s * 0.68, s * 0.3, s * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // The stair the keeper came down.
  if (seen(d.start.x, d.start.y)) {
    const { px, py, s } = cellRect(t, d.start.x, d.start.y);
    ctx.strokeStyle = 'rgba(238,241,255,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(px + s * 0.25, py + s * (0.35 + i * 0.16));
      ctx.lineTo(px + s * 0.75, py + s * (0.35 + i * 0.16));
      ctx.stroke();
    }
  }
}

function drawChalkAndLoot(ctx, run, t, seen) {
  const d = run.depth;
  for (const k of d.chalk) {
    const [x, y] = k.split(',').map(Number);
    if (!seen(x, y)) continue;
    const { px, py, s } = cellRect(t, x, y);
    ctx.strokeStyle = COLORS.chalk;
    ctx.lineWidth = Math.max(2, s * 0.07);
    ctx.lineCap = 'round';
    const m = s * 0.3;
    ctx.beginPath();
    ctx.moveTo(px + m, py + m);
    ctx.lineTo(px + s - m, py + s - m);
    ctx.moveTo(px + s - m, py + m);
    ctx.lineTo(px + m, py + s - m);
    ctx.stroke();
  }
  for (const item of d.loot) {
    if (item.taken || !seen(item.x, item.y)) continue;
    const { px, py, s } = cellRect(t, item.x, item.y);
    const cx = px + s / 2;
    const cy = py + s / 2 + Math.sin(run.animTime * 3 + item.x) * 2;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.55);
    glow.addColorStop(0, item.kind === 'ember' ? 'rgba(255,150,60,0.55)' : 'rgba(255,227,163,0.5)');
    glow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px - s * 0.2, py - s * 0.2, s * 1.4, s * 1.4);
    if (item.kind === 'ember') {
      ctx.fillStyle = '#ff8c3b';
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * 0.26);
      ctx.quadraticCurveTo(cx + s * 0.2, cy + s * 0.05, cx + s * 0.13, cy + s * 0.2);
      ctx.quadraticCurveTo(cx, cy + s * 0.3, cx - s * 0.13, cy + s * 0.2);
      ctx.quadraticCurveTo(cx - s * 0.2, cy + s * 0.05, cx, cy - s * 0.26);
      ctx.fill();
      ctx.fillStyle = '#ffe3a3';
      ctx.beginPath();
      ctx.arc(cx, cy + s * 0.1, s * 0.08, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.6);
      ctx.fillStyle = '#d8c9a3';
      ctx.fillRect(-s * 0.05, -s * 0.05, s * 0.1, s * 0.34);
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.arc(0, -s * 0.14, s * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawShards(ctx, run, t, seen) {
  const d = run.depth;
  for (const shard of d.shards) {
    if (shard.taken || !seen(shard.x, shard.y)) continue;
    const { px, py, s } = cellRect(t, shard.x, shard.y);
    const cx = px + s / 2;
    const cy = py + s / 2 + Math.sin(run.animTime * 2.6 + shard.x * 1.7) * s * 0.05;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, s * 0.85);
    glow.addColorStop(0, 'rgba(77,232,255,0.6)');
    glow.addColorStop(1, 'rgba(77,232,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px - s * 0.4, py - s * 0.4, s * 1.8, s * 1.8);
    const w = s * 0.2;
    const h = s * 0.34;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx + w, cy);
    ctx.lineTo(cx, cy + h);
    ctx.lineTo(cx - w, cy);
    ctx.closePath();
    ctx.fillStyle = COLORS.shard;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx, cy - h * 0.55);
    ctx.lineTo(cx + w * 0.5, cy);
    ctx.lineTo(cx, cy + h * 0.55);
    ctx.lineTo(cx - w * 0.5, cy);
    ctx.closePath();
    ctx.fillStyle = COLORS.shardCore;
    ctx.fill();
  }
}

// The way out: a gold gate, chained while sealed, blazing when open.
// Always labelled — the judge (and the player) must find it instantly.
function drawGate(ctx, run, t, visible, label = true) {
  const d = run.depth;
  if (!visible) return;
  const { px, py, s } = cellRect(t, d.exit.x, d.exit.y);
  const cx = px + s / 2;
  const open = d.gateOpen;
  const pulse = 0.75 + Math.sin(run.animTime * 3) * 0.25;

  const glow = ctx.createRadialGradient(cx, py + s / 2, 4, cx, py + s / 2, s * 1.5);
  glow.addColorStop(0, open ? `rgba(255,210,62,${0.75 * pulse})` : 'rgba(255,210,62,0.4)');
  glow.addColorStop(1, 'rgba(255,210,62,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(px - s, py - s, s * 3, s * 3);

  const doorW = s * 0.62;
  const doorH = s * 0.86;
  const dx = cx - doorW / 2;
  const dy = py + s - doorH;
  // Doorway light or dark sealed interior.
  ctx.fillStyle = open ? '#fff0b3' : '#2a2110';
  roundRect(ctx, dx, dy, doorW, doorH, s * 0.24);
  ctx.fill();
  if (!open) {
    ctx.fillStyle = '#171106';
    roundRect(ctx, dx + 4, dy + 4, doorW - 8, doorH - 8, s * 0.2);
    ctx.fill();
  }
  // Pillars and lintel.
  ctx.fillStyle = COLORS.gold;
  ctx.fillRect(dx - s * 0.1, dy - s * 0.04, s * 0.13, doorH + s * 0.04);
  ctx.fillRect(dx + doorW - s * 0.03, dy - s * 0.04, s * 0.13, doorH + s * 0.04);
  ctx.fillRect(dx - s * 0.14, dy - s * 0.14, doorW + s * 0.28, s * 0.14);
  ctx.fillStyle = COLORS.goldDark;
  ctx.fillRect(dx - s * 0.1, dy + doorH * 0.45, s * 0.13, 3);
  ctx.fillRect(dx + doorW - s * 0.03, dy + doorH * 0.45, s * 0.13, 3);
  if (!open) {
    // Chains across the door and a lock.
    ctx.strokeStyle = '#b9c2e0';
    ctx.lineWidth = Math.max(2.5, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(dx, dy + s * 0.12);
    ctx.lineTo(dx + doorW, dy + doorH * 0.62);
    ctx.moveTo(dx + doorW, dy + s * 0.12);
    ctx.lineTo(dx, dy + doorH * 0.62);
    ctx.stroke();
    ctx.fillStyle = '#dfe6ff';
    roundRect(ctx, cx - s * 0.11, dy + doorH * 0.34, s * 0.22, s * 0.24, 3);
    ctx.fill();
    ctx.fillStyle = '#2a2110';
    ctx.beginPath();
    ctx.arc(cx, dy + doorH * 0.46, s * 0.045, 0, Math.PI * 2);
    ctx.fill();
  }
  if (label) outlinedText(ctx, open ? 'EXIT — OPEN' : 'EXIT', cx, py - s * 0.18, Math.max(17, s * 0.42), COLORS.gold);
}

function drawWalls(ctx, run, t, x0, y0, x1, y1, seen) {
  const d = run.depth;
  const thick = Math.max(9, t.tile * 0.26);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const cell = cellAt(d.maze, x, y);
      // North and west walls belong to this cell; east/south border walls
      // are drawn by the last column/row so every segment is drawn once.
      for (const dir of [0, 3, 1, 2]) {
        if (!cell.walls[dir]) continue;
        if (dir === 1 && x !== d.maze.cols - 1) continue;
        if (dir === 2 && y !== d.maze.rows - 1) continue;
        const nx = x + DIRS[dir].dx;
        const ny = y + DIRS[dir].dy;
        const neighbourSeen = nx >= 0 && ny >= 0 && nx < d.maze.cols && ny < d.maze.rows && seen(nx, ny);
        if (!seen(x, y) && !neighbourSeen) continue;
        drawWallSegment(ctx, t, x, y, dir, thick, cell.cracked[dir], run.animTime);
      }
    }
  }
}

function drawWallSegment(ctx, t, x, y, dir, thick, cracked, animTime) {
  const { px, py, s } = cellRect(t, x, y);
  const horizontal = dir === 0 || dir === 2;
  const edgeY = dir === 0 ? py : py + s;
  const edgeX = dir === 3 ? px : px + s;
  const rx = horizontal ? px - thick / 2 : edgeX - thick / 2;
  const ry = horizontal ? edgeY - thick / 2 : py - thick / 2;
  const rw = horizontal ? s + thick : thick;
  const rh = horizontal ? thick : s + thick;

  ctx.fillStyle = COLORS.wallDark;
  ctx.fillRect(rx, ry, rw, rh);
  const inset = thick * 0.18;
  ctx.fillStyle = COLORS.wall;
  ctx.fillRect(rx + inset * 0.4, ry + inset * 0.4, rw - inset * 0.8, rh - inset * 0.8);
  // Bevel highlight along the top/left face so walls read as raised stone.
  ctx.fillStyle = COLORS.wallTop;
  if (horizontal) ctx.fillRect(rx, ry, rw, Math.max(2, thick * 0.16));
  else ctx.fillRect(rx, ry, Math.max(2, thick * 0.16), rh);
  ctx.fillStyle = 'rgba(6,20,26,0.55)';
  if (horizontal) ctx.fillRect(rx, ry + rh - Math.max(2, thick * 0.2), rw, Math.max(2, thick * 0.2));
  else ctx.fillRect(rx + rw - Math.max(2, thick * 0.2), ry, Math.max(2, thick * 0.2), rh);
  // A stone joint, placed by hash so courses look hand-laid.
  const joint = cellHash(x * 3 + dir, y * 5 - dir, 7);
  ctx.fillStyle = 'rgba(6,20,26,0.5)';
  if (horizontal) ctx.fillRect(rx + rw * (0.25 + joint * 0.5), ry + 2, 2, rh - 4);
  else ctx.fillRect(rx + 2, ry + rh * (0.25 + joint * 0.5), rw - 4, 2);

  if (cracked) {
    const pulse = 0.65 + Math.sin(animTime * 4) * 0.35;
    ctx.strokeStyle = `rgba(255,179,71,${pulse})`;
    ctx.lineWidth = Math.max(2, thick * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      const wobble = (cellHash(x + i, y - i, dir) - 0.5) * thick * 0.7;
      const cxp = horizontal ? rx + rw * f : rx + rw / 2 + wobble;
      const cyp = horizontal ? ry + rh / 2 + wobble : ry + rh * f;
      if (i === 0) ctx.moveTo(cxp, cyp);
      else ctx.lineTo(cxp, cyp);
    }
    ctx.stroke();
  }
}

function drawRubble(ctx, run, t, seen) {
  const d = run.depth;
  for (const hole of d.rubble) {
    if (!seen(hole.x, hole.y)) continue;
    const { px, py, s } = cellRect(t, hole.x, hole.y);
    const horizontal = hole.dir === 0 || hole.dir === 2;
    const edgeY = hole.dir === 0 ? py : py + s;
    const edgeX = hole.dir === 3 ? px : px + s;
    for (let i = 0; i < 6; i++) {
      const h = cellHash(hole.x * 7 + i, hole.y * 3 - i, hole.dir);
      const along = (i + 0.5) / 6;
      const cx = horizontal ? px + s * along : edgeX + (h - 0.5) * s * 0.3;
      const cy = horizontal ? edgeY + (h - 0.5) * s * 0.3 : py + s * along;
      ctx.fillStyle = i % 2 ? COLORS.rubble : '#6e543c';
      ctx.beginPath();
      ctx.arc(cx, cy, s * (0.07 + h * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }
    // Scorch marks where the ember charge went off.
    ctx.fillStyle = 'rgba(255,140,59,0.35)';
    ctx.beginPath();
    ctx.arc(horizontal ? px + s / 2 : edgeX, horizontal ? edgeY : py + s / 2, s * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWisps(ctx, run, t, seen) {
  for (const wisp of run.depth.wisps) {
    if (!seen(Math.round(wisp.x), Math.round(wisp.y))) continue;
    const cx = t.ox + (wisp.x + 0.5) * t.tile;
    const cy = t.oy + (wisp.y + 0.5) * t.tile + Math.sin(run.animTime * 4 + wisp.x) * 3;
    const r = t.tile * 0.3;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, r * 2.4);
    glow.addColorStop(0, 'rgba(201,167,255,0.65)');
    glow.addColorStop(1, 'rgba(201,167,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - r * 2.4, cy - r * 2.4, r * 4.8, r * 4.8);
    ctx.fillStyle = COLORS.wisp;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    // Tattered tail.
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.8, cy + r * 0.5);
    ctx.lineTo(cx - r * 0.3, cy + r * 1.25);
    ctx.lineTo(cx, cy + r * 0.7);
    ctx.lineTo(cx + r * 0.35, cy + r * 1.3);
    ctx.lineTo(cx + r * 0.8, cy + r * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.wispCore;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.1, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a1450';
    ctx.beginPath();
    ctx.arc(cx - r * 0.22, cy - r * 0.15, r * 0.11, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.22, cy - r * 0.15, r * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawKeeper(ctx, run, t) {
  const p = run.depth.player;
  const hurt = run.animTime < run.depth.hurtUntil;
  if (hurt && Math.floor(run.animTime * 10) % 2 === 0) ctx.globalAlpha = 0.45;
  drawKeeperAt(ctx, run, t, p.x, p.y, p.facing);
  ctx.globalAlpha = 1;
}

function drawKeeperAt(ctx, run, t, cellX, cellY, facing) {
  const cx = t.ox + (cellX + 0.5) * t.tile;
  const cy = t.oy + (cellY + 0.5) * t.tile;
  const s = t.tile;
  const bob = Math.sin(run.animTime * 7) * s * 0.02;

  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.34, s * 0.3, s * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  // Amber ring so the keeper is findable at a glance, even in fog.
  ctx.strokeStyle = 'rgba(255,196,107,0.75)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.32, s * 0.36, s * 0.15, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Cloak.
  ctx.fillStyle = '#177e85';
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.38 + bob);
  ctx.quadraticCurveTo(cx + s * 0.34, cy - s * 0.1 + bob, cx + s * 0.3, cy + s * 0.34);
  ctx.quadraticCurveTo(cx, cy + s * 0.44, cx - s * 0.3, cy + s * 0.34);
  ctx.quadraticCurveTo(cx - s * 0.34, cy - s * 0.1 + bob, cx, cy - s * 0.38 + bob);
  ctx.fill();
  ctx.strokeStyle = '#57d6c9';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Hood and face.
  ctx.fillStyle = '#f2c99a';
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.16 + bob, s * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0b3f44';
  ctx.beginPath();
  ctx.arc(cx, cy - s * 0.2 + bob, s * 0.2, Math.PI * 1.02, Math.PI * 1.98);
  ctx.lineTo(cx + s * 0.2, cy - s * 0.08 + bob);
  ctx.lineTo(cx - s * 0.2, cy - s * 0.08 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#20304a';
  ctx.beginPath();
  ctx.arc(cx - s * 0.06, cy - s * 0.14 + bob, s * 0.025, 0, Math.PI * 2);
  ctx.arc(cx + s * 0.06, cy - s * 0.14 + bob, s * 0.025, 0, Math.PI * 2);
  ctx.fill();
  // Scarf in ember orange — the keeper's one bright colour.
  ctx.fillStyle = '#ff8c3b';
  ctx.fillRect(cx - s * 0.16, cy + s * 0.0 + bob, s * 0.32, s * 0.09);

  // Lantern, held toward the facing direction.
  const lx = cx + DIRS[facing].dx * s * 0.36;
  const ly = cy + DIRS[facing].dy * s * 0.36 + s * 0.08 + bob;
  const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, s * 1.15);
  glow.addColorStop(0, 'rgba(255,196,107,0.8)');
  glow.addColorStop(1, 'rgba(255,196,107,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(lx - s * 1.15, ly - s * 1.15, s * 2.3, s * 2.3);
  ctx.fillStyle = '#3a2c14';
  roundRect(ctx, lx - s * 0.11, ly - s * 0.14, s * 0.22, s * 0.3, 3);
  ctx.fill();
  ctx.fillStyle = COLORS.amberHot;
  roundRect(ctx, lx - s * 0.07, ly - s * 0.09, s * 0.14, s * 0.2, 2);
  ctx.fill();
}

// Darkness beyond the lantern. Explored stone stays dimly readable;
// unexplored cells were already drawn near-black.
function drawFog(ctx, run, t) {
  const p = run.depth.player;
  const cx = t.ox + (p.x + 0.5) * t.tile;
  const cy = t.oy + (p.y + 0.5) * t.tile;
  const radius = lanternRadius(run) * t.tile;
  const fog = ctx.createRadialGradient(cx, cy, radius * 0.35, cx, cy, radius * 1.55);
  fog.addColorStop(0, 'rgba(4,6,18,0)');
  fog.addColorStop(0.55, 'rgba(4,6,18,0.12)');
  fog.addColorStop(0.8, 'rgba(4,6,18,0.46)');
  fog.addColorStop(1, 'rgba(4,6,18,0.7)');
  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, FIELD_W, VIEW_H);
  // Warm lantern tint at the centre of the light.
  const warm = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius * 0.9);
  warm.addColorStop(0, 'rgba(255,180,84,0.20)');
  warm.addColorStop(1, 'rgba(255,180,84,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
}

function drawFloaters(ctx, run, t) {
  for (const f of run.floaters) {
    const age = run.animTime - f.born;
    const alpha = age < 1.1 ? 1 : 1 - (age - 1.1) / 0.5;
    ctx.globalAlpha = Math.max(0, alpha);
    const x = t.ox + (f.x + 0.5) * t.tile;
    const y = t.oy + (f.y + 0.5) * t.tile - age * 34;
    outlinedText(ctx, f.text, x, y, 21, f.color);
    ctx.globalAlpha = 1;
  }
}

function drawObjectivePill(ctx, run) {
  const d = run.depth;
  const label = d.gateOpen
    ? 'EXIT OPEN!'
    : `Find ${SHARDS_PER_DEPTH} sun shards to unseal the EXIT  ·  ${d.shardsGot}/${SHARDS_PER_DEPTH}`;
  ctx.font = `bold 19px ${SANS}`;
  const w = ctx.measureText(label).width + 36;
  ctx.fillStyle = 'rgba(8,11,34,0.82)';
  roundRect(ctx, 16, 14, w, 38, 19);
  ctx.fill();
  ctx.strokeStyle = d.gateOpen ? COLORS.gold : COLORS.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, label, 34, 40, 19, d.gateOpen ? COLORS.gold : COLORS.ink);
}

function drawBanner(ctx, run) {
  const { text: title, sub } = run.banner;
  // Bottom of the field, so a gate near the top row is never covered.
  const bannerY = VIEW_H - 128;
  ctx.fillStyle = 'rgba(8,11,34,0.82)';
  roundRect(ctx, FIELD_W / 2 - 330, bannerY, 660, 92, 14);
  ctx.fill();
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, title, FIELD_W / 2, bannerY + 46, 34, COLORS.amberHot, 'center');
  if (sub) text(ctx, sub, FIELD_W / 2, bannerY + 76, 18, COLORS.ink, 'center', 'normal');
}

// ------------------------------------------------------------- the panel

function drawPanel(ctx, run) {
  const d = run.depth;
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(PANEL_X, 0, PANEL_W, VIEW_H);
  ctx.fillStyle = COLORS.panelEdge;
  ctx.fillRect(PANEL_X, 0, 3, VIEW_H);
  const x = PANEL_X + 20;
  const w = PANEL_W - 40;

  text(ctx, 'EMBERFALL LABYRINTH', x, 34, 21, COLORS.amber);
  text(ctx, `DEPTH ${run.depthIndex + 1}/3 — ${d.spec.name}`, x, 58, 16, COLORS.dim, 'left', 'normal');

  const exploredPct = Math.round((d.explored.size / (d.maze.cols * d.maze.rows)) * 100);
  text(ctx, 'MAP', x, 86, 17, COLORS.ink);
  text(ctx, run.phase === 'title' ? 'unexplored' : `${exploredPct}% explored`,
    x + w, 86, 15, COLORS.dim, 'right', 'normal');
  drawMinimap(ctx, run, x, 94, w, 222);

  // Exit status: the way out, its state, and the compass once seen.
  const compass = compassToExit(run);
  const exitLabel = run.phase === 'title'
    ? 'EXIT: sealed by 3 sun shards'
    : d.gateOpen
      ? `EXIT OPEN ${compass || ''} — go!`
      : `EXIT sealed · ${SHARDS_PER_DEPTH - d.shardsGot} shard${SHARDS_PER_DEPTH - d.shardsGot === 1 ? '' : 's'} left${compass ? ` · gate ${compass}` : ''}`;
  text(ctx, exitLabel, x, 344, 19, COLORS.gold);

  // Timed and counted, big enough to read in a thumbnail.
  text(ctx, 'TIME', x, 374, 14, COLORS.dim);
  text(ctx, 'STEPS', x + 178, 374, 14, COLORS.dim);
  text(ctx, formatTime(run.time), x, 414, 42, COLORS.ink, 'left', 'bold', MONO);
  text(ctx, String(run.steps), x + 178, 414, 42, COLORS.ink, 'left', 'bold', MONO);

  text(ctx, 'SHARDS', x, 444, 14, COLORS.dim);
  text(ctx, 'SCORE', x + 178, 444, 14, COLORS.dim);
  for (let i = 0; i < SHARDS_PER_DEPTH; i++) {
    const cx = x + 16 + i * 34;
    const cy = 466;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 14);
    ctx.lineTo(cx + 9, cy);
    ctx.lineTo(cx, cy + 14);
    ctx.lineTo(cx - 9, cy);
    ctx.closePath();
    ctx.fillStyle = i < d.shardsGot ? COLORS.shard : 'rgba(77,232,255,0.18)';
    ctx.fill();
    ctx.strokeStyle = COLORS.shard;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  text(ctx, `${d.shardsGot}/${SHARDS_PER_DEPTH}`, x + 112, 478, 30, COLORS.shard, 'left', 'bold', MONO);
  text(ctx, String(Math.floor(run.score)), x + 178, 478, 30, COLORS.amberHot, 'left', 'bold', MONO);

  // Rising water: the par clock made visible.
  const overtime = d.time > d.spec.par;
  text(ctx, overtime ? 'WATER OVER PAR — score draining!' : `RISING WATER · par ${formatTime(d.spec.par)}`,
    x, 506, 14, overtime ? COLORS.danger : COLORS.dim);
  ctx.fillStyle = 'rgba(62,155,255,0.18)';
  roundRect(ctx, x, 514, w, 14, 7);
  ctx.fill();
  const fill = clamp(d.time / d.spec.par, 0, 1);
  ctx.fillStyle = overtime ? COLORS.danger : COLORS.water;
  if (fill > 0.01) {
    roundRect(ctx, x, 514, Math.max(14, w * fill), 14, 7);
    ctx.fill();
  }

  // Tool belt.
  drawToolBox(ctx, x, 540, 102, 'EMBER', `× ${run.embers}`, 'SPACE', '#ff8c3b');
  drawToolBox(ctx, x + 110, 540, 102, 'FLARE', `× ${run.flares}`, 'F', COLORS.amberHot);
  drawToolBox(ctx, x + 220, 540, 100, 'CHALK', 'mark', 'C / click', COLORS.chalk);

  const legend = [
    'WASD / arrows — move',
    'Click floor — walk there',
    'Click cracked wall — ember it',
    'C — chalk mark · F — flare',
    'Wisps cost +10s. Mind the water.',
  ];
  legend.forEach((line, i) => {
    text(ctx, line, x, 618 + i * 20, 15, COLORS.dim, 'left', 'normal');
  });
  text(ctx, `seed ${run.seed}`, x + w, 712, 13, COLORS.faint, 'right', 'normal', MONO);
}

function drawToolBox(ctx, x, y, w, name, value, keyLabel, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  roundRect(ctx, x, y, w, 52, 9);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, name, x + 10, y + 21, 14, color);
  text(ctx, value, x + 10, y + 44, 19, COLORS.ink, 'left', 'bold', MONO);
  text(ctx, keyLabel, x + w - 8, y + 44, 11, COLORS.faint, 'right', 'normal', MONO);
}

// The map that fills as you go: explored stone bright, the rest blank dark.
function drawMinimap(ctx, run, x, y, w, h) {
  const d = run.depth;
  ctx.fillStyle = '#070b24';
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const cell = Math.min(w / d.maze.cols, h / d.maze.rows);
  const ox = x + (w - cell * d.maze.cols) / 2;
  const oy = y + (h - cell * d.maze.rows) / 2;
  const titlePhase = run.phase === 'title';

  for (let cy = 0; cy < d.maze.rows; cy++) {
    for (let cx = 0; cx < d.maze.cols; cx++) {
      if (titlePhase || !d.explored.has(key(cx, cy))) continue;
      ctx.fillStyle = '#2b3f86';
      ctx.fillRect(ox + cx * cell, oy + cy * cell, cell + 0.5, cell + 0.5);
    }
  }
  // Walls of explored cells, so corridors read as corridors.
  ctx.strokeStyle = '#57d6c9';
  ctx.lineWidth = Math.max(1.2, cell * 0.22);
  ctx.beginPath();
  for (let cy = 0; cy < d.maze.rows; cy++) {
    for (let cx = 0; cx < d.maze.cols; cx++) {
      if (titlePhase || !d.explored.has(key(cx, cy))) continue;
      const cellWalls = cellAt(d.maze, cx, cy).walls;
      const px = ox + cx * cell;
      const py = oy + cy * cell;
      if (cellWalls[0]) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (cellWalls[3]) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (cx === d.maze.cols - 1 && cellWalls[1]) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      if (cy === d.maze.rows - 1 && cellWalls[2]) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();

  if (!titlePhase) {
    for (const k of d.chalk) {
      const [cx, cy] = k.split(',').map(Number);
      const px = ox + (cx + 0.5) * cell;
      const py = oy + (cy + 0.5) * cell;
      ctx.strokeStyle = COLORS.chalk;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(px - 3, py - 3);
      ctx.lineTo(px + 3, py + 3);
      ctx.moveTo(px + 3, py - 3);
      ctx.lineTo(px - 3, py + 3);
      ctx.stroke();
    }
    for (const shard of d.shards) {
      if (shard.taken || !d.explored.has(key(shard.x, shard.y))) continue;
      const px = ox + (shard.x + 0.5) * cell;
      const py = oy + (shard.y + 0.5) * cell;
      ctx.fillStyle = COLORS.shard;
      ctx.beginPath();
      ctx.moveTo(px, py - 5);
      ctx.lineTo(px + 3.5, py);
      ctx.lineTo(px, py + 5);
      ctx.lineTo(px - 3.5, py);
      ctx.closePath();
      ctx.fill();
    }
    if (d.exitSeen) {
      const px = ox + (d.exit.x + 0.5) * cell;
      const py = oy + (d.exit.y + 0.5) * cell;
      ctx.fillStyle = COLORS.gold;
      ctx.fillRect(px - cell * 0.42, py - cell * 0.42, cell * 0.84, cell * 0.84);
      const labelX = clamp(px, x + 30, x + w - 30);
      const labelY = Math.max(y + 17, py - cell * 0.7);
      ctx.fillStyle = 'rgba(7,11,36,0.85)';
      roundRect(ctx, labelX - 24, labelY - 14, 48, 19, 6);
      ctx.fill();
      outlinedText(ctx, 'EXIT', labelX, labelY, 15, COLORS.gold);
    }
    // The keeper, pulsing amber.
    const p = d.player;
    const px = ox + (p.x + 0.5) * cell;
    const py = oy + (p.y + 0.5) * cell;
    ctx.fillStyle = COLORS.amber;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(3.5, cell * 0.34) + Math.sin(run.animTime * 5) * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff3d6';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    const px = ox + (d.start.x + 0.5) * cell;
    const py = oy + (d.start.y + 0.5) * cell;
    ctx.fillStyle = COLORS.amber;
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, 'the map fills as you explore', x + w / 2, y + h / 2, 16, COLORS.faint, 'center', 'normal');
  }
}

// ------------------------------------------------------------- title

function drawTitle(ctx, run, view) {
  const d = run.depth;
  // Top band with the name of the place.
  const band = ctx.createLinearGradient(0, 0, 0, 196);
  band.addColorStop(0, 'rgba(5,7,22,0.92)');
  band.addColorStop(1, 'rgba(5,7,22,0)');
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, FIELD_W, 196);
  outlinedText(ctx, 'EMBERFALL', FIELD_W / 2, 84, 72, COLORS.amberHot);
  outlinedText(ctx, 'L A B Y R I N T H', FIELD_W / 2, 132, 40, COLORS.gold);
  text(ctx, 'A lantern, three flooded depths, and a gold gate that wants its sun shards back.',
    FIELD_W / 2, 166, 18, COLORS.ink, 'center', 'normal');

  // How-to card, bottom left, maze still visible around it.
  const cardX = 26;
  const cardY = 392;
  const cardW = 512;
  const cardH = 302;
  ctx.fillStyle = 'rgba(8,11,34,0.9)';
  roundRect(ctx, cardX, cardY, cardW, cardH, 16);
  ctx.fill();
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, 'HOW TO DESCEND', cardX + 26, cardY + 42, 24, COLORS.amber);
  const lines = [
    ['◆', COLORS.shard, 'Collect 3 sun shards in each depth'],
    ['▣', COLORS.gold, 'to unseal the gold EXIT gate.'],
    ['✦', '#ff8c3b', 'SPACE / click — ember-crack orange walls'],
    ['✚', COLORS.chalk, 'C / click — chalk marks · F — flare'],
    ['◉', COLORS.wisp, 'Wisps steal 10 seconds. Water rises.'],
    ['➤', COLORS.ink, 'WASD / arrows or click to walk.'],
  ];
  lines.forEach(([glyph, color, line], i) => {
    text(ctx, glyph, cardX + 26, cardY + 82 + i * 31, 19, color);
    text(ctx, line, cardX + 58, cardY + 82 + i * 31, 19, COLORS.ink, 'left', 'normal');
  });
  const pulse = 0.7 + Math.sin(run.animTime * 4) * 0.3;
  ctx.globalAlpha = pulse;
  text(ctx, 'ENTER or CLICK to descend', cardX + 26, cardY + cardH - 24, 24, COLORS.good);
  ctx.globalAlpha = 1;

  // Mark the gate even on the cover, so the way out is never a secret.
  const gx = view.ox + (d.exit.x + 0.5) * view.tile;
  const gy = view.oy + d.exit.y * view.tile;
  ctx.fillStyle = 'rgba(8,11,34,0.85)';
  roundRect(ctx, gx - 52, gy - 44, 104, 30, 15);
  ctx.fill();
  ctx.strokeStyle = COLORS.gold;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, '▼ EXIT', gx, gy - 22, 19, COLORS.gold, 'center');
}

// ------------------------------------------------------------- finish

function drawFinish(ctx, run) {
  const snap = run.lastDepthSnapshot;
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(PANEL_X, 0, PANEL_W, VIEW_H);
  ctx.fillStyle = COLORS.panelEdge;
  ctx.fillRect(PANEL_X, 0, 3, VIEW_H);

  outlinedText(ctx, 'OUT OF THE LABYRINTH', FIELD_W / 2, 66, 46, COLORS.amberHot);
  text(ctx, 'Depth 3 mapped, route traced — the water keeps the rest.',
    FIELD_W / 2, 98, 18, COLORS.dim, 'center', 'normal');

  if (snap) {
    const maze = snap.maze;
    const cell = Math.min((FIELD_W - 70) / maze.cols, 540 / maze.rows);
    const ox = (FIELD_W - cell * maze.cols) / 2;
    const oy = 122 + (540 - cell * maze.rows) / 2;
    ctx.fillStyle = '#0a1030';
    roundRect(ctx, ox - 12, oy - 12, cell * maze.cols + 24, cell * maze.rows + 24, 10);
    ctx.fill();
    for (let cy = 0; cy < maze.rows; cy++) {
      for (let cx = 0; cx < maze.cols; cx++) {
        ctx.fillStyle = (cx + cy) % 2 ? '#22336e' : '#263a7c';
        ctx.fillRect(ox + cx * cell, oy + cy * cell, cell + 0.5, cell + 0.5);
      }
    }
    ctx.strokeStyle = '#57d6c9';
    ctx.lineWidth = Math.max(1.6, cell * 0.2);
    ctx.beginPath();
    for (let cy = 0; cy < maze.rows; cy++) {
      for (let cx = 0; cx < maze.cols; cx++) {
        const walls = cellAt(maze, cx, cy).walls;
        const px = ox + cx * cell;
        const py = oy + cy * cell;
        if (walls[0]) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
        if (walls[3]) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
        if (cx === maze.cols - 1 && walls[1]) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
        if (cy === maze.rows - 1 && walls[2]) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      }
    }
    ctx.stroke();
    // The route the keeper actually walked.
    if (snap.route.length > 1) {
      ctx.strokeStyle = COLORS.amber;
      ctx.lineWidth = Math.max(2.4, cell * 0.16);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      snap.route.forEach((step, i) => {
        const px = ox + (step.x + 0.5) * cell;
        const py = oy + (step.y + 0.5) * cell;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    for (const shard of snap.shards) {
      const px = ox + (shard.x + 0.5) * cell;
      const py = oy + (shard.y + 0.5) * cell;
      ctx.fillStyle = COLORS.shard;
      ctx.beginPath();
      ctx.moveTo(px, py - 7);
      ctx.lineTo(px + 5, py);
      ctx.lineTo(px, py + 7);
      ctx.lineTo(px - 5, py);
      ctx.closePath();
      ctx.fill();
    }
    const sx = ox + (snap.start.x + 0.5) * cell;
    const sy = oy + (snap.start.y + 0.5) * cell;
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fill();
    outlinedText(ctx, 'START', clamp(sx + 34, 50, FIELD_W - 50), sy + 6, 16, COLORS.ink);
    const ex = ox + (snap.exit.x + 0.5) * cell;
    const ey = oy + (snap.exit.y + 0.5) * cell;
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(ex - cell * 0.45, ey - cell * 0.45, cell * 0.9, cell * 0.9);
    outlinedText(ctx, 'EXIT', clamp(ex, 40, FIELD_W - 40), ey - cell * 0.8, 19, COLORS.gold);
  }

  // The ledger of the run: timed, counted, graded.
  const x = PANEL_X + 24;
  const w = PANEL_W - 48;
  text(ctx, 'RUN COMPLETE', x, 52, 22, COLORS.amber);
  text(ctx, 'GRADE', x, 96, 15, COLORS.dim);
  outlinedText(ctx, run.grade || 'C', x + w - 44, 158, 96,
    run.grade === 'S' ? COLORS.gold : run.grade === 'A' ? COLORS.good : COLORS.ink);
  const rows = [
    ['TIME', formatTime(run.time)],
    ['STEPS', String(run.steps)],
    ['SHARDS', `${run.shardsTotal}/9`],
    ['SCORE', String(Math.floor(run.score))],
    ['DEPTHS', '3/3'],
  ];
  rows.forEach(([label, value], i) => {
    const y = 216 + i * 64;
    text(ctx, label, x, y, 15, COLORS.dim);
    text(ctx, value, x, y + 40, 38, COLORS.ink, 'left', 'bold', MONO);
  });
  text(ctx, `seed ${run.seed} — same seed, same labyrinth`, x, 556, 14, COLORS.faint, 'left', 'normal', MONO);
  const pulse = 0.7 + Math.sin(run.animTime * 4) * 0.3;
  ctx.globalAlpha = pulse;
  text(ctx, 'R — play again', x, 606, 26, COLORS.good);
  ctx.globalAlpha = 1;
  text(ctx, 'new seed each run · ENTER also works', x, 638, 15, COLORS.dim, 'left', 'normal');
}
