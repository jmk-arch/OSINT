/** Saved evidence connections. A shared value or tag is evidence of overlap, not ownership. */
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const kindLabels = { domain: '도메인', ip: 'IP 주소', hash: '파일 해시', document: '문서' };
const canonical = value => typeof value === 'string' ? value.trim().toLocaleLowerCase('en-US').replace(/\.$/, '') : '';
const strings = values => Array.isArray(values) ? values.filter(value => typeof value === 'string') : [];
const uniqueRecords = records => [...new Map((Array.isArray(records) ? records : []).filter(record => record && typeof record.id === 'string' && record.id).map(record => [record.id, record])).values()];
const clip = (value, limit = 24) => { const text = String(value ?? ''); return text.length > limit ? `${text.slice(0, limit - 1)}…` : text; };
const structuralTags = new Set(['public-osint', 'dns', 'ip', 'network', 'domain', 'document', 'hash', 'a', 'aaaa', 'mx', 'ns', 'txt', 'cname', 'asn', 'prefix', 'bgp prefix', 'holder']);
function fitLabel(value, limit) {
  const characters = [...String(value ?? '')];
  const width = character => character.codePointAt(0) > 255 ? 2 : 1;
  if (characters.reduce((sum, character) => sum + width(character), 0) <= limit) return characters.join('');
  let output = ''; let used = 0;
  for (const character of characters) { if (used + width(character) > limit - 2) break; output += character; used += width(character); }
  return `${output}…`;
}

function recordValues(record) {
  // `related` usually contains record IDs. Only indicator-shaped related values enter matching.
  const relatedIndicators = strings(record.related).filter(value => /^(?:[a-z0-9-]+\.)+[a-z]{2,}\.?$/i.test(value) || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) || /^[0-9a-f]*:[0-9a-f:]+$/i.test(value));
  return new Set([record.value, ...strings(record.relatedValues), ...relatedIndicators].map(canonical).filter(Boolean));
}

/** Returns one undirected edge per matching pair, with the actual shared evidence. */
export function buildConnections(records) {
  const clean = uniqueRecords(records);
  const evidence = clean.map(record => ({
    record,
    values: recordValues(record),
    tags: new Set(strings(record.tags).map(canonical).filter(tag => tag && !structuralTags.has(tag)))
  }));
  const edges = [];
  for (let left = 0; left < evidence.length; left++) {
    for (let right = left + 1; right < evidence.length; right++) {
      const a = evidence[left];
      const b = evidence[right];
      const values = [...a.values].filter(value => b.values.has(value));
      const tags = [...a.tags].filter(tag => b.tags.has(tag));
      if (values.length || tags.length) edges.push({
        from: a.record.id,
        to: b.record.id,
        type: values.length ? 'value' : 'tag',
        label: values.length ? '공통 값' : '공통 태그',
        values,
        tags
      });
    }
  }
  return edges;
}

