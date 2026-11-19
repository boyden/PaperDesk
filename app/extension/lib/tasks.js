// Import task list and state machine (PD-EXT-002). Pure functions over plain objects so the whole list can be
// persisted in chrome.storage.local and recovered after the browser or service worker restarts.
//
// discovered  found; waits for the user when auto-import is off
// queued      waiting for its turn or for PaperDesk to become reachable (retried automatically)
// fetching    the extension is reading the PDF bytes with the browser's own access to the site
// importing   bytes sent to PaperDesk; the outcome is unknown until PaperDesk answers
// imported / existing / failed / cancelled are final (failed and cancelled can be retried by the user)
//
// Every task keeps one request_id for life. A task whose upload may have reached PaperDesk carries
// `reconcile: true`, and the next attempt first asks PaperDesk for that request_id before sending again.

export const STATUSES = ['discovered', 'queued', 'fetching', 'importing', 'imported', 'existing', 'failed', 'cancelled'];
export const ACTIVE = new Set(['queued', 'fetching', 'importing']);
export const FINAL = new Set(['imported', 'existing', 'failed', 'cancelled']);
export const MAX_TASKS = 100;

const MOVES = {
  discovered: ['queued', 'failed', 'cancelled'],
  queued: ['queued', 'fetching', 'imported', 'existing', 'failed', 'cancelled'],
  fetching: ['queued', 'importing', 'failed', 'cancelled'],
  importing: ['queued', 'imported', 'existing', 'failed'],
  failed: ['queued'],
  cancelled: ['queued'],
  imported: [],
  existing: [],
};

export function canMove(from, to) {
  return (MOVES[from] || []).includes(to);
}

export const canCancel = task => ['discovered', 'queued', 'fetching'].includes(task.status);
export const canRetry = task => ['failed', 'cancelled'].includes(task.status) && task.retryable !== false;
export const canStart = task => task.status === 'discovered';

/** Returns a new task in state `to`; throws on a move the state machine does not allow. */
export function move(task, to, fields = {}, now = Date.now()) {
  if (!canMove(task.status, to)) throw new Error(`invalid task move ${task.status} -> ${to}`);
  const next = {...task, ...fields, status: to, updated: now};
  if (!('reason' in fields)) next.reason = '';
  if (to === 'failed') next.seen = false;
  return next;
}

export function createTask(candidate, {id, now = Date.now(), autoImport = true} = {}) {
  if (!id) throw new Error('task id required');
  const blocked = candidate.blocked === 'generated';
  return {
    id, url: candidate.url, source: candidate.source, filename: candidate.filename || 'document.pdf', title: candidate.title || '',
    pageUrl: candidate.pageUrl || '', host: hostOf(candidate.pageUrl || candidate.url),
    status: blocked ? 'failed' : autoImport ? 'queued' : 'discovered',
    reason: blocked ? 'generated' : '', retryable: !blocked, reconcile: false, attempts: 0,
    created: now, updated: now, seen: !blocked, paper: null, notBefore: 0,
  };
}

export function hostOf(url) {
  try { return new URL(url).host; } catch { return ''; }
}

/**
 * Adds a candidate unless the same URL is already listed (any state: each URL is tried once; the user retries).
 * Keeps at most MAX_TASKS, dropping the oldest final tasks first; never drops unfinished work.
 */
export function addCandidate(tasks, candidate, options) {
  if (!candidate?.url || tasks.some(task => task.url === candidate.url)) return {tasks, added: null};
  const added = createTask(candidate, options);
  let next = [added, ...tasks];
  while (next.length > MAX_TASKS) {
    const index = next.findLastIndex(task => FINAL.has(task.status));
    if (index < 0) return {tasks, added: null};
    next = next.filter((_, i) => i !== index);
  }
  return {tasks: next, added};
}

export function replace(tasks, task) {
  return tasks.map(item => item.id === task.id ? task : item);
}

/** After a browser/worker restart nothing is in flight: refetch, and reconcile uploads that may have landed. */
export function recover(tasks, now = Date.now()) {
  return tasks.map(task => {
    if (task.status === 'fetching') return move(task, 'queued', {reason: 'restarted'}, now);
    if (task.status === 'importing') return move(task, 'queued', {reason: 'restarted', reconcile: true}, now);
    return task;
  });
}

/** Oldest queued task that may run now. */
export function nextRunnable(tasks, now = Date.now()) {
  return tasks.filter(task => task.status === 'queued' && (task.notBefore || 0) <= now)
    .sort((a, b) => a.created - b.created)[0] || null;
}

/** Applies PaperDesk's answer ({status, paper}) to an importing/queued task. */
export function settle(task, result, now = Date.now()) {
  if (result.status !== 'imported' && result.status !== 'existing') throw new Error('unexpected result ' + result.status);
  const paper = result.paper ? {id: result.paper.id, short_id: result.paper.short_id, title: result.paper.title} : null;
  return move(task, result.status, {paper, reconcile: false, retryable: false}, now);
}

export function badge(tasks) {
  const active = tasks.filter(task => ACTIVE.has(task.status)).length;
  const failed = tasks.filter(task => task.status === 'failed' && !task.seen).length;
  if (active) return {text: String(Math.min(active, 99)), color: '#3b6ea5'};
  if (failed) return {text: '!', color: '#b3412f'};
  return {text: '', color: '#3b6ea5'};
}

export const markSeen = tasks => tasks.map(task => task.status === 'failed' && !task.seen ? {...task, seen: true} : task);

export const clearFinished = tasks => tasks.filter(task => !FINAL.has(task.status));
