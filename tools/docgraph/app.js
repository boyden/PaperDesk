// Document console: list, checks, graph and activity over the read-only scan from /api/graph.
import {KINDS, STATUSES, COLUMNS, PAGE_SIZES, EXECUTION_ROLES, deriveDocuments, statusCount, filterDocuments,
  sortDocuments, paginate, filterBroken, toCsv} from './model.js';

const $ = id => document.getElementById(id);
const ROUTES = {documents: '全部文档', broken: '断开引用', graph: '关系图', activity: '最近变动'};
const STATUS_TITLES = {all: '全部文档', unreferenced: '未被引用', indexOnly: '仅被索引引用', untracked: '未纳入 Git',
  broken: '含断开引用', isolated: '完全孤立', modified: '有未提交修改', sessionNew: '本次监测新增'};
const STATUS_DESCRIPTIONS = {
  all: '按编号、角色、引用情况和 Git 状态查找文档。',
  unreferenced: '没有任何文档链接到它们。可能需要从索引或相关记录加上链接，也可能已经不再需要。',
  indexOnly: '只有 README 索引链接到它们，没有正文引用。不一定有问题，仅供检查。',
  untracked: '还没有提交到 Git 的文档。',
};
const EVENT_NAMES = {added: '新增', changed: '修改', removed: '移除'};
const COLUMN_STORE = 'paperdesk.docgraph.columns';

const state = {
  data: null, docs: new Map(), edges: [], loading: false, paused: false, error: '', lastSync: 0, lastNew: null,
  route: 'documents', selected: null,
  list: {query: '', role: 'all', kind: 'all', status: 'all', mentions: false, sort: {key: 'modified', direction: 'desc'}, page: 1, size: 50},
  broken: {query: '', role: 'all', reason: 'all', page: 1, size: 50},
  activity: {kind: 'all', page: 1, size: 50},
  graph: {roles: null, mentions: false},
  columns: loadColumns(),
};

function loadColumns() {
  try {
    const saved = JSON.parse(localStorage.getItem(COLUMN_STORE) || 'null');
    if (Array.isArray(saved)) return new Set(saved.filter(key => COLUMNS.some(column => column.key === key)));
  } catch {}
  return new Set(COLUMNS.filter(column => column.default).map(column => column.key));
}
function saveColumns() { try { localStorage.setItem(COLUMN_STORE, JSON.stringify([...state.columns])); } catch {} }

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function time(stamp, withSeconds = false) {
  if (!stamp) return '—';
  return new Intl.DateTimeFormat('zh-CN', {timeZone: 'America/New_York', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    ...(withSeconds ? {second: '2-digit'} : {})}).format(new Date(stamp * 1000));
}
function size(bytes) { return bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(1) + ' KB'; }
function roleLabel(role) { return state.data?.roles[role]?.label || role; }
function docName(node) { return (node.code ? node.code + ' · ' : '') + node.title; }
let toastTimer = null;
function toast(message) {
  $('toast').textContent = message; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3000);
}
function download(name, text, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], {type})), link = el('a');
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function options(select, entries, value) {
  select.replaceChildren(...entries.map(([key, label]) => { const option = el('option', label); option.value = key; return option; }));
  select.value = value;
}

/* ---------- routing ---------- */
function readRoute() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const route = ROUTES[path] ? path : 'documents';
  const params = new URLSearchParams(query);
  state.route = route;
  if (route === 'documents') {
    const status = params.get('status');
    state.list.status = STATUSES[status] ? status : 'all';
    state.list.page = 1;
  }
  render();
}
function go(hash) { if (location.hash === hash) readRoute(); else location.hash = hash; }

/* ---------- data ---------- */
async function load(manual = false) {
  if (state.loading || (!manual && state.paused)) return;
  state.loading = true; renderSync();
  try {
    const response = await fetch('/api/graph', {cache: 'no-store'});
    if (!response.ok) throw Error('扫描服务返回 ' + response.status);
    const data = await response.json(), changed = !state.data || data.revision !== state.data.revision;
    state.data = data; state.error = ''; state.lastSync = Date.now() / 1000;
    if (!state.graph.roles) state.graph.roles = new Set(Object.keys(data.roles));
    if (state.lastNew !== null && data.metrics.sessionNew > state.lastNew) toast(`发现 ${data.metrics.sessionNew - state.lastNew} 份新文档`);
    state.lastNew = data.metrics.sessionNew;
    if (changed) derive();
    if (changed || manual) render();
    if (manual) toast(changed ? '已刷新，文档有变化' : '已刷新，没有变化');
  } catch (error) {
    state.error = (error instanceof TypeError ? '无法连接文档服务' : error.message) + '。已显示上次结果。';
    if (manual) toast('刷新失败');
    render();
  } finally { state.loading = false; renderSync(); }
}
function derive() {
  const {nodes, edges} = deriveDocuments(state.data, {mentions: state.list.mentions});
  state.docs = nodes; state.edges = edges;
  if (state.selected && !nodes.has(state.selected)) state.selected = null;
  graphDerive();
}

