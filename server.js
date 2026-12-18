import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
const STAGING_DIR = path.join(ROOT, '.staging');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.hdr': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.gltf': 'model/gltf+json',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
};

function safeResolve(baseDir, urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const normalized = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const resolved = path.join(baseDir, normalized);
  if (!resolved.startsWith(baseDir)) {
    return null;
  }
  return resolved;
}

export function createServer({ port = Number(process.env.PORT || 3000), serveStaging = process.env.SERVE_STAGING === '1' } = {}) {
  const server = http.createServer((req, res) => {
    const reqUrl = req.url || '/';
    const urlPath = reqUrl.split('?')[0];

    let filePath = null;
    if (urlPath.startsWith('/vendor/three/')) {
      filePath = safeResolve(THREE_DIR, urlPath.slice('/vendor/three/'.length));
    } else if (serveStaging && urlPath.startsWith('/_staging/')) {
      filePath = safeResolve(STAGING_DIR, urlPath.slice('/_staging/'.length));
    } else {
      const rel = urlPath === '/' ? 'index.html' : urlPath.slice(1);
      filePath = safeResolve(PUBLIC_DIR, rel);
    }

    if (!filePath) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const isImmutable = urlPath.startsWith('/assets/') || urlPath.startsWith('/vendor/');
      const cacheControl = isImmutable ? 'public, max-age=31536000, immutable' : 'no-cache';

      res.writeHead(200, {
        'Content-Type': mime,
        'Content-Length': stats.size,
        'Cache-Control': cacheControl,
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
      });

      fs.createReadStream(filePath).pipe(res);
    });
  });

  return {
    server,
    start() {
      return new Promise((resolve) => {
        server.listen(port, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ port: addr.port, url: `http://127.0.0.1:${addr.port}` });
        });
      });
    },
    stop() {
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = createServer();
  const { url } = await app.start();
  console.log(`Matchday Arena server running at ${url}`);
}
