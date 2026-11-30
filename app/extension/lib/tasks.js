// Import task list and state machine (PD-EXT-002). Pure functions over plain objects so the whole list can be
// persisted in chrome.storage.local and recovered after the browser or service worker restarts.
//
// discovered  found (an opened or downloaded PDF, or a page check result); waits for the user's "保存到文献库" with
//             the folders chosen first (PD-EXT-001 r18). Nothing is imported automatically; ignoring it imports nothing.
// queued      waiting for its turn or for PaperDesk to become reachable (retried automatically)
// fetching    the extension is reading the PDF bytes with the browser's own access to the site
// importing   bytes sent to PaperDesk; the outcome is unknown until PaperDesk answers
// pending     PaperDesk holds the PDF until the user decides (PD-EXT-001 同标题冲突): `pending.kind` is 'title' (confirm
//             the paper's title) or 'same_title' (replace a same-title paper's PDF, add it to one without a PDF, or
//             keep the existing paper). `pending.sameFile`: the PDF's exact bytes are already that one paper's PDF
//             (the user's choice to always be offered Replace, HOF-20261119-001): Replace PDF writes no bytes and only
//             makes this page the paper's source (`replaced` with `identical: true`); Keep settles `existing`, the
//             row is "已在文献库" as before. Either adds the folders chosen before saving. The staged file lives on PaperDesk, so this survives closing the popup and
//             restarts; the task's `pending` copy is refreshed from PaperDesk whenever the popup shows it.
// imported / existing / replaced / attached / kept / failed / cancelled are final (failed and cancelled can be retried
// by the user). replaced: the chosen paper's PDF was replaced; attached: the PDF was added to the chosen paper without
// one; kept: the user kept the existing paper and nothing was written.
//
// Every task keeps one request_id for life. A task whose upload may have reached PaperDesk carries
// `reconcile: true`, and subsequent attempts only ask PaperDesk for that request_id until its outcome is known.
//
// deleted     PaperDesk confirmed that the paper this request reported was deleted from the library (final)
// A past success never proves the paper is still in the library: imported/existing tasks are asked again, and
// `presence: 'unknown'` marks one PaperDesk could not confirm (offline, no answer); only PaperDesk's `deleted` answer
// makes it `deleted`. Importing again replaces it with a new task, i.e. a new request_id (HOF-20261119-001 r14).
//
// Update check (PD-EXT-001 同一网址再次检查更新, HOF-20261119-001 r25): a task in the library may be checked for a newer
// PDF at the same URL. `checkUpdate` puts a new task (new request_id, same URL, page, title and venue, no folders) in its
// place with `update: {of: <paper id>, previous: <the task it replaced>}`; it is fetched and submitted with `update_of`.
// Identical bytes wait as a same-file `pending` (Replace PDF / Keep existing, see above; keep settles `existing` for that
// paper, shown "文件相同"); changed bytes wait as `pending` with that paper only, and nothing is replaced before the
// user's choice. Keep, or cancelling the check (also from a failed check), puts the
// previous task back unchanged (with `updateNote: 'kept'` after keep), so the row is "已在文献库" again and can be
// checked again. A settled check keeps only `update.of`. Listing the same URL again never refetches by itself
// (`addCandidate`): only this explicit action does.

export const STATUSES = ['discovered', 'queued', 'fetching', 'importing', 'pending', 'imported', 'existing', 'replaced', 'attached', 'kept', 'failed', 'cancelled', 'deleted'];
export const ACTIVE = new Set(['queued', 'fetching', 'importing']);
export const FINAL = new Set(['imported', 'existing', 'replaced', 'attached', 'kept', 'failed', 'cancelled', 'deleted']);
/** Tasks whose paper PaperDesk once reported in the library; whether it still is must be asked again. */
export const IN_LIBRARY = new Set(['imported', 'existing', 'replaced', 'attached']);
/** PaperDesk's recorded outcomes of one request (anything else is pending, deleted or unknown). */
export const OUTCOMES = new Set(['imported', 'existing', 'replaced', 'attached']);
export const HISTORY_MS = 30 * 24 * 3600 * 1000;

const MOVES = {
  discovered: ['queued', 'failed', 'cancelled'],
  queued: ['queued', 'fetching', 'pending', 'imported', 'existing', 'replaced', 'attached', 'deleted', 'failed', 'cancelled', 'kept'],
  fetching: ['queued', 'importing', 'failed', 'cancelled'],
  importing: ['queued', 'pending', 'imported', 'existing', 'replaced', 'attached', 'deleted', 'failed'],
  // A pending task is settled by the user's choice; a missing receipt queues a lookup, never a new submission.
  pending: ['pending', 'queued', 'imported', 'existing', 'replaced', 'attached', 'deleted', 'kept', 'cancelled'],
  failed: ['queued'],
  cancelled: ['queued'],
  imported: ['deleted'],
  existing: ['deleted'],
  replaced: ['deleted'],
  attached: ['deleted'],
  kept: [],
  deleted: [],
};

