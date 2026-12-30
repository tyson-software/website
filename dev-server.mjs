import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { POST as waitlistPost, OPTIONS as waitlistOptions } from './api/waitlist.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function buildHeaders(nodeHeaders) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(nodeHeaders || {})) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      value.forEach((v) => headers.append(key, v));
    } else {
      headers.set(key, String(value));
    }
  }
  return headers;
}

export function createDevServer({ quiet = false } = {}) {
  return http.createServer(async (req, res) => {
    const log = (status) => {
      if (!quiet) console.log(`[dev] ${req.method} ${req.url} -> ${status}`);
    };

    try {
      const url = new URL(req.url || '/', `http://localhost:${PORT}`);

      if (url.pathname === '/api/waitlist') {
        if (req.method === 'OPTIONS') {
          const webRes = await waitlistOptions();
          res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
          res.end();
          log(webRes.status);
          return;
        }
        if (req.method === 'POST') {
          const bodyBuf = await readBody(req);
          const headers = buildHeaders(req.headers);
          if (!headers.has('x-real-ip') && !headers.has('x-forwarded-for') && req.socket?.remoteAddress) {
            headers.set('x-forwarded-for', req.socket.remoteAddress);
          }
          const webReq = new Request(url.toString(), {
            method: 'POST',
            headers,
            body: bodyBuf,
          });
          const webRes = await waitlistPost(webReq);
          const outBuf = Buffer.from(await webRes.arrayBuffer());
          res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
          res.end(outBuf);
          log(webRes.status);
          return;
        }
        res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
        log(405);
        return;
      }

      const requestPath =
        url.pathname === '/'
          ? '/index.html'
          : url.pathname === '/favicon.ico'
            ? '/assets/favicon.ico'
            : url.pathname;
      const cleanPath = decodeURIComponent(requestPath);
      let resolved = path.resolve(__dirname, `.${cleanPath}`);
      if (resolved !== __dirname && !resolved.startsWith(`${__dirname}${path.sep}`)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        log(403);
        return;
      }

      let file;
      try {
        file = await fs.readFile(resolved);
      } catch (err) {
        if (err?.code === 'ENOENT' && !path.extname(resolved)) {
          resolved = `${resolved}.html`;
          file = await fs.readFile(resolved);
        } else {
          throw err;
        }
      }
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(file);
      log(200);
    } catch (err) {
      if (err?.code === 'ENOENT') {
        try {
          const notFound = await fs.readFile(path.join(__dirname, '404.html'));
          res.writeHead(404, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
          });
          res.end(notFound);
        } catch {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
        }
        log(404);
        return;
      }
      console.error('[dev] Server error:', err);
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal server error');
      log(500);
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createDevServer();
  server.listen(PORT, () => {
    console.log(`Tyson Software local preview running at http://localhost:${PORT}`);
  });
}
