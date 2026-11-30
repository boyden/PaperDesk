// What the popup shows, decided without touching the DOM (PD-EXT-002). popup.js only draws these results.
import {ACTIVE, canCancel, canCheckUpdate, canReimport, canResolve, canRetry, canStart, FINAL, hostOf, IN_LIBRARY} from './tasks.js';
import {isOwnUrl, isRestrictedUrl, isWebUrl, ownOrigins, sitePattern} from './detect.js';
export {sameFile} from './tasks.js';

export const HOME_TASKS = 3;

// Popup frame (PD-EXT-002 r20): 320 CSS px wide, 12 px side padding, cards with 12 px padding and a 1 px border. These
// mirror popup.css (body width, .bar .actions minmax, .task-head>.main flex-basis); tests keep both in step.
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
// Last activity first: a task the user just saved, retried or that just finished comes before older work.
const latest = (a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0);

/** Each task once, by its id (r21): never merged by title or file name, so two tasks with the same name both stay. */
export function uniqueTasks(tasks) {
  const seen = new Set();
  return tasks.filter(task => task?.id && !seen.has(task.id) && seen.add(task.id));
}

/**
 * The one task list (PD-EXT-002 r21): candidates waiting for "保存" first (newest found first), then pending decisions,
 * then everything else by last activity. Each task id appears exactly once whatever its state.
 */
export const allTasks = tasks => {
  const unique = uniqueTasks(tasks);
  const candidates = unique.filter(task => task.status === 'discovered').sort(newest);
  const others = unique.filter(task => task.status !== 'discovered').sort(latest);
  return [...candidates, ...others.filter(canResolve), ...others.filter(task => !canResolve(task))];
};

/**
 * The home list (r21): the same order as `allTasks`, cut to what the home shows. Never cut: unsaved candidates, pending
 * decisions, tasks in progress (their cancel stays reachable) and the tasks behind the URLs the last "检查此页" found
 * (`urls`), so a check result never disappears. The newest other tasks fill the rest up to `limit` recent rows (candidates
 * do not count against it). `hidden` is how many tasks only "查看全部" lists.
 */
export function homeList(tasks, urls = [], limit = HOME_TASKS) {
  const checked = new Set(urls);
  const ordered = allTasks(tasks);
  const kept = task => task.status === 'discovered' || canResolve(task) || ACTIVE.has(task.status) || checked.has(task.url);
  const always = ordered.filter(task => task.status !== 'discovered' && kept(task)).length;
  let room = Math.max(0, limit - always);
  const rows = ordered.filter(task => kept(task) || (room > 0 && room--));
  return {rows, hidden: ordered.length - rows.length};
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
  // "检查更新" (PD-EXT-001 r25): a compact icon button on a row in the library whose URL can be fetched again.
  if (canCheckUpdate(task)) actions.push('update');
  if (task.status === 'failed' && task.reason === 'no_permission') actions.push('allow');
  if (canRetry(task)) actions.push('retry');
  if (canCancel(task)) actions.push('cancel');
  return actions;
}

/**
 * Which folder button a row offers (r22): 'choose' (folders picked before saving or retrying a save, nothing written
 * until then), 'add' (a finished paper with a real paper_id: add it to folders now) or null.
 */
export function folderMode(task) {
  if (canAddFolders(task)) return 'add';
  if (task.reconcile) return null; // Receipt retry checks the original submitted folder choices, it cannot edit them.
  if (task.update) return null;  // an unsettled update check never changes folders
  return canStart(task) || canRetry(task) ? 'choose' : null;
}

/**
 * One compact row (r23), whatever the state: the name and status on the left, on the right the folder button, the
 * state's buttons (short "保存", "重试", "重新导入", the "检查更新" icon, …) and at most one ✕: "忽略" for an unsaved
 * candidate, "取消" for an import that can still be stopped, "取消检查" for an update check (its row comes back). A progress bar only while fetching or importing; a pending decision opens below.
 */
export function rowView(task) {
  const actions = taskActions(task);
  return {
    id: task.id,
    folder: folderMode(task),
    actions: actions.filter(name => name !== 'cancel'),
    dismiss: actions.includes('cancel') ? (task.update ? 'stopCheck' : task.status === 'discovered' ? 'ignore' : 'cancel') : null,
    progress: ['fetching', 'importing'].includes(task.status),
    pending: pendingChoices(task).actions.length > 0,
    opens: opensPaper(task),
  };
}

// Folder pop-over (r22) ----------------------------------------------------------------------------------------

export const POPOVER_WIDTH = 264;
export const POPUP_MAX_HEIGHT = 600; // Chrome's popup height cap

