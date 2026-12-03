import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { domainToASCII } from 'node:url';
import { normalizeRecord } from '../public/lib/core.js';
import { HttpError, boundedJson } from './http.js';

const DNS_TYPES = Object.freeze({ A: 1, AAAA: 28, MX: 15, NS: 2, TXT: 16, CNAME: 5 });
const HOSTS = new Set(['cloudflare-dns.com', 'stat.ripe.net']);
const INVALID_QUERY = '공개 도메인이나 공인 IP 주소를 입력해 주세요.';

export function isPublicIp(value) {
  const version = isIP(value);
  if (version === 4) {
    const [a, b, c] = value.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  if (version !== 6) return false;
  const canonical = new URL(`http://[${value}]/`).hostname.slice(1, -1);
  const [first, second = '0'] = canonical.split(':');
  const head = Number.parseInt(first, 16);
  if (!Number.isFinite(head) || head < 0x2000 || head >= 0x4000 || head === 0x2002) return false;
  const next = Number.parseInt(second, 16) || 0;
  return !(head === 0x2001 && (next < 0x200 || next === 0xdb8)) && !(head === 0x3fff && next < 0x1000);
}

export function lookupQuery(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => key !== 'q')) throw new HttpError(400, INVALID_QUERY, 'INVALID_LOOKUP');
  if (typeof input.q !== 'string' || !input.q.trim() || input.q.length > 256 || /[\u0000-\u0020\u007f]/.test(input.q.trim())) throw new HttpError(400, INVALID_QUERY, 'INVALID_LOOKUP');
  let host = input.q.trim();
  if (/^https?:\/\//i.test(host)) {
    let url;
    try { url = new URL(host); } catch { throw new HttpError(400, INVALID_QUERY, 'INVALID_LOOKUP'); }
    if (url.username || url.password) throw new HttpError(400, INVALID_QUERY, 'INVALID_LOOKUP');
    host = url.hostname;
  }
  host = host.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  if (isIP(host)) {
    if (!isPublicIp(host)) throw new HttpError(400, INVALID_QUERY, 'INVALID_LOOKUP');
    if (isIP(host) === 6) host = new URL(`http://[${host}]/`).hostname.slice(1, -1);
    return { value: host, type: 'ip' };
  }
  const ascii = domainToASCII(host);
  if (!ascii || ascii.length > 253 || !ascii.includes('.') || /^\d+(?:\.\d+)+$/.test(ascii) ||
      ascii.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      /(?:^|\.)(?:localhost|local|localdomain|lan|home|corp|internal|invalid|test|example|onion)$/.test(ascii) ||
      !/^[a-z][a-z0-9-]*$/.test(ascii.split('.').at(-1))) throw new HttpError(400, INVALID_QUERY, 'INVALID_LOOKUP');
  return { value: ascii, type: 'domain' };
}

function clip(value, max) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
}
function record(query, source, type, value, observedAt, description, url, kind = 'document') {
  const clean = clip(value, 512);
  if (!clean) return null;
  return normalizeRecord({
    id: `public-${createHash('sha256').update(JSON.stringify([query.value, source, type, clean])).digest('hex').slice(0, 32)}`,
    title: `${query.value} · ${type}`.slice(0, 200), kind, value: clean, source, observedAt,
    description: clip(description, 8000), tags: ['public-osint', type, query.value.slice(0, 50)], url, related: []
  });
}

async function upstreamJson(url, fetchImpl, timeoutMs) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || !HOSTS.has(parsed.hostname) || parsed.username || parsed.password) throw new Error('Invalid lookup provider');
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetchImpl(parsed.href, { method: 'GET', redirect: 'error', signal: controller.signal, headers: { Accept: parsed.hostname === 'cloudflare-dns.com' ? 'application/dns-json' : 'application/json' } });
        if (!response.ok) throw new Error('Provider unavailable');
        return await boundedJson(response, 256 * 1024);
      })(),
      new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('Lookup timeout')); }, timeoutMs); })
    ]);
  } finally { clearTimeout(timer); }
}

async function dnsLookup(query, fetchedAt, fetchImpl, timeoutMs) {
  const groups = await Promise.all(Object.entries(DNS_TYPES).map(async ([type, code]) => {
    const endpoint = new URL('https://cloudflare-dns.com/dns-query');
    endpoint.searchParams.set('name', query.value);
    endpoint.searchParams.set('type', type);
    const source = { id: `dns-${type.toLowerCase()}`, name: `Cloudflare DNS · ${type}`, status: 'empty', count: 0, url: endpoint.href };
    try {
      const data = await upstreamJson(endpoint.href, fetchImpl, timeoutMs);
      if (![0, 3].includes(data?.Status)) throw new Error('DNS lookup failed');
      const answers = Array.isArray(data.Answer) ? data.Answer.slice(0, 100) : [];
      const seen = new Set();
      const items = answers.filter(answer => answer && answer.type === code && typeof answer.data === 'string').flatMap(answer => {
        const value = clip(answer.data, 512);
        if (!value || seen.has(value)) return [];
        seen.add(value);
        const kind = ['A', 'AAAA'].includes(type) ? 'ip' : ['NS', 'CNAME'].includes(type) ? 'domain' : 'document';
        const item = record(query, source.name, type, value, fetchedAt, `공개 DNS 응답 · 이름: ${clip(answer.name, 253) || query.value}\n레코드 유형: ${type}\nTTL: ${Number.isFinite(answer.TTL) ? Math.max(0, Math.trunc(answer.TTL)) : '미제공'}초\n조회 시점의 DNS 응답이며 대상의 소유권이나 안전성을 보장하지 않습니다.`, endpoint.href, kind);
        return item ? [item] : [];
      });
      source.count = items.length;
      source.status = items.length ? 'ok' : 'empty';
      if (data.Status === 3) source.message = 'DNS 이름을 찾지 못했습니다.';
      else if (!items.length) source.message = '해당 유형의 DNS 응답이 없습니다.';
      return { source, items };
    } catch {
      return { source: { ...source, status: 'error', message: '현재 이 출처의 응답을 받지 못했습니다. 다시 조회해 주세요.' }, items: [] };
    }
  }));
  return { items: groups.flatMap(group => group.items), sources: groups.map(group => group.source) };
}

