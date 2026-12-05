#!/usr/bin/env node
// A static file server for the performance budgets (P0-41 slice 2): serves a built site on the
// loopback address, nothing else. Usage: node tools/budget/serve.mjs <dist-dir> <port>.
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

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

// The files are listed once, at start. A request is answered only from that list, so no part of
// a request ever reaches the file system as a path.
const files = new Map();
const list = (dir, prefix) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const url = `${prefix}${entry.name}`;
    if (entry.isDirectory()) list(join(dir, entry.name), `${url}/`);
    else {
      files.set(url, join(dir, entry.name));
      if (entry.name === 'index.html') files.set(prefix, join(dir, entry.name));
    }
  }
};
list(dist, '/');

createServer((req, res) => {
  const url = (req.url ?? '/').split('?')[0];
  const file = files.get(url.replace(/%[0-9a-f]{2}/gi, (m) => decodeURIComponent(m)));
  if (file === undefined) {
    res.statusCode = 404;
    res.end();
    return;
  }
  res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  res.end(readFileSync(file));
}).listen(port, '127.0.0.1');
