// What the popup shows, decided without touching the DOM (PD-EXT-002). popup.js only draws these results.
import {canCancel, canReimport, canResolve, canRetry, canStart, FINAL, hostOf, IN_LIBRARY} from './tasks.js';
import {isOwnUrl, isRestrictedUrl, isWebUrl, ownOrigins, sitePattern} from './detect.js';

export const HOME_TASKS = 3;

// Popup frame (PD-EXT-002 r20): 320 CSS px wide, 12 px side padding, cards with 12 px padding and a 1 px border. These
// mirror popup.css (body width, .bar .actions minmax, .task-head>.name flex-basis); tests keep both in step.
export const POPUP_WIDTH = 320;
export const SIDE_PADDING = 12;
export const BAR_BUTTON_MIN = 140; // "检查此页" and "打开文献库" side by side down to this width each, else stacked
export const NAME_MIN = 140;       // a task title keeps this width beside its actions, else the actions wrap below it
const GAP = 8;

/** The widths the popup lays out at `width`: content and card interiors, and which rows sit side by side. */
export function popupLayout(width = POPUP_WIDTH) {
  const content = width - 2 * SIDE_PADDING;
  const card = content - 2 * SIDE_PADDING - 2;
  return {
    content, card,
    barSideBySide: 2 * BAR_BUTTON_MIN + GAP <= content,
    actionsBesideName: actionsWidth => NAME_MIN + GAP + actionsWidth <= card,
  };
}

const newest = (a, b) => (b.created || 0) - (a.created || 0);

/**
 * Home list: every task waiting for the user's decision (pending) first, then the newest others up to `limit` in all.
 * Page candidates still waiting for "导入" are listed apart.
 */
export function recentTasks(tasks, limit = HOME_TASKS) {
  const listed = tasks.filter(task => task.status !== 'discovered').sort(newest);
  const waiting = listed.filter(canResolve);
  return [...waiting, ...listed.filter(task => !canResolve(task)).slice(0, Math.max(0, limit - waiting.length))];
}
export const allTasks = tasks => tasks.filter(task => task.status !== 'discovered').sort(newest);

/**
 * Check result rows shown between the site and the recent tasks: every candidate still waiting for "导入", plus the
 * tasks behind the URLs the last "检查此页" found (already imported, importing or failed), so a found PDF is never
 * shown as waiting when it is in the library.
 */
export function resultRows(tasks, urls = []) {
  const checked = new Set(urls);
  return tasks.filter(task => task.status === 'discovered' || checked.has(task.url)).sort(newest);
}

/** What one "检查此页" answer shows: rows when something was found, otherwise one short line; the code is kept as detail. */
export function checkOutcome(result) {
  if (result?.found > 0) return {status: 'found', urls: result.urls || [], message: '', detail: ''};
  if (result?.reason === 'none') return {status: 'none', urls: [], message: '未发现 PDF', detail: ''};
  if (['restricted', 'own'].includes(result?.reason)) return {status: 'failed', urls: [], message: '此页面无法检查', detail: result.reason};
  if (result?.reason === 'unpaired') return {status: 'failed', urls: [], message: '尚未连接PaperDesk。', detail: result.reason};
  return {status: 'failed', urls: [], message: '无法读取此页，请刷新后重试。', detail: result?.detail || result?.reason || ''};
}

/** Readable name for a row: the paper's title, the page's declared title, the file name, or just "PDF". */
export const displayName = task => task.paper?.title || task.title || (task.filename && task.filename !== 'document.pdf' ? task.filename : 'PDF');

/**
 * Tasks PaperDesk should answer again when the popup shows them: finished papers (still in the library? PD-EXT-002
 * r14) and pending decisions (fresh same-title candidates, PD-EXT-001).
 */
export const toConfirm = tasks => tasks.filter(task => IN_LIBRARY.has(task.status) || canResolve(task)).map(task => task.id);

/** Reported in the library earlier, but PaperDesk could not confirm it now (offline, no answer): never "deleted". */
export const unconfirmed = task => IN_LIBRARY.has(task.status) && task.presence === 'unknown';

/** A check result row says "已在文献库" only for a paper PaperDesk has not failed to confirm. */
export const inLibrary = task => IN_LIBRARY.has(task.status) && !unconfirmed(task);

/** A finished import with a real paper_id offers the folder button, on the home page as in the full list. */
export const canAddFolders = task => IN_LIBRARY.has(task.status) && Boolean(task.paper?.id);
export const hasFinished = tasks => tasks.some(task => FINAL.has(task.status));
export const hiddenCount = (tasks, limit = HOME_TASKS) => Math.max(0, allTasks(tasks).length - recentTasks(tasks, limit).length);

