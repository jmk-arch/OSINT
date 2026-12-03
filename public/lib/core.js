/** Shared, dependency-free record validation, search and file interchange. */
export const KINDS = Object.freeze(['domain', 'ip', 'hash', 'document']);
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_RECORDS = 10000;
const FIELDS = ['id','title','kind','value','description','source','observedAt','tags','url','related'];
const encoder = new TextEncoder();
function fingerprint(value) {
  let hash = 14695981039346656037n;
  for (const byte of encoder.encode(value)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 1099511628211n);
  return hash.toString(36);
}
function field(value, name, max, required = false) {
  if (value === undefined || value === null) {
    if (required) throw new Error(`${name}: 필수 항목입니다.`);
    return '';
  }
  if (typeof value !== 'string') throw new Error(`${name}: 문자열이어야 합니다.`);
  const text = value.trim();
  if (required && !text) throw new Error(`${name}: 빈 값은 사용할 수 없습니다.`);
  if (text.length > max) throw new Error(`${name}: 최대 ${max}자입니다.`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text)) throw new Error(`${name}: 제어 문자는 사용할 수 없습니다.`);
  return text;
}
function list(value, name, max, length) {
  if (value === undefined || value === null || value === '') return [];
  if (typeof value === 'string') {
    if (value.trim().startsWith('[')) {
      try { value = JSON.parse(value); } catch { throw new Error(`${name}: 잘못된 배열입니다.`); }
    } else value = value.split('|').map(x => x.trim()).filter(Boolean);
  }
  if (!Array.isArray(value) || value.length > max) throw new Error(`${name}: 최대 ${max}개의 문자열 배열이어야 합니다.`);
  return [...new Set(value.map(x => field(x, name, length, true)))];
}
export function safeUrl(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > 2048) return '';
  try {
    const url = new URL(input);
    if (!['https:','http:'].includes(url.protocol) || url.username || url.password) return '';
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host === '::' || host === '::1' || (host.includes(':') && /^(fc|fd|fe80:)/i.test(host)) || host.startsWith('::ffff:')) return '';
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const p = host.split('.').map(Number);
      if (p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 || (p[0] === 169 && p[1] === 254) || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31)) return '';
    }
    return url.href;
  } catch { return ''; }
}
function validDate(input) {
  if (input === undefined || input === null || input === '') return new Date().toISOString();
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(input)) throw new Error('observedAt: ISO 날짜 또는 시간대를 포함한 ISO 시간이 필요합니다.');
  const [year, month, day] = input.slice(0,10).split('-').map(Number);
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const time = Date.parse(input);
  if (month < 1 || month > 12 || day < 1 || day > maxDay || !Number.isFinite(time)) throw new Error('observedAt: 존재하지 않는 날짜입니다.');
  return new Date(time).toISOString();
}
export function normalizeRecord(input, index = 0) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('각 레코드는 객체여야 합니다.');
  const title = field(input.title, 'title', 200, true);
  const kind = field(input.kind, 'kind', 20, true);
  if (!KINDS.includes(kind)) throw new Error('kind: domain, ip, hash, document 중 하나여야 합니다.');
  const value = field(input.value, 'value', 512, true);
  const source = field(input.source, 'source', 120) || '내 데이터';
  const rawId = field(input.id, 'id', 128);
  const id = rawId || `import-${fingerprint(JSON.stringify([source,kind,title,value]))}`;
  const rawUrl = field(input.url, 'url', 2048);
  if (rawUrl && !safeUrl(rawUrl)) throw new Error('url: 공개 HTTP(S) 주소만 사용할 수 있습니다.');
  return {
    id, title, kind, value,
    description: field(input.description, 'description', 8000), source,
    observedAt: validDate(input.observedAt),
    tags: list(input.tags, 'tags', 20, 50), url: safeUrl(rawUrl),
    related: list(input.related, 'related', 50, 128).filter(x => x !== id)
  };
}
function parseCSV(text) {
  const rows = []; let row = [], cell = '', quoted = false, closed = false;
  const pushCell = () => { row.push(cell); cell = ''; closed = false; };
  const pushRow = () => { pushCell(); if (row.some(x => x.trim())) rows.push(row); row = []; if (rows.length > MAX_IMPORT_RECORDS + 1) throw new Error('최대 10,000건까지 가져올 수 있습니다.'); };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i+1] === '"') { cell += '"'; i++; } else { quoted = false; closed = true; }
      } else cell += ch;
    } else if (ch === '"') {
      if (cell || closed) throw new Error('CSV 따옴표 형식이 올바르지 않습니다.');
      quoted = true;
    } else if (ch === ',') pushCell();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i+1] === '\n') i++; pushRow(); }
    else { if (closed) { if (!/\s/.test(ch)) throw new Error('CSV 닫는 따옴표 뒤에 잘못된 문자가 있습니다.'); } else cell += ch; }
  }
  if (quoted) throw new Error('CSV에 닫히지 않은 따옴표가 있습니다.');
  if (cell || row.length || closed) pushRow();
  if (!rows.length) throw new Error('CSV 파일이 비어 있습니다.');
  const headers = rows.shift().map(x => x.trim());
  if (new Set(headers).size !== headers.length || headers.some(x => !x)) throw new Error('CSV 헤더는 비어 있지 않고 중복되지 않아야 합니다.');
  for (const required of ['title','kind','value']) if (!headers.includes(required)) throw new Error(`CSV에 ${required} 열이 필요합니다.`);
  return rows.map((cells,index) => {
    if (cells.length !== headers.length) return {parseError:`${index + 2}행: CSV 열 개수가 일치하지 않습니다.`};
    const obj = Object.create(null);
    headers.forEach((name,i) => { if (FIELDS.includes(name)) obj[name] = cells[i]; });
    return {value:obj,unknown:headers.filter(x=>!FIELDS.includes(x))};
  });
}
export function parseImport(text, filename = 'records.json', options = {}) {
  if (typeof text !== 'string') throw new Error('텍스트 파일이 필요합니다.');
  if (encoder.encode(text).byteLength > MAX_IMPORT_BYTES) throw new Error('파일은 5MB 이하여야 합니다.');
  text = text.replace(/^\uFEFF/, '').trim();
  if (!text) throw new Error('파일이 비어 있습니다.');
  const ext = filename.toLowerCase().split('.').pop();
  let inputs;
  if (ext === 'csv') inputs = parseCSV(text);
  else if (ext === 'jsonl' || ext === 'ndjson') {
    const lines = text.split(/\r?\n/).filter(x=>x.trim());
    if (lines.length > MAX_IMPORT_RECORDS) throw new Error('최대 10,000건까지 가져올 수 있습니다.');
    inputs = lines.map((line,i)=> { try {return {value:JSON.parse(line)};} catch{return {parseError:`${i+1}행: JSON 문법 오류`};} });
  } else if (ext === 'json') {
    let value;
    try { value = JSON.parse(text); } catch { throw new Error('JSON 문법이 올바르지 않습니다.'); }
    const rows = Array.isArray(value) ? value : value?.records;
    if (!Array.isArray(rows)) throw new Error('JSON 배열 또는 {"records": [...]} 형식이 필요합니다.');
    inputs = rows.map(value=>({value}));
  } else throw new Error('CSV, JSON, JSONL 파일을 선택해 주세요.');
  if (inputs.length > MAX_IMPORT_RECORDS) throw new Error('최대 10,000건까지 가져올 수 있습니다.');
  const records = [], warnings = [], ids = new Set(); let rejected = 0;
  const warn = text => { if (warnings.length < 25) warnings.push(text); };
  const unknownKeys = new Set();
  for (let i=0;i<inputs.length;i++) {
    const entry=inputs[i];
    try {
      if (entry.parseError) throw new Error(entry.parseError);
      if (options.requireIds && (typeof entry.value?.id !== 'string' || !entry.value.id.trim())) throw new Error('운영자 적재에는 명시적인 고유 id가 필요합니다.');
      for (const key of entry.unknown || Object.keys(entry.value || {}).filter(x=>!FIELDS.includes(x))) unknownKeys.add(key);
      const record=normalizeRecord(entry.value,i);
      if (ids.has(record.id)) throw new Error(`중복 ID: ${record.id}`);
      ids.add(record.id); records.push(record);
    } catch(error) { rejected++; warn(`${i+1}번째 레코드: ${error.message}`); }
  }
  if (unknownKeys.size) warn(`지원하지 않는 필드 ${unknownKeys.size}개는 저장하지 않았습니다: ${[...unknownKeys].slice(0,10).join(', ')}`);
  return {records,rejected,warnings};
}
function encodeCursor(obj) {
  const bytes = encoder.encode(JSON.stringify(obj));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function decodeCursor(input) {
  try {
    if (typeof input !== 'string' || input.length > 1500 || !/^[A-Za-z0-9_-]+$/.test(input)) throw new Error();
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(input.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0))));
  } catch { throw new Error('페이지 정보가 만료되었거나 올바르지 않습니다. 처음부터 검색해 주세요.'); }
}
export function searchRecords(records, options={}) {
  const start=performance.now();
  const q = typeof options.q === 'string' ? options.q.trim() : '';
  if (q.length > 256) throw new Error('검색어는 256자 이하여야 합니다.');
  const kind=options.kind || 'all', source=options.source || 'all', sort=options.sort || 'relevance';
  if (kind !== 'all' && !KINDS.includes(kind)) throw new Error('지원하지 않는 검색 유형입니다.');
  if (!['relevance','newest','oldest'].includes(sort)) throw new Error('지원하지 않는 정렬 방식입니다.');
  const pageSize=Math.max(1,Math.min(50,Math.trunc(Number(options.pageSize)||20)));
  const query=q.toLocaleLowerCase(), tokens=query.split(/\s+/).filter(Boolean);
  const identity=fingerprint(JSON.stringify([query,kind,source,sort,pageSize]));
  const matches=records.filter(r=>(kind==='all'||r.kind===kind)&&(source==='all'||r.source===source)).map(r=>{
    const title=r.title.toLocaleLowerCase(),value=r.value.toLocaleLowerCase();
    const haystack=[title,value,r.description,r.source,...r.tags].join(' ').toLocaleLowerCase();
    if (!tokens.every(t=>haystack.includes(t))) return null;
    const score=!query?0:(value===query?100:0)+(title===query?80:0)+(value.includes(query)?30:0)+(title.includes(query)?20:0)+tokens.reduce((sum,t)=>sum+(r.tags.some(tag=>tag.toLocaleLowerCase()===t)?5:0),0);
    return {r,score};
  }).filter(Boolean).sort((a,b)=>{
    const date=Date.parse(b.r.observedAt)-Date.parse(a.r.observedAt);
    if(sort==='relevance' && a.score!==b.score) return b.score-a.score;
    return (sort==='oldest'?-date:date)||a.r.id.localeCompare(b.r.id);
  });
  let offset=0;
  if(options.cursor){
    const cursor=decodeCursor(options.cursor);
    if(cursor.v!==1||cursor.h!==identity||typeof cursor.last!=='string') throw new Error('검색 조건이 바뀌었습니다. 처음부터 검색해 주세요.');
    const found=matches.findIndex(x=>x.r.id===cursor.last);
    if(found<0) throw new Error('자료가 변경되었습니다. 처음부터 검색해 주세요.');
    offset=found+1;
  }
  const items=matches.slice(offset,offset+pageSize).map(x=>x.r);
  const nextCursor=offset+items.length<matches.length&&items.length?encodeCursor({v:1,h:identity,last:items.at(-1).id}):null;
  return {items,total:matches.length,nextCursor,tookMs:Math.max(0.01,Math.round((performance.now()-start)*100)/100)};
}
export function exportRecords(records, format='json') {
  const clean=records.map(normalizeRecord);
  if(format==='json') return JSON.stringify(clean,null,2);
  if(format!=='csv') throw new Error('JSON 또는 CSV 내보내기만 지원합니다.');
  const cell=input=>{
    let text=Array.isArray(input)?JSON.stringify(input):String(input??'');
    if (/^[\s\uFEFF]*[=+\-@]/u.test(text)||/^[\t\r\n]/u.test(text)) text="'"+text;
    return '"'+text.replace(/"/g,'""')+'"';
  };
  return '\uFEFF'+[FIELDS.map(cell).join(','),...clean.map(r=>FIELDS.map(k=>cell(r[k])).join(','))].join('\r\n');
}