/* ---------- shell ---------- */
function renderSync() {
  const sync = $('sync'), label = sync.querySelector('span');
  sync.className = 'sync' + (state.error ? ' error' : state.paused ? ' paused' : '');
  label.textContent = state.error ? '刷新失败' : state.loading && !state.data ? '正在读取' : state.paused ? '已暂停 · ' + time(state.lastSync, true) : '已同步 · ' + time(state.lastSync, true);
  $('pause').textContent = state.paused ? '恢复自动刷新' : '暂停自动刷新';
  $('refresh').disabled = state.loading;
}
function renderNav() {
  const docs = [...state.docs.values()], ready = !!state.data;
  const count = (id, value) => { $(id).textContent = ready ? value : '—'; };
  count('nav-documents', docs.length);
  count('nav-broken', state.data?.brokenLinks.length ?? 0);
  for (const status of ['unreferenced', 'indexOnly', 'untracked']) count('nav-' + status, statusCount(docs, status));
  count('nav-activity', state.data?.events.length ?? 0);
  $('nav-broken').classList.toggle('alert', ready && state.data.brokenLinks.length > 0);
  $('nav-untracked').classList.toggle('warn', ready && statusCount(docs, 'untracked') > 0);
  for (const link of document.querySelectorAll('.sidenav a')) {
    const active = link.dataset.route === state.route && (state.route !== 'documents' || (link.dataset.status || 'all') === (['unreferenced', 'indexOnly', 'untracked'].includes(state.list.status) ? state.list.status : 'all'));
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
  $('crumb').textContent = state.route === 'documents' ? STATUS_TITLES[state.list.status] : ROUTES[state.route];
  document.title = $('crumb').textContent + ' · PaperDesk 文档后台';
  if (state.data) $('nav-foot').textContent = `Git ${state.data.head || '—'} · 只读：不修改、不上传任何文档`;
}
function render() {
  for (const route of Object.keys(ROUTES)) $('page-' + route).hidden = route !== state.route;
  $('error-banner').hidden = !state.error; $('error-text').textContent = state.error;
  renderNav();
  if (state.route === 'documents') renderDocuments();
  if (state.route === 'broken') renderBroken();
  if (state.route === 'graph') renderGraph();
  if (state.route === 'activity') renderActivity();
  renderDrawer();
}

/* ---------- shared table pieces ---------- */
function stateBox(id, kind, title, text, action) {
  const box = $(id); box.hidden = !kind; box.replaceChildren();
  if (!kind) return;
  box.className = 'state ' + kind;
  box.append(el('strong', title));
  if (text) box.append(el('p', text));
  if (action) { const button = el('button', action.label, 'btn small'); button.type = 'button'; button.addEventListener('click', action.run); box.append(button); }
}
function pager(id, result, view) {
  const box = $(id); box.replaceChildren();
  if (!result.total) return;
  const info = el('span', `第 ${result.from}–${result.to} 条，共 ${result.total} 条`, 'muted');
  const sizeSelect = el('select'); sizeSelect.setAttribute('aria-label', '每页条数');
  options(sizeSelect, PAGE_SIZES.map(n => [String(n), n + ' 条/页']), String(view.size));
  sizeSelect.addEventListener('change', () => { view.size = Number(sizeSelect.value); view.page = 1; render(); });
  const prev = el('button', '上一页', 'btn small'), next = el('button', '下一页', 'btn small');
  prev.type = next.type = 'button'; prev.disabled = result.page <= 1; next.disabled = result.page >= result.pages;
  prev.addEventListener('click', () => { view.page = result.page - 1; render(); });
  next.addEventListener('click', () => { view.page = result.page + 1; render(); });
  box.append(info, sizeSelect, prev, el('span', `${result.page} / ${result.pages}`, 'muted'), next);
}
function docButton(id, label) {
  const node = state.docs.get(id), button = el('button', label ?? (node ? docName(node) : id), 'row-link');
  button.type = 'button'; button.disabled = !node;
  button.addEventListener('click', event => { event.stopPropagation(); select(id); });
  return button;
}
function tag(text, kind = '') { return el('span', text, 'tag' + (kind ? ' ' + kind : '')); }

/* ---------- documents ---------- */
function setupDocumentFilters() {
  const view = state.list;
  $('doc-search').addEventListener('input', event => { view.query = event.target.value; view.page = 1; render(); });
  $('doc-role').addEventListener('change', event => { view.role = event.target.value; view.page = 1; render(); });
  $('doc-kind').addEventListener('change', event => { view.kind = event.target.value; view.page = 1; render(); });
  $('doc-status').addEventListener('change', event => {
    const status = event.target.value;
    go(status === 'all' ? '#/documents' : '#/documents?status=' + status);
  });
  $('doc-mentions').addEventListener('change', event => { view.mentions = event.target.checked; derive(); render(); });
  $('doc-reset').addEventListener('click', resetDocumentFilters);
  $('doc-export').addEventListener('click', exportDocuments);
  $('columns-button').addEventListener('click', () => toggleColumnsMenu());
  document.addEventListener('pointerdown', event => { if (!event.target.closest('.menu-wrap')) toggleColumnsMenu(false); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('columns-menu').hidden) { toggleColumnsMenu(false); $('columns-button').focus(); } });
}
function resetDocumentFilters() {
  Object.assign(state.list, {query: '', role: 'all', kind: 'all', page: 1});
  $('doc-search').value = '';
  go('#/documents');
}
function toggleColumnsMenu(open = $('columns-menu').hidden) {
  $('columns-menu').hidden = !open; $('columns-button').setAttribute('aria-expanded', String(open));
  if (!open) return;
  const menu = $('columns-menu'); menu.replaceChildren();
  for (const column of COLUMNS) {
    const label = el('label'), input = el('input'); input.type = 'checkbox';
    input.checked = state.columns.has(column.key); input.disabled = !!column.fixed;
    input.addEventListener('change', () => { input.checked ? state.columns.add(column.key) : state.columns.delete(column.key); saveColumns(); render(); });
    label.append(input, column.label); menu.append(label);
  }
}
function visibleDocuments() {
  const docs = [...state.docs.values()];
  return sortDocuments(filterDocuments(docs, state.list), state.list.sort, state.data?.roles || {});
}
function renderDocuments() {
  const view = state.list, ready = !!state.data;
  $('documents-title').textContent = STATUS_TITLES[view.status];
  $('documents-desc').textContent = STATUS_DESCRIPTIONS[view.status] || STATUS_DESCRIPTIONS.all;
  if (ready) {
    const docs = [...state.docs.values()];
    options($('doc-role'), [['all', '全部角色'], ...Object.entries(state.data.roles).map(([key, info]) => [key, `${info.label}（${docs.filter(d => d.role === key).length}）`])], view.role);
    options($('doc-kind'), [['all', '全部类型'], ...Object.entries(KINDS).map(([key, label]) => [key, label])], view.kind);
    options($('doc-status'), Object.entries(STATUSES).map(([key, label]) => [key, key === 'all' ? label : `${label}（${statusCount(docs, key)}）`]), view.status);
  }
  $('doc-mentions').checked = view.mentions;
  const columns = COLUMNS.filter(column => state.columns.has(column.key));
  const head = $('doc-head'); head.replaceChildren();
  for (const column of columns) {
    const th = el('th'), button = el('button', column.label, 'sort'); button.type = 'button';
    const active = view.sort.key === column.key;
    th.setAttribute('aria-sort', active ? (view.sort.direction === 'asc' ? 'ascending' : 'descending') : 'none');
    if (column.numeric) th.className = 'num';
    if (active) button.append(el('span', view.sort.direction === 'asc' ? ' ↑' : ' ↓', 'sort-mark'));
    button.addEventListener('click', () => {
      view.sort = {key: column.key, direction: active && view.sort.direction === 'desc' ? 'asc' : active ? 'desc' : column.numeric || column.key === 'modified' ? 'desc' : 'asc'};
      view.page = 1; render();
    });
    th.append(button); head.append(th);
  }
  const body = $('doc-body'); body.replaceChildren();
  if (!ready) {
    $('doc-summary').textContent = '—'; pager('doc-pager', {total: 0}, view);
    return state.error ? stateBox('doc-state', 'error', '无法读取文档', state.error, {label: '重试', run: () => load(true)})
      : stateBox('doc-state', 'loading', '正在扫描文档…');
  }
  const rows = visibleDocuments(), result = paginate(rows, view.page, view.size);
  view.page = result.page;
  const filtered = view.query || view.role !== 'all' || view.kind !== 'all' || view.status !== 'all';
  $('doc-summary').textContent = filtered ? `筛选出 ${rows.length} 份，共 ${state.docs.size} 份文档` : `共 ${state.docs.size} 份文档`;
  if (!rows.length) stateBox('doc-state', 'empty', view.status !== 'all' && !view.query && view.role === 'all' && view.kind === 'all' ? `没有${STATUS_TITLES[view.status]}的文档` : '没有符合条件的文档', '调整搜索词或筛选条件。', {label: '重置筛选', run: resetDocumentFilters});
  else stateBox('doc-state');
  for (const node of result.rows) {
    const tr = el('tr'); tr.tabIndex = 0; tr.dataset.id = node.id; tr.className = state.selected === node.id ? 'selected' : '';
    tr.addEventListener('click', () => select(node.id));
    tr.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(node.id); } });
    for (const column of columns) {
      const td = el('td'); if (column.numeric) td.className = 'num';
      if (column.key === 'code') td.textContent = node.code || '—';
      else if (column.key === 'title') { td.className = 'title-cell'; td.append(el('span', node.title)); if (node.sessionNew) td.append(tag('新增', 'info')); }
      else if (column.key === 'role') td.textContent = roleLabel(node.role);
      else if (column.key === 'kind') td.textContent = KINDS[node.kind];
      else if (column.key === 'brokenCount') td.append(node.brokenCount ? tag(String(node.brokenCount), 'alert') : el('span', '0', 'muted'));
      else if (column.key === 'incoming') td.append(node.incoming ? el('span', String(node.incoming)) : tag('0', 'warn'));
      else if (column.key === 'git') td.append(node.untracked ? tag('未纳入', 'warn') : node.modifiedInGit ? tag('有修改', 'info') : el('span', '已提交', 'muted'));
      else if (column.key === 'modified') td.textContent = time(node.modified);
      else if (column.key === 'path') { td.className = 'path-cell'; td.textContent = node.id; }
      else if (column.key === 'bytes') td.textContent = size(node.bytes);
      else td.textContent = node[column.key];
      tr.append(td);
    }
    body.append(tr);
  }
  pager('doc-pager', result, view);
}
function exportDocuments() {
  if (!state.data) return;
  const rows = visibleDocuments(), columns = COLUMNS.filter(column => state.columns.has(column.key));
  const value = (node, key) => key === 'role' ? roleLabel(node.role) : key === 'kind' ? KINDS[node.kind] : key === 'modified' ? time(node.modified) : key === 'path' ? node.id : node[key];
  download('paperdesk-documents.csv', toCsv(columns.map(c => c.label), rows.map(node => columns.map(c => value(node, c.key)))));
  toast(`已导出 ${rows.length} 份文档`);
}