async function networkLookup(query, fetchedAt, fetchImpl, timeoutMs) {
  // Both endpoints accept a host prefix; this keeps requests independent and within one timeout window.
  const hostPrefix = `${query.value}/${isIP(query.value) === 4 ? 32 : 128}`;
  const definitions = [
    { id: 'ripe-network', name: 'RIPEstat · Network Info', endpoint: 'network-info', resource: query.value },
    { id: 'ripe-overview', name: 'RIPEstat · Prefix Overview', endpoint: 'prefix-overview', resource: hostPrefix }
  ];
  const groups = await Promise.all(definitions.map(async definition => {
    const endpoint = new URL(`https://stat.ripe.net/data/${definition.endpoint}/data.json`);
    endpoint.searchParams.set('resource', definition.resource);
    if (definition.endpoint === 'prefix-overview') endpoint.searchParams.set('max_related', '0');
    const source = { id: definition.id, name: definition.name, status: 'empty', count: 0, url: endpoint.href };
    try {
      const envelope = await upstreamJson(endpoint.href, fetchImpl, timeoutMs);
      if (envelope?.status !== 'ok' || !envelope.data || typeof envelope.data !== 'object') throw new Error('Invalid network response');
      const data = envelope.data;
      const items = [];
      if (definition.endpoint === 'network-info') {
        if (typeof data.prefix === 'string' && data.prefix) items.push(record(query, source.name, 'BGP PREFIX', data.prefix, fetchedAt, `RIPE RIS에서 관찰한 라우팅 프리픽스입니다. 조회 IP: ${query.value}`, endpoint.href));
        for (const rawAsn of (Array.isArray(data.asns) ? data.asns : []).slice(0, 20)) {
          const asn = Number(rawAsn);
          if (Number.isSafeInteger(asn) && asn > 0 && asn <= 4294967295) items.push(record(query, source.name, 'ASN', `AS${asn}`, fetchedAt, `공개 BGP 라우팅 정보에서 ${query.value}의 프리픽스를 알리는 자율 시스템입니다. ASN 정보는 개인의 신원이나 정확한 위치를 뜻하지 않습니다.`, endpoint.href));
        }
      } else {
        for (const entry of (Array.isArray(data.asns) ? data.asns : []).slice(0, 20)) {
          const asn = Number(entry?.asn);
          const holder = clip(entry?.holder, 400);
          if (Number.isSafeInteger(asn) && asn > 0 && asn <= 4294967295) items.push(record(query, source.name, 'NETWORK', `AS${asn}${holder ? ` · ${holder}` : ''}`, fetchedAt, `RIPEstat 라우팅 개요\n조회 IP: ${query.value}\n프리픽스: ${clip(data.resource, 100) || hostPrefix}\n관찰 상태: ${data.announced === true ? 'BGP에서 관찰됨' : '공급자 응답 참고'}\n네트워크 운영자 표기이며 개인의 신원이나 정확한 위치를 뜻하지 않습니다.`, endpoint.href));
        }
      }
      const valid = items.filter(Boolean);
      source.status = valid.length ? 'ok' : 'empty'; source.count = valid.length;
      if (!valid.length) source.message = '현재 공개 라우팅 기록이 없습니다.';
      return { source, items: valid };
    } catch {
      return { source: { ...source, status: 'error', message: '현재 이 출처의 응답을 받지 못했습니다. 다시 조회해 주세요.' }, items: [] };
    }
  }));
  return { items: groups.flatMap(group => group.items), sources: groups.map(group => group.source) };
}

export async function lookupPublic(input, { fetchImpl = fetch, timeoutMs = 6000 } = {}) {
  const started = performance.now();
  const query = lookupQuery(input);
  const fetchedAt = new Date().toISOString();
  const result = query.type === 'domain' ? await dnsLookup(query, fetchedAt, fetchImpl, timeoutMs) : await networkLookup(query, fetchedAt, fetchImpl, timeoutMs);
  const items = [...new Map(result.items.map(item => [item.id, item])).values()];
  return { ...result, items, total: items.length, nextCursor: null, tookMs: Math.round(performance.now() - started), totalRelation: 'eq', mode: 'public', query, fetchedAt };
}
