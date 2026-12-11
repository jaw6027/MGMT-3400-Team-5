import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAccountApi } from './account-api.js';

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const buildPath = fileURLToPath(new URL('../dist', import.meta.url));
let buildDirectory;
try {
  buildDirectory = await realpath(buildPath);
  await stat(resolve(buildDirectory, 'index.html'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  console.error('Run npm run build before starting CraftNDetail.');
  process.exit(1);
}

const databasePath = resolve(process.env.CND_DATABASE || '.data/craftndetail.sqlite');
if (databasePath.startsWith(buildDirectory + sep)) {
  throw new Error('Set CND_DATABASE to a location outside the public dist directory.');
}
const secureCookies = process.env.CND_SECURE_COOKIES === '1'
  || process.env.CND_ORIGIN?.startsWith('https://');
const api = createAccountApi({ secureCookies });

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

async function serveBuild(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return sendText(res, 405, 'Method not allowed');
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return sendText(res, 400, 'Invalid request path');
  }
  if (pathname.includes('\\') || pathname.includes('\0')
      || pathname.split('/').some(part => part.startsWith('.'))) {
    return sendText(res, 404, 'Page not found');
  }
  const requestedPath = resolve(buildDirectory, '.' + pathname);
  try {
    let filename = await realpath(requestedPath);
    if (filename !== buildDirectory && !filename.startsWith(buildDirectory + sep)) {
      return sendText(res, 404, 'Page not found');
    }
    let info = await stat(filename);
    if (info.isDirectory()) {
      filename = await realpath(resolve(filename, 'index.html'));
      info = await stat(filename);
    }
    if (!info.isFile() || !filename.startsWith(buildDirectory + sep)) {
      return sendText(res, 404, 'Page not found');
    }
    res.writeHead(200, {
      'Content-Type': contentTypes[extname(filename)] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(filename);
    stream.on('error', () => res.destroy());
    res.once('close', () => stream.destroy());
    stream.pipe(res);
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return sendText(res, 404, 'Page not found');
    console.error('Unable to serve the CraftNDetail build:', error);
    sendText(res, 500, 'Unable to load this page');
  }
}

const server = createServer(async (req, res) => {
  try {
    await api(req, res, () => serveBuild(req, res));
  } catch (error) {
    console.error('Unable to handle a CraftNDetail request:', error);
    if (res.headersSent) res.destroy();
    else sendText(res, 500, 'Unable to complete this request');
  }
});
server.once('close', () => api.close?.());
server.listen(Number(process.env.CND_PORT ?? 4173), process.env.CND_HOST || '127.0.0.1', () => {
  const { address, port } = server.address();
  console.log(`CraftNDetail is listening on http://${address.includes(':') ? `[${address}]` : address}:${port}`);
});