/* ---------- broken links ---------- */
function setupBrokenFilters() {
  const view = state.broken;
  $('broken-search').addEventListener('input', event => { view.query = event.target.value; view.page = 1; render(); });
  $('broken-role').addEventListener('change', event => { view.role = event.target.value; view.page = 1; render(); });
  $('broken-reason').addEventListener('change', event => { view.reason = event.target.value; view.page = 1; render(); });
  $('broken-reset').addEventListener('click', () => { Object.assign(view, {query: '', role: 'all', reason: 'all', page: 1}); $('broken-search').value = ''; $('broken-reason').value = 'all'; render(); });
  $('broken-export').addEventListener('click', () => {
    if (!state.data) return;
    const rows = filterBroken(state.data.brokenLinks, state.docs, view);
    download('paperdesk-broken-links.csv', toCsv(['来源文档', '来源路径', '链接目标', '问题'], rows.map(link => [state.docs.get(link.source)?.title || '', link.source, link.target, link.reason])));
    toast(`已导出 ${rows.length} 条断开引用`);
  });
}
function renderBroken() {
  const view = state.broken, body = $('broken-body'); body.replaceChildren();
  if (!state.data) { pager('broken-pager', {total: 0}, view); return stateBox('broken-state', state.error ? 'error' : 'loading', state.error ? '无法读取文档' : '正在扫描文档…', state.error, state.error ? {label: '重试', run: () => load(true)} : null); }
  options($('broken-role'), [['all', '全部角色'], ...Object.entries(state.data.roles).map(([key, info]) => [key, info.label])], view.role);
  const rows = filterBroken(state.data.brokenLinks, state.docs, view).sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target));
  const result = paginate(rows, view.page, view.size); view.page = result.page;
  const total = state.data.brokenLinks.length;
  $('broken-summary').textContent = rows.length === total ? `共 ${total} 条` : `筛选出 ${rows.length} 条，共 ${total} 条`;
  if (!total) stateBox('broken-state', 'empty', '没有断开的引用', '所有本地链接都能找到目标文件和锚点。');
  else if (!rows.length) stateBox('broken-state', 'empty', '没有符合条件的断开引用', '调整搜索词或筛选条件。');
  else stateBox('broken-state');
  for (const link of result.rows) {
    const tr = el('tr'), source = el('td'), target = el('td', link.target, 'path-cell'), reason = el('td'), action = el('td', undefined, 'actions-col');
    source.append(docButton(link.source)); source.append(el('div', link.source, 'muted small path-cell'));
    reason.append(tag(link.reason, 'alert'));
    const read = el('button', '查看原文', 'btn small'); read.type = 'button'; read.disabled = !state.docs.has(link.source);
    read.addEventListener('click', () => readDocument(link.source, link.target));
    action.append(read); tr.append(source, target, reason, action); body.append(tr);
  }
  pager('broken-pager', result, view);
}

