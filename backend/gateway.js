'use strict';

const http = require('node:http');

const HOST = process.env.GATEWAY_HOST || '127.0.0.1';
const PORT = Number(process.env.NODE_BACKEND_PORT || 4174);
const FASTAPI_PORT = Number(process.env.FASTAPI_PORT || 4175);
const MAX_BODY_BYTES = 32 * 1024;

function json(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}

function forward(req, res) {
  if (!req.url?.startsWith('/api/')) {
    json(res, 404, { error: 'Route not found.' });
    return;
  }
  const statedLength = Number(req.headers['content-length'] || 0);
  if (statedLength > MAX_BODY_BYTES) {
    json(res, 413, { error: 'Request body is too large.' });
    req.resume();
    return;
  }
  const upstream = http.request({
    hostname: '127.0.0.1',
    port: FASTAPI_PORT,
    path: req.url,
    method: req.method,
    headers: {
      'content-type': req.headers['content-type'] || 'application/json',
      accept: req.headers.accept || 'application/json',
    },
    timeout: 60000,
  }, (response) => {
    res.writeHead(response.statusCode || 502, {
      'Content-Type': response.headers['content-type'] || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    response.pipe(res);
  });
  let bytes = 0;
  req.on('data', (chunk) => {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) {
      upstream.destroy();
      json(res, 413, { error: 'Request body is too large.' });
      req.destroy();
      return;
    }
    upstream.write(chunk);
  });
  req.on('end', () => upstream.end());
  upstream.on('timeout', () => upstream.destroy(new Error('upstream timeout')));
  upstream.on('error', () => {
    if (!res.headersSent) json(res, 502, { error: 'FastAPI is not available. Start ClearDay from the project root.' });
  });
}

const server = http.createServer((req, res) => forward(req, res));
server.listen(PORT, HOST, () => console.log(`ClearDay Node.js gateway listening on http://${HOST}:${PORT}`));
process.on('SIGINT', () => server.close(() => process.exit(0)));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
