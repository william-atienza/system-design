#!/usr/bin/env node
// A static file server for the performance budgets (P0-41 slice 2): serves a built site on the
// loopback address, nothing else. Usage: node tools/budget/serve.mjs <dist-dir> <port>.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? '');
const port = Number(process.argv[3]);
if (!existsSync(dist) || !Number.isInteger(port)) {
  console.error('usage: serve.mjs <dist-dir> <port>');
  process.exit(2);
}
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
  let file = normalize(join(dist, path));
  if (!file.startsWith(dist)) {
    res.statusCode = 403;
    res.end();
    return;
  }
  if (path.endsWith('/')) file = join(file, 'index.html');
  if (!existsSync(file) || statSync(file).isDirectory()) {
    res.statusCode = 404;
    res.end();
    return;
  }
  res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  res.end(readFileSync(file));
}).listen(port, '127.0.0.1');