/* ---------- activity ---------- */
function renderActivity() {
  const view = state.activity, body = $('activity-body'); body.replaceChildren();
  if (!state.data) { pager('activity-pager', {total: 0}, view); return stateBox('activity-state', state.error ? 'error' : 'loading', state.error ? '无法读取文档' : '正在扫描文档…', state.error); }
  $('activity-desc').textContent = `服务自 ${time(state.data.startedAt)} 启动以来检测到的新增、修改和移除。服务重启后重新记录。`;
  const rows = state.data.events.filter(event => view.kind === 'all' || event.kind === view.kind);
  const result = paginate(rows, view.page, view.size); view.page = result.page;
  $('activity-summary').textContent = `共 ${rows.length} 条`;
  if (!rows.length) stateBox('activity-state', 'empty', '还没有变动', '文档新增、修改或移除后会出现在这里。'); else stateBox('activity-state');
  for (const event of result.rows) {
    const tr = el('tr'), doc = el('td');
    doc.append(state.docs.has(event.path) ? docButton(event.path) : el('span', event.path, 'muted'));
    const kind = el('td'); kind.append(tag(EVENT_NAMES[event.kind], event.kind === 'removed' ? 'warn' : event.kind === 'added' ? 'info' : ''));
    tr.append(el('td', time(event.time, true)), kind, doc);
    body.append(tr);
  }
  pager('activity-pager', result, view);
}

