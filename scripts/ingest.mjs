import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { StringDecoder } from 'node:string_decoder';
import path from 'node:path';
import { loadLocalEnv } from '../server/env.js';
import { backendConfig, RECORD_FIELDS } from '../server/config.js';
import { boundedJson } from '../server/http.js';
import { normalizeRecord, parseImport } from '../public/lib/core.js';

const help = `TRACEFIELD operator importer\n\nUsage: node scripts/ingest.mjs <file.json|file.jsonl|file.ndjson|file.csv> [--create-index] [--dry-run]\n\nOnly import public non-personal or explicitly authorized records matching docs/CONTRACT.md.\nEvery server record needs an explicit unique id, preferably qualified by its data source.\nJSON/CSV: maximum 5 MiB and 10,000 records. JSONL/NDJSON: streamed, 64 KiB maximum per line.\n--dry-run validates without any network writes. --create-index creates the mapping only if absent.\nExisting document IDs are replaced by their validated new content. No index is deleted.\nCredentials come from environment/.env.local/.env; never pass secrets on the command line.\n`;
const args = process.argv.slice(2);
if (args.includes('--help') || !args.length) {
  process.stdout.write(help);
  process.exit(args.includes('--help') ? 0 : 1);
}
const flags = new Set(args.filter((value) => value.startsWith('--')));
const files = args.filter((value) => !value.startsWith('--'));
if (files.length !== 1 || [...flags].some((value) => !['--dry-run', '--create-index'].includes(value))) {
  process.stderr.write(help);
  process.exit(1);
}
await loadLocalEnv(new URL('../', import.meta.url));
const dryRun = flags.has('--dry-run');
const filename = path.resolve(files[0]);
let count = 0;
let ignoredColumns = 0;

async function* jsonLines(file) {
  const decoder = new StringDecoder('utf8');
  let buffer = '';
  let lineNumber = 0;
  const stream = createReadStream(file, { highWaterMark: 65536 });
  for await (const chunk of stream) {
    buffer += decoder.write(chunk);
    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).replace(/\r$/, '');
      buffer = buffer.slice(newline + 1);
      lineNumber++;
      if (!line.trim()) continue;
      if (Buffer.byteLength(line, 'utf8') > 65536) throw new Error(`Line ${lineNumber} exceeds 64 KiB.`);
      let parsed;
      try { parsed = JSON.parse(lineNumber === 1 ? line.replace(/^\uFEFF/, '') : line); }
      catch { throw new Error(`Invalid JSON on line ${lineNumber}.`); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`Line ${lineNumber} must be an object.`);
      if (typeof parsed.id !== 'string' || !parsed.id.trim()) throw new Error(`Line ${lineNumber} requires an explicit unique id.`);
      ignoredColumns += Object.keys(parsed).filter((key) => !RECORD_FIELDS.includes(key)).length;
      try { yield normalizeRecord(parsed, lineNumber); }
      catch { throw new Error(`Invalid record on line ${lineNumber}; see the record schema.`); }
    }
    if (Buffer.byteLength(buffer, 'utf8') > 65536) throw new Error(`Line ${lineNumber + 1} exceeds 64 KiB.`);
  }
  buffer += decoder.end();
  if (buffer.trim()) {
    lineNumber++;
    if (Buffer.byteLength(buffer, 'utf8') > 65536) throw new Error(`Line ${lineNumber} exceeds 64 KiB.`);
    let parsed;
    try { parsed = JSON.parse(buffer.replace(/^\uFEFF/, '')); }
    catch { throw new Error(`Invalid JSON on line ${lineNumber}.`); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`Line ${lineNumber} must be an object.`);
    if (typeof parsed.id !== 'string' || !parsed.id.trim()) throw new Error(`Line ${lineNumber} requires an explicit unique id.`);
    ignoredColumns += Object.keys(parsed).filter((key) => !RECORD_FIELDS.includes(key)).length;
    try { yield normalizeRecord(parsed, lineNumber); }
    catch { throw new Error(`Invalid record on line ${lineNumber}; see the record schema.`); }
  }
}

