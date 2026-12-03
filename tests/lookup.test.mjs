import test from 'node:test';
import assert from 'node:assert/strict';
import lookupHandler from '../api/lookup.js';
import { lookupPublic, lookupQuery, isPublicIp } from '../server/lookup.js';

const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
const keys = ['SEARCH_MODE', 'OPENSEARCH_URL', 'OPENSEARCH_INDEX', 'OPENSEARCH_USERNAME', 'OPENSEARCH_PASSWORD', 'APP_PASSWORD', 'SESSION_SECRET', 'APP_ORIGIN', 'VERCEL'];
async function withEnv(values, run) {
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, values);
  try { return await run(); }
  finally { for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; } }
}
async function call(method = 'POST', body = { q: 'cloudflare.com' }, headers = {}) {
  const req = { method, body, headers: { host: 'workspace.example', 'x-forwarded-proto': 'https', origin: 'https://workspace.example', 'content-type': 'application/json', ...headers } };
  let output;
  const res = { statusCode: 200, setHeader() {}, end(value) { output = value; } };
  await lookupHandler(req, res);
  return { status: res.statusCode, body: JSON.parse(output) };
}

test('public lookup normalizes hostnames and URLs, rejecting private and unsupported identifiers', () => {
  assert.deepEqual(lookupQuery({ q: 'HTTPS://Cloudflare.COM/path?q=ignored' }), { value: 'cloudflare.com', type: 'domain' });
  assert.deepEqual(lookupQuery({ q: '  cloudflare.com.  ' }), { value: 'cloudflare.com', type: 'domain' });
  assert.deepEqual(lookupQuery({ q: '[2606:4700:4700::1111]' }), { value: '2606:4700:4700::1111', type: 'ip' });
  assert.equal(lookupQuery({ q: 'https://1.1.1.1/' }).type, 'ip');
  assert.equal(lookupQuery({ q: 'example.com' }).type, 'domain');
  for (const q of ['', 'a@cloudflare.com', 'username', 'localhost', 'localhost.localdomain', 'x.local', 'x.internal', 'x.invalid', 'x.test', 'x.example', 'x.onion', 'https://user:pass@cloudflare.com/', 'http://127.1/', 'file:///tmp/file', '127.0.0.1', '10.0.0.1', '100.64.0.1', '169.254.169.254', '172.16.0.1', '192.168.1.1', '192.0.2.1', '198.18.0.1', '198.51.100.1', '203.0.113.1', '224.0.0.1', '255.255.255.255', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:1.1.1.1', '2001:db8::1', '2001::1', '3fff::1', 'a'.repeat(257)]) {
    assert.throws(() => lookupQuery({ q }), { code: 'INVALID_LOOKUP' }, q);
  }
  assert.throws(() => lookupQuery({ q: 'cloudflare.com', url: 'https://foreign.example' }), { code: 'INVALID_LOOKUP' });
  assert.equal(isPublicIp('1.1.1.1'), true);
  assert.equal(isPublicIp('2001:4860:4860::8888'), true);
});

test('DNS lookup only calls fixed provider paths and retains partial source failures', async () => {
  const requested = [];
  let active = 0, peak = 0;
  const fetchImpl = async (url, options) => {
    active++; peak = Math.max(peak, active);
    requested.push({ url, options });
    await new Promise(resolve => setTimeout(resolve, 2));
    active--;
    const parsed = new URL(url), type = parsed.searchParams.get('type');
    assert.equal(parsed.origin, 'https://cloudflare-dns.com'); assert.equal(parsed.pathname, '/dns-query');
    assert.equal(parsed.searchParams.get('name'), 'cloudflare.com');
    assert.equal(options.redirect, 'error'); assert.equal(options.headers.Accept, 'application/dns-json'); assert.ok(options.signal);
    if (type === 'MX') throw new Error('private upstream diagnostic must not escape');
    if (type === 'A') return json({ Status: 0, Answer: [{ name: 'cloudflare.com.', type: 1, TTL: 300, data: '1.1.1.1' }, { name: 'cloudflare.com.', type: 1, TTL: 300, data: '1.1.1.1' }, { name: 'other.', type: 5, data: 'ignore-other-type' }] });
    if (type === 'NS') return json({ Status: 0, Answer: [{ name: 'cloudflare.com.', type: 2, TTL: 300, data: 'ns.cloudflare.com.' }] });
    return json({ Status: 0 });
  };
  const result = await lookupPublic({ q: 'cloudflare.com' }, { fetchImpl });
  assert.equal(requested.length, 6); assert.ok(peak <= 6);
  assert.equal(result.mode, 'public'); assert.equal(result.total, 2); assert.equal(result.items.length, 2);
  assert.equal(result.items[0].kind, 'ip'); assert.match(result.items[0].id, /^public-/);
  assert.equal(result.sources.find(source => source.id === 'dns-mx').status, 'error');
  assert.equal(result.sources.find(source => source.id === 'dns-aaaa').status, 'empty');
  assert.equal(result.sources.find(source => source.id === 'dns-a').count, 1);
  assert.equal(JSON.stringify(result).includes('private upstream diagnostic'), false);
  const again = await lookupPublic({ q: 'cloudflare.com' }, { fetchImpl });
  assert.deepEqual(result.items.map(item => item.id), again.items.map(item => item.id));
});

test('IP lookup exposes public prefix and ASN summaries from fixed RIPEstat endpoints', async () => {
  const requests = [];
  const result = await lookupPublic({ q: '1.1.1.1' }, { fetchImpl: async (url, options) => {
    const parsed = new URL(url); requests.push(parsed);
    assert.equal(parsed.origin, 'https://stat.ripe.net'); assert.equal(options.redirect, 'error');
    if (parsed.pathname.includes('network-info')) {
      assert.equal(parsed.searchParams.get('resource'), '1.1.1.1');
      return json({ status: 'ok', data: { prefix: '1.1.1.0/24', asns: ['13335'] } });
    }
    assert.equal(parsed.pathname, '/data/prefix-overview/data.json');
    assert.equal(parsed.searchParams.get('resource'), '1.1.1.1/32');
    return json({ status: 'ok', data: { resource: '1.1.1.0/24', announced: true, asns: [{ asn: 13335, holder: 'CLOUDFLARENET' }] } });
  } });
  assert.equal(requests.length, 2); assert.equal(result.total, 3);
  assert.ok(result.items.some(item => item.value === 'AS13335 · CLOUDFLARENET'));
  assert.ok(result.sources.every(source => source.status === 'ok'));
  assert.ok(result.items.every(item => item.source.startsWith('RIPEstat')));
});

test('provider timeouts and oversized responses are bounded and reported without leaking errors', async () => {
  let aborted = 0;
  const result = await lookupPublic({ q: 'cloudflare.com' }, { timeoutMs: 5, fetchImpl: async (url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => { aborted++; reject(new Error('secret timeout details')); });
  }) });
  assert.equal(aborted, 6); assert.equal(result.total, 0); assert.ok(result.sources.every(source => source.status === 'error'));
  assert.equal(JSON.stringify(result).includes('secret'), false);
  const oversized = await lookupPublic({ q: '1.1.1.1' }, { fetchImpl: async () => new Response('{}', { headers: { 'content-length': String(1024 * 1024) } }) });
  assert.equal(oversized.total, 0); assert.ok(oversized.sources.every(source => source.status === 'error'));
});

test('lookup handler gates method, origin, JSON, and session before any provider request', () => withEnv({}, async () => {
  const original = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = async () => { fetched++; throw new Error('should not fetch'); };
  try {
    assert.equal((await call('GET')).status, 405);
    assert.equal((await call('POST', { q: 'cloudflare.com' }, { origin: 'https://foreign.example' })).status, 403);
    assert.equal((await call('POST', { q: 'cloudflare.com' }, { origin: undefined })).status, 403);
    assert.equal((await call('POST', { q: 'cloudflare.com' }, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await call('POST', { q: '10.0.0.1' })).status, 400);
    assert.equal((await call('POST', { q: 'cloudflare.com', extra: true })).status, 400);
    await withEnv({ SEARCH_MODE: 'opensearch', OPENSEARCH_URL: 'https://search.example.com', OPENSEARCH_USERNAME: 'reader', OPENSEARCH_PASSWORD: 'fake-provider-password', APP_PASSWORD: 'fake-workspace-password', SESSION_SECRET: 'fake-session-secret-at-least-32-characters' }, async () => {
      assert.equal((await call()).status, 401);
    });
    assert.equal(fetched, 0);
  } finally { globalThis.fetch = original; }
}));