/* ---------- drawer ---------- */
function select(id) { state.selected = id; render(); $('drawer-close').focus({preventScroll: true}); }
function closeDrawer() { const last = state.selected; state.selected = null; render(); document.querySelector(`#doc-body tr[data-id="${CSS.escape(last || '')}"]`)?.focus(); }
function relationList(id, edges, direction) {
  const list = $(id); list.replaceChildren();
  const sorted = [...edges].sort((a, b) => a[direction].localeCompare(b[direction]));
  for (const edge of sorted) {
    const item = el('li'); item.append(docButton(edge[direction]));
    const other = state.docs.get(edge[direction]);
    item.append(el('span', roleLabel(other.role) + (edge.types.includes('link') ? '' : ' · 路径提及'), 'muted small'));
    list.append(item);
  }
  if (!sorted.length) list.append(el('li', direction === 'source' ? '没有文档引用它。' : '没有引用其他文档。', 'muted'));
}
function renderDrawer() {
  const node = state.selected && state.docs.get(state.selected);
  $('drawer').hidden = !node; document.body.classList.toggle('with-drawer', !!node);
  if (!node) return;
  $('detail-meta').textContent = `${roleLabel(node.role)} · ${KINDS[node.kind]}${node.code ? ' · ' + node.code : ''}`;
  $('detail-title').textContent = node.title; $('detail-path').textContent = node.id;
  const facts = $('detail-facts'); facts.replaceChildren();
  const fact = (label, value) => { facts.append(el('dt', label)); const dd = el('dd'); typeof value === 'string' ? dd.textContent = value : dd.append(value); facts.append(dd); };
  fact('Git', node.untracked ? tag('未纳入', 'warn') : node.modifiedInGit ? tag('有未提交修改', 'info') : '已提交');
  fact('被引用', node.incoming ? String(node.incoming) + (node.indexOnly ? '（仅索引）' : '') : tag('未被引用', 'warn'));
  fact('引用其他', String(node.outgoing));
  fact('关联角色', node.crossRoles.size ? [...node.crossRoles].map(roleLabel).join('、') : '—');
  fact('最后修改', time(node.modified)); fact('首次提交', time(node.firstCommitted)); fact('大小', size(node.bytes));
  const broken = state.data.brokenLinks.filter(link => link.source === node.id);
  $('detail-broken-section').hidden = !broken.length; $('detail-broken-count').textContent = broken.length;
  $('detail-broken').replaceChildren(...broken.map(link => { const li = el('li'); li.append(tag(link.reason, 'alert'), el('code', link.target)); return li; }));
  $('detail-in-count').textContent = node.incoming; $('detail-out-count').textContent = node.outgoing;
  relationList('detail-in', node.inbound, 'source'); relationList('detail-out', node.outbound, 'target');
}
let readRequest = 0;
async function readDocument(id, highlight = '') {
  const node = state.docs.get(id); if (!node) return;
  const request = ++readRequest;
  $('reader-title').textContent = node.title; $('reader-path').textContent = id; $('reader-text').textContent = '正在读取…'; $('reader').showModal();
  try {
    const response = await fetch('/api/document?path=' + encodeURIComponent(id), {cache: 'no-store'});
    if (!response.ok) throw Error('文档暂时无法读取，请稍后重试。');
    const {text} = await response.json();
    if (request !== readRequest) return;
    const pre = $('reader-text'), at = highlight ? text.indexOf(highlight) : -1;
    if (at < 0) { pre.textContent = text; return; }
    pre.replaceChildren(text.slice(0, at), el('mark', highlight), text.slice(at + highlight.length));
    pre.querySelector('mark').scrollIntoView({block: 'center'});
  } catch (error) { if (request === readRequest) $('reader-text').textContent = error.message; }
}

/* ---------- graph (same drawing as the original network view) ---------- */
const canvas = $('network'), ctx = canvas.getContext('2d');
const CENTERS = {product: [330, 250], engineering: [1270, 250], qa: [1270, 780], architecture: [330, 780], shared: [800, 950], coordination: [800, 440]};
const GRAPH_TITLES = {all: '文档之间，如何协作', cross: '跨角色的直接关联', isolated: '完全孤立的文档', unreferenced: '还没有被其他文档引用',
  indexOnly: '仅被索引收录的文档', broken: '含断开本地引用的文档', sessionNew: '本次监测新增的文档'};
const graph = {positions: new Map(), all: new Map(), edges: [], nodes: [], visibleEdges: [], camera: {x: 0, y: 0, scale: .5}, size: {w: 0, h: 0},
  hovered: null, drawn: new Map(), fitted: false, frame: null, view: 'all', query: ''};
