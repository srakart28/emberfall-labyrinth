// A tiny static server for playing Emberfall Labyrinth locally:
//   node serve.ts [port]
// Serves game/ only, with the handful of content types the game uses.
// The game itself needs no server — opening game/index.html also works —
// but module scripts are happier over http while developing.

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), 'game');
const port = Number(process.argv[2]) || 8123;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
};

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = join(root, normalize(rel));
  if (!filePath.startsWith(root) || !existsSync(filePath) || !statSync(filePath).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found in the labyrinth');
    return;
  }
  res.writeHead(200, {
    'content-type': TYPES[extname(filePath)] || 'application/octet-stream',
    'cache-control': 'no-store',
  });
  res.end(readFileSync(filePath));
});

server.listen(port, () => {
  console.log(`Emberfall Labyrinth at http://localhost:${port}/  (Ctrl+C to surface)`);
});
