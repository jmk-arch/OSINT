export class HttpError extends Error {
  constructor(status, message, code = 'REQUEST_ERROR') { super(message); this.status = status; this.code = code; }
}

export function sendJson(res, status, value, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Vary', 'Cookie');
  for (const [key, val] of Object.entries(headers)) res.setHeader(key, val);
  res.end(JSON.stringify(value));
}

export function fail(res, error) {
  if (error instanceof HttpError) return sendJson(res, error.status, { error: error.message, code: error.code });
  // Do not reflect upstream responses, credentials, query content or stack traces.
  return sendJson(res, 500, { error: '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.', code: 'INTERNAL_ERROR' });
}

export function allowMethod(req, methods) {
  if (!methods.includes(req.method)) throw new HttpError(405, '지원하지 않는 요청 방식입니다.', 'METHOD_NOT_ALLOWED');
}

export async function readJson(req, maxBytes = 16384) {
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new HttpError(415, 'JSON 형식으로 요청해 주세요.', 'UNSUPPORTED_CONTENT_TYPE');
  const length = Number(req.headers['content-length']);
  if (Number.isFinite(length) && length > maxBytes) throw new HttpError(413, '요청이 너무 큽니다.', 'PAYLOAD_TOO_LARGE');
  let body;
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body) || typeof req.body === 'string') body = Buffer.from(req.body);
    else {
      try { body = Buffer.from(JSON.stringify(req.body)); }
      catch { throw new HttpError(400, '올바르지 않은 JSON입니다.', 'INVALID_JSON'); }
    }
  } else {
    const parts = [];
    let size = 0;
    for await (const part of req) {
      const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
      size += chunk.length;
      if (size > maxBytes) throw new HttpError(413, '요청이 너무 큽니다.', 'PAYLOAD_TOO_LARGE');
      parts.push(chunk);
    }
    body = Buffer.concat(parts);
  }
  if (body.length > maxBytes) throw new HttpError(413, '요청이 너무 큽니다.', 'PAYLOAD_TOO_LARGE');
  try {
    const parsed = JSON.parse(body.toString('utf8'));
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error();
    return parsed;
  } catch { throw new HttpError(400, '올바르지 않은 JSON 객체입니다.', 'INVALID_JSON'); }
}

export function requestIsSecure(req) {
  return Boolean(process.env.VERCEL) || req.socket?.encrypted === true || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

/** Browser writes must originate on this deployment. Origin is required; no wildcard CORS. */
export function assertSameOrigin(req, env = process.env) {
  const origin = req.headers.origin;
  const site = req.headers['sec-fetch-site'];
  if (site && !['same-origin', 'none'].includes(site)) throw new HttpError(403, '이 사이트에서 요청해 주세요.', 'ORIGIN_REJECTED');
  if (typeof origin !== 'string') throw new HttpError(403, '요청 출처를 확인할 수 없습니다.', 'ORIGIN_REJECTED');
  try {
    const expected = env.APP_ORIGIN || `${requestIsSecure(req) ? 'https' : 'http'}://${req.headers.host}`;
    const given = new URL(origin);
    if (given.origin !== origin || given.origin !== new URL(expected).origin || !['http:', 'https:'].includes(given.protocol)) throw new Error();
  } catch { throw new HttpError(403, '이 사이트에서 요청해 주세요.', 'ORIGIN_REJECTED'); }
}

export async function boundedJson(response, maxBytes = 1024 * 1024) {
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > maxBytes) throw new Error('Upstream response exceeds limit');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing upstream response');
  const parts = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new Error('Upstream response exceeds limit'); }
      parts.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