const isCross = edge => {
  const from = graph.all.get(edge.source), to = graph.all.get(edge.target);
  return EXECUTION_ROLES.has(from.role) && EXECUTION_ROLES.has(to.role) && from.role !== to.role;
};
const roleColor = node => state.data.roles[node.role].color;
function graphDerive() {
  if (!state.data) return;
  const {nodes, edges} = deriveDocuments(state.data, {mentions: state.graph.mentions});
  graph.all = nodes; graph.edges = edges;
  for (const node of nodes.values()) node.radius = Math.min(18, 5.7 + Math.sqrt(node.incoming + node.outgoing) * 1.6);
  const crossIds = new Set(edges.filter(isCross).flatMap(edge => [edge.source, edge.target]));
  const query = graph.query.trim().toLocaleLowerCase();
  graph.nodes = [...nodes.values()].filter(node => state.graph.roles.has(node.role)
    && (!query || `${node.title} ${node.id} ${node.code}`.toLocaleLowerCase().includes(query))
    && (graph.view === 'all' || (graph.view === 'cross' ? crossIds.has(node.id) : !!node[graph.view])));
  const ids = new Set(graph.nodes.map(node => node.id));
  graph.visibleEdges = edges.filter(edge => ids.has(edge.source) && ids.has(edge.target) && (graph.view !== 'cross' || isCross(edge)));
  let added = false;
  for (const role of Object.keys(state.data.roles)) {
    [...nodes.values()].filter(node => node.role === role).sort((a, b) => (b.incoming + b.outgoing) - (a.incoming + a.outgoing) || a.id.localeCompare(b.id))
      .forEach((node, index) => {
        if (graph.positions.has(node.id)) return;
        added = true;
        const [cx, cy] = CENTERS[role] || [800, 600], angle = index * 2.399963, radius = index ? 58 * Math.sqrt(index) : 0;
        graph.positions.set(node.id, {x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius * .8});
      });
  }
  for (const id of graph.positions.keys()) if (!nodes.has(id)) graph.positions.delete(id);
  if (added) {
    const all = [...nodes.values()], scale = Math.max(.22, Math.min((graph.size.w || 700) / 1800, (graph.size.h || 430) / 1250));
    for (let pass = 0; pass < 100; pass++) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = graph.positions.get(all[i].id), b = graph.positions.get(all[j].id), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      const minimum = (all[i].radius + all[j].radius + 10) / scale;
      if (d < minimum) { const push = (minimum - d) * .5; a.x -= dx / d * push; a.y -= dy / d * push; b.x += dx / d * push; b.y += dy / d * push; }
    }
    graph.fitted = false;
  }
}
function renderGraph() {
  if (!state.data) return stateBox('graph-state', state.error ? 'error' : 'loading', state.error ? '无法读取文档' : '正在扫描文档…', state.error);
  const all = [...graph.all.values()], metrics = state.data.metrics;
  $('gs-documents').textContent = all.length; $('gs-untracked').textContent = `${metrics.untracked} 份未纳入 Git`;
  $('gs-cross').textContent = graph.edges.filter(isCross).length;
  $('gs-isolated').textContent = all.filter(node => node.isolated).length;
  $('gs-broken').textContent = all.filter(node => node.broken).length; $('gs-broken-links').textContent = `共 ${state.data.brokenLinks.length} 条断开引用`;
  $('gs-new').textContent = metrics.sessionNew; $('gs-created').textContent = `今日创建 ${metrics.createdToday} 份（文件系统时间）`;
  const chips = $('graph-roles'); chips.replaceChildren();
  for (const [role, info] of Object.entries(state.data.roles)) {
    const label = el('label', undefined, 'chip'), input = el('input'), dot = el('i', undefined, 'dot');
    input.type = 'checkbox'; input.checked = state.graph.roles.has(role); dot.style.background = info.color;
    input.addEventListener('change', () => { input.checked ? state.graph.roles.add(role) : state.graph.roles.delete(role); graphDerive(); graph.fitted = false; render(); });
    label.append(input, dot, `${info.label} ${all.filter(node => node.role === role).length}`); chips.append(label);
  }
  $('graph-view').value = graph.view; $('graph-mentions').checked = state.graph.mentions;
  $('graph-title').textContent = GRAPH_TITLES[graph.view];
  $('graph-summary').textContent = `显示 ${graph.nodes.length} / ${all.length} 份文档 · ${graph.visibleEdges.length} 条当前范围内引用${state.graph.mentions ? '（含路径提及）' : ''} · 扫描于 ${time(state.data.generatedAt, true)}`;
  if (!graph.nodes.length) stateBox('graph-state', 'empty', graph.view === 'isolated' ? '目前没有完全孤立的文档' : graph.view === 'sessionNew' ? '监测期间尚无新增文档' : '这个范围里没有文档',
    graph.view === 'isolated' ? '每份文档都至少与另一份有引用关系。' : '试试其他角色、关注项或搜索词。', {label: '清除筛选', run: clearGraphFilters});
  else stateBox('graph-state');
  if (!graph.fitted && graph.size.w) { fit(); graph.fitted = true; }
  draw();
}
function clearGraphFilters() {
  state.graph.roles = new Set(Object.keys(state.data.roles)); graph.view = 'all'; graph.query = ''; $('graph-search').value = '';
  graphDerive(); graph.fitted = false; render();
}
function screen(p) { const {x, y, scale} = graph.camera; return {x: p.x * scale + x, y: p.y * scale + y}; }
function fit() {
  if (!graph.nodes.length || !graph.size.w) return;
  const ps = graph.nodes.map(node => graph.positions.get(node.id));
  const left = Math.min(...ps.map(p => p.x)), right = Math.max(...ps.map(p => p.x)), top = Math.min(...ps.map(p => p.y)), bottom = Math.max(...ps.map(p => p.y));
  const scale = Math.min(1.15, (graph.size.w - 125) / Math.max(350, right - left + 130), (graph.size.h - 125) / Math.max(300, bottom - top + 130));
  graph.camera = {scale: Math.max(.13, scale), x: graph.size.w / 2 - (left + right) / 2 * scale, y: graph.size.h / 2 - (top + bottom) / 2 * scale};
}
function scheduleDraw() { if (graph.frame === null) graph.frame = requestAnimationFrame(() => { graph.frame = null; draw(); }); }
function draw() {
  if (state.route !== 'graph' || !state.data) return;
  const {w, h} = graph.size, dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); graph.drawn.clear();
  ctx.fillStyle = '#526781'; ctx.globalAlpha = .16;
  for (let x = 24; x < w; x += 28) for (let y = 16; y < h; y += 28) ctx.fillRect(x, y, 1, 1);
  ctx.globalAlpha = 1;
  const selected = state.selected, hovered = graph.hovered, relevant = new Set([selected, hovered]);
  for (const edge of graph.edges) if ([edge.source, edge.target].some(id => id === selected || id === hovered)) { relevant.add(edge.source); relevant.add(edge.target); }
  for (const role of state.graph.roles) {
    const members = graph.nodes.filter(node => node.role === role).map(node => graph.positions.get(node.id));
    if (!members.length) continue;
    const info = state.data.roles[role], center = screen({x: members.reduce((s, p) => s + p.x, 0) / members.length, y: members.reduce((s, p) => s + p.y, 0) / members.length});
    ctx.globalAlpha = .035; ctx.fillStyle = info.color; ctx.beginPath();
    ctx.ellipse(center.x, center.y, Math.max(58, 235 * graph.camera.scale), Math.max(45, 180 * graph.camera.scale), 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = .65; ctx.font = '500 10px -apple-system, "PingFang SC", sans-serif'; ctx.textAlign = 'center';
    const labelY = Math.min(...members.map(p => screen(p).y)) - 25;
    if (labelY > 12 && labelY < h - 16) ctx.fillText(info.label, center.x, labelY);
  }
  ctx.globalAlpha = 1;
  for (const edge of graph.visibleEdges) {
    const source = graph.all.get(edge.source), target = graph.all.get(edge.target), a = screen(graph.positions.get(edge.source)), b = screen(graph.positions.get(edge.target));
    const active = [edge.source, edge.target].some(id => id === selected || id === hovered);
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, curve = Math.min(14, len * .06), cx = (a.x + b.x) / 2 - dy / len * curve, cy = (a.y + b.y) / 2 + dx / len * curve;
    ctx.strokeStyle = active ? roleColor(target) : isCross(edge) ? '#7790b1' : roleColor(source);
    ctx.globalAlpha = active ? .77 : selected ? .10 : .25; ctx.lineWidth = active ? 1.15 : .65;
    ctx.setLineDash(edge.types.includes('link') ? [] : [3, 4]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(cx, cy, b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    if (active || (!selected && len > 70)) {
      const angle = Math.atan2(b.y - cy, b.x - cx), tip = {x: b.x - Math.cos(angle) * (target.radius + 4), y: b.y - Math.sin(angle) * (target.radius + 4)};
      ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tip.x - Math.cos(angle - .5) * 4, tip.y - Math.sin(angle - .5) * 4); ctx.lineTo(tip.x - Math.cos(angle + .5) * 4, tip.y - Math.sin(angle + .5) * 4); ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  for (const node of graph.nodes) {
    const p = screen(graph.positions.get(node.id)), isSelected = node.id === selected, isHovered = node.id === hovered, dim = selected && !relevant.has(node.id) ? .45 : 1;
    graph.drawn.set(node.id, {...p, r: node.radius});
    ctx.globalAlpha = dim;
    if (isSelected || isHovered || node.sessionNew) { ctx.strokeStyle = node.sessionNew ? '#f5ac68' : roleColor(node); ctx.lineWidth = isSelected ? 1.4 : .8; ctx.beginPath(); ctx.arc(p.x, p.y, node.radius + 7, 0, Math.PI * 2); ctx.stroke(); }
    if (node.isUntracked) { ctx.setLineDash([2, 3]); ctx.globalAlpha = dim * .7; ctx.strokeStyle = roleColor(node); ctx.lineWidth = .8; ctx.beginPath(); ctx.arc(p.x, p.y, node.radius + 3, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
    ctx.globalAlpha = dim; ctx.beginPath(); ctx.arc(p.x, p.y, node.radius, 0, Math.PI * 2); ctx.fillStyle = roleColor(node); ctx.fill();
    ctx.strokeStyle = '#101a28'; ctx.lineWidth = 2; ctx.stroke();
    if (node.kind === 'index') { ctx.fillStyle = '#101a28'; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); }
    if (node.broken) { ctx.fillStyle = '#ff6b6b'; ctx.strokeStyle = '#101a28'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p.x + node.radius * .72, p.y - node.radius * .72, 3.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  const occupied = [...graph.drawn.values()].map(p => ({x: p.x - p.r - 4, y: p.y - p.r - 4, w: p.r * 2 + 8, h: p.r * 2 + 8}));
  const labels = [...graph.nodes].sort((a, b) => Number(b.id === hovered) - Number(a.id === hovered) || Number(b.id === selected) - Number(a.id === selected)
    || Number(relevant.has(b.id)) - Number(relevant.has(a.id)) || (b.incoming + b.outgoing) - (a.incoming + a.outgoing));
  for (const node of labels) {
    const p = graph.drawn.get(node.id), active = node.id === selected || node.id === hovered;
    if (selected && !relevant.has(node.id) && !active) continue;
    let label = node.code || node.label; if (label.length > 16) label = label.slice(0, 15) + '…';
    ctx.font = (active ? '600 12px ' : '400 10px ') + '-apple-system, "PingFang SC", sans-serif';
    const width = ctx.measureText(label).width + 8;
    const box = [{x: p.x - width / 2, y: p.y + p.r + 8}, {x: p.x - width / 2, y: p.y - p.r - 23}, {x: p.x + p.r + 8, y: p.y - 7}, {x: p.x - p.r - width - 8, y: p.y - 7}]
      .map(b => ({...b, w: width, h: 15})).find(b => b.x > 2 && b.x + b.w < w - 2 && b.y > 2 && b.y + b.h < h - 34
        && !occupied.some(o => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y));
    if (!box) continue;
    occupied.push(box); ctx.fillStyle = active ? '#ecf5ff' : '#a0b2c9'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(label, box.x + 4, box.y);
  }
  ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
}
function hit(x, y) { return [...graph.drawn.entries()].reverse().find(([, p]) => Math.hypot(p.x - x, p.y - y) <= p.r + 5)?.[0] || null; }
function pointer(event) { const b = canvas.getBoundingClientRect(); return {x: event.clientX - b.left, y: event.clientY - b.top}; }
function zoom(factor, x = graph.size.w / 2, y = graph.size.h / 2) {
  const old = graph.camera, scale = Math.max(.12, Math.min(3, old.scale * factor));
  graph.camera = {scale, x: x - (x - old.x) / old.scale * scale, y: y - (y - old.y) / old.scale * scale}; scheduleDraw();
}
let dragging = null;
canvas.addEventListener('pointerdown', event => { if (event.button) return; const p = pointer(event); dragging = {id: hit(p.x, p.y), start: p, last: p, moved: false}; canvas.setPointerCapture(event.pointerId); canvas.classList.add('dragging'); $('node-tooltip').hidden = true; });
canvas.addEventListener('pointermove', event => {
  const p = pointer(event);
  if (dragging) {
    if (Math.hypot(p.x - dragging.start.x, p.y - dragging.start.y) > 3) dragging.moved = true;
    if (dragging.id) { const t = graph.positions.get(dragging.id); t.x += (p.x - dragging.last.x) / graph.camera.scale; t.y += (p.y - dragging.last.y) / graph.camera.scale; }
    else { graph.camera.x += p.x - dragging.last.x; graph.camera.y += p.y - dragging.last.y; }
    dragging.last = p; scheduleDraw(); return;
  }
  const id = hit(p.x, p.y); if (id !== graph.hovered) { graph.hovered = id; scheduleDraw(); }
  const tip = $('node-tooltip'); tip.hidden = !id; canvas.style.cursor = id ? 'pointer' : '';
  if (id) {
    const node = graph.all.get(id);
    tip.replaceChildren(el('strong', node.title), el('span', `${roleLabel(node.role)} · ${KINDS[node.kind]} · 被引用 ${node.incoming} · 引用 ${node.outgoing}${node.broken ? ` · 断开 ${node.brokenCount}` : ''}${node.sessionNew ? ' · 本次新增' : ''}`));
    tip.style.left = Math.max(8, Math.min(p.x + 16, graph.size.w - 285)) + 'px'; tip.style.top = Math.max(8, Math.min(p.y + 15, graph.size.h - 75)) + 'px';
  }
});
canvas.addEventListener('pointerup', event => { if (dragging && !dragging.moved && dragging.id) select(dragging.id); dragging = null; canvas.classList.remove('dragging'); if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId); });
canvas.addEventListener('pointercancel', () => { dragging = null; canvas.classList.remove('dragging'); });
canvas.addEventListener('pointerleave', () => { if (!dragging) { graph.hovered = null; $('node-tooltip').hidden = true; scheduleDraw(); } });
canvas.addEventListener('wheel', event => { event.preventDefault(); const p = pointer(event); zoom(Math.exp(-event.deltaY * .001), p.x, p.y); }, {passive: false});
new ResizeObserver(([entry]) => {
  const box = entry.contentRect, dpr = Math.min(window.devicePixelRatio || 1, 2);
  graph.size = {w: box.width, h: box.height}; canvas.width = Math.round(box.width * dpr); canvas.height = Math.round(box.height * dpr);
  if (box.width && graph.nodes.length) { fit(); graph.fitted = true; }
  scheduleDraw();
}).observe($('graph-wrap'));
$('graph-view').addEventListener('change', event => { graph.view = event.target.value; graphDerive(); graph.fitted = false; render(); });
$('graph-search').addEventListener('input', event => { graph.query = event.target.value; graphDerive(); graph.fitted = false; render(); });
$('graph-help').addEventListener('click', () => $('help-dialog').showModal());
$('help-close').addEventListener('click', () => $('help-dialog').close()); $('help-done').addEventListener('click', () => $('help-dialog').close());

/* ---------- wiring ---------- */
setupDocumentFilters(); setupBrokenFilters();
$('activity-kind').addEventListener('change', event => { state.activity.kind = event.target.value; state.activity.page = 1; render(); });
$('graph-mentions').addEventListener('change', event => { state.graph.mentions = event.target.checked; graphDerive(); graph.fitted = false; render(); });
$('zoom-in').addEventListener('click', () => zoom(1.25)); $('zoom-out').addEventListener('click', () => zoom(.8)); $('zoom-fit').addEventListener('click', () => { fit(); scheduleDraw(); });
$('drawer-close').addEventListener('click', closeDrawer);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && state.selected && !$('reader').open && !$('help-dialog').open && $('columns-menu').hidden) closeDrawer(); });
$('detail-read').addEventListener('click', () => readDocument(state.selected));
$('detail-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(state.selected); toast('已复制路径'); } catch { toast('复制失败，请手动选择路径'); }
});
$('reader-close').addEventListener('click', () => $('reader').close());
$('pause').addEventListener('click', () => { state.paused = !state.paused; renderSync(); toast(state.paused ? '已暂停自动刷新' : '已恢复自动刷新'); if (!state.paused) load(); });
$('refresh').addEventListener('click', () => load(true));
$('retry').addEventListener('click', () => load(true));
window.addEventListener('hashchange', readRoute);
readRoute(); load(); setInterval(() => load(), 4000);