async function* records(file) {
  const extension = path.extname(file).toLowerCase();
  if (extension === '.jsonl' || extension === '.ndjson') return yield* jsonLines(file);
  if (!['.json', '.csv'].includes(extension)) throw new Error('Use JSON, JSONL, NDJSON or CSV.');
  if ((await stat(file)).size > 5 * 1024 * 1024) throw new Error('JSON/CSV is limited to 5 MiB; use streaming JSONL for larger files.');
  const parsed = parseImport(await readFile(file, 'utf8'), path.basename(file), { requireIds: true });
  if (parsed.rejected) throw new Error(`${parsed.rejected} record(s) failed validation. No records from this file were sent.`);
  if (parsed.warnings?.length) process.stdout.write('Note: input has normalized or omitted fields; inspect the schema and use --dry-run first.\n');
  for (const record of parsed.records) yield record;
}

async function request(config, suffix, method, body, contentType = 'application/json') {
  const response = await fetch(`${config.endpoint}/${encodeURIComponent(config.index)}${suffix}`, { method, headers: { Authorization: config.authorization, 'Content-Type': contentType, Accept: 'application/json' }, body, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) { await response.body?.cancel(); throw new Error(`Search server returned HTTP ${response.status}. Check credentials, mapping and permissions.`); }
  return boundedJson(response, 1024 * 1024);
}

try {
  // Validate the complete stream first. Network writes only start after this pass.
  for await (const record of records(filename)) { void record; count++; }
  if (!count) throw new Error('The input contains no valid records.');
  process.stdout.write(`Validated ${count.toLocaleString('en-US')} record(s).${ignoredColumns ? ' Unknown fields will not be uploaded.' : ''}\n`);
  if (dryRun) { process.stdout.write('Dry run complete. No network requests were made.\n'); process.exit(0); }
  const config = backendConfig();
  if (flags.has('--create-index')) {
    const exists = await fetch(`${config.endpoint}/${encodeURIComponent(config.index)}`, { method: 'HEAD', headers: { Authorization: config.authorization }, redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (exists.status === 404) {
      await request(config, '', 'PUT', await readFile(new URL('../docs/opensearch-mapping.json', import.meta.url), 'utf8'));
      process.stdout.write('Created index with the included starter mapping.\n');
    } else if (!exists.ok) throw new Error(`Index check returned HTTP ${exists.status}.`);
    else process.stdout.write('Existing index retained. Its mapping must match docs/opensearch-mapping.json.\n');
  }
  let batch = [];
  let indexed = 0;
  async function flush() {
    if (!batch.length) return;
    const body = batch.map((record) => `${JSON.stringify({ index: { _id: record.id } })}\n${JSON.stringify(record)}\n`).join('');
    const response = await request(config, '/_bulk?refresh=wait_for', 'POST', body, 'application/x-ndjson');
    if (response.errors || !Array.isArray(response.items) || response.items.length !== batch.length || response.items.some((item) => !item.index || item.index.status >= 300)) throw new Error('Some bulk items failed. Earlier successful items may remain; fix the cause and rerun using the same document IDs.');
    indexed += batch.length;
    process.stdout.write(`Indexed ${indexed.toLocaleString('en-US')} / ${count.toLocaleString('en-US')}\n`);
    batch = [];
  }
  for await (const record of records(filename)) {
    batch.push(record);
    if (batch.length >= 200) await flush();
  }
  await flush();
  process.stdout.write('Import complete. Search through the configured workspace.\n');
} catch (error) {
  // Known messages are deliberately value-free. Never log endpoints or credentials.
  const safe = error instanceof Error && /^(?:Line |Invalid |Use |JSON\/CSV|\d+ record|The input|Search server|Index check|Some bulk)/.test(error.message) ? error.message : 'Import failed. Check the local file, environment and search server; no secrets have been printed.';
  process.stderr.write(`${safe}\n`);
  process.exitCode = 1;
}