function graph(records, connections) {
  const anchor = records[0];
  const neighbours = new Set(connections.filter(edge => edge.from === anchor.id || edge.to === anchor.id).flatMap(edge => [edge.from, edge.to]));
  const ordered = [anchor, ...records.slice(1).filter(record => neighbours.has(record.id)), ...records.slice(1).filter(record => !neighbours.has(record.id))].slice(0, 9);
  const positions = new Map(ordered.map((record, index) => {
    if (!index) return [record.id, { x: 460, y: 260 }];
    const angle = -Math.PI / 2 + (index - 1) * Math.PI * 2 / Math.max(ordered.length - 1, 1);
    return [record.id, { x: Math.round(460 + Math.cos(angle) * 310), y: Math.round(260 + Math.sin(angle) * 188) }];
  }));
  const visibleEdges = connections.filter(edge => positions.has(edge.from) && positions.has(edge.to)).sort((a, b) => Number(b.from === anchor.id || b.to === anchor.id) - Number(a.from === anchor.id || a.to === anchor.id)).slice(0, 12);
  return `<svg class="board-graph" viewBox="0 0 920 520" role="group" aria-label="저장한 기록의 공통 값과 태그 연결 그래프">
    <defs><pattern id="board-grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="currentColor" stroke-opacity=".08"/></pattern></defs>
    <rect width="920" height="520" fill="url(#board-grid)" aria-hidden="true"/>
    <circle cx="460" cy="260" r="190" fill="none" stroke="currentColor" stroke-opacity=".09" stroke-dasharray="3 9" aria-hidden="true"/>
    ${visibleEdges.map(edge => {
      const a = positions.get(edge.from); const b = positions.get(edge.to);
      const description = `${edge.label}: ${(edge.type === 'value' ? edge.values : edge.tags).join(', ')}`;
      return `<g class="board-edge ${edge.type === 'value' ? 'is-value' : 'is-tag'}"><title>${escape(description)}</title><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="currentColor" stroke-opacity=".4" ${edge.type === 'tag' ? 'stroke-dasharray="5 5"' : ''}/><text class="board-edge-label" x="${Math.round((a.x + b.x) / 2)}" y="${Math.round((a.y + b.y) / 2) - 7}" text-anchor="middle" fill="currentColor">${edge.label}</text></g>`;
    }).join('')}
    ${ordered.map((record, index) => {
      const position = positions.get(record.id);
      return `<g class="board-node ${index === 0 ? 'is-anchor' : ''}" transform="translate(${position.x} ${position.y})" role="button" tabindex="0" aria-label="기록 상세: ${escape(record.title)}" data-action="detail" data-id="${escape(record.id)}"><title>${escape(record.title)} · ${escape(record.value)}</title><rect x="-94" y="-36" width="188" height="72" rx="9" fill="${index === 0 ? '#2a1018' : '#10141c'}" stroke="${index === 0 ? '#f5425d' : '#343c49'}"/><circle cx="-76" cy="-17" r="3" fill="${index === 0 ? '#f5425d' : '#8b96a8'}"/><text class="board-node-title" x="-64" y="-12" fill="#f4f6fb">${escape(fitLabel(record.title, 18))}</text><text class="board-node-value" x="-76" y="15" fill="#a7afbd">${escape(fitLabel(record.value, 20))}</text></g>`;
    }).join('')}
  </svg><div class="board-legend"><span>실선 · 공통 값</span><span>점선 · 공통 태그</span><span>그래프: ${ordered.length}개 기록 · ${visibleEdges.length}개 연결</span></div>`;
}

export function renderBoard(records) {
  const clean = uniqueRecords(records);
  if (!clean.length) return `<section class="board-empty empty-state"><span class="eyebrow">INVESTIGATION BOARD</span><h1>단서를 저장하면 조사가 이어집니다.</h1><p>검색 결과에서 기록을 저장하세요. 공통 값과 태그를 연결해 한곳에서 살펴볼 수 있어요.</p><button class="button primary" data-action="navigate" data-view="search">검색 시작</button></section>`;
  // Keep the board responsive even for large imported collections. Every saved record remains in Saved.
  const working = clean.slice(0, 60);
  const connections = buildConnections(working);
  const connected = new Set(connections.flatMap(edge => [edge.from, edge.to]));
  return `<section aria-labelledby="board-title"><div class="board-header"><div><span class="eyebrow">INVESTIGATION BOARD</span><h1 id="board-title">단서를 연결해, 맥락을 읽다.</h1><p class="board-summary">저장한 기록에서 같은 값과 태그를 연결합니다. 연결은 공통 항목을 뜻하며, 동일인이나 동일 소유자를 의미하지 않습니다.</p></div><button class="button" data-action="navigate" data-view="search">자료 더 찾기</button></div>
    <div class="board-stats"><div class="board-stat"><span>저장한 기록</span><strong>${clean.length}</strong></div><div class="board-stat"><span>공통 항목 연결</span><strong>${connections.length}</strong></div><div class="board-stat"><span>연결된 기록</span><strong>${connected.size}</strong></div></div>
    <div class="board-layout"><section class="board-graph-panel" aria-label="기록 연결"><div class="board-panel-heading"><h2>관계 탐색</h2><span class="mono">${escape(clip(working[0].value, 32))}</span></div>${graph(working, connections)}${connections.length ? '' : '<p class="board-no-connections">현재 기록 사이에 공통 값이나 태그가 없어요. 새로운 기록을 저장하면 연결을 다시 확인합니다.</p>'}</section>
    <section class="board-records" aria-label="보드의 저장한 기록"><div class="board-panel-heading"><h2>저장된 단서</h2><span>${working.length}건${clean.length > working.length ? ` / ${clean.length}건` : ''}</span></div>${working.map(record => `<button class="board-record-card" data-action="detail" data-id="${escape(record.id)}"><span class="board-record-type">${kindLabels[record.kind] || '기록'}</span><span class="board-record-copy"><strong class="board-record-title">${escape(record.title)}</strong><span class="board-record-value">${escape(record.value)}</span><span class="board-record-source">${escape(record.source || '출처 없음')}</span></span><span aria-hidden="true">＋</span></button>`).join('')}${clean.length > working.length ? '<p class="board-summary">보드는 최근 저장한 60건까지 표시합니다. 전체 기록은 저장한 기록에서 확인하세요.</p>' : ''}</section></div></section>`;
}