export function canMove(from, to) {
  return (MOVES[from] || []).includes(to);
}

export const canCancel = task => ['discovered', 'queued', 'fetching'].includes(task.status) || (task.status === 'failed' && Boolean(task.update?.previous));
export const canRetry = task => (['failed', 'cancelled'].includes(task.status) || task.status === 'queued' && task.reconcile === true) && task.retryable !== false;
export const canStart = task => task.status === 'discovered';
export const canReimport = task => task.status === 'deleted';

/** A task in the library whose URL can be fetched again for a newer PDF (and no check of it is running). */
export const canCheckUpdate = task => IN_LIBRARY.has(task.status) && Boolean(task.paper?.id) && task.presence !== 'unknown'
  && /^https?:\/\//i.test(task.url || '') && !task.update?.previous;

/** The settled check found the library copy has exactly these bytes. */
export const sameFile = task => task.status === 'existing' && Boolean(task.update?.of) && task.paper?.id === task.update.of;

/** Returns a new task in state `to`; throws on a move the state machine does not allow. */
export function move(task, to, fields = {}, now = Date.now()) {
  if (!canMove(task.status, to)) throw new Error(`invalid task move ${task.status} -> ${to}`);
  const next = {...task, ...fields, status: to, updated: now};
  if (!('reason' in fields)) next.reason = '';
  if (to === 'failed') next.seen = false;
  if(FINAL.has(to))next.completedAt=FINAL.has(task.status)?task.completedAt??task.updated??now:now;
  else delete next.completedAt;
  return next;
}

/** A new candidate: `discovered` until the user saves it (a page-generated download fails at once: it cannot be fetched). */
export function createTask(candidate, {id, now = Date.now()} = {}) {
  if (!id) throw new Error('task id required');
  const blocked = candidate.blocked === 'generated';
  return {
    id, url: candidate.url, source: candidate.source, filename: candidate.filename || 'document.pdf', title: candidate.title || '', venue: candidate.venue || '',
    authors: Array.isArray(candidate.authors) ? candidate.authors : [],
    pageUrl: candidate.pageUrl || '', host: hostOf(candidate.pageUrl || candidate.url),
    ...(candidate.browserRequestId?{browserRequestId:candidate.browserRequestId}:{}),
    status: blocked ? 'failed' : 'discovered',
    reason: blocked ? 'generated' : '', retryable: !blocked, reconcile: false, attempts: 0,
    created: now, updated: now, seen: !blocked, paper: null, notBefore: 0, folders: [],
  };
}

export const MAX_FOLDERS = 200;
/** The folder ids chosen before saving, de-duplicated; anything else is dropped (none means 未分类). */
export const folderChoice = ids => Array.isArray(ids) ? [...new Set(ids.filter(id => typeof id === 'string' && id && id.length <= 128))].slice(0, MAX_FOLDERS) : [];

/** The user's "保存到文献库": a discovered candidate (or a failed/cancelled one again) is queued with its folders. */
export function save(task, folderIds, now = Date.now()) {
  if ((!['discovered', 'failed', 'cancelled'].includes(task.status) && !(task.status === 'queued' && task.reconcile === true)) || task.retryable === false) return null;
  // A receipt retry must preserve the payload that may already have reached PaperDesk.
  if (task.reconcile) return move(task, 'queued', {notBefore: 0, detail: ''}, now);
  return move(task, 'queued', {folders: folderChoice(folderIds), notBefore: 0, detail: ''}, now);
}

export function hostOf(url) {
  try { return new URL(url).host; } catch { return ''; }
}

/**
 * Adds a candidate unless the same URL is already listed (any state: each URL is tried once; the user retries).
 * A listed task whose paper PaperDesk confirmed deleted is replaced by a new candidate (new request_id) only with
 * `replaceDeleted`, i.e. a PDF opened or downloaded again; a page check leaves it for an explicit import.
 * Finished history is pruned by its immutable 30-day deadline; unfinished work is retained.
 */
