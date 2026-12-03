import test from 'node:test';
import assert from 'node:assert/strict';
import { appConfig, backendConfig } from '../server/config.js';
import { authenticated, cookieHeader, equalSecret, sessionToken, SESSION_COOKIE, signToken, verifyToken } from '../server/auth.js';
import { assertSameOrigin, boundedJson, readJson } from '../server/http.js';
import { queryBody, readSearchCursor, searchCursor, searchOpenSearch, searchOptions } from '../server/search.js';
import configHandler from '../api/config.js';
import sessionHandler from '../api/session.js';
import searchHandler from '../api/search.js';

const secret = 'test-only-secret-012345678901234567890123456789';
const remoteEnv = { SEARCH_MODE: 'opensearch', OPENSEARCH_URL: 'https://search.example.com', OPENSEARCH_INDEX: 'tracefield', OPENSEARCH_USERNAME: 'reader', OPENSEARCH_PASSWORD: 'test-provider-secret', APP_PASSWORD: 'test-workspace-passphrase', SESSION_SECRET: secret };

test('demo works without environment and remote misconfiguration fails closed', () => {
  assert.deepEqual(appConfig({}), { mode: 'demo', ready: true, requiresAuth: false });
  assert.equal(appConfig({ SEARCH_MODE: 'opensearch' }).ready, false);
  assert.equal(appConfig({ SEARCH_MODE: 'typo' }).mode, 'opensearch');
  assert.equal(appConfig(remoteEnv).ready, true);
  assert.equal(appConfig({ ...remoteEnv, APP_PASSWORD: 'short' }).ready, false);
  assert.equal(appConfig({ ...remoteEnv, SESSION_SECRET: 'short' }).ready, false);
});

test('backend URL/index guards reject local addresses, embedded auth and wildcard indexes', () => {
  for (const url of ['http://search.example.com', 'https://user:password@search.example.com', 'https://127.0.0.1', 'https://[::1]', 'https://169.254.169.254', 'https://search.example.com?token=secret', 'https://localhost']) assert.throws(() => backendConfig({ ...remoteEnv, OPENSEARCH_URL: url }));
  for (const index of ['*', 'a,b', '../_all', '_all', 'UPPER']) assert.throws(() => backendConfig({ ...remoteEnv, OPENSEARCH_INDEX: index }));
  assert.equal(backendConfig(remoteEnv).index, 'tracefield');
});

test('signed sessions reject forged, expired, duplicate and wrong-purpose tokens', () => {
  const now = 1800000000000;
  const token = sessionToken(secret, now);
  const request = (cookie) => ({ headers: { cookie } });
  assert.equal(authenticated(request(`${SESSION_COOKIE}=${token}`), remoteEnv, now + 1000), true);
  assert.equal(authenticated(request(`${SESSION_COOKIE}=${token}`), remoteEnv, now + 9 * 3600 * 1000), false);
  assert.equal(authenticated(request(`${SESSION_COOKIE}=${token}x`), remoteEnv, now), false);
  assert.equal(authenticated(request(`${SESSION_COOKIE}=${token}; ${SESSION_COOKIE}=${token}`), remoteEnv, now), false);
  assert.equal(authenticated(request(`${SESSION_COOKIE}=${signToken('other', { v: 1, iat: now / 1000, exp: now / 1000 + 28800, nonce: 'x' }, secret)}`), remoteEnv, now), false);
  assert.equal(verifyToken('session', token, 'different-secret'), null);
  assert.equal(equalSecret('test-secret', 'test-secret'), true);
  assert.equal(equalSecret('test-secret', 'other-secret'), false);
});

test('session cookie is HTTP-only and strict; HTTPS requests use Secure', () => {
  const value = cookieHeader({ headers: { 'x-forwarded-proto': 'https' } }, 'test-token');
  assert.match(value, /HttpOnly/);
  assert.match(value, /SameSite=Strict/);
  assert.match(value, /; Secure/);
  assert.match(cookieHeader({ headers: {} }, '', true), /Max-Age=0/);
});

test('same-origin checks reject missing Origin and cross-site requests even with a cookie', () => {
  const req = { headers: { host: 'workspace.example.com', origin: 'https://workspace.example.com', 'x-forwarded-proto': 'https', 'sec-fetch-site': 'same-origin' } };
  assert.doesNotThrow(() => assertSameOrigin(req, {}));
  assert.throws(() => assertSameOrigin({ headers: { ...req.headers, origin: 'https://evil.example' } }, {}), { status: 403 });
  assert.throws(() => assertSameOrigin({ headers: { host: 'workspace.example.com' } }, {}), { status: 403 });
  assert.throws(() => assertSameOrigin({ headers: { ...req.headers, 'sec-fetch-site': 'cross-site' } }, {}), { status: 403 });
  assert.throws(() => assertSameOrigin(req, { APP_ORIGIN: 'https://other.example.com' }), { status: 403 });
});

test('JSON reads enforce content type, size, and object shape', async () => {
  await assert.rejects(readJson({ headers: { 'content-type': 'text/plain' }, body: '{}' }), { status: 415 });
  await assert.rejects(readJson({ headers: { 'content-type': 'application/json' }, body: '[]' }), { status: 400 });
  await assert.rejects(readJson({ headers: { 'content-type': 'application/json' }, body: { q: 'x'.repeat(30000) } }), { status: 413 });
  assert.deepEqual(await readJson({ headers: { 'content-type': 'application/json; charset=utf-8' }, body: { q: 'demo' } }), { q: 'demo' });
});

