// Pure view logic for the document console: derive per-document facts from the scan, filter, sort, page and export.
// No DOM and no network, so it can be tested with `node --test`.
export const EXECUTION_ROLES = new Set(['product', 'engineering', 'qa', 'architecture']);
export const KINDS = {index: '索引', template: '模板', record: '工作记录', spec: '规范与说明'};
export const STATUSES = {
  all: '全部状态', broken: '含断开引用', isolated: '完全孤立', unreferenced: '未被引用', indexOnly: '仅被索引引用',
  untracked: '未纳入 Git', modified: '有未提交修改', sessionNew: '本次监测新增',
};
export const COLUMNS = [
  {key: 'code', label: '编号', default: true},
  {key: 'title', label: '标题', default: true, fixed: true},
  {key: 'role', label: '角色', default: true},
  {key: 'kind', label: '类型', default: true},
  {key: 'incoming', label: '被引用', default: true, numeric: true},
  {key: 'outgoing', label: '引用', default: true, numeric: true},
  {key: 'brokenCount', label: '断开引用', default: true, numeric: true},
  {key: 'git', label: 'Git', default: true},
  {key: 'modified', label: '最后修改', default: true},
  {key: 'path', label: '路径', default: false},
  {key: 'bytes', label: '大小', default: false, numeric: true},
];
export const PAGE_SIZES = [25, 50, 100];

/** Documents with their links resolved; `mentions` adds path mentions to the counts, as on the graph. */
export function deriveDocuments(data, {mentions = false} = {}) {
  const nodes = new Map(data.nodes.map(node => [node.id, {...node, path: node.id, inbound: [], outbound: []}]));
  const edges = data.edges.filter(edge => edge.types.includes('link') || mentions)
    .filter(edge => nodes.has(edge.source) && nodes.has(edge.target));
  for (const edge of edges) {
    nodes.get(edge.source).outbound.push(edge);
    nodes.get(edge.target).inbound.push(edge);
  }
  const broken = new Map();
  for (const link of data.brokenLinks) broken.set(link.source, (broken.get(link.source) || 0) + 1);
  for (const node of nodes.values()) {
    node.incoming = node.inbound.length;
    node.outgoing = node.outbound.length;
    node.isolated = !node.incoming && !node.outgoing;
    node.unreferenced = !node.incoming;
    node.indexOnly = !!node.incoming && node.inbound.every(edge => nodes.get(edge.source).kind === 'index');
    node.brokenCount = broken.get(node.id) || 0;
    node.broken = node.brokenCount > 0;
    node.untracked = node.isUntracked;
    node.modifiedInGit = !node.isUntracked && !!node.gitStatus.trim();
    node.git = node.isUntracked ? '未纳入' : node.modifiedInGit ? '有修改' : '已提交';
    node.crossRoles = new Set([...node.inbound.map(edge => nodes.get(edge.source).role),
      ...node.outbound.map(edge => nodes.get(edge.target).role)]
      .filter(role => EXECUTION_ROLES.has(role) && role !== node.role));
  }
  return {nodes, edges};
}

export function statusCount(documents, status) {
  return documents.filter(node => matchesStatus(node, status)).length;
}

export function matchesStatus(node, status) {
  if (status === 'all') return true;
  if (status === 'modified') return node.modifiedInGit;
  return !!node[status];
}

export function filterDocuments(documents, {query = '', role = 'all', kind = 'all', status = 'all'} = {}) {
  const needle = query.trim().toLocaleLowerCase();
  return documents.filter(node => (role === 'all' || node.role === role) && (kind === 'all' || node.kind === kind)
    && matchesStatus(node, status)
    && (!needle || `${node.code} ${node.title} ${node.label} ${node.id}`.toLocaleLowerCase().includes(needle)));
}

const sortValue = (node, key, roles) => key === 'role' ? roles[node.role]?.label || node.role
  : key === 'kind' ? KINDS[node.kind] || node.kind : key === 'code' ? node.code || '￿' + node.title : node[key];

export function sortDocuments(documents, {key = 'modified', direction = 'desc'} = {}, roles = {}) {
  const sign = direction === 'asc' ? 1 : -1;
  return [...documents].sort((a, b) => {
    const x = sortValue(a, key, roles), y = sortValue(b, key, roles);
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), 'zh-CN', {numeric: true});
    return order * sign || a.id.localeCompare(b.id);
  });
}

/** One page of rows; an out-of-range page snaps to the last page instead of showing nothing. */
export function paginate(rows, page, size) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, page), pages);
  return {rows: rows.slice((current - 1) * size, current * size), page: current, pages, total: rows.length,
    from: rows.length ? (current - 1) * size + 1 : 0, to: Math.min(current * size, rows.length)};
}

export function filterBroken(links, nodes, {query = '', reason = 'all', role = 'all'} = {}) {
  const needle = query.trim().toLocaleLowerCase();
  return links.filter(link => {
    const source = nodes.get(link.source);
    return (reason === 'all' || link.reason === reason) && (role === 'all' || source?.role === role)
      && (!needle || `${link.source} ${link.target} ${source?.title || ''} ${source?.code || ''}`.toLocaleLowerCase().includes(needle));
  });
}

const cell = value => {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};
/** CSV with a BOM so spreadsheet apps read the Chinese headers correctly. */
export function toCsv(headers, rows) {
  return '﻿' + [headers, ...rows].map(row => row.map(cell).join(',')).join('\n');
}
