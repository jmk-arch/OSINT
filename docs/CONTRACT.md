# TRACEFIELD API and data contract

Standalone original OSINT-style research dashboard, Korean UI. Public/non-sensitive or authorized data only. No breach data, credentials, private-person lookups, login-bypass or scraping. The user receives a source ZIP for Vercel, not a hosted deployment.

## Layout and runtime

- Zero third-party runtime dependencies. Modern vanilla JS ES modules, Node >=22.
- `public/` contains browser assets. Build copies only this directory to `dist/`.
- Root `api/*.js` are Vercel Node request/response functions, default exports.
- `server/` holds non-public server helpers. Never copy it into dist.
- `scripts/dev-server.mjs` serves public plus API handlers on process.env.PORT, default 3000.
- All API JSON responses use no-store. No client-supplied upstream URLs or raw search DSL.

## Record (exact allowlisted fields)

```js
{ id: string, title: string, kind: 'domain'|'ip'|'hash'|'document', value: string,
  description: string, source: string, observedAt: ISO_DATE_STRING,
  tags: string[], url: string, related: string[] }
```

IDs unique; source is a display name; related contains record IDs only. URL is empty or public http(s). Fields do not include passwords, tokens, emails, phones or personal profiles.
Sample records must use example.com/example.org/example.net or .example, reserved documentation IP ranges, and clearly synthetic hashes. UI always marks sample data as demo. Do not claim 100B records or actual third-party live connections.

## Shared browser/server core (`public/lib/core.js`)

This module is shared by the browser, server and import tooling. Exports:

- `KINDS`: ['domain','ip','hash','document']
- `normalizeRecord(input, index=0)`: returns allowlisted normalized record, throws Error on invalid record.
- `parseImport(text, filename, options={})`: {records, rejected, warnings}; JSON array or {records: []}, JSONL, RFC-style CSV. max 5 MB text, 10,000 records. Optional requireIds:true requires explicit IDs for operator imports. Unknown columns ignored and warning emitted. Strict valid dates/kinds/lengths; no arbitrary raw data retained.
- `searchRecords(records, options)`: {items,total,nextCursor,tookMs}; options {q:'',kind:'all',source:'all',sort:'relevance'|'newest'|'oldest',cursor:null,pageSize:20}. Stable cursors and bounded queries. Free text AND across whitespace tokens, case-insensitive. Kind/value detection optional. Source exact filter. Clamp page size to 50.
- `exportRecords(records, format='json')`: returns string. CSV mitigates spreadsheet formula injection.
- `safeUrl(url)`: returns URL string or '' for invalid/non-http(s).

## API contract

- `GET /api/config` -> `{mode:'demo'|'opensearch',authenticated:boolean,requiresAuth:boolean,backendConfigured:boolean,limits:{maxImportBytes:5242880,maxImportRecords:10000,maxPageSize:50}}`. Misconfigured remote mode must fail closed and expose only a generic configuration status.
- `POST /api/session` body `{password}` -> `{ok:true}` plus signed HttpOnly SameSite=Strict session cookie; `DELETE` logs out. Demo does not require auth. Remote requires APP_PASSWORD and SESSION_SECRET (>=32 chars). Cookie secure in HTTPS/Vercel, 8 hour lifetime. Same-origin checks on mutations. No secret logging.
- `POST /api/search` body same search options -> `{items,total,nextCursor,tookMs,mode}`. Demo reads sample JSON. OpenSearch queries only fixed configured index; strips unknown result fields. Errors `{error:string,code?:string}`. 401 asks login, 400 bad query, 503 incomplete config/upstream failure.
- `GET /api/health` -> `{ok:true,mode}`; no upstream probes or secret details.

Environment: `SEARCH_MODE=demo|opensearch`, `OPENSEARCH_URL=https://...`, `OPENSEARCH_INDEX=tracefield`, `OPENSEARCH_USERNAME`, `OPENSEARCH_PASSWORD` OR `OPENSEARCH_API_KEY`, `APP_PASSWORD`, `SESSION_SECRET`. Optional `APP_ORIGIN` binds same-origin checks. No raw data import/write API on public Vercel endpoints. Ingestion is local operator CLI against authorized external index.

## UI functionality

Search, type/source filters, sort, cursor next/back, record details with provenance and links, save/unsave, saved page, search history, data sources page, browser-local JSON/JSONL/CSV import/delete (IndexedDB preferred), CSV/JSON export, settings with theme and reduced motion if desired, keyboard slash to focus and Escape to close, responsive navigation. Demo auto uses local merged sample/import records; remote mode uses server search and explicitly chooses local imported collection separately rather than pretending imports reached server. All counts must be derived from data.

The browser must never render raw import/provider HTML. Do not interpolate unescaped user content into HTML attributes. Use safe text nodes or escaping and safeUrl. All actionable controls work; unsupported integrations clearly unconfigured.