test('search accepts only allowlisted parameters and bounds paging', () => {
  assert.throws(() => searchOptions({ q: 'abc', url: 'http://localhost' }), { status: 400 });
  assert.throws(() => searchOptions({ q: { match_all: {} } }), { status: 400 });
  assert.throws(() => searchOptions({ pageSize: 100000 }), { status: 400 });
  assert.throws(() => searchOptions({ kind: 'password' }), { status: 400 });
  assert.throws(() => searchOptions({ q: 'x'.repeat(257) }), { status: 400 });
  assert.equal(searchOptions({ q: '  example  ' }).q, 'example');
});

test('remote cursors expire and are bound to query, filters and page size', () => {
  const options = searchOptions({ q: 'example', kind: 'domain', pageSize: 10 });
  const now = 1800000000000;
  const cursor = searchCursor(options, [4, 1790000000000, 'record-1'], secret, now);
  assert.deepEqual(readSearchCursor({ ...options, cursor }, secret, now), [4, 1790000000000, 'record-1']);
  assert.throws(() => readSearchCursor({ ...options, cursor, q: 'different' }, secret, now), { status: 400 });
  assert.throws(() => readSearchCursor({ ...options, cursor, pageSize: 20 }, secret, now), { status: 400 });
  assert.throws(() => readSearchCursor({ ...options, cursor }, secret, now + 1801 * 1000), { status: 400 });
});

test('OpenSearch query is fixed-schema and uses a stable unique final sort', () => {
  const body = queryBody(searchOptions({ q: 'foo OR *', kind: 'document', source: 'Test source' }), secret);
  assert.deepEqual(body.sort.at(-1), { id: 'asc' });
  assert.equal(body.query.bool.must[0].multi_match.query, 'foo OR *');
  assert.equal(body.query.bool.must[0].multi_match.operator, 'and');
  assert.equal(body.query.bool.filter[1].term.source, 'Test source');
  assert.equal(body.size, 21);
  assert.equal(body.track_total_hits, 10000);
  assert.equal(body.script, undefined);
});

test('upstream reads are bounded and server errors do not leak provider content', async () => {
  await assert.rejects(boundedJson(new Response('x'.repeat(200)), 100));
  const config = backendConfig(remoteEnv);
  await assert.rejects(searchOpenSearch(searchOptions({ q: 'example' }), config, secret, async () => new Response('provider-secret-in-error', { status: 500 })), (error) => error.status === 503 && !error.message.includes('provider-secret'));
  await assert.rejects(searchOpenSearch(searchOptions({}), config, secret, async () => new Response(JSON.stringify({ timed_out: true, hits: { total: { value: 0 }, hits: [] } }), { status: 200 })), { status: 503 });
});

function mockResponse() {
  return { statusCode: 200, headers: {}, setHeader(key, value) { this.headers[key.toLowerCase()] = value; }, end(body) { this.body = JSON.parse(body); } };
}

test('HTTP handlers run the complete authentication gate before any upstream search', async (t) => {
  const keys = [...Object.keys(remoteEnv), 'APP_ORIGIN'];
  const saved = new Map(keys.map((key) => [key, process.env[key]]));
  const oldFetch = globalThis.fetch;
  t.after(() => {
    for (const [key, value] of saved) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    globalThis.fetch = oldFetch;
  });
  Object.assign(process.env, remoteEnv);
  delete process.env.APP_ORIGIN;
  const headers = { host: 'workspace.example.com', origin: 'https://workspace.example.com', 'content-type': 'application/json', 'x-forwarded-proto': 'https' };
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls++; return new Response(JSON.stringify({ hits: { total: { value: 0, relation: 'eq' }, hits: [] } })); };
  const unauthenticated = mockResponse();
  await searchHandler({ method: 'POST', headers, body: { q: 'example' } }, unauthenticated);
  assert.equal(unauthenticated.statusCode, 401);
  assert.equal(upstreamCalls, 0);
  const wrong = mockResponse();
  await sessionHandler({ method: 'POST', headers, body: { password: 'incorrect' } }, wrong);
  assert.equal(wrong.statusCode, 401);
  const login = mockResponse();
  await sessionHandler({ method: 'POST', headers, body: { password: remoteEnv.APP_PASSWORD } }, login);
  assert.equal(login.statusCode, 200);
  const cookie = login.headers['set-cookie'].split(';')[0];
  const config = mockResponse();
  await configHandler({ method: 'GET', headers: { ...headers, cookie } }, config);
  assert.equal(config.body.authenticated, true);
  assert.equal(JSON.stringify(config.body).includes(remoteEnv.OPENSEARCH_PASSWORD), false);
  const result = mockResponse();
  await searchHandler({ method: 'POST', headers: { ...headers, cookie }, body: { q: 'example' } }, result);
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.mode, 'opensearch');
  assert.equal(upstreamCalls, 1);
  const crossSite = mockResponse();
  await searchHandler({ method: 'POST', headers: { ...headers, cookie, origin: 'https://elsewhere.example' }, body: { q: 'example' } }, crossSite);
  assert.equal(crossSite.statusCode, 403);
  assert.equal(upstreamCalls, 1);
  const logout = mockResponse();
  await sessionHandler({ method: 'DELETE', headers: { ...headers, cookie } }, logout);
  assert.match(logout.headers['set-cookie'], /Max-Age=0/);
});
