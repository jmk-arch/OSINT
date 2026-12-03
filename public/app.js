import { renderBoard } from './lib/board.js';
import { KINDS, normalizeRecord, parseImport, searchRecords, exportRecords, safeUrl } from './lib/core.js';

const $ = (selector, parent = document) => parent.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = value => new Intl.NumberFormat('ko-KR').format(Number(value) || 0);
const kindNames = { domain: '도메인', ip: 'IP 주소', hash: '파일 해시', document: '문서' };
const viewNames = { search: '통합 검색', saved: '저장한 기록', sources: '데이터 소스', board: '조사 보드', history: '검색 기록', settings: '설정' };
const paths = {
  logo:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="4"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  bookmark:'<path d="M6 3h12v18l-6-4-6 4V3Z"/>',
  database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  settings:'<path d="m9 3-1 3-3 1-2 5 2 5 3 1 1 3h6l1-3 3-1 2-5-2-5-3-1-1-3H9Z"/><circle cx="12" cy="12" r="3"/>',
  upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  download:'<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.01M3 12h.01M3 19h.01"/>',
  refresh:'<path d="M20 8a8 8 0 0 0-14-3L3 8m0-5v5h5M4 16a8 8 0 0 0 14 3l3-3m0 5v-5h-5"/>',
  globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  network:'<rect x="8" y="3" width="8" height="6" rx="1"/><rect x="2" y="16" width="7" height="5" rx="1"/><rect x="15" y="16" width="7" height="5" rx="1"/><path d="M12 9v4M5 16v-3h14v3"/>',
  hash:'<path d="m9 3-3 18m12-18-3 18M3 8h18M2 16h18"/>',
  file:'<path d="M14 2H5v20h14V7l-5-5Zm0 0v6h5M8 13h8M8 17h6"/>',
  link:'<path d="m10 13 4-4m-5 8-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m0 8a4 4 0 0 0 6 0l5-5a4 4 0 0 0-6-6l-2 2" transform="translate(1 0) scale(.9)"/>',
  external:'<path d="M14 3h7v7m0-7L10 14M11 4H4v16h16v-7"/>',
  shield:'<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6l8-4Z"/><path d="m8 11 3 3 5-5"/>',
  keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M7 16h10"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  bolt:'<path d="m13 2-8 12h6l-1 8 9-13h-6l1-7Z"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 14v3"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4"/>',
  moon:'<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>',
  laptop:'<path d="M5 3h14v13H5V3ZM2 20h20l-3-4H5l-3 4Z"/>',
  folder:'<path d="M3 5h7l2 3h9v12H3V5Z"/>',
  arrowLeft:'<path d="m14 6-6 6 6 6"/>',
  arrowRight:'<path d="m10 6 6 6-6 6"/>',
  filter:'<path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z"/>',
  alert:'<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3h.01"/>',
  logOut:'<path d="M9 4H3v16h6m6-12 4 4-4 4M8 12h11"/>'
};
const icon = (name, className = '') => `<svg class="${className}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.file}</svg>`;
const kindIcon = kind => icon({domain:'globe',ip:'network',hash:'hash',document:'file'}[kind]);
const blankResult = () => ({ items: [], total: 0, nextCursor: null, tookMs: 0, totalRelation: 'eq' });
let prefs = {};
try { prefs = JSON.parse(localStorage.getItem('tracefield.preferences') || '{}'); } catch {}
const state = {
  view: 'search', config: {mode:'demo', authenticated:true, requiresAuth:false, backendConfigured:false, limits:{maxImportBytes:5242880,maxImportRecords:10000,maxPageSize:50}},
  samples: [], collections: [], bookmarks: [], history: [], query: '', activeQuery: '', kind:'all', source:'all', sort:'relevance', scope:'public',
  result:blankResult(), cursors:[null], page:0, savedPage:0, layout:prefs.layout === 'cards'?'cards':'table', theme:prefs.theme === 'light'?'light':'dark',
  reducedMotion:!!prefs.reducedMotion, loading:true, error:'', menuOpen:false, exportOpen:false, storageReady:true, configurationError:'',
  publicLookup:null, selected:null, pendingImport:null, importing:false, loginBusy:false, requestId:0, controller:null, apiAvailable:true
};
document.documentElement.dataset.theme = state.theme;
document.documentElement.dataset.motion = state.reducedMotion?'reduce':'normal';

