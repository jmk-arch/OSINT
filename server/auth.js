import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpError, requestIsSecure } from './http.js';

export const SESSION_COOKIE = 'tracefield_session';
const SESSION_SECONDS = 8 * 60 * 60;

export function equalSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export function signToken(namespace, payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${namespace}.${body}`).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyToken(namespace, value, secret, maxLength = 4096) {
  if (typeof value !== 'string' || value.length > maxLength || !secret) return null;
  const parts = value.split('.');
  if (parts.length !== 2 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
  const [body, signature] = parts;
  const expected = createHmac('sha256', secret).update(`${namespace}.${body}`).digest('base64url');
  if (!equalSecret(signature, expected)) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return null; }
}

export function sessionToken(secret, now = Date.now()) {
  const issued = Math.floor(now / 1000);
  return signToken('session', { v: 1, iat: issued, exp: issued + SESSION_SECONDS, nonce: randomBytes(16).toString('base64url') }, secret);
}

export function authenticated(req, env = process.env, now = Date.now()) {
  const cookies = String(req.headers.cookie || '').split(';').map((part) => part.trim());
  const matching = cookies.filter((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (matching.length !== 1) return false;
  const payload = verifyToken('session', matching[0].slice(SESSION_COOKIE.length + 1), env.SESSION_SECRET, 1024);
  const time = Math.floor(now / 1000);
  return Boolean(payload && payload.v === 1 && Number.isInteger(payload.iat) && Number.isInteger(payload.exp) && payload.iat <= time + 30 && payload.exp > time && payload.exp - payload.iat === SESSION_SECONDS && typeof payload.nonce === 'string');
}

export function requireSession(req, env = process.env) {
  if (!authenticated(req, env)) throw new HttpError(401, '워크스페이스에 로그인해 주세요.', 'AUTH_REQUIRED');
}

export function cookieHeader(req, token, clear = false) {
  return `${SESSION_COOKIE}=${clear ? '' : token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : SESSION_SECONDS}${requestIsSecure(req) ? '; Secure' : ''}`;
}
