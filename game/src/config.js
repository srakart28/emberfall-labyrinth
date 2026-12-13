// Emberfall Labyrinth — shared constants: layout, depths, palette, tuning.
// One place for every number the other modules agree on.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// The play field takes the left of the screen; the right strip is the
// keeper's ledger: map, clock, counters and the tool belt.
export const FIELD_W = 920;
export const PANEL_X = FIELD_W;
export const PANEL_W = VIEW_W - FIELD_W;

// Main-view tile size in pixels. The camera follows the keeper, so a tile
// can be big enough for walls, cracks and the gate to read at a glance.
export const TILE = 52;

// Three depths, each larger, loopier and more haunted than the last.
// par = the rising-water budget in seconds; past it the score drains.
export const DEPTHS = [
  { name: 'The Shallows', cols: 21, rows: 15, loops: 10, cracked: 5, wisps: 1, par: 150 },
  { name: 'The Drowned Halls', cols: 27, rows: 19, loops: 16, cracked: 7, wisps: 2, par: 210 },
  { name: 'The Ember Deep', cols: 33, rows: 23, loops: 24, cracked: 9, wisps: 3, par: 280 },
];

export const SHARDS_PER_DEPTH = 3;
export const START_EMBERS = 2;   // charges that crack a marked wall open
export const START_FLARES = 2;   // brief, wide lantern light
export const LANTERN_RADIUS = 4.4;   // cells revealed around the keeper
export const FLARE_RADIUS = 8.5;
export const FLARE_SECONDS = 6;
export const WISP_PENALTY_SECONDS = 10;
export const PLAYER_SPEED = 6.4;     // cells per second
export const WISP_SPEED = 1.7;

export const SCORE_SHARD = 500;
export const SCORE_DEPTH = 1000;
export const SCORE_PAR_BONUS_PER_SECOND = 8;
export const SCORE_OVERTIME_DRAIN_PER_SECOND = 6;
export const SCORE_LOOT = 150;

// Deep teal stone, indigo dark, amber lantern light, cyan sun shards,
// gold for the way out. The exit must be findable in a thumbnail.
export const COLORS = {
  abyss: '#070a1c',
  panel: '#0d1230',
  panelEdge: '#2a3468',
  floorA: '#16224a',
  floorB: '#131e42',
  floorSeen: '#1d2c5e',
  wall: '#1f6f78',
  wallDark: '#14454e',
  wallLight: '#3fb3ac',
  wallTop: '#57d6c9',
  crack: '#ffb347',
  rubble: '#8a6a4a',
  amber: '#ffc46b',
  amberHot: '#ffe3a3',
  shard: '#4de8ff',
  shardCore: '#e8fbff',
  gold: '#ffd23e',
  goldDark: '#b8860b',
  chalk: '#f4f1e6',
  wisp: '#c9a7ff',
  wispCore: '#f3eaff',
  danger: '#ff6b6b',
  water: '#3e9bff',
  ink: '#eef1ff',
  dim: '#9aa6d8',
  faint: '#5d6aa8',
  good: '#7dffb0',
};

// Cardinal directions in cell space. Index order matters: opposite of i is
// (i + 2) % 4, which maze generation and wall cracking both rely on.
export const DIRS = [
  { dx: 0, dy: -1, name: 'north' },
  { dx: 1, dy: 0, name: 'east' },
  { dx: 0, dy: 1, name: 'south' },
  { dx: -1, dy: 0, name: 'west' },
];

export function formatTime(seconds) {
  const total = Math.max(0, seconds);
  const minutes = Math.floor(total / 60);
  const secs = total - minutes * 60;
  const whole = Math.floor(secs);
  const tenth = Math.floor((secs - whole) * 10);
  return `${minutes}:${String(whole).padStart(2, '0')}.${tenth}`;
}