let dbPromise;
function database() {
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('이 브라우저에서 저장소를 사용할 수 없습니다.'));
    const request = indexedDB.open('tracefield-workspace', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workspace');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('브라우저 저장소를 열 수 없습니다.'));
    request.onblocked = () => reject(new Error('다른 탭이 저장소 업그레이드를 막고 있습니다. 다른 탭을 닫고 다시 시도해 주세요.'));
  });
  return dbPromise;
}
async function dbGet(key, fallback) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('workspace', 'readonly');
    const request = tx.objectStore('workspace').get(key);
    request.onsuccess = () => resolve(request.result ?? fallback);
    request.onerror = () => reject(new Error('저장한 자료를 읽지 못했습니다.'));
  });
}
async function dbSet(key, value) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('workspace', 'readwrite');
    tx.objectStore('workspace').put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error('브라우저 저장 공간이 부족하거나 저장이 차단되었습니다.'));
    tx.onabort = () => reject(new Error('저장을 완료하지 못했습니다.'));
  });
}
function savePrefs() {
  try { localStorage.setItem('tracefield.preferences',JSON.stringify({theme:state.theme,layout:state.layout,reducedMotion:state.reducedMotion})); } catch { toast('설정은 이 탭에서만 유지됩니다.'); }
}
function dateText(value, withTime=false) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '날짜 없음';
  return new Intl.DateTimeFormat('ko-KR', withTime?{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}:{year:'numeric',month:'2-digit',day:'2-digit'}).format(date).replace(/\. /g,'.').replace(/\.$/,'');
}
function fileSize(bytes) { return bytes<1024?`${bytes} B`:bytes<1048576?`${(bytes/1024).toFixed(1)} KB`:`${(bytes/1048576).toFixed(2)} MB`; }
function allLocalRecords() { return state.collections.flatMap(collection => collection.records || []); }
function currentRecords() {
  if (state.scope === 'sample') return state.samples;
  if (state.scope === 'local') return allLocalRecords();
  if (state.scope.startsWith('collection:')) return state.collections.find(c=>`collection:${c.id}`===state.scope)?.records || [];
  return [...state.samples,...allLocalRecords()];
}
function allKnownRecords() { return [...state.result.items,...(state.publicLookup?.items||[]),...allLocalRecords(),...state.samples,...state.bookmarks]; }
function findRecord(id) { return (['saved','board'].includes(state.view)&&state.bookmarks.find(record=>record.id===id))||allKnownRecords().find(record => record.id === id); }
function isSaved(id) { return state.bookmarks.some(record=>record.id===id); }
function isSample(id) { return state.samples.some(record=>record.id===id); }
function isImported(id) { return state.collections.some(c=>c.records.some(record=>record.id===id)); }
function isPublic(record) { return record.id.startsWith('public-'); }
function contextLabel(record) { return isPublic(record)?'공개 정보 조회':isSample(record.id)?'샘플 데이터':isImported(record.id)?'이 브라우저의 자료':'검색 기록'; }
function totalLabel(result=state.result) { return `${number(result.total)}${result.totalRelation === 'gte'?'+':''}`; }
function highlighted(value) {
  const text=String(value || '');
  const terms = state.activeQuery.trim().split(/\s+/).filter(Boolean).slice(0,8).map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  if(!terms.length) return esc(text);
  const regex=new RegExp(`(${terms.join('|')})`,'gi');
  return text.split(regex).map((part,index)=>index%2?`<mark>${esc(part)}</mark>`:esc(part)).join('');
}
function footer() { return `<footer class="footer-note"><span>${icon('shield')} 출처와 관찰 시점이 남는 리서치 워크스페이스</span><span class="mono">TRACEFIELD / OSINT CONSOLE</span></footer>`; }
function scopeLabel() { if(state.scope==='public')return '공개 OSINT';if(state.scope==='remote')return '외부 인덱스';if(state.scope==='local')return '내 자료';if(state.scope==='sample')return '샘플 데이터';if(state.scope.startsWith('collection:'))return state.collections.find(c=>`collection:${c.id}`===state.scope)?.name || '컬렉션';return '모든 자료'; }
function shell() {
  const remote=state.config.mode==='opensearch';
  const navigation=[['search','search','통합 검색'],['board','network','조사 보드'],['saved','bookmark','저장한 기록'],['sources','database','데이터 소스'],['history','clock','검색 기록']];
  return `<div class="nav-backdrop ${state.menuOpen?'visible':''}" data-action="close-nav"></div><aside class="sidebar ${state.menuOpen?'open':''}" aria-label="주 메뉴">
    <a href="#search" class="brand" data-action="navigate" data-view="search">${icon('logo','brand-symbol')}<div><div class="brand-name">TRACEFIELD</div><div class="brand-subtitle">OSINT CONSOLE</div></div></a>
    <div class="workspace-switch"><span class="workspace-emblem">TF</span><div><div class="workspace-label">리서치 콘솔</div><div class="workspace-sublabel">${remote?'Connected archive':'Public intelligence'}</div></div></div>
    <div class="nav-heading">INVESTIGATION</div><nav class="nav-list">${navigation.map(([view,svg,label])=>`<button type="button" class="nav-item ${state.view===view?'active':''}" data-action="navigate" data-view="${view}" ${state.view===view?'aria-current="page"':''}>${icon(svg)}<span>${label}</span>${view==='saved'?`<span class="nav-count">${number(state.bookmarks.length)}</span>`:view==='sources'?`<span class="nav-count">${3+state.collections.length+(remote?1:0)}</span>`:''}</button>`).join('')}</nav>
    <div class="sidebar-footer"><div class="sidebar-note">${icon('link')}<strong>출처에서 맥락으로.</strong><p>검색한 단서를 저장하고<br>조사 보드에서 연결하세요.</p></div><button type="button" class="nav-item ${state.view==='settings'?'active':''}" data-action="navigate" data-view="settings">${icon('settings')}<span>워크스페이스 설정</span></button><div class="version-row"><span>VERSION 2.0</span><span>${remote?'CONNECTED':'PUBLIC OSINT'}</span></div></div>
    </aside><div class="app-shell"><header class="topbar"><button class="icon-button mobile-menu" data-action="menu" aria-label="메뉴 열기">${icon('menu')}</button><div class="breadcrumb"><span class="workspace-crumb">워크스페이스</span><span class="slash">/</span><strong>${viewNames[state.view]}</strong></div><div class="topbar-actions"><span class="topbar-status"><span class="status-dot"></span>${state.scope==='public'?'PUBLIC INTELLIGENCE':remote?'EXTERNAL INDEX':'LOCAL ARCHIVE'}</span><button class="icon-button topbar-icon" data-action="help" aria-label="키보드 단축키">${icon('keyboard')}</button><span class="avatar" aria-label="개인 워크스페이스">TF</span></div></header>
    <main class="page" id="main-content" tabindex="-1">${state.view==='search'?searchView():state.view==='saved'?savedView():state.view==='sources'?sourcesView():state.view==='history'?historyView():state.view==='board'?renderBoard(state.bookmarks):settingsView()}${footer()}</main></div>`;
}
function render() { $('#app').innerHTML=shell(); }
function searchView() {
  const remote=state.config.mode==='opensearch';
  const live=state.scope==='public';
  const lookup=live&&state.publicLookup?.input===state.activeQuery?state.publicLookup:null;
  const known=live?(lookup?.items||[]):state.scope==='remote'?state.result.items:currentRecords();
  const scopeTabs=[['public','공개 OSINT'],...(remote?[['remote','외부 인덱스']]:[]),['all','내 아카이브'],['sample','샘플'],['local','가져온 자료']];
  const sources=[...new Set(known.map(r=>r.source))];
  const stats=[
    [live?'발견한 기록':state.scope==='remote'?'검색 일치 기록':'검색 가능한 기록',live||state.scope==='remote'?totalLabel():number(known.length),'건','database',live?'현재 조회 결과':state.scope==='remote'?'현재 검색 조건 기준':'선택한 자료 범위 기준'],
    [live?'완료한 조회 항목':'현재 자료의 출처',live?number((lookup?.sources||[]).filter(s=>s.status!=='error').length):number(sources.length),'개','link',live?'응답한 DNS · 네트워크 항목':'출처별로 필터 가능'],
    ['저장한 단서',number(state.bookmarks.length),'건','bookmark','조사 보드에 연결'],
    ['조회 소요 시간',state.loading?'—':lookup||!live?Math.max(0,Number(state.result.tookMs)||0).toFixed(0):'—','ms','bolt',live?'공개 소스 응답 기준':'검색 처리 시간']
  ];
  const examples=live?[['cloudflare.com','cloudflare.com'],['1.1.1.1','1.1.1.1'],['github.com','github.com']]:[['atlas.example','atlas.example'],['192.0.2.10','192.0.2.10'],['certificate','certificate']];
  const locked=(live||state.scope==='remote')&&state.config.requiresAuth&&!state.config.authenticated;
  const initial=live&&!state.activeQuery;
  return `<section class="search-hero console-heading"><div><span class="eyebrow console-kicker">PUBLIC INTELLIGENCE / CONNECT THE CONTEXT</span><h1 class="hero-title">하나의 단서에서,<br><span>연결된 맥락까지.</span></h1><p class="hero-description">도메인과 IP를 조회하고, 원본 출처를 확인하세요.<br>발견한 기록은 나만의 조사 보드에 연결됩니다.</p><div class="hero-actions"><button class="text-button" data-action="navigate" data-view="board">${icon('network')}조사 보드 열기</button><button class="text-button" data-action="navigate" data-view="sources">${icon('database')}데이터 소스 보기</button></div></div><div class="hero-graphic" aria-hidden="true"><div class="radar"><div class="radar-line"></div><div class="radar-line vertical"></div><div class="radar-sweep"></div><div class="radar-core"></div><i class="radar-node" style="left:45px;top:58px"></i><i class="radar-node" style="left:146px;top:122px"></i><i class="radar-node" style="left:82px;top:164px"></i></div><span class="radar-label">TRACE / CORRELATE / VERIFY</span></div></section>
    <section class="search-panel" aria-label="통합 검색"><div class="scope-tabs" role="group" aria-label="검색할 자료 범위">${scopeTabs.map(([scope,label])=>`<button class="scope-tab ${state.scope===scope?'active':''}" data-action="scope" data-scope="${scope}" aria-pressed="${state.scope===scope}">${label}</button>`).join('')}${state.scope.startsWith('collection:')?`<button class="scope-tab active" aria-pressed="true">${esc(scopeLabel())}</button>`:''}</div><form id="search-form" class="search-form">${icon('search','search-symbol')}<label class="sr-only" for="search-input">검색어</label><input id="search-input" class="search-input" type="search" autocomplete="off" spellcheck="false" maxlength="256" placeholder="${live?'도메인 또는 공개 IP 주소를 입력하세요':'도메인, IP, 해시 또는 키워드로 자료 검색'}" value="${esc(state.query)}"><kbd aria-hidden="true">/</kbd><button class="button primary search-submit" type="submit" ${state.loading?'disabled':''}>${state.loading?'조회 중':'통합 검색'}</button></form></section>
    <div class="examples-row"><span>TRY A QUERY</span>${examples.map(([value,label])=>`<button class="example-chip" data-action="example" data-query="${value}">${label}</button>`).join('')}<span class="example-note">${live?'도메인 → DNS · IP → ASN / 네트워크':state.scope==='remote'?'연결된 외부 인덱스 검색':'현재 브라우저의 자료 · 가상 샘플 포함'}</span></div>
    <div class="source-strip" aria-label="조회 도구"><button class="provider-chip ${live?'available':''}" data-action="browse-source" data-scope="public">${icon('globe')}DNS RECORDS</button><button class="provider-chip ${live?'available':''}" data-action="public-example" data-query="1.1.1.1">${icon('network')}IP / ASN</button><button class="provider-chip" data-action="browse-source" data-scope="local">${icon('folder')}LOCAL ARCHIVE</button><button class="provider-chip" data-action="navigate" data-view="board">${icon('link')}INVESTIGATION BOARD</button></div>
    ${live?'<p class="lookup-note">입력한 도메인·IP를 Cloudflare DNS 또는 RIPEstat에 조회합니다. 결과에는 출처와 조회 시각이 남습니다.</p>':''}
    <section class="stat-grid" aria-label="워크스페이스 현황">${stats.map(([label,value,unit,svg,foot])=>`<div class="stat-card"><div><div class="stat-label">${label}</div><div class="stat-value">${value}<span class="unit">${unit}</span></div><div class="stat-foot">${foot}</div></div><span class="stat-icon">${icon(svg)}</span></div>`).join('')}</section>
    ${state.configurationError?`<div class="error-banner">${icon('alert')}<span>${esc(state.configurationError)}</span></div>`:''}
    ${lookup?.sources?.length&&!state.error?`<section class="source-status-list" aria-label="공개 소스 조회 상태">${lookup.sources.map(source=>`<div class="source-status-row"><span class="source-status ${esc(source.status)}">${source.status==='ok'?'응답':source.status==='empty'?'기록 없음':'조회 실패'}</span><strong>${esc(source.name)}</strong><span>${number(source.count)}건</span>${source.message?`<span class="muted">${esc(source.message)}</span>`:''}</div>`).join('')}</section>`:''}
    <section aria-label="검색 결과"><div class="results-top"><div class="results-heading"><h2>${initial?'조사를 시작하세요':'검색 결과'}</h2><span class="result-count">${totalLabel()}</span><span class="badge ${live?'blue':'teal'}">${live?'PUBLIC OSINT':state.scope==='sample'||state.scope==='all'?'SAMPLE / LOCAL':state.scope==='remote'?'EXTERNAL INDEX':'BROWSER LOCAL'}</span></div><div class="results-tools"><button class="icon-button" data-action="refresh-search" aria-label="검색 새로고침">${icon('refresh')}</button>${viewToggle()}${exportMenu()}<button class="button" data-action="import">${icon('upload')}<span>자료 가져오기</span></button></div></div>
    ${initial?'':`<div class="filter-row"><div class="kind-filters" role="group" aria-label="기록 유형">${[['all','전체'],...KINDS.map(k=>[k,kindNames[k]])].map(([kind,label])=>`<button class="filter-chip ${state.kind===kind?'active':''}" data-action="kind" data-kind="${kind}" aria-pressed="${state.kind===kind}">${label}</button>`).join('')}</div><div class="select-group"><div class="select-wrap"><label class="sr-only" for="source-filter">데이터 출처</label><select id="source-filter"><option value="all">모든 출처</option>${[...new Set([...sources,...(state.source==='all'?[]:[state.source])])].sort().map(source=>`<option value="${esc(source)}" ${state.source===source?'selected':''}>${esc(source)}</option>`).join('')}</select></div><div class="select-wrap"><label class="sr-only" for="sort-filter">정렬 순서</label><select id="sort-filter"><option value="relevance" ${state.sort==='relevance'?'selected':''}>관련도순</option><option value="newest" ${state.sort==='newest'?'selected':''}>최신순</option><option value="oldest" ${state.sort==='oldest'?'selected':''}>오래된순</option></select></div></div></div>`}
    ${state.error?`<div class="error-banner" role="alert">${icon('alert')}<span>${esc(state.error)}</span></div>`:''}
    ${state.loading?'<div class="loading-bar" aria-label="검색 중"></div>':''}
    ${locked?emptyState('lock','워크스페이스 로그인','연결된 워크스페이스 비밀번호로 로그인하세요.','login','로그인'):state.result.items.length?renderRecords(state.result.items):state.loading?'<div class="result-table-wrap"><div class="skeleton-row"></div><div class="skeleton-row"></div><div class="skeleton-row"></div></div>':initial?emptyState('globe','단서 하나로 시작하는 공개 정보 탐색','도메인의 DNS 레코드, IP의 ASN과 네트워크를 조회하세요. JSON·CSV로 보유 자료를 더할 수도 있어요.','public-example','cloudflare.com 조회하기'):emptyState('search',state.error?'조회를 완료하지 못했어요':'일치하는 기록이 없어요',state.error?'입력값과 소스 응답 상태를 확인해 주세요.':state.scope==='local'?'CSV 또는 JSON 파일을 가져오면 이곳에서 검색할 수 있어요.':live?'이 항목에 공개된 기록이 없거나 선택한 필터에 맞는 결과가 없어요.':'다른 검색어를 사용하거나 필터를 초기화해 보세요.',state.scope==='local'?'import':'reset-search',state.scope==='local'?'자료 가져오기':'검색 조건 초기화')}
    ${initial?'':`<div class="results-bottom"><span class="result-summary">${state.result.items.length?`${number(state.page*20+1)}–${number(state.page*20+state.result.items.length)} / ${totalLabel()}건`:'검색 범위: '+esc(scopeLabel())}${state.result.items.length?' · '+esc(scopeLabel()):''}</span><div class="pagination"><button class="button subtle" data-action="previous-page" ${state.page===0||state.loading?'disabled':''}>이전</button><span class="page-number">${state.page+1}</span><button class="button subtle" data-action="next-page" ${!state.result.nextCursor||state.loading?'disabled':''}>다음</button></div></div>`}</section>`;
}
function viewToggle() { return `<div class="view-toggle" role="group" aria-label="결과 표시 방식"><button class="icon-button ${state.layout==='table'?'active':''}" data-action="layout" data-layout="table" aria-label="목록 보기" aria-pressed="${state.layout==='table'}">${icon('list')}</button><button class="icon-button ${state.layout==='cards'?'active':''}" data-action="layout" data-layout="cards" aria-label="카드 보기" aria-pressed="${state.layout==='cards'}">${icon('grid')}</button></div>`; }
function exportMenu() { return `<div class="dropdown"><button class="button export-button" data-action="export-menu" aria-expanded="${state.exportOpen}" aria-label="결과 내보내기">${icon('download')}<span>내보내기</span></button>${state.exportOpen?`<div class="dropdown-menu"><button data-action="export" data-format="json">${state.view==='saved'?'저장한 기록':'현재 페이지'} · JSON</button><button data-action="export" data-format="csv">${state.view==='saved'?'저장한 기록':'현재 페이지'} · CSV</button></div>`:''}</div>`; }
function emptyState(svg,title,text,action,label) { return `<div class="empty-state"><span class="empty-icon">${icon(svg)}</span><h3>${title}</h3><p>${text}</p>${action?`<button class="button ${action==='login'?'primary':''}" data-action="${action}">${label}</button>`:''}</div>`; }
function renderRecords(records) {
  if(state.layout==='cards') return `<div class="results-grid">${records.map(record=>`<article class="record-card"><div class="record-card-top"><span class="record-type-icon ${esc(record.kind)}">${kindIcon(record.kind)}</span><span class="badge card-kind">${kindNames[record.kind]||'기록'}</span><button class="icon-button ${isSaved(record.id)?'selected':''}" data-action="save" data-id="${esc(record.id)}" aria-label="${isSaved(record.id)?'저장 해제':'기록 저장'}" aria-pressed="${isSaved(record.id)}">${icon('bookmark')}</button></div><h3><button class="record-title" data-action="detail" data-id="${esc(record.id)}">${highlighted(record.title)}</button></h3><div class="record-value" title="${esc(record.value)}">${highlighted(record.value)}</div><p class="card-description">${highlighted(record.description)}</p><div class="tag-row">${(record.tags||[]).slice(0,4).map(tag=>`<span class="tag">${esc(tag)}</span>`).join('')}</div><div class="card-footer"><div><span class="source-label">${esc(record.source)}</span><span class="source-context">${contextLabel(record)}</span></div><span class="record-date">${dateText(record.observedAt)}</span></div></article>`).join('')}</div>`;
  return `<div class="result-table-wrap"><table class="result-table"><thead><tr><th scope="col">기록</th><th scope="col" class="type-col">유형</th><th scope="col" class="source-col">출처</th><th scope="col" class="date-col">관찰 시점</th><th scope="col" class="action-col"><span class="sr-only">저장</span></th></tr></thead><tbody>${records.map(record=>`<tr><td><div class="record-cell"><span class="record-type-icon ${esc(record.kind)}">${kindIcon(record.kind)}</span><div class="record-copy"><button class="record-title" data-action="detail" data-id="${esc(record.id)}" title="${esc(record.title)}">${highlighted(record.title)}</button><div class="record-value" title="${esc(record.value)}">${highlighted(record.value)}</div></div></div></td><td class="type-col"><span class="kind-label">${kindNames[record.kind]||'기록'}</span></td><td class="source-col"><span class="source-label" title="${esc(record.source)}">${esc(record.source)}</span><span class="source-context"><span class="mini-square"></span>${contextLabel(record)}</span></td><td class="date-col"><time class="record-date" datetime="${esc(record.observedAt)}">${dateText(record.observedAt)}</time></td><td class="action-col"><button class="icon-button ${isSaved(record.id)?'selected':''}" data-action="save" data-id="${esc(record.id)}" aria-label="${isSaved(record.id)?'저장 해제':'기록 저장'}: ${esc(record.title)}" aria-pressed="${isSaved(record.id)}">${icon('bookmark')}</button></td></tr>`).join('')}</tbody></table></div>`;
}
function savedView() {
  const count=state.bookmarks.length;
  const records=state.bookmarks.slice(state.savedPage*20,(state.savedPage+1)*20);
  return `<div class="page-head"><div><span class="eyebrow">YOUR RESEARCH COLLECTION</span><h1>저장한 기록</h1><p>다시 살펴볼 단서를 한곳에. 저장 당시의 기록을 이 브라우저에 보관해요.</p></div><div class="button-group">${viewToggle()}${exportMenu()}</div></div><div class="results-top"><div class="results-heading"><h2>내 컬렉션</h2><span class="result-count">${number(count)}</span></div>${count?'<button class="text-button" data-action="clear-bookmarks">전체 비우기</button>':''}</div>${count?renderRecords(records):emptyState('bookmark','아직 저장한 기록이 없어요','검색 결과에서 책갈피 버튼을 눌러 중요한 자료를 모아보세요.','navigate-search','검색 시작하기')}${count?`<div class="results-bottom"><span class="result-summary">${state.savedPage*20+1}–${state.savedPage*20+records.length} / ${number(count)}건</span><div class="pagination"><button class="button subtle" data-action="saved-previous" ${state.savedPage===0?'disabled':''}>이전</button><span class="page-number">${state.savedPage+1}</span><button class="button subtle" data-action="saved-next" ${(state.savedPage+1)*20>=count?'disabled':''}>다음</button></div></div>`:''}`;
}
function sourcesView() {
  const sampleSources=[...new Set(state.samples.map(r=>r.source))];
  const remote=state.config.mode==='opensearch';
  return `<div class="page-head"><div><span class="eyebrow">KNOW YOUR SOURCES</span><h1>데이터 소스</h1><p>자료의 출처와 보관 위치를 확인하고, 나만의 데이터를 추가하세요.</p></div><button class="button primary" data-action="import">${icon('upload')}자료 가져오기</button></div>
    <div class="info-banner">${icon('laptop')}<div><strong>내 자료는 이 브라우저에 저장돼요.</strong><br>가져온 파일은 서버로 업로드되지 않아요. 다른 기기와 공유하려면 외부 검색 인덱스를 연결하세요.</div></div>
    <div class="section-title"><h2>공개 정보 조회</h2><span class="badge blue">PUBLIC SOURCES</span></div><div class="source-grid"><article class="source-card"><div class="source-card-head"><span class="source-logo">${icon('globe')}</span><span class="badge blue">DNS</span></div><h3>Cloudflare DNS</h3><p>A · AAAA · CNAME · MX · NS · TXT 레코드를 병렬 조회합니다. DNS 응답 값과 조회 시각, 제공자 출처를 기록에 보관해요.</p><div class="source-card-footer"><span class="mono">PUBLIC DNS OVER HTTPS</span><button class="button small" data-action="browse-source" data-scope="public">도메인 조회</button></div></article><article class="source-card"><div class="source-card-head"><span class="source-logo">${icon('network')}</span><span class="badge blue">IP / ASN</span></div><h3>RIPEstat</h3><p>공개 IP의 라우팅 프리픽스, ASN과 네트워크 등록 정보를 확인합니다. 네트워크 운영 정보이며 개인의 신원을 뜻하지 않아요.</p><div class="source-card-footer"><span class="mono">PUBLIC NETWORK DATA</span><button class="button small" data-action="public-example" data-query="1.1.1.1">IP 조회</button></div></article></div><div class="section-title"><h2>워크스페이스 연결</h2><span class="badge">${remote?'EXTERNAL + LOCAL':'LOCAL'}</span></div><div class="source-grid"><article class="source-card"><div class="source-card-head"><span class="source-logo">${icon('database')}</span><span class="badge teal">DEMO DATA</span></div><h3>TRACEFIELD 샘플 컬렉션</h3><p>예약 도메인, 문서용 IP와 가상의 파일 해시로 구성된 샘플이에요. 검색과 자료 연결 흐름을 바로 체험할 수 있어요.</p><div class="tag-row">${sampleSources.map(source=>`<span class="tag">${esc(source)}</span>`).join('')}</div><div class="source-card-footer"><span class="mono">${number(state.samples.length)} RECORDS</span><button class="button small" data-action="browse-source" data-scope="sample">자료 탐색</button></div></article>
    <article class="source-card"><div class="source-card-head"><span class="source-logo">${icon('network')}</span><span class="badge ${remote&&state.config.backendConfigured?'teal':'amber'}">${remote?(state.config.backendConfigured?'CONFIGURED':'SETUP NEEDED'):'NOT CONNECTED'}</span></div><h3>외부 검색 인덱스</h3><p>${remote?'별도로 운영하는 OpenSearch 인덱스를 검색해요. 원본 데이터와 인덱스는 Vercel 외부에 보관돼요.':'대규모 자료를 운영할 때 OpenSearch 인덱스를 연결하세요. 연결 키는 서버 환경 변수에서 관리해요.'}</p><div class="source-card-footer"><span class="mono">${remote?'OPENSEARCH':'OPTIONAL CONNECTION'}</span><button class="button small" data-action="${remote&&state.config.backendConfigured?'browse-source':'navigate'}" ${remote&&state.config.backendConfigured?'data-scope="remote"':'data-view="settings"'}>${remote&&state.config.backendConfigured?'인덱스 검색':'연결 설정 보기'}</button></div></article></div>
    <div class="section-title"><h2>가져온 컬렉션 <span class="faint">${state.collections.length}</span></h2><span class="small-text muted">이 기기에 보관</span></div>${state.collections.length?`<div class="source-grid">${state.collections.map(collection=>`<article class="source-card"><div class="source-card-head"><span class="source-logo">${icon('folder')}</span><span class="badge amber">BROWSER LOCAL</span></div><h3>${esc(collection.name)}</h3><p>${dateText(collection.importedAt,true)}에 가져옴<br>${fileSize(collection.bytes||0)} · ${number(collection.records.length)}개 기록</p><div class="source-card-footer"><span class="mono">${[...new Set(collection.records.map(r=>r.kind))].map(kind=>kindNames[kind]).join(' / ')}</span><div class="button-group"><button class="button small" data-action="browse-source" data-scope="collection:${esc(collection.id)}">탐색</button><button class="icon-button" data-action="export-collection" data-id="${esc(collection.id)}" aria-label="컬렉션 JSON 내보내기">${icon('download')}</button><button class="icon-button" data-action="delete-collection" data-id="${esc(collection.id)}" aria-label="컬렉션 삭제">${icon('trash')}</button></div></div></article>`).join('')}</div>`:emptyState('upload','나만의 자료를 연결해 보세요','JSON, JSONL 또는 CSV 파일을 가져오면 샘플 자료와 함께 검색할 수 있어요.','import','파일 가져오기')}
    <div class="storage-row"><span>${icon('file')}가져온 기록 ${number(allLocalRecords().length)}건</span><span>${icon('database')}원본 파일 합계 ${fileSize(state.collections.reduce((sum,c)=>sum+(c.bytes||0),0))}</span><span>${icon('shield')}파일당 5 MB · 10,000개 기록</span></div>`;
}
function historyView() { return `<div class="page-head"><div><span class="eyebrow">FOLLOW YOUR RESEARCH</span><h1>검색 기록</h1><p>최근 검색 ${state.history.length}개를 이 브라우저에 저장해요. 클릭하면 같은 조건으로 다시 검색해요.</p></div>${state.history.length?'<button class="button subtle" data-action="clear-history">'+icon('trash')+'기록 비우기</button>':''}</div>${state.history.length?`<div class="history-list">${state.history.map((item,index)=>`<article class="history-item"><span class="record-type-icon">${icon('clock')}</span><div><button class="history-query" data-action="run-history" data-index="${index}">${esc(item.q)}</button><div class="history-meta"><time>${dateText(item.at,true)}</time><span>${kindNames[item.kind]||'전체 유형'}</span><span>${number(item.total)}${item.totalRelation==='gte'?'+':''}건</span><span>${esc(item.scopeLabel||'모든 자료')}</span></div></div><div class="history-buttons"><button class="button small subtle" data-action="run-history" data-index="${index}">다시 검색</button><button class="icon-button" data-action="delete-history" data-index="${index}" aria-label="검색 기록 삭제">${icon('close')}</button></div></article>`).join('')}</div>`:emptyState('clock','아직 검색 기록이 없어요','검색창에 키워드를 입력하고 첫 번째 조사를 시작해 보세요.','navigate-search','검색 시작하기')}`; }
function settingsView() {
  const remote=state.config.mode==='opensearch';
  return `<div class="page-head"><div><span class="eyebrow">MAKE IT YOURS</span><h1>워크스페이스 설정</h1><p>작업 환경을 조정하고 연결 상태를 확인하세요.</p></div><span class="badge">TRACEFIELD 2.0</span></div><div class="settings-grid"><div><section class="settings-panel"><h2>화면과 동작</h2><p>설정은 현재 브라우저에 저장돼요.</p><div class="setting-row"><div><strong>화면 테마</strong><p>편안하게 탐색할 수 있는 색상을 선택하세요.</p></div><div class="theme-options"><button class="theme-button ${state.theme==='dark'?'active':''}" data-action="theme" data-theme="dark" aria-label="다크 테마" aria-pressed="${state.theme==='dark'}">${icon('moon')}</button><button class="theme-button ${state.theme==='light'?'active':''}" data-action="theme" data-theme="light" aria-label="라이트 테마" aria-pressed="${state.theme==='light'}">${icon('sun')}</button></div></div><div class="setting-row"><div><strong>모션 줄이기</strong><p>레이더와 전환 애니메이션을 멈춰요.</p></div><label class="switch"><input id="motion-toggle" type="checkbox" ${state.reducedMotion?'checked':''} aria-label="모션 줄이기"><span class="switch-track"></span></label></div><div class="setting-row"><div><strong>검색 결과 보기</strong><p>목록 또는 카드 형태로 표시해요.</p></div>${viewToggle()}</div></section><section class="settings-panel"><h2>브라우저 저장 공간</h2><p>가져온 자료, 저장한 기록, 검색 이력은 현재 브라우저에만 있어요. 브라우저 데이터를 지우면 함께 삭제될 수 있어요.</p><div class="setting-row"><strong>가져온 컬렉션</strong><span class="mono muted">${state.collections.length}개</span></div><div class="setting-row"><strong>저장한 기록</strong><span class="mono muted">${state.bookmarks.length}건</span></div><div class="setting-row"><strong>검색 이력</strong><span class="mono muted">${state.history.length}개</span></div><div class="settings-actions"><button class="button" data-action="backup">${icon('download')}내 자료 백업</button><button class="button danger subtle" data-action="clear-local">브라우저 자료 삭제</button></div></section></div><div><section class="settings-panel"><h2>검색 서버 연결</h2><p>${remote?'외부 OpenSearch 인덱스를 사용하도록 설정되어 있어요.':'공개 DNS·IP 조회와 브라우저 자료 검색을 사용할 수 있어요.'}</p><div class="setting-row"><strong>검색 모드</strong><span class="badge ${remote?'blue':'teal'}">${remote?'OPENSEARCH + PUBLIC':'PUBLIC OSINT / LOCAL'}</span></div><div class="setting-row"><strong>서버 API</strong><span class="muted small-text">${state.apiAvailable?'응답 확인':'정적 모드'}</span></div><div class="setting-row"><strong>외부 인덱스 구성</strong><span class="muted small-text">${remote?(state.config.backendConfigured?'설정됨':'설정 확인 필요'):'미연결'}</span></div>${remote?`<div class="setting-row"><strong>접근 상태</strong><span class="muted small-text">${state.config.authenticated?'로그인됨':'로그인 필요'}</span></div>`:''}<div class="settings-actions"><button class="button" data-action="check-config">${icon('refresh')}상태 새로고침</button>${remote?`<button class="button ${state.config.authenticated?'subtle':'primary'}" data-action="${state.config.authenticated?'logout':'login'}">${icon(state.config.authenticated?'logOut':'lock')}${state.config.authenticated?'로그아웃':'로그인'}</button>`:''}</div></section><section class="settings-panel"><h2>외부 인덱스 설정 안내</h2><p>Vercel 프로젝트의 환경 변수에서 설정한 뒤 다시 배포하세요. 실제 비밀번호와 키를 브라우저 코드에 넣지 마세요.</p><div class="env-table">${[['SEARCH_MODE','opensearch'],['OPENSEARCH_URL','HTTPS 서버 주소'],['OPENSEARCH_INDEX','검색 인덱스 이름'],['OPENSEARCH_API_KEY','또는 사용자명 / 비밀번호'],['APP_PASSWORD','워크스페이스 비밀번호'],['SESSION_SECRET','32자 이상 세션 서명 키']].map(([key,desc])=>`<div class="env-row"><code>${key}</code><span>${desc}</span></div>`).join('')}</div><p style="margin-top:20px;margin-bottom:0">자세한 연결 절차와 데이터 적재 방법은 ZIP에 포함된 배포 문서를 참고하세요.</p></section></div></div>`;
}