/**
 * Opening a folder button: the same task's button closes its pop-over, any other opens a fresh one in 'loading' at once
 * (before PaperDesk answers). Only one pop-over is open at a time, bound to one task and its kind.
 */
export function togglePopover(current, task) {
  if (current?.taskId === task.id) return null;
  const kind = folderMode(task);
  if (!kind) return null;
  return {taskId: task.id, kind, paperId: kind === 'add' ? task.paper.id : null, status: 'loading', state: null, query: '', expanded: new Set(), error: ''};
}

/** Still valid after the task list changed? Closed when its task is gone or no longer offers the same folder button. */
export function popoverStays(pop, tasks) {
  if (!pop) return false;
  const task = tasks.find(item => item.id === pop.taskId);
  if (!task || folderMode(task) !== pop.kind) return false;
  return pop.kind !== 'add' || task.paper?.id === pop.paperId;
}

/**
 * Where the pop-over goes (viewport px): under its button, right edges aligned, kept `margin` inside the popup's width;
 * above the button only when the popup cannot grow tall enough below and there is more room above. `maxHeight` is the
 * room it may use (its folder list scrolls inside); `minBodyHeight` is how tall the popup must grow to show it below.
 * `need` is the least height it is usable with (title, search, buttons and a few folders, r27): when neither side of
 * the button has that much (a popup that cannot grow), it covers the button and uses the popup's whole height instead.
 */
export function popoverPlacement(anchor, height, {width = POPUP_WIDTH, maxHeight = POPUP_MAX_HEIGHT, margin = 8, gap = 4, popWidth = POPOVER_WIDTH, need = 0} = {}) {
  const w = Math.max(0, Math.min(popWidth, width - 2 * margin));
  const left = Math.min(Math.max(margin, anchor.right - w), width - margin - w);
  const below = maxHeight - anchor.bottom - gap - margin;
  const above = anchor.top - gap - margin;
  const up = height > below && above > below;
  const room = Math.max(0, up ? above : below);
  if (Math.min(height, need) > room) return {left, top: margin, width: w, maxHeight: Math.max(0, maxHeight - 2 * margin), above: false, over: true, minBodyHeight: 0};
  const shown = Math.min(height, room);
  const top = up ? anchor.top - gap - shown : anchor.bottom + gap;
  return {left, top, width: w, maxHeight: room, above: up, over: false, minBodyHeight: up ? 0 : Math.ceil(top + shown + margin)};
}

// The least folder-list height (about four folders) the pop-over keeps next to its button before it covers it (r27).
export const POPOVER_MIN_LIST = 96;

/** Tab inside the pop-over moves around its own controls (Shift+Tab backwards) and wraps, never leaving it open behind. */
export function nextFocus(index, count, back = false) {
  if (count <= 0) return -1;
  if (index < 0) return back ? count - 1 : 0;
  return (index + (back ? count - 1 : 1)) % count;
}

export const opensPaper = task => IN_LIBRARY.has(task.status) && Boolean(task.paper?.id);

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
  // An update check offers its own paper only and never "import as new"; with that paper gone only keep is left.
  if (p.update && !p.papers.length) return {target: null, actions: ['keep']};
  if (!p.papers.length) return {target: null, actions: ['import', 'keep']};
  const target = p.papers.length === 1 ? p.papers[0] : p.papers.find(paper => paper.id === chosen) || null;
  return {target, actions: [target ? (target.has_pdf ? 'replace' : 'attach') : 'choose', 'keep']};
}

/**
 * How a same-title decision is laid out (PD-EXT-001 r28). With one paper its title is the row's name, shown once (up to
 * two lines; the whole title on hover and on expanding it) with a compact "打开"; the PDF's own title is added only when
 * it really differs (r25). With several papers the row keeps the PDF's name and each paper is told apart by authors and
 * year, and one must be chosen before replacing. Null for a title confirmation.
 */
export function decisionLayout(task) {
  const p = task.pending;
  if (p?.kind !== 'same_title') return null;
  const papers = p.papers || [];
  const one = papers.length === 1 ? papers[0] : null;
  return {
    name: one?.title || displayName(task),
    open: one?.id ? one : null,
    pdfTitle: one && p.titleMatch === 'differs' && p.title && p.title !== one.title ? p.title : '',
    choices: papers.length > 1 ? papers : [],
  };
}

// A row title longer than this may not fit in two lines at 320 px: it can be expanded (the full title is also on hover).
export const LONG_TITLE = 60;

/** The PDF's own host when it is not authorized: named to the user, who may allow exactly that host and retry. */
export function permissionTarget(task) {
  if (task.status !== 'failed' || task.reason !== 'no_permission') return null;
  const host = hostOf(task.url);
  const pattern = sitePattern(task.url);
  return host && pattern ? {host, pattern} : null;
}
