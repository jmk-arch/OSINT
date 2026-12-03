import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KINDS, MAX_IMPORT_BYTES, MAX_IMPORT_RECORDS,
  normalizeRecord, parseImport, searchRecords, exportRecords, safeUrl
} from '../public/lib/core.js';

const record = (overrides = {}) => ({
  id: 'doc-001', title: 'Atlas research notes', kind: 'document', value: 'ATLAS-001',
  description: 'A synthetic research document for public dataset tests.',
  source: 'Example Research', observedAt: '2026-12-01T00:00:00.000Z',
  tags: ['research', 'sample'], url: 'https://example.com/research', related: [],
  ...overrides
});
const normalize = overrides => normalizeRecord(record(overrides));

test('record validation requires the declared core fields and strips unsupported fields', () => {
  const output = normalizeRecord({ ...record(), password: 'never-retained', arbitrary: { secret: true } });
  assert.deepEqual(Object.keys(output).sort(), ['id','title','kind','value','description','source','observedAt','tags','url','related'].sort());
  assert.equal('password' in output, false);
  for (const key of ['title', 'kind', 'value']) {
    const input = record();
    delete input[key];
    assert.throws(() => normalizeRecord(input));
  }
  for (const value of [null, [], false, 'text']) assert.throws(() => normalizeRecord(value));
  assert.deepEqual(KINDS, ['domain', 'ip', 'hash', 'document']);
});

test('optional fields receive bounded defaults and identifiers remain stable', () => {
  const input = { title: '  Minimal document  ', kind: 'document', value: 'MIN-1' };
  const a = normalizeRecord(input);
  const b = normalizeRecord(input);
  assert.equal(a.id, b.id);
  assert.equal(a.title, 'Minimal document');
  assert.equal(a.source, '내 데이터');
  assert.equal(a.url, '');
  assert.deepEqual(a.tags, []);
  assert.ok(Number.isFinite(Date.parse(a.observedAt)));
});

test('operator imports require explicit IDs while accepting every valid ID namespace', () => {
  const missing = { title: 'Explicit identity test', kind: 'document', value: 'ID-TEST' };
  const inputs = [
    [JSON.stringify([missing]), 'records.json'],
    [JSON.stringify(missing), 'records.jsonl'],
    ['title,kind,value\nExplicit identity test,document,ID-TEST', 'records.csv']
  ];
  for (const [text, filename] of inputs) {
    const result = parseImport(text, filename, { requireIds: true });
    assert.equal(result.records.length, 0, filename);
    assert.equal(result.rejected, 1, filename);
  }
  const explicit = parseImport(JSON.stringify([record({ id: 'import-explicit-source-id' })]), 'records.json', { requireIds: true });
  assert.equal(explicit.rejected, 0);
  assert.equal(explicit.records[0].id, 'import-explicit-source-id');
  const browser = parseImport(JSON.stringify([missing]), 'records.json');
  assert.equal(browser.records.length, 1);
  assert.ok(browser.records[0].id);
});

test('wrong kinds, invalid dates, oversized fields and malformed arrays fail validation', () => {
  for (const overrides of [
    { kind: 'person' }, { observedAt: '2026-02-30' }, { observedAt: '2025-02-29' },
    { observedAt: 'not-a-date' }, { observedAt: '2026-12-03T12:00:00' },
    { title: 'x'.repeat(201) }, { description: 'x'.repeat(8001) },
    { value: 42 }, { tags: [null] }, { tags: Array(21).fill('x') },
    { related: ['x'.repeat(129)] }, { title: 'abc\u0000def' }
  ]) assert.throws(() => normalize(overrides));
  assert.equal(normalize({ observedAt: '2024-02-29' }).observedAt, '2024-02-29T00:00:00.000Z');
});

test('URL validation allows public http(s) only and rejects credentials and local addresses', () => {
  assert.equal(safeUrl('https://example.com/research'), 'https://example.com/research');
  assert.equal(safeUrl('http://example.org'), 'http://example.org/');
  assert.equal(safeUrl('https://fcdn.example.com'), 'https://fcdn.example.com/');
  assert.equal(safeUrl('https://fdocs.example.org'), 'https://fdocs.example.org/');
  for (const value of [
    'javascript:alert(1)', 'data:text/html,<h1>x</h1>', 'file:///etc/passwd',
    '/relative', 'https://user:secret@example.com', 'http://localhost',
    'http://127.0.0.1', 'http://10.0.0.1', 'http://172.16.0.1',
    'http://192.168.1.1', 'http://169.254.169.254', 'http://[::1]',
    'http://2130706433', 'http://0x7f000001'
  ]) {
    assert.equal(safeUrl(value), '', value);
    assert.throws(() => normalize({ url: value }));
  }
});

test('CSV parser handles BOM, quoted commas, CRLF, escaped quotes and embedded newlines', () => {
  const text = '\uFEFFid,title,kind,value,description,source,observedAt,tags,url,related\r\n'
    + 'csv-1,"Research, atlas",document,DOC-1,"First line\nSecond ""quoted"" line",Example,2026-12-03,"[""research"",""sample""]",https://example.com/,[]\r\n';
  const result = parseImport(text, 'records.csv');
  assert.equal(result.rejected, 0);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].title, 'Research, atlas');
  assert.equal(result.records[0].description, 'First line\nSecond "quoted" line');
  assert.deepEqual(result.records[0].tags, ['research', 'sample']);
});

