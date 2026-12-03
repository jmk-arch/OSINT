import { isIP } from 'node:net';

export const LIMITS = Object.freeze({ maxImportBytes: 5 * 1024 * 1024, maxImportRecords: 10000, maxPageSize: 50 });
export const RECORD_FIELDS = ['id', 'title', 'kind', 'value', 'description', 'source', 'observedAt', 'tags', 'url', 'related'];

function publicEndpoint(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Invalid endpoint');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) throw new Error('Invalid endpoint');
  if (isIP(host) === 4) {
    const [a, b] = host.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) throw new Error('Invalid endpoint');
  }
  if (isIP(host) === 6 && (host === '::' || host === '::1' || /^(?:fc|fd|fe8|fe9|fea|feb|::ffff:)/.test(host))) throw new Error('Invalid endpoint');
  return url.href.replace(/\/+$/, '');
}

/** Operator-supplied configuration only. Never include this object in an API response. */
export function backendConfig(env = process.env) {
  const index = env.OPENSEARCH_INDEX || 'tracefield';
  if (!/^[a-z0-9][a-z0-9_-]{0,127}$/.test(index)) throw new Error('Invalid index');
  const endpoint = publicEndpoint(env.OPENSEARCH_URL || '');
  let authorization;
  if (env.OPENSEARCH_API_KEY) {
    if (/[\r\n]/.test(env.OPENSEARCH_API_KEY)) throw new Error('Invalid authentication');
    authorization = `ApiKey ${env.OPENSEARCH_API_KEY}`;
  } else if (env.OPENSEARCH_USERNAME && env.OPENSEARCH_PASSWORD) {
    if (env.OPENSEARCH_USERNAME.includes(':')) throw new Error('Invalid authentication');
    authorization = `Basic ${Buffer.from(`${env.OPENSEARCH_USERNAME}:${env.OPENSEARCH_PASSWORD}`).toString('base64')}`;
  } else {
    throw new Error('Missing authentication');
  }
  return { endpoint, index, authorization };
}

export function appConfig(env = process.env) {
  const requested = env.SEARCH_MODE || 'demo';
  const mode = requested === 'demo' ? 'demo' : 'opensearch';
  if (requested === 'demo') return { mode, ready: true, requiresAuth: false };
  try {
    if (requested !== 'opensearch') throw new Error('Invalid mode');
    if (!env.APP_PASSWORD || env.APP_PASSWORD.length < 12 || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new Error('Missing access configuration');
    if (env.APP_ORIGIN) {
      const origin = new URL(env.APP_ORIGIN);
      if (origin.origin !== env.APP_ORIGIN || origin.username || origin.password || !['https:', 'http:'].includes(origin.protocol) || (origin.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))) throw new Error('Invalid origin');
    }
    return { mode, ready: true, requiresAuth: true, backend: backendConfig(env) };
  } catch {
    return { mode, ready: false, requiresAuth: true };
  }
}