export function addCandidate(tasks, candidate, options = {}) {
  const listed = candidate?.url ? tasks.find(task => task.url === candidate.url) : null;
  // Only fill missing evidence before Save. The first proven source is never
  // ranked by page/download/response type or replaced with a later page.
  if(listed&&listed.status==='discovered'&&!listed.attempts&&!listed.reconcile&&!listed.update&&(candidate.source!=='page'||options.activeTab)){
    const validPage=/^https?:\/\//i.test(candidate.pageUrl||'')&&hostOf(candidate.pageUrl);
    if(candidate.pageUrl&&!validPage)return {tasks,added:null};
    const next={...listed,...(options.activeTab?{activeTab:true}:{})};
    if(!listed.pageUrl&&validPage)Object.assign(next,{pageUrl:candidate.pageUrl,host:hostOf(candidate.pageUrl)});
    // A later download must not attach its routing to an earlier reliable source.
    if(!listed.pageUrl&&!listed.browserRequestId&&candidate.browserRequestId)next.browserRequestId=candidate.browserRequestId;
    if(options.activeTab&&candidate.source==='page'){
      next.source='page';
      Object.assign(next, {title: listed.title || candidate.title || '', venue: listed.venue || candidate.venue || ''});
      if(!listed.authors?.length&&candidate.authors?.length)next.authors=[...candidate.authors];
    }
    if(Object.keys(next).every(key=>next[key]===listed[key]))return {tasks,added:null};
    return {tasks: tasks.map(task => task === listed ? next : task), added: null};
  }
  if (!candidate?.url || (listed && !(canReimport(listed) && options.replaceDeleted))) return {tasks, added: null};
  if (listed) tasks = tasks.filter(task => task !== listed);
  const added = createTask(candidate, options);
  let next = [added, ...tasks];
  return {tasks: next, added};
}

/**
 * The user's import after PaperDesk confirmed the paper deleted: a new task (new request_id) takes the deleted one's
 * place, queued at once. The old request is never resent; byte de-duplication still applies on PaperDesk.
 */
export function reimport(tasks, id, {newId, now = Date.now()} = {}) {
  const old = tasks.find(task => task.id === id);
  if (!old || !canReimport(old) || !newId) return {tasks, added: null};
  const added = {...createTask(old, {id: newId, now}), status: 'queued', ...(old.activeTab ? {activeTab: true} : {})};
  return {tasks: tasks.map(task => task === old ? added : task), added};
}

/**
 * The user's "检查更新" on a task in the library: a new task (new request_id) takes its place, queued at once, naming the
 * paper to compare with. The old task is kept inside it and comes back on keep or cancel. Nothing for a task that
 * cannot be checked (or is already being checked: its id is no longer listed), so a second click starts nothing.
 */
export function checkUpdate(tasks, id, {newId, now = Date.now()} = {}) {
  const old = tasks.find(task => task.id === id);
  if (!old || !canCheckUpdate(old) || !newId) return {tasks, added: null};
  const {update, updateNote, ...previous} = old;
  const added = {...createTask(old, {id: newId, now}), status: 'queued', paper: old.paper, update: {of: old.paper.id, previous}};
  return {tasks: tasks.map(task => task === old ? added : task), added};
}

/** The task an unfinished update check replaced, back as it was (`note` 'kept' after "不替换"). */
function restore(task, note = '', now = Date.now()) {
  return {...task.update.previous, updateNote: note, updated: now};
}

/** The user's ✕: an unsaved or running task is cancelled; an update check that has not settled gives its row back. */
export function cancel(task, now = Date.now()) {
  if (!canCancel(task)) return task;
  return task.update?.previous ? restore(task, '', now) : move(task, 'cancelled', {reason: 'cancelled'}, now);
}

/**
 * Applies PaperDesk's current answer to an imported/existing task: still there (confirmed, fresh title), deleted
 * (moves to `deleted`), or anything else and no answer (`presence: 'unknown'`; never taken as deleted).
 */
