// Emberfall Labyrinth — hand-in program.
//
// Copies the playable game and its screenshots from this repository into
// the output directory (MAKEFUN_OUTPUT_DIR outside the grader, /output
// inside it), then writes dossier.json with the kit's buildDossier so the
// judges see exactly the sources and renders that ship.
//
// The output directory is emptied entry by entry, never removed itself:
// the grader owns that directory and may have it mounted.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function emptyDirectory(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function copyTree(name: string): void {
  const from = join(repoRoot, name);
  if (!existsSync(from)) {
    throw new Error(`missing ${name}/ next to main.ts — the entry is incomplete`);
  }
  cpSync(from, join(outputDir, name), { recursive: true });
}

emptyDirectory(outputDir);
copyTree('game');
copyTree('screenshots');

const dossier = buildDossier(outputDir, CAPS);
writeFileSync(join(outputDir, 'dossier.json'), dossier);

const shots = readdirSync(join(outputDir, 'screenshots')).sort();
console.log(`Emberfall Labyrinth handed in: game/ + ${shots.length} screenshots (${shots.join(', ')})`);
console.log(`dossier.json written (${dossier.length} bytes) to ${outputDir}`);
