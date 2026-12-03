import { createHash } from 'node:crypto';
import { normalizeRecord } from '../public/lib/core.js';
import { HttpError, boundedJson } from './http.js';
import { signToken, verifyToken } from './auth.js';
import { RECORD_FIELDS } from './config.js';

const KINDS = new Set(['all', 'domain', 'ip', 'hash', 'document']);
const SORTS = new Set(['relevance', 'newest', 'oldest']);

export function searchOptions(input) {
  const allowed = new Set(['q', 'kind', 'source', 'sort', 'cursor', 'pageSize']);
  if (Object.keys(input).some((key) => !allowed.has(key))) throw new HttpError(400, '지원하지 않는 검색 옵션입니다.', 'INVALID_SEARCH');
  const q = input.q ?? '';
  const kind = input.kind ?? 'all';
  const source = input.source ?? 'all';
  const sort = input.sort ?? 'relevance';
  const cursor = input.cursor ?? null;
  const pageSize = input.pageSize ?? 20;
  if (typeof q !== 'string' || q.length > 256 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(q) || !KINDS.has(kind) || typeof source !== 'string' || source.length > 120 || !SORTS.has(sort) || (cursor !== null && (typeof cursor !== 'string' || cursor.length > 4096)) || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50) throw new HttpError(400, '검색 조건을 확인해 주세요.', 'INVALID_SEARCH');
  return { q: q.trim(), kind, source, sort, cursor, pageSize };
}

export function fingerprint(options) {
  return createHash('sha256').update(JSON.stringify([options.q, options.kind, options.source, options.sort, options.pageSize])).digest('base64url');
}

export function searchCursor(options, sortValues, secret, now = Date.now()) {
  return signToken('search-cursor', { v: 1, q: fingerprint(options), values: sortValues, exp: Math.floor(now / 1000) + 1800 }, secret);
}

export function readSearchCursor(options, secret, now = Date.now()) {
  if (!options.cursor) return undefined;
  const value = verifyToken('search-cursor', options.cursor, secret);
  if (!value || value.v !== 1 || value.q !== fingerprint(options) || !Number.isInteger(value.exp) || value.exp <= Math.floor(now / 1000) || !Array.isArray(value.values) || value.values.length < 2 || value.values.length > 3 || value.values.some((item) => typeof item !== 'string' && (typeof item !== 'number' || !Number.isFinite(item)))) throw new HttpError(400, '검색 페이지가 만료되었거나 조건이 변경되었습니다. 다시 검색해 주세요.', 'INVALID_CURSOR');
  return value.values;
}

export function queryBody(options, secret) {
  const filters = [];
  if (options.kind !== 'all') filters.push({ term: { kind: options.kind } });
  if (options.source !== 'all') filters.push({ term: { source: options.source } });
  const must = options.q ? [{ multi_match: { query: options.q, type: 'cross_fields', fields: ['title^3', 'value^4', 'description', 'tags'], operator: 'and' } }] : [{ match_all: {} }];
  const sort = options.sort === 'relevance' && options.q ? [{ _score: 'desc' }, { observedAt: 'desc' }, { id: 'asc' }] : [{ observedAt: options.sort === 'oldest' ? 'asc' : 'desc' }, { id: 'asc' }];
  const body = { size: options.pageSize + 1, track_total_hits: 10000, timeout: '8s', _source: RECORD_FIELDS, query: { bool: { must, filter: filters } }, sort };
  const after = readSearchCursor(options, secret);
  if (after) body.search_after = after;
  return body;
}

export async function searchOpenSearch(options, config, secret, fetchImpl = fetch) {
  const started = performance.now();
  const body = queryBody(options, secret);
  let data;
  try {
    const response = await fetchImpl(`${config.endpoint}/${encodeURIComponent(config.index)}/_search`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: config.authorization, Accept: 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!response.ok) { await response.body?.cancel(); throw new Error('Upstream error'); }
    data = await boundedJson(response, 1024 * 1024);
    if (data.timed_out || data._shards?.failed > 0 || !Array.isArray(data.hits?.hits) || !data.hits.total || !Number.isFinite(data.hits.total.value)) throw new Error('Incomplete result');
  } catch { throw new HttpError(503, '검색 서버에 연결하지 못했습니다. 설정 또는 서버 상태를 확인해 주세요.', 'BACKEND_UNAVAILABLE'); }
  const hits = data.hits.hits.slice(0, options.pageSize);
  let items;
  try { items = hits.map((hit, index) => normalizeRecord(hit._source, index)); }
  catch { throw new HttpError(503, '검색 서버의 데이터 형식이 올바르지 않습니다.', 'BACKEND_SCHEMA_ERROR'); }
  const last = hits.at(-1);
  const hasMore = data.hits.hits.length > options.pageSize;
  if (hasMore && (!Array.isArray(last?.sort) || last.sort.length > 3)) throw new HttpError(503, '검색 서버의 페이지 정보를 확인해 주세요.', 'BACKEND_SCHEMA_ERROR');
  return { items, total: data.hits.total.value, totalRelation: data.hits.total.relation === 'gte' ? 'gte' : 'eq', nextCursor: hasMore ? searchCursor(options, last.sort, secret) : null, tookMs: Math.round(performance.now() - started), mode: 'opensearch' };
}