async function runSearch({reset=true,remember=true,forceLookup=false}={}) {
  const requestId=++state.requestId;
  state.controller?.abort();
  if(reset){state.cursors=[null];state.page=0;}
  state.loading=true;state.error='';state.activeQuery=state.query.trim();
  if(reset)state.result=blankResult();
  render();
  const options={q:state.activeQuery,kind:state.kind,source:state.source,sort:state.sort,cursor:state.cursors[state.page]||null,pageSize:20};
  try {
    let result;
    if(state.scope==='remote') {
      if(!state.config.backendConfigured) throw new Error('외부 검색 서버 설정이 완료되지 않았어요. 설정 화면을 확인해 주세요.');
      if(state.config.requiresAuth&&!state.config.authenticated){state.loading=false;render();return;}
      state.controller=new AbortController();
      const response=await fetch('/api/search',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(options),signal:state.controller.signal});
      const payload=await response.json();
      if(requestId!==state.requestId)return;
      if(response.status===401){state.config.authenticated=false;throw new Error('로그인 세션이 만료되었어요. 다시 로그인해 주세요.');}
      if(!response.ok)throw new Error(payload.error || '검색 서버에서 응답을 받지 못했어요.');
      result={...payload,items:(payload.items||[]).slice(0,50).map((record,index)=>normalizeRecord(record,index))};
    } else if(state.scope==='public') {
      if(!state.activeQuery){state.publicLookup=null;result=blankResult();}
      else {
        if(state.config.requiresAuth&&!state.config.authenticated){state.loading=false;render();return;}
        let lookup=state.publicLookup;
        if(forceLookup||!lookup||lookup.input!==state.activeQuery){
          state.controller=new AbortController();
          const response=await fetch('/api/lookup',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({q:state.activeQuery}),signal:state.controller.signal});
          const payload=await response.json();
          if(requestId!==state.requestId)return;
          if(response.status===401){state.config.authenticated=false;throw new Error('로그인 세션이 만료되었어요. 다시 로그인해 주세요.');}
          if(!response.ok)throw new Error(payload.error||'공개 소스에서 응답을 받지 못했어요.');
          if(requestId!==state.requestId)return;
          lookup={...payload,input:state.activeQuery,items:(payload.items||[]).slice(0,600).map((record,index)=>normalizeRecord(record,index))};
          state.publicLookup=lookup;
        }
        result={...searchRecords(lookup.items,{...options,q:''}),tookMs:lookup.tookMs,mode:'public'};
      }
    } else { result=searchRecords(currentRecords(),options); }
    if(requestId!==state.requestId)return;
    state.result={...blankResult(),...result};
    updateSearchUrl();
    if(remember&&reset&&state.activeQuery) await rememberSearch();
  } catch(error) {
    if(error.name==='AbortError'||requestId!==state.requestId)return;
    state.result=blankResult();state.error=error.message || '검색 중 오류가 발생했어요.';
  } finally { if(requestId===state.requestId){state.loading=false;render();} }
}
function updateSearchUrl() {
  const url=new URL(location.href);
  if(state.activeQuery)url.searchParams.set('q',state.activeQuery);else url.searchParams.delete('q');
  if(state.kind!=='all')url.searchParams.set('kind',state.kind);else url.searchParams.delete('kind');
  url.searchParams.set('scope',state.scope);
  url.hash=state.view==='search'?'':state.view;
  history.replaceState(null,'',url);
}
async function rememberSearch() {
  if(!state.storageReady)return;
  const entry={q:state.activeQuery,kind:state.kind,source:state.source,sort:state.sort,scope:state.scope,scopeLabel:scopeLabel(),total:state.result.total,totalRelation:state.result.totalRelation,at:new Date().toISOString()};
  const entries=[entry,...state.history.filter(item=>!(item.q===entry.q&&item.kind===entry.kind&&item.scope===entry.scope&&item.source===entry.source))].slice(0,30);
  try{await dbSet('history',entries);state.history=entries;}catch{toast('검색은 완료됐지만 이력을 저장하지 못했어요.','error');}
}
async function toggleSave(id) {
  const record=findRecord(id);if(!record)return;
  const saved=isSaved(id);
  const next=saved?state.bookmarks.filter(item=>item.id!==id):[normalizeRecord(record),...state.bookmarks];
  try{await dbSet('bookmarks',next);state.bookmarks=next;state.savedPage=Math.min(state.savedPage,Math.max(0,Math.ceil(next.length/20)-1));render();if(state.selected?.id===id)renderDetail(record);toast(saved?'저장한 기록에서 해제했어요.':'기록을 저장했어요.');}catch(error){toast(error.message,'error');}
}
function showDialog(id) { const dialog=$('#'+id); if(!dialog.open)dialog.showModal(); }
function closeDialog(id) { $('#'+id)?.close(); }
function detail(record) { state.selected=record;renderDetail(record);showDialog('detail-dialog'); }
function renderDetail(record) {
  const sourceUrl=safeUrl(record.url||'');
  const dnsSource=sourceUrl&&new URL(sourceUrl).hostname==='cloudflare-dns.com';
  const url=dnsSource?'https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/':sourceUrl;
  const related=(record.related||[]).map(id=>({id,record:findRecord(id)}));
  $('#detail-content').innerHTML=`<div class="detail-topbar"><span class="eyebrow">RECORD INSPECTOR</span><div class="button-group"><span class="badge ${isSample(record.id)?'teal':'amber'}">${isSample(record.id)?'DEMO':isImported(record.id)?'BROWSER LOCAL':isPublic(record)?'PUBLIC OSINT':'INDEX RECORD'}</span><button class="icon-button" data-close="detail-dialog" aria-label="상세 보기 닫기">${icon('close')}</button></div></div><div class="detail-body"><span class="record-type-icon ${esc(record.kind)}">${kindIcon(record.kind)}</span><h2>${esc(record.title)}</h2><div class="detail-value"><code>${esc(record.value)}</code><button class="icon-button" data-action="copy-value" data-id="${esc(record.id)}" aria-label="값 복사">${icon('copy')}</button></div><p class="detail-description">${esc(record.description||'설명이 등록되지 않은 기록이에요.')}</p><div class="tag-row">${(record.tags||[]).map(tag=>`<span class="tag">${esc(tag)}</span>`).join('')}</div><div class="detail-actions"><button class="button ${isSaved(record.id)?'subtle':'primary'}" data-action="save" data-id="${esc(record.id)}">${icon('bookmark')}${isSaved(record.id)?'저장 해제':'기록 저장'}</button>${isPublic(record)&&['domain','ip'].includes(record.kind)&&!/[\s]/.test(record.value)?`<button class="button subtle" data-action="pivot" data-query="${esc(record.value)}">${icon('search')}이 값으로 조회</button>`:''}${url?`<a class="button subtle" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon('external')}${dnsSource?'DNS 출처 안내':'원문 열기'}</a>`:''}<button class="button subtle" data-action="export-record" data-id="${esc(record.id)}">${icon('download')}JSON</button></div><dl class="detail-meta"><div><dt>출처</dt><dd>${esc(record.source)}</dd></div><div><dt>관찰 시점</dt><dd>${dateText(record.observedAt,true)}</dd></div><div><dt>기록 유형</dt><dd>${kindNames[record.kind]||'기록'}</dd></div><div><dt>보관 위치</dt><dd>${isSample(record.id)?'기본 샘플 컬렉션':isImported(record.id)?'현재 브라우저':isPublic(record)?'공개 정보 조회 / 저장한 사본':'외부 인덱스 / 저장한 사본'}</dd></div></dl>${related.length?`<section class="detail-section"><h3>명시된 관련 기록 <span class="faint">${related.length}</span></h3><div class="related-list">${related.map(item=>item.record?`<button class="related-button" data-action="detail" data-id="${esc(item.id)}">${kindIcon(item.record.kind)}<span>${esc(item.record.title)}</span></button>`:`<div class="related-button">${icon('link')}<span>${esc(item.id)} · 현재 자료에 없음</span></div>`).join('')}</div><p class="detail-note">데이터에 포함된 연결 관계만 표시해요. 같은 키워드를 가진 기록을 자동으로 동일 대상이라고 판단하지 않아요.</p></section>`:''}<details class="raw-details"><summary>기록 필드 보기</summary><pre>${esc(JSON.stringify(normalizeRecord(record),null,2))}</pre></details>${isSample(record.id)?'<p class="detail-note">이 기록은 UI 체험용 가상 자료예요. 실제 운영 중인 시스템의 상태나 위험을 나타내지 않아요.</p>':''}</div>`;
}
function openImport() { state.pendingImport=null;state.importing=false;renderImport();showDialog('import-dialog'); }
function renderImport(error='') {
  const pending=state.pendingImport;
  $('#import-content').innerHTML=`<div class="modal-heading"><div><span class="eyebrow">ADD YOUR OWN DATA</span><h2 id="import-title">자료 가져오기</h2></div><button class="icon-button" data-close="import-dialog" aria-label="가져오기 닫기">${icon('close')}</button></div><label class="dropzone" id="dropzone">${icon('upload')}<strong>${state.importing?'파일을 확인하고 있어요…':'파일을 끌어 놓거나 클릭해 선택하세요'}</strong><p>JSON · JSONL · CSV / 최대 5 MB</p><input id="import-file" type="file" accept=".json,.jsonl,.ndjson,.csv,application/json,text/csv" aria-label="가져올 데이터 파일 선택" ${state.importing?'disabled':''}></label><div class="import-help"><span>필수 필드: title, kind, value</span><button class="text-button" data-action="download-template">샘플 형식 다운로드</button></div>${error?`<div class="error-banner" style="margin-top:16px" role="alert">${icon('alert')}<span>${esc(error)}</span></div>`:''}${pending?`<div class="import-preview"><h3>${esc(pending.name)}</h3><div class="import-numbers"><span>유효 기록 <strong>${number(pending.records.length)}</strong>건</span><span>제외 <strong>${number(pending.rejected||0)}</strong>건</span><span>${fileSize(pending.bytes)}</span></div><p class="small-text muted">${[...new Set(pending.records.map(r=>r.kind))].map(k=>kindNames[k]).join(' · ')}</p>${pending.warnings.length?`<div class="import-warnings">${pending.warnings.slice(0,5).map(warning=>esc(warning)).join('<br>')}${pending.warnings.length>5?'<br>추가 안내 '+(pending.warnings.length-5)+'개':''}</div>`:''}</div>`:''}<p class="import-privacy">공개 자료나 사용 권한이 있는 데이터를 가져오세요. 지원되는 기록 필드만 저장되며 파일은 외부 서버로 전송되지 않아요. 가져온 자료는 현재 브라우저에서만 검색할 수 있어요.</p><div class="modal-actions"><button class="button subtle" data-close="import-dialog">취소</button><button class="button primary" data-action="commit-import" ${!pending?.records.length||state.importing?'disabled':''}>${state.importing?'처리 중…':'워크스페이스에 추가'}</button></div>`;
}
async function prepareImport(file) {
  if(!file||state.importing)return;
  state.pendingImport=null;
  if(file.size>state.config.limits.maxImportBytes){renderImport('파일 크기는 5 MB 이하여야 해요. 큰 파일은 외부 검색 인덱스에 적재해 주세요.');return;}
  state.importing=true;renderImport();
  try{const text=await file.text();const parsed=parseImport(text,file.name);state.pendingImport={name:file.name,bytes:file.size,records:parsed.records,rejected:parsed.rejected||0,warnings:parsed.warnings||[]};state.importing=false;renderImport(parsed.records.length?'':'가져올 수 있는 유효한 기록이 없어요. 샘플 파일의 필드 형식을 확인해 주세요.');}catch(error){state.importing=false;renderImport(error.message||'파일 형식을 확인해 주세요.');}
}
async function commitImport() {
  const pending=state.pendingImport;if(!pending?.records.length||state.importing)return;
  state.importing=true;renderImport();
  const id=crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const idMap=new Map(pending.records.map((record,index)=>[record.id,`local-${id.slice(0,8)}-${index+1}`]));
  const records=pending.records.map((record,index)=>normalizeRecord({...record,id:`local-${id.slice(0,8)}-${index+1}`,related:(record.related||[]).map(related=>idMap.get(related)||related)},index));
  const collection={id,name:pending.name,bytes:pending.bytes,importedAt:new Date().toISOString(),records};
  const collections=[collection,...state.collections];
  try{await dbSet('collections',collections);state.collections=collections;state.pendingImport=null;closeDialog('import-dialog');state.view='search';state.scope=`collection:${id}`;state.query='';state.kind='all';state.source='all';await runSearch();toast(`${number(records.length)}개 기록을 가져왔어요.`);}catch(error){state.importing=false;renderImport(error.message);}
}
function download(text,name,type='application/json') {
  const blob=new Blob([text],{type:`${type};charset=utf-8`});const url=URL.createObjectURL(blob);const anchor=document.createElement('a');anchor.href=url;anchor.download=name;document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function clipboard(text) {
  try{await navigator.clipboard.writeText(String(text));toast('클립보드에 복사했어요.');}catch{toast('클립보드 접근이 차단되었어요. 값을 직접 선택해 복사해 주세요.','error');}
}
let toastTimer;
function toast(message,type='success') { clearTimeout(toastTimer);$('#toast-region').innerHTML=`<div class="toast ${type==='error'?'error':''}">${icon(type==='error'?'alert':'check')}<span>${esc(message)}</span></div>`;toastTimer=setTimeout(()=>{$('#toast-region').innerHTML='';},4500); }
function openLogin() { renderLogin();showDialog('login-dialog');setTimeout(()=>$('#workspace-password')?.focus(),50); }
function renderLogin(error='') { $('#login-content').innerHTML=`<div class="modal-heading"><div><span class="eyebrow">PRIVATE WORKSPACE</span><h2 id="login-title">워크스페이스 로그인</h2></div><button class="icon-button" data-close="login-dialog" aria-label="로그인 닫기">${icon('close')}</button></div><p class="login-copy">외부 검색 인덱스에 접근하려면 운영자가 설정한 워크스페이스 비밀번호를 입력하세요.</p><form id="login-form"><label class="login-label" for="workspace-password">워크스페이스 비밀번호</label><input id="workspace-password" class="text-input" type="password" name="password" autocomplete="current-password" required maxlength="1024" ${state.loginBusy?'disabled':''}><p class="login-error" role="alert">${esc(error)}</p><div class="modal-actions"><button class="button subtle" type="button" data-close="login-dialog">취소</button><button class="button primary" type="submit" ${state.loginBusy?'disabled':''}>${state.loginBusy?'확인 중…':'로그인'}</button></div></form>`; }
async function login(password) {
  if(state.loginBusy)return;state.loginBusy=true;renderLogin();
  try{const response=await fetch('/api/session',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});const payload=await response.json();if(!response.ok)throw new Error(payload.error||'로그인할 수 없어요.');await refreshConfig(false);closeDialog('login-dialog');toast('워크스페이스에 로그인했어요.');if(state.view==='search'&&['remote','public'].includes(state.scope))await runSearch();else render();}catch(error){state.loginBusy=false;renderLogin(error.message||'서버에 연결하지 못했어요.');$('#workspace-password')?.focus();}finally{state.loginBusy=false;}
}
async function refreshConfig(showToast=true) {
  try{const response=await fetch('/api/config',{cache:'no-store',credentials:'same-origin'});if(!response.ok)throw new Error('설정 API 오류');const payload=await response.json();state.config={...state.config,...payload,limits:{...state.config.limits,...payload.limits}};state.apiAvailable=true;state.configurationError=payload.configurationError?'외부 검색 연결 설정을 확인해 주세요. 설정 화면에서 필요한 항목을 볼 수 있어요.':'';if(showToast)toast('연결 설정을 새로 확인했어요.');}catch{state.apiAvailable=false;if(showToast)toast('API에 연결하지 못했어요. 샘플과 내 자료는 계속 사용할 수 있어요.','error');}
  if(showToast)render();
}
async function logout() { state.requestId++;state.controller?.abort();state.controller=null;state.publicLookup=null;state.loading=false;try{const response=await fetch('/api/session',{method:'DELETE',credentials:'same-origin'});if(!response.ok)throw new Error('로그아웃하지 못했어요.');state.config.authenticated=false;state.result=blankResult();render();toast('로그아웃했어요.');}catch(error){toast(error.message,'error');} }
function navigate(view) { if(!viewNames[view])return;state.view=view;state.exportOpen=false;state.menuOpen=false;const url=new URL(location.href);url.hash=view==='search'?'':view;history.replaceState(null,'',url);render();window.scrollTo({top:0,behavior:state.reducedMotion?'auto':'smooth'}); }
function resetQuery() { state.query='';state.kind='all';state.source='all';state.sort='relevance';return runSearch(); }

