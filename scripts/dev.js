// Local stand-in for Netlify: serves public/ and runs the function behind /api/.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import api from '../netlify/functions/api.js';

const root = new URL('../public/', import.meta.url).pathname;
const headerLines = (await readFile(join(root, '_headers'), 'utf8')).matchAll(/^\s+([\w-]+): (.+)$/gm);
const shared = Object.fromEntries([...headerLines].map(([, key, value]) => [key, value]));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
};

let port = Number(process.env.PORT) || 4321;
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname.startsWith('/api/')) {
    const out = await api(new Request(url, { headers: req.headers }), {});
    res.writeHead(out.status, { ...Object.fromEntries(out.headers), 'cache-control': 'no-store' });
    return res.end(await out.text());
  }
  const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname);
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { ...shared, 'content-type': types[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

// If another project already uses the port, try the next one.
const lastPort = port + 20;
server.on('error', (err) => {
  if (err.code !== 'EADDRINUSE' || port >= lastPort) throw err;
  console.log(`Port ${port} is busy, trying ${port + 1}…`);
  server.listen(++port, '127.0.0.1');
});
server.on('listening', () => console.log(`Time to Watch: http://localhost:${port}`));
server.listen(port, '127.0.0.1');
