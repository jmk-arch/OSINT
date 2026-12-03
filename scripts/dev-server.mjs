import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLocalEnv } from '../server/env.js';
import { sendJson, fail } from '../server/http.js';

const root = new URL('../', import.meta.url);
await loadLocalEnv(root);
const publicRoot = path.resolve(fileURLToPath(new URL('public/', root)));
const vercelConfiguration = JSON.parse(await readFile(new URL('vercel.json', root), 'utf8'));
const globalHeaders = vercelConfiguration.headers?.find((entry) => entry.source === '/(.*)')?.headers || [];
const portFlag = process.argv.indexOf('--port');
const port = Number(portFlag >= 0 ? process.argv[portFlag + 1] : process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.woff2': 'font/woff2' };
const routes = new Map([
  ['/api/config', (await import('../api/config.js')).default],
  ['/api/health', (await import('../api/health.js')).default],
  ['/api/session', (await import('../api/session.js')).default],
  ['/api/search', (await import('../api/search.js')).default],
  ['/api/lookup', (await import('../api/lookup.js')).default],
]);

const server = http.createServer(async (req, res) => {
  try {
    // Preview the same security policy used on Vercel, including CSP.
    for (const header of globalHeaders) res.setHeader(header.key, header.value);
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (routes.has(pathname)) return await routes.get(pathname)(req, res);
    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'API를 찾을 수 없습니다.', code: 'NOT_FOUND' });
    if (!['GET', 'HEAD'].includes(req.method)) return sendJson(res, 405, { error: '지원하지 않는 요청 방식입니다.' });
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const filename = path.resolve(publicRoot, relative);
    if (!filename.startsWith(`${publicRoot}${path.sep}`) || relative.split(/[\\/]/).some((part) => part.startsWith('.'))) return sendJson(res, 404, { error: '파일을 찾을 수 없습니다.' });
    let data;
    try {
      if (!(await stat(filename)).isFile()) throw new Error();
      data = await readFile(filename);
    } catch { return sendJson(res, 404, { error: '파일을 찾을 수 없습니다.' }); }
    res.statusCode = 200;
    res.setHeader('Content-Type', mime[path.extname(filename)] || 'application/octet-stream');
    res.setHeader('Content-Length', data.length);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch (error) {
    if (error instanceof URIError) return sendJson(res, 400, { error: '올바르지 않은 경로입니다.' });
    fail(res, error);
  }
});

server.headersTimeout = 15000;
server.requestTimeout = 20000;
server.listen(port, '0.0.0.0', () => process.stdout.write(`TRACEFIELD ready on http://localhost:${port}\n`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