document.addEventListener('click',async event=>{
  const closer=event.target.closest('[data-close]');if(closer){event.preventDefault();closeDialog(closer.dataset.close);return;}
  const button=event.target.closest('[data-action]');
  if(!button){if(state.exportOpen&&!event.target.closest('.dropdown')){state.exportOpen=false;render();}return;}
  event.preventDefault();
  const action=button.dataset.action;
  try{
  switch(action){
    case 'navigate':navigate(button.dataset.view);break;
    case 'navigate-search':navigate('search');$('#search-input')?.focus();break;
    case 'menu':state.menuOpen=!state.menuOpen;render();break;
    case 'close-nav':state.menuOpen=false;render();break;
    case 'help':showDialog('help-dialog');break;
    case 'public-example':state.scope='public';state.query=button.dataset.query||'cloudflare.com';state.kind='all';state.source='all';navigate('search');await runSearch();break;
    case 'pivot':closeDialog('detail-dialog');state.scope='public';state.query=button.dataset.query;state.kind='all';state.source='all';navigate('search');await runSearch();break;
    case 'example':state.query=button.dataset.query;state.kind='all';state.source='all';if(state.scope==='local'||state.scope.startsWith('collection:'))state.scope='sample';await runSearch();break;
    case 'scope':state.scope=button.dataset.scope;state.query='';state.kind='all';state.source='all';await runSearch();break;
    case 'kind':state.kind=button.dataset.kind;await runSearch();break;
    case 'layout':state.layout=button.dataset.layout;savePrefs();render();break;
    case 'refresh-search':await runSearch({remember:false,forceLookup:true});break;
    case 'reset-search':await resetQuery();break;
    case 'next-page':if(state.result.nextCursor){state.cursors[state.page+1]=state.result.nextCursor;state.page++;await runSearch({reset:false,remember:false});}break;
    case 'previous-page':if(state.page>0){state.page--;await runSearch({reset:false,remember:false});}break;
    case 'saved-next':state.savedPage++;render();break;
    case 'saved-previous':state.savedPage=Math.max(0,state.savedPage-1);render();break;
    case 'save':await toggleSave(button.dataset.id);break;
    case 'detail':{const record=findRecord(button.dataset.id);if(record)detail(record);break;}
    case 'copy-value':{const record=findRecord(button.dataset.id);if(record)await clipboard(record.value);break;}
    case 'export-menu':state.exportOpen=!state.exportOpen;render();break;
    case 'export':{const records=state.view==='saved'?state.bookmarks:state.result.items;state.exportOpen=false;render();if(!records.length){toast('내보낼 기록이 없어요.');break;}const format=button.dataset.format;download(exportRecords(records,format),`tracefield-${state.view==='saved'?'saved':'results'}-${new Date().toISOString().slice(0,10)}.${format}`,format==='csv'?'text/csv':'application/json');toast(`${number(records.length)}개 기록을 내보냈어요.`);break;}
    case 'export-record':{const record=findRecord(button.dataset.id);if(record)download(exportRecords([record],'json'),'tracefield-record.json');break;}
    case 'import':openImport();break;
    case 'commit-import':await commitImport();break;
    case 'download-template':{const sample=state.samples.slice(0,3);download(exportRecords(sample,'json'),'tracefield-import-template.json');break;}
    case 'browse-source':state.scope=button.dataset.scope;state.source='all';state.kind='all';state.query='';navigate('search');await runSearch();break;
    case 'export-collection':{const collection=state.collections.find(c=>c.id===button.dataset.id);if(collection)download(exportRecords(collection.records,'json'),'tracefield-collection.json');break;}
    case 'delete-collection':{const collection=state.collections.find(c=>c.id===button.dataset.id);if(collection&&confirm(`“${collection.name}” 컬렉션을 이 브라우저에서 삭제할까요? 저장한 기록의 사본은 유지됩니다.`)){const next=state.collections.filter(c=>c.id!==collection.id);await dbSet('collections',next);state.collections=next;if(state.scope===`collection:${collection.id}`)state.scope='local';if(state.scope!=='remote')await runSearch({remember:false});else render();toast('컬렉션을 삭제했어요.');}break;}
    case 'clear-bookmarks':if(confirm('저장한 기록을 모두 비울까요?')){await dbSet('bookmarks',[]);state.bookmarks=[];state.savedPage=0;render();toast('저장한 기록을 비웠어요.');}break;
    case 'clear-history':if(confirm('검색 기록을 모두 비울까요?')){await dbSet('history',[]);state.history=[];render();toast('검색 기록을 비웠어요.');}break;
    case 'delete-history':{const next=state.history.filter((_,index)=>index!==Number(button.dataset.index));await dbSet('history',next);state.history=next;render();break;}
    case 'run-history':{const item=state.history[Number(button.dataset.index)];if(!item)break;state.query=item.q;state.kind=item.kind;state.source=item.source;state.sort=item.sort||'relevance';state.scope=item.scope||'all';if(state.scope.startsWith('collection:')&&!state.collections.some(c=>`collection:${c.id}`===state.scope))state.scope='local';if(state.scope==='remote'&&state.config.mode!=='opensearch'){toast('외부 인덱스가 현재 연결되지 않았어요.','error');break;}navigate('search');await runSearch();break;}
    case 'theme':state.theme=button.dataset.theme;document.documentElement.dataset.theme=state.theme;savePrefs();render();break;
    case 'check-config':await refreshConfig();break;
    case 'login':openLogin();break;
    case 'logout':await logout();break;
    case 'backup':{const records=[...allLocalRecords(),...state.bookmarks];const unique=[...new Map(records.map(r=>[r.id,r])).values()];if(!unique.length){toast('백업할 내 자료나 저장 기록이 없어요.');break;}download(exportRecords(unique,'json'),`tracefield-backup-${new Date().toISOString().slice(0,10)}.json`);toast(`${number(unique.length)}개 기록을 백업했어요. 복원 시 파일당 5 MiB·10,000건 제한이 적용돼요.`);break;}
    case 'clear-local':if(confirm('가져온 컬렉션, 저장한 기록, 검색 이력을 이 브라우저에서 모두 삭제할까요? 필요한 자료를 먼저 백업하세요.')){const db=await database();await new Promise((resolve,reject)=>{const tx=db.transaction('workspace','readwrite');tx.objectStore('workspace').clear();tx.oncomplete=resolve;tx.onerror=()=>reject(new Error('자료를 삭제하지 못했어요.'));});state.collections=[];state.bookmarks=[];state.history=[];state.savedPage=0;state.result=blankResult();state.scope=state.config.mode==='opensearch'?'remote':'public';state.publicLookup=null;state.query='';state.kind='all';state.source='all';await runSearch({remember:false});toast('브라우저 자료를 삭제했어요.');}break;
  }}catch(error){toast(error.message||'작업을 완료하지 못했어요.','error');}
});
document.addEventListener('submit',event=>{
  if(event.target.id==='search-form'){event.preventDefault();state.query=$('#search-input').value;runSearch();}
  if(event.target.id==='login-form'){event.preventDefault();const password=$('#workspace-password').value;login(password);}
});
document.addEventListener('input',event=>{if(event.target.id==='search-input')state.query=event.target.value;});
document.addEventListener('change',event=>{
  if(event.target.id==='source-filter'){state.source=event.target.value;runSearch();}
  if(event.target.id==='sort-filter'){state.sort=event.target.value;runSearch();}
  if(event.target.id==='import-file')prepareImport(event.target.files?.[0]);
  if(event.target.id==='motion-toggle'){state.reducedMotion=event.target.checked;document.documentElement.dataset.motion=state.reducedMotion?'reduce':'normal';savePrefs();}
});
document.addEventListener('keydown',event=>{
  const graphNode=event.target.closest?.('.board-node[data-action]');
  if(graphNode&&['Enter',' '].includes(event.key)){event.preventDefault();graphNode.dispatchEvent(new MouseEvent('click',{bubbles:true}));return;}
  const editing=['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable;
  if(event.key==='/'&&!editing&&!document.querySelector('dialog[open]')){event.preventDefault();if(state.view!=='search')navigate('search');$('#search-input')?.focus();}
  if(event.key==='Escape'&&!document.querySelector('dialog[open]')){state.menuOpen=false;state.exportOpen=false;render();}
});
document.addEventListener('dragover',event=>{const dropzone=event.target.closest('#dropzone');if(dropzone){event.preventDefault();dropzone.classList.add('dragging');}});
document.addEventListener('dragleave',event=>{const dropzone=event.target.closest('#dropzone');if(dropzone&&!dropzone.contains(event.relatedTarget))dropzone.classList.remove('dragging');});
document.addEventListener('drop',event=>{const dropzone=event.target.closest('#dropzone');if(dropzone){event.preventDefault();dropzone.classList.remove('dragging');prepareImport(event.dataTransfer.files?.[0]);}});
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('click',event=>{if(event.target===dialog){const bounds=dialog.getBoundingClientRect();if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)dialog.close();}}));