test('malformed CSV structures do not silently shift fields', () => {
  assert.throws(() => parseImport('title,kind,value\n"unterminated,document,x', 'x.csv'));
  assert.throws(() => parseImport('title,title,kind,value\nx,x,document,y', 'x.csv'));
  assert.throws(() => parseImport('title,kind\nx,document', 'x.csv'));
  const result = parseImport('title,kind,value\nA,document,one,extra\nB,document,two', 'x.csv');
  assert.equal(result.rejected, 1);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].title, 'B');
});

test('JSON wrappers, JSONL records and unknown columns are handled explicitly', () => {
  const wrapper = parseImport(JSON.stringify({ records: [record({ extra: 'discarded' })] }), 'x.json');
  assert.equal(wrapper.records.length, 1);
  assert.ok(wrapper.warnings.some(warning => warning.includes('extra')));
  assert.equal('extra' in wrapper.records[0], false);
  const jsonl = parseImport(`${JSON.stringify(record())}\n{broken}\n${JSON.stringify(record({ id: 'doc-002' }))}`, 'x.jsonl');
  assert.equal(jsonl.records.length, 2);
  assert.equal(jsonl.rejected, 1);
  const csv = parseImport('title,kind,value,password\nA,document,x,do-not-save', 'x.csv');
  assert.equal(csv.records.length, 1);
  assert.equal('password' in csv.records[0], false);
  assert.ok(csv.warnings.length > 0);
});

test('duplicate IDs are rejected and hostile unknown object keys do not change prototypes', () => {
  const duplicate = parseImport(JSON.stringify([record(), record()]), 'x.json');
  assert.equal(duplicate.records.length, 1);
  assert.equal(duplicate.rejected, 1);
  const hostile = '{"title":"A","kind":"document","value":"X","__proto__":{"polluted":true}}';
  const result = parseImport(`[${hostile}]`, 'x.json');
  assert.equal(result.records.length, 1);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.hasOwn(result.records[0], '__proto__'), false);
});

test('size and record-count limits reject oversized imports before use', () => {
  assert.throws(() => parseImport(' '.repeat(MAX_IMPORT_BYTES + 1), 'x.json'));
  assert.throws(() => parseImport(JSON.stringify(Array(MAX_IMPORT_RECORDS + 1).fill({ title:'x',kind:'document',value:'x' })), 'x.json'));
  assert.throws(() => parseImport(JSON.stringify([record()]), 'records.exe'));
});

test('search applies AND tokens, kind/source filters, and deterministic ordering', () => {
  const rows = [
    normalize({ id: 'a', title: 'Atlas alpha', description: 'research archive', source: 'A' }),
    normalize({ id: 'b', title: 'Atlas beta', description: 'network notes', source: 'B', tags: ['network'] }),
    normalize({ id: 'c', title: 'Gamma', description: 'research atlas', source: 'A', kind: 'domain' })
  ];
  assert.deepEqual(searchRecords(rows, { q: 'ATLAS research', kind: 'document' }).items.map(r => r.id), ['a']);
  assert.deepEqual(searchRecords(rows, { q: 'atlas', source: 'B' }).items.map(r => r.id), ['b']);
  assert.equal(searchRecords(rows, { q: 'missing' }).total, 0);
  assert.equal(searchRecords(rows, { q: 'missing' }).nextCursor, null);
});

test('cursor pages cover each matching record once and reject changed query conditions', () => {
  const rows = Array.from({ length: 11 }, (_, i) => normalize({ id: `doc-${String(i).padStart(3, '0')}`, title: `Atlas ${i}` }));
  const opts = { q: 'Atlas', sort: 'newest', pageSize: 3 };
  let result = searchRecords(rows, opts);
  const ids = result.items.map(item => item.id);
  const firstCursor = result.nextCursor;
  while (result.nextCursor) {
    result = searchRecords(rows, { ...opts, cursor: result.nextCursor });
    ids.push(...result.items.map(item => item.id));
  }
  assert.equal(ids.length, 11);
  assert.equal(new Set(ids).size, 11);
  assert.equal(result.nextCursor, null);
  assert.throws(() => searchRecords(rows, { ...opts, q: 'different', cursor: firstCursor }));
  assert.throws(() => searchRecords(rows, { ...opts, cursor: 'not-a-valid-cursor' }));
});

test('search bounds page sizes and checks invalid query options', () => {
  const rows = Array.from({ length: 60 }, (_, i) => normalize({ id: `row-${i}` }));
  assert.equal(searchRecords(rows, { pageSize: 10000 }).items.length, 50);
  assert.throws(() => searchRecords(rows, { q: 'q'.repeat(257) }));
  assert.throws(() => searchRecords(rows, { kind: 'unknown' }));
  assert.throws(() => searchRecords(rows, { sort: 'random' }));
});

test('JSON and CSV export preserve supported content and CSV neutralizes formulas', () => {
  const rows = [normalize({ title: '=SUM(1,2)', value: '+command', description: '@formula', source: '-formula' })];
  const json = JSON.parse(exportRecords(rows, 'json'));
  assert.equal(json[0].title, '=SUM(1,2)');
  const csv = exportRecords(rows, 'csv');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'=SUM(1,2)"'));
  assert.ok(csv.includes('"\'+command"'));
  assert.ok(csv.includes('"\'@formula"'));
  const roundTrip = parseImport(exportRecords([normalize()], 'csv'), 'x.csv');
  assert.equal(roundTrip.rejected, 0);
  assert.deepEqual(roundTrip.records, [normalize()]);
  assert.throws(() => exportRecords(rows, 'html'));
});
