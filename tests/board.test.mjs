import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConnections, renderBoard } from '../public/lib/board.js';

const record = (id, values = {}) => ({ id, title: id, kind: 'domain', value: `${id}.example`, source: 'Test', tags: [], related: [], ...values });

test('board connects exact common values and tags with explicit evidence labels', () => {
  const records = [record('a', { value: 'EXAMPLE.COM.' }), record('b', { value: 'example.com', tags: ['example.com'] }), record('c', { tags: ['EXAMPLE.COM'] })];
  const edges = buildConnections(records);
  assert.deepEqual(edges.map(edge => [edge.from, edge.to, edge.label]), [['a', 'b', '공통 값'], ['b', 'c', '공통 태그']]);
  assert.deepEqual(edges[0].values, ['example.com']);
  assert.deepEqual(edges[1].tags, ['example.com']);
});

test('generic provider and record-type tags do not imply an investigation connection', () => {
  assert.deepEqual(buildConnections([record('a', { tags: ['public-osint', 'DNS', 'A'] }), record('b', { tags: ['public-osint', 'dns', 'a'] })]), []);
});

test('board does not infer a relationship from similar names or arbitrary related record IDs', () => {
  const records = [record('atlas', { value: 'atlas.example', related: ['b'] }), record('b', { title: 'Atlas API', value: 'api.atlas.example' })];
  assert.deepEqual(buildConnections(records), []);
  assert.equal(buildConnections([records[0], records[0]]).length, 0);
});

test('board matches indicator-shaped related values without treating sources as relationships', () => {
  const records = [record('a', { related: ['1.1.1.1'] }), record('b', { kind: 'ip', value: '1.1.1.1' }), record('c')];
  assert.equal(buildConnections(records).length, 1);
  assert.equal(buildConnections(records)[0].label, '공통 값');
});

test('board escapes text and attributes and provides a working empty-state action', () => {
  const html = renderBoard([record('bad" onclick="alert(1)', { title: '<img src=x onerror=alert(1)>', value: '<svg onload=alert(1)>', source: '<script>bad()</script>' })]);
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('data-id="bad" onclick='));
  assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes('role="button" tabindex="0"'));
  assert.match(renderBoard([]), /data-action="navigate" data-view="search"/);
});