async function boot() {
  const params=new URLSearchParams(location.search);state.query=(params.get('q')||'').slice(0,256);state.kind=KINDS.includes(params.get('kind'))?params.get('kind'):'all';
  render();
  const [samples,storage] = await Promise.allSettled([
    fetch('/data/demo.json').then(response=>{if(!response.ok)throw new Error('샘플 데이터를 불러오지 못했어요.');return response.json();}).then(data=>data.map((record,index)=>normalizeRecord(record,index))),
    Promise.all([dbGet('collections',[]),dbGet('bookmarks',[]),dbGet('history',[])])
  ]);
  if(samples.status==='fulfilled')state.samples=samples.value;else state.error=samples.reason.message;
  if(storage.status==='fulfilled'){
    const [collections,bookmarks,entries]=storage.value;
    state.collections=Array.isArray(collections)?collections.filter(c=>c&&Array.isArray(c.records)).map(c=>({...c,records:c.records.flatMap((r,i)=>{try{return [normalizeRecord(r,i)];}catch{return [];}})})):[];
    state.bookmarks=Array.isArray(bookmarks)?bookmarks.flatMap((r,i)=>{try{return [normalizeRecord(r,i)];}catch{return [];}}):[];
    state.history=Array.isArray(entries)?entries.filter(item=>item&&typeof item.q==='string').slice(0,30):[];
  }else{state.storageReady=false;toast('브라우저 저장소에 접근할 수 없어요. 검색은 사용할 수 있지만 저장·가져오기는 제한돼요.','error');}
  await refreshConfig(false);
  const restoredScope=params.get('scope');
  if(['public','all','local','sample',...(state.config.mode==='opensearch'?['remote']:[])].includes(restoredScope)||state.collections.some(c=>`collection:${c.id}`===restoredScope))state.scope=restoredScope;
  else state.scope=state.config.mode==='opensearch'?'remote':'public';
  const hash=location.hash.replace('#','');if(viewNames[hash])state.view=hash;
  await runSearch({remember:false});
  if(samples.status==='rejected'){toast('샘플 데이터를 불러오지 못했어요. 새로고침하거나 내 자료를 가져와 주세요.','error');}
}
boot().catch(error=>{state.loading=false;state.error=error.message||'워크스페이스를 시작하지 못했어요.';render();toast(state.error,'error');});