export function confirm(task, found, now = Date.now()) {
  if (!IN_LIBRARY.has(task.status)) return task;
  if (found?.status === 'deleted') return move(task, 'deleted', {presence: '', retryable: false}, now);
  if (IN_LIBRARY.has(found?.status) && found.paper?.id === task.paper?.id) {
    return {...task, presence: '', paper: {id: found.paper.id, title: found.paper.title}};
  }
  return {...task, presence: 'unknown'};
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

/** The pending decision as PaperDesk described it (only the fields the popup shows). */
function pendingOf(result) {
  const p = result.pending || {};
  const papers = Array.isArray(p.papers) ? p.papers.map(paper => ({
    id: paper.id, title: paper.title || '', authors: Array.isArray(paper.authors) ? paper.authors : [],
    more_authors: Boolean(paper.more_authors), year: paper.year || '', has_pdf: Boolean(paper.has_pdf), revision: paper.revision,
  })) : [];
  return {kind: p.kind === 'title' ? 'title' : 'same_title', reason: p.reason || '', title: p.title || '', suggestion: p.suggestion || '',
          alternatives: Array.isArray(p.alternatives) ? p.alternatives : [], papers, changed: Boolean(p.changed),
          update: Boolean(p.update_of), titleMatch: ['same', 'differs', 'unknown'].includes(p.title_match) ? p.title_match : '',
          sameFile: p.same_file === true};
}

/**
 * Applies PaperDesk's answer ({status, paper} or {status: 'pending', pending}) to an importing/queued/pending task;
 * `deleted` when that paper is gone since.
 */
export function settle(task, result, now = Date.now()) {
  if (result.status === 'deleted') return move(task, 'deleted', {paper: null, pending: null, reconcile: false, retryable: false, ...(task.update ? {update: {of: task.update.of}} : {})}, now);
  if (result.status === 'pending') {
    // Waiting for the user; the request has reached PaperDesk, so nothing is sent again (no reconcile needed).
    return move(task, 'pending', {pending: pendingOf(result), reconcile: false, error: ''}, now);
  }
  if (!OUTCOMES.has(result.status)) throw new Error('unexpected result ' + result.status);
  const paper = result.paper ? {id: result.paper.id, title: result.paper.title} : null;
  // A settled update check no longer needs the row it replaced; it keeps which paper it was compared with.
  const update = task.update ? {update: {of: task.update.of}} : {};
  // "替换 PDF" on the identical file: nothing in the PDF changed, only its source (said under the row).
  const identical = result.status === 'replaced' && task.pending?.sameFile ? {identical: true} : {};
  return move(task, result.status, {paper, pending: null, error: '', reconcile: false, retryable: false, ...update, ...identical}, now);
}

export const canResolve = task => task.status === 'pending';

/**
 * Applies PaperDesk's answer to the user's choice on a pending task: an outcome, still pending (with `changed` when
 * the library changed since the choice was shown), `discarded` (kept the existing paper, or cancelled the title), or
 * `unknown` (the result cannot be confirmed: preserve its material and only look up the original request).
 */
export function resolved(task, result, action, now = Date.now()) {
  if (!canResolve(task) && !(task.status === 'queued' && task.reconcile && result.status === 'discarded')) return task;
  if (result.status === 'discarded') {
    // "不替换" on an update check: the library copy stays, and so does its row.
    if (task.update?.previous) return restore(task, action === 'keep' ? 'kept' : '', now);
    return action === 'keep' && task.pending?.kind === 'same_title'
      ? move(task, 'kept', {pending: null, error: '', retryable: false, reconcile: false}, now)
      : move(task, 'cancelled', {pending: null, error: '', reason: 'cancelled', reconcile: false}, now);
  }
  if (result.status === 'unknown') return move(task, 'queued', {error: '', reason: 'no_receipt', reconcile: true, notBefore: 0}, now);
  return settle(task, result, now);
}

export function badge(tasks) {
  const active = tasks.filter(task => ACTIVE.has(task.status)).length;
  const failed = tasks.filter(task => task.status === 'failed' && !task.seen).length;
  // Pending decisions and PDFs found while browsing that wait for "保存到文献库" (a page check's own results are seen
  // in the open popup and do not count).
  const waiting = tasks.filter(task => task.status === 'pending' || (task.status === 'discovered' && !task.activeTab)).length;
  // Waiting for the user comes first: it only moves on when the user opens the popup and decides.
  if (waiting) return {text: '?', color: '#b7791f', count: waiting};
  if (active) return {text: String(Math.min(active, 99)), color: '#3b6ea5'};
  if (failed) return {text: '!', color: '#b3412f'};
  return {text: '', color: '#3b6ea5'};
}

export const markSeen = tasks => tasks.map(task => task.status === 'failed' && !task.seen ? {...task, seen: true} : task);

export const clearFinished = tasks => tasks.filter(task => !FINAL.has(task.status) || task.status === 'failed' && task.reconcile === true);


/** Finished history has one immutable end time; viewing and restart never renew it. */
export function pruneHistory(tasks, now=Date.now()) {
  return tasks.filter(task=>!FINAL.has(task.status)||task.status==='failed'&&task.reconcile===true||!Number.isFinite(task.completedAt)||task.completedAt+HISTORY_MS>now);
}

/** One-time persisted-client conversion, matching the backend import boundary. */
export async function upgradeTaskKeys(tasks) {
  const convert=async task=>{
    const next={...task};
    if(!/^r1\.[0-9]{13}\.[a-f0-9]{32}$/.test(task.id)){
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(task.id));
      next.id='r1.0000000000000.'+Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('').slice(0,32);
    }
    if(FINAL.has(task.status)&&!Number.isFinite(task.completedAt)&&Number.isFinite(task.updated))next.completedAt=task.updated;
    if(task.update?.previous)next.update={...task.update,previous:await convert(task.update.previous)};
    return next;
  };
  return Promise.all(tasks.map(convert));
}