/** Connection chip and what the home page offers: 'unpaired' | 'lost' | 'offline' | 'ok'. */
export function connectionView(connection) {
  if (!connection?.paired) return {key: 'unpaired', text: '未连接', kind: 'off'};
  if (['revoked', 'unpaired'].includes(connection.status)) return {key: 'lost', text: '连接已撤销', kind: 'bad'};
  if (connection.status === 'offline') return {key: 'offline', text: '暂时无法连接', kind: 'warn'};
  return {key: 'ok', text: '已连接', kind: 'ok'};
}

/** Settings page sections, in order (PD-EXT-002). */
export const SETTINGS_SECTIONS = [
  {id: 'import', title: '导入'},
  {id: 'sites', title: '站点'},
  {id: 'connection', title: 'PaperDesk 连接'},
  {id: 'about', title: '关于'},
];

/** PaperDesk's own extension settings page: lists connections, revokes them and issues pairing codes. */
export const extensionSettingsUrl = server => server + '/?view=settings&section=extension';

/**
 * What the connection section offers, all in one row (PD-EXT-002 r19): a paired extension (connected or only
 * unreachable for now) shows its status, "管理" and a "⋯" menu with "更换连接" then "断开连接"; unpaired or revoked
 * shows its status and "连接 PaperDesk".
 */
export function connectionActions(connection) {
  const view = connectionView(connection);
  if (view.key === 'ok' || view.key === 'offline') return {view, primary: 'manage', menu: ['change', 'disconnect']};
  return {view, primary: 'connect', menu: []};
}

/** The connected service address shown on hover/focus of the status (r17): only for a paired extension, no credentials. */
export function connectionAddress(connection) {
  if (!connection?.paired || !['ok', 'offline'].includes(connectionView(connection).key)) return '';
  try { return new URL(connection.server).origin; } catch { return ''; }
}

/** The home page's site row (r17): none on PaperDesk's own page; every other page keeps its state and action. */
export const showsSiteRow = site => site.kind !== 'own';

/** One-line summary of the folders chosen before saving: their full paths, or '' for 未分类. */
export function choiceSummary(rows, selected) {
  const byId = new Map(rows.map(row => [row.id, row.path]));
  return selected.map(id => byId.get(id)).filter(Boolean).join('、');
}

/**
 * Current tab's site for the home page: {host, kind, action}. `permission` is what the browser answered for this
 * tab's origin ('allowed' | 'denied'). One state-dependent action: allow when not allowed, "已允许" when allowed.
 */
export function currentSite(tab, connection, permission) {
  const url = tab?.url || '';
  if (!url || isRestrictedUrl(url) || !isWebUrl(url)) return {host: '', kind: 'restricted', action: null};
  const host = new URL(url).host;
  if (connection?.server && isOwnUrl(url, ownOrigins(connection.server))) return {host, kind: 'own', action: null};
  if (/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url)) return {host, kind: 'allowed', action: 'allowed'};
  return permission === 'allowed' ? {host, kind: 'allowed', action: 'allowed'} : {host, kind: 'denied', action: 'allow'};
}

/** Origin pattern the popup asks the browser for, for the current tab (that site only). */
export const currentPattern = tab => sitePattern(tab?.url || '');

/** Buttons a task row offers, in order. Success rows are opened by clicking the title, not by a button. */
export function taskActions(task) {
  const actions = [];
  if (canStart(task)) actions.push('start');
  if (canReimport(task)) actions.push('reimport');
  if (unconfirmed(task)) actions.push('verify');
  if (task.status === 'failed' && task.reason === 'no_permission') actions.push('allow');
  if (canRetry(task)) actions.push('retry');
  if (canCancel(task)) actions.push('cancel');
  return actions;
}

export const opensPaper = task => IN_LIBRARY.has(task.status) && Boolean(task.paper?.short_id);

/**
 * The choices a pending task offers (PD-EXT-001 冲突交互), given the candidate the user selected (`chosen`, a paper id):
 * 'title' kind: check (with the edited title) and cancel. 'same_title': with one candidate it is chosen already;
 * with several nothing is chosen until the user picks one. Replace for a chosen paper with a PDF, attach for one
 * without; keep is always there; import only when no same-title paper is left.
 */
export function pendingChoices(task, chosen = '') {
  const p = task.pending;
  if (!p || !canResolve(task)) return {target: null, actions: []};
  if (p.kind === 'title') return {target: null, actions: ['check', 'cancel']};
  if (!p.papers.length) return {target: null, actions: ['import', 'keep']};
  const target = p.papers.length === 1 ? p.papers[0] : p.papers.find(paper => paper.id === chosen) || null;
  return {target, actions: [target ? (target.has_pdf ? 'replace' : 'attach') : 'choose', 'keep']};
}

/** The PDF's own host when it is not authorized: named to the user, who may allow exactly that host and retry. */
export function permissionTarget(task) {
  if (task.status !== 'failed' || task.reason !== 'no_permission') return null;
  const host = hostOf(task.url);
  const pattern = sitePattern(task.url);
  return host && pattern ? {host, pattern} : null;
}
