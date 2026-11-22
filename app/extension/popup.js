// Extension panel (PD-EXT-002): a compact home, the full task list, and the extension's own settings page.
// What to show is decided in lib/popup-model.js and lib/sites.js; this file draws it and talks to the worker.
import {t} from './lib/i18n.js';
import {DEFAULT_SERVER, normalizeServer} from './lib/paperdesk.js';
import * as M from './lib/popup-model.js';
import * as S from './lib/sites.js';
import * as F from './lib/folder-picker.js';
import {candidateByline, pendingText, reasonText, SOURCE_LABEL, statusText} from './lib/labels.js';

const app = document.getElementById('app');
const top = document.getElementById('top');
const bar = document.getElementById('bar');
const send = message => chrome.runtime.sendMessage(message);

let screen = 'home', pairFrom = 'home', pairMode = 'connect', pairServer = null;
// Disclosures ("高级") stay as the user left them when a refresh redraws the page.
const openDetails = new Set();
// The connection row's "⋯" menu (PD-EXT-002 r19) is open.
let menuOpen = false;
let view = {connection: null, tasks: []}, tab = null, sitePerm = 'denied';
let notice = '', busy = false, probeFailed = false;
// The last "检查此页" on the home page: its state, the URLs it found and its one-line message (PD-EXT-002).
const NOT_CHECKED = {status: 'idle', urls: [], message: '', detail: ''};
let check = NOT_CHECKED;
// The last fresh membership read per finished task (its folder button's ✓), and the tasks already asked for.
const known = new Map(), asked = new Set();
// Pending decisions (PD-EXT-001): the same-title candidate the user picked and the title being edited, per task.
const chosen = new Map(), drafts = new Map();
// Same-title decisions whose long title the user expanded (r28), per task.
const openTitles = new Set();
// Folder choice before "保存" (PD-EXT-001 r18), per task: the folder ids the user ticked (kept while the popup is open;
// a save stores them on the task, so a failed save keeps them for the retry).
const selections = new Map();
let userSites = [], perms = {}, sites = [], extra = [], query = '', confirming = null, siteOff = new Set();
const openGroups = new Set([S.USER_GROUP.id]);
// Site rows whose details the user opened; kept across re-renders of the list.
const openSites = new Set();

const ICONS = {
  gear: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  folder: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  folderPlus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10.5v5M9.5 13h5"/></svg>',
  pdf: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  refresh: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 4v5h-5"/></svg>',
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
};

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else if (value !== false && value != null) node.setAttribute(key, value);
  }
  for (const child of children.flat()) if (child != null && child !== false) node.append(child);
  return node;
}
const icon = (name, cls) => { const span = el('span', {'aria-hidden': 'true', class: cls}); span.innerHTML = ICONS[name]; return span; };

// Data ----------------------------------------------------------------------------------------------------------

async function readUserSites() {
  const stored = await chrome.storage.local.get(['userSites']).catch(() => ({}));
  return Array.isArray(stored.userSites) ? stored.userSites : [];
}

async function readSiteOff() {
  const stored = await chrome.storage.local.get([S.OFF_KEY]).catch(() => ({}));
  return S.offSet(stored[S.OFF_KEY]);
}

/** Remembers a site the user allowed that the built-in table does not list. Only HTTPS sites are kept. */
async function rememberUserSite(url) {
  const site = S.userSiteFor(url);
  if (!site || S.siteForHost(site.host)) return;
  const list = await readUserSites();
  if (!list.some(entry => entry.host === site.host)) await chrome.storage.local.set({userSites: [...list, {host: site.host, added: Date.now()}]});
}

async function forgetUserSite(host) {
  await chrome.storage.local.set({userSites: (await readUserSites()).filter(entry => entry.host !== host)});
}

/** The browser is the source of truth: every refresh asks chrome.permissions again. */
async function readSitePermissions() {
  sites = S.allSites(userSites);
  const granted = await chrome.permissions.getAll().catch(() => ({origins: []}));
  extra = S.unlistedGrants(granted.origins, sites);
  perms = await S.readPermissions(chrome.permissions, [...sites, ...extra]);
}

async function refresh() {
  view = await send({type: 'state'});
  userSites = await readUserSites();
  siteOff = await readSiteOff();
  sitePerm = tab?.url && M.currentPattern(tab) ? await S.permissionOf(chrome.permissions, {match: M.currentPattern(tab)}) : 'denied';
  if (screen === 'settings' || screen === 'home') await readSitePermissions();
  render();
  // Tasks that finished since the last read get their folder mark from PaperDesk too.
  if (screen === 'home' || screen === 'tasks') loadKnown(false);
}

async function act(message, after) {
  if (busy) return;
  busy = true;
  render();
  try {
    const result = await send(message);
    if (after) await after(result);
  } finally {
    busy = false;
    await refresh();
  }
}

async function go(next, from = screen, mode = 'connect') {
  pairFrom = from;
  pairMode = mode;
  pairServer = null;
  openDetails.clear();
  screen = next;
  notice = '';
  probeFailed = false;
  check = NOT_CHECKED;
  confirming = null;
  menuOpen = false;
  closePop(false);
  if (next === 'tasks') loadKnown();
  await refresh();
  if (next === 'tasks') confirmShown(M.allTasks(view.tasks));
}

/** Asks PaperDesk whether the shown finished papers are still in the library; the worker stores the answer. */
async function confirmShown(tasks) {
  const ids = M.toConfirm(tasks);
  if (!ids.length || !view.connection?.paired) return;
  await send({type: 'verify', ids}).catch(() => null);
}

// Permission requests must start inside the click handler (user gesture), so no awaits come before them.
function requestOrigins(origins, remember) {
  chrome.permissions.request({origins}).then(async granted => {
    if (granted && remember) await rememberUserSite(remember);
    await refresh();
  }, refresh);
}

/** "允许常用站点": one browser request for every enabled built-in site not granted yet (exact hosts only). */
function allowCommonSites() {
  const origins = S.pendingOrigins(perms, siteOff);
  if (!origins.length) return;
  chrome.permissions.request({origins}).then(granted => {
    notice = granted ? '' : t('浏览器未授权常用站点，可再次点“允许常用站点”重试。');
    return refresh();
  }, refresh);
}

/** Turns one built-in site's automatic handling on or off; turning it off never revokes the browser grant. */
function setSiteEnabled(site, on) {
  // Re-enabling a site the browser no longer grants asks the browser first, still inside the click.
  if (on && perms[site.id] === 'denied') chrome.permissions.request({origins: [site.match]}).then(refresh, refresh);
  chrome.storage.local.set({[S.OFF_KEY]: S.withSiteOff([...siteOff], site.id, !on)}).then(refresh, refresh);
}

const keepOpen = (name, event) => { event.target.open ? openDetails.add(name) : openDetails.delete(name); };

// Pieces --------------------------------------------------------------------------------------------------------

/**
 * The connection status chip. When paired, hovering or focusing it shows the service address actually connected
 * (PD-EXT-002 r17): a CSS tooltip from data-tip for the eye, and the same address as the accessible description.
 */
function statusChip(id) {
  const cv = M.connectionView(view.connection), address = M.connectionAddress(view.connection);
  return el('span', {class: 'chip ' + cv.kind, id, tabindex: address ? '0' : null, 'data-tip': address || null, 'aria-describedby': address ? id + '-address' : null},
    t(cv.text), address && el('span', {class: 'sr-only', id: id + '-address'}, t('服务地址 {0}', address)));
}

function renderTop() {
  if (screen === 'home') {
    top.replaceChildren(
      el('div', {class: 'brand'}, el('img', {src: 'icons/paperdesk-32.png', width: 20, height: 20, alt: ''}), el('h1', {}, 'PaperDesk Importer')),
      statusChip('top-status'),
      el('button', {class: 'icon', title: t('设置'), 'aria-label': t('设置'), onclick: () => go('settings')}, icon('gear')));
    return;
  }
  const title = {tasks: '全部任务', settings: '设置', pair: pairMode === 'change' ? '更换连接' : '连接 PaperDesk'}[screen];
  top.replaceChildren(
    el('button', {class: 'icon', title: t('返回'), 'aria-label': t('返回'), onclick: () => go(screen === 'pair' ? pairFrom : 'home')}, icon('back')),
    el('div', {class: 'brand'}, el('h1', {}, t(title))));
}

// Folder pop-over (PD-EXT-002 r22): one compact box next to the folder button of a row, drawn over the list in its own
// layer so it never pushes the rows down and a refresh of the list does not rebuild it (focus and ticks stay).
// 'add' (a finished paper): every open reads the paper's real membership fresh from PaperDesk; the ✓ marks come from
// there, new ticks are only "待加入" until "加入 N 个文件夹" succeeds; closing drops unsent ticks.
// 'choose' (before "保存" or a retried save, r18): the tree is read fresh each time; ticks are kept per task while the
// popup is open and sent with the save; nothing is written before. A failed read offers Retry and saving to 未分类.

const layer = document.getElementById('pop-layer');
const anchorId = taskId => 'fold-' + taskId;
const popAnchor = () => pop && document.getElementById(anchorId(pop.taskId));

/** Reads the real membership of each finished paper for the single ✓ on its row; `all` false reads only new ones. */
async function loadKnown(all = true) {
  if (!view.connection?.paired) return;
  const todo = view.tasks.filter(task => M.canAddFolders(task) && (all || !asked.has(task.id)));
  if (!todo.length) return;
  todo.forEach(task => asked.add(task.id));
  await Promise.all(todo.map(async task => {
    const read = await send({type: 'membership', id: task.id});
    if (read?.ok && read.paper?.id === task.paper.id) known.set(task.id, {paperId: read.paper.id, count: read.folder_ids.length});
    else if (read?.error === 'rejected') known.delete(task.id);
  }));
  render();
}

const rememberRead = (task, read) => known.set(task.id, {paperId: read.paper.id, count: read.folder_ids.length});

/** A failed folder read in words the user can act on; never shown as "no folders". */
function folderReadError(read) {
  if (!read || ['offline', 'server', 'internal'].includes(read.error)) return t('无法连接PaperDesk，未能读取文件夹。');
  if (['unpaired', 'revoked'].includes(read.error)) return t('连接已在PaperDesk中撤销，请重新配对。');
  return read.detail || t('读取文件夹失败');
}

// The open pop-over (M.togglePopover) and the folder paths of the last tree read, for the "将保存到：…" line.
let pop = null, folderPaths = [];
const selectedFor = task => selections.get(task.id) ?? (Array.isArray(task.folders) ? task.folders : []);
const taskById = id => view.tasks.find(task => task.id === id);

/** The folder button: shows the loading pop-over at once, then fills it from PaperDesk; a second click closes it. */
function togglePop(task) {
  const next = M.togglePopover(pop, task);
  closePop(!next);
  if (!next) return;
  pop = next;
  render();
  drawPop({focus: true});
  loadPop(task, next);
}

async function loadPop(task, entry) {
  entry.status = 'loading';
  entry.error = '';
  if (pop === entry) drawPop();
  const read = await send(entry.kind === 'add' ? {type: 'membership', id: task.id} : {type: 'folders'})
    .catch(error => ({error: 'internal', detail: String(error?.message || error)}));
  if (pop !== entry) return;  // closed or another one opened meanwhile
  if (entry.kind === 'add' && read?.ok && read.paper?.id === entry.paperId) {
    rememberRead(task, read);
    entry.state = F.openPicker(task.id, read);
    entry.status = 'ready';
    render();
  } else if (entry.kind === 'choose' && read?.ok && Array.isArray(read.folders)) {
    entry.state = F.choicePicker(task.id, read.folders, selectedFor(task));
    entry.status = 'ready';
    folderPaths = F.treeRows(read.folders);
    selections.set(task.id, entry.state.pending);
  } else {
    entry.status = 'failed';
    entry.error = read?.ok ? t('读取文件夹失败') : folderReadError(read);
  }
  drawPop({focus: layer.contains(document.activeElement)});
}

/** Closes the pop-over; `refocus` puts the keyboard back on its folder button (Esc, 取消, 完成). */
function closePop(refocus) {
  if (!pop) return;
  const anchor = popAnchor();
  pop = null;
  layer.replaceChildren();
  document.body.style.minHeight = '';
  // Only the button's state changes: no redraw here, so a press on another button that closed the pop-over still
  // lands on that button (e.g. "保存" right after choosing folders).
  anchor?.setAttribute('aria-expanded', 'false');
  anchor?.removeAttribute('aria-controls');
  if (refocus) anchor?.focus();
}

async function savePop(task) {
  const entry = pop;
  if (entry?.kind !== 'add' || !entry.state || !F.canSubmit(entry.state)) return;
  const sent = entry.state;
  entry.state = F.startSave(sent);
  drawPop();
  const result = await send({type: 'addFolders', id: task.id, folderIds: sent.pending});
  if (pop !== entry || !entry.state) return;
  if (F.allAdded(sent, result)) {
    // Every chosen folder confirmed by PaperDesk (or deleted meanwhile, nothing to retry): the pop-over closes and the keyboard returns to its folder button;
    // opening it again reads the membership afresh (HOF-20261122-016).
    rememberRead(task, result);
    render();
    closePop(true);
    return;
  }
  if (result?.ok && result.paper?.id === sent.paperId) {
    // PaperDesk answered but left an existing chosen folder unconfirmed: stay open with it ticked for a retry.
    entry.state = F.failSave(F.applyRead(entry.state, result), t('部分未加入'));
    rememberRead(task, result);
    render();
  } else {
    entry.state = F.failSave(entry.state, result?.detail || t('加入失败，未改变已有文件夹，你的选择已保留，可重试。'));
  }
  drawPop();
}

const doneMark = () => el('span', {class: 'ok-mark', role: 'img', 'aria-label': t('已加入'), title: t('已加入')}, '✓');

/** The folder tree with checkboxes (and a search field for more than 6 folders). Controls carry a focus key for redraws. */
function folderTree(entry, onToggle, emptyText) {
  const state = entry.state;
  const rows = F.visibleRows(state.folders, {query: entry.query, expanded: entry.expanded});
  // A press on the list's own scrollbar (the list itself is the target) keeps the keyboard on the folder it was on.
  const list = el('ul', {class: 'ftree', onmousedown: event => { if (event.target === event.currentTarget) event.preventDefault(); }}, rows.length ? rows.map(row => {
    const mode = F.rowState(state, row.id);
    const box = el('input', {type: 'checkbox', checked: mode !== 'none', disabled: mode === 'confirmed' || state.status === 'saving', 'data-key': 'f:' + row.id,
      'aria-label': row.path + (mode === 'confirmed' ? ' · ' + t('已加入') : mode === 'pending' && state.mode !== 'choose' ? ' · ' + t('待加入') : ''),
      onchange: () => onToggle(row.id)});
    const open = entry.expanded.has(row.id);
    return el('li', {class: 'frow', style: `padding-left:${row.depth * 14}px`},
      row.hasChildren && !entry.query ? el('button', {type: 'button', class: 'link twist', 'data-key': 't:' + row.id, 'aria-expanded': String(open), 'aria-label': t(open ? '收起' : '展开') + ' ' + row.name, title: t(open ? '收起' : '展开'),
        onclick: () => { open ? entry.expanded.delete(row.id) : entry.expanded.add(row.id); drawPop(); }}, open ? '▾' : '▸') : el('span', {class: 'twist'}),
      el('label', {class: 'fname', title: row.path}, box, el('span', {class: 'ellipsis'}, row.name),
        entry.query && row.path !== row.name && el('span', {class: 'fine ellipsis'}, row.path),
        mode === 'confirmed' && doneMark(), mode === 'pending' && state.mode !== 'choose' && el('span', {class: 'pending'}, t('待加入'))));
  }) : [el('li', {class: 'empty'}, t(state.folders.length ? '没有匹配的文件夹。' : emptyText))]);
  return [state.folders.length > 6 && el('input', {type: 'search', value: entry.query, placeholder: t('搜索文件夹'), 'aria-label': t('搜索文件夹'), autocomplete: 'off', spellcheck: 'false', 'data-key': 'search',
    oninput: event => { entry.query = event.target.value; drawPop(); }}), list].filter(Boolean);
}

/** The pop-over's content for its current state. */
function popBody(task, entry) {
  const close = () => closePop(true);
  if (entry.status === 'loading') return [el('p', {class: 'fine', role: 'status'}, t('正在读取文件夹…'))];
  if (entry.status === 'failed') {
    return [el('p', {class: 'reason', role: 'alert'}, entry.error),
      entry.kind === 'choose' && el('p', {class: 'fine'}, t('可重试，或不选文件夹直接保存到未分类。')),
      el('div', {class: 'row end'},
        el('button', {type: 'button', 'data-key': 'retry', onclick: () => loadPop(task, entry)}, t('重试')),
        entry.kind === 'add' && el('button', {type: 'button', 'data-key': 'library', onclick: () => send({type: 'open'})}, t('打开文献库')),
        el('button', {type: 'button', 'data-key': 'close', onclick: close}, t('关闭')))].filter(Boolean);
  }
  const state = entry.state;
  if (entry.kind === 'choose') {
    return [...folderTree(entry, id => { entry.state = F.toggle(entry.state, id); selections.set(task.id, entry.state.pending); drawPop(); render(); },
      'PaperDesk中还没有文件夹，将保存到未分类。'),
    state.dropped > 0 && el('p', {class: 'reason', role: 'alert'}, t('之前选择的 {0} 个文件夹已在PaperDesk中删除，已从选择中移除。', state.dropped)),
    el('div', {class: 'line pfoot'}, el('span', {class: 'fine'}, state.pending.length ? t('已选 {0} 个文件夹', state.pending.length) : t('未选：保存到未分类')),
      el('button', {type: 'button', 'data-key': 'done', onclick: close}, t('完成')))].filter(Boolean);
  }
  return [...folderTree(entry, id => { entry.state = F.toggle(entry.state, id); drawPop(); }, 'PaperDesk中还没有文件夹，请先在文献库创建。'),
    state.error && el('p', {class: 'reason', role: 'alert'}, state.error),
    el('div', {class: 'line pfoot'}, el('span', {class: 'fine'}, t('已在 {0} 个文件夹', state.confirmed.length)),
      el('div', {class: 'row'},
        el('button', {type: 'button', 'data-key': 'cancel', onclick: close}, t('取消')),
        el('button', {type: 'button', class: 'primary', 'data-key': 'save', disabled: !F.canSubmit(state), onclick: () => savePop(task)},
          state.status === 'saving' ? t('正在加入…') : t(state.status === 'failed' ? '重试加入 {0} 个文件夹' : '加入 {0} 个文件夹', state.pending.length))))].filter(Boolean);
}

const focusables = () => [...layer.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href]')];

/**
 * Draws the open pop-over into its layer and keeps the keyboard and the folder list where they were (r27): the same
 * control keeps focus and the list keeps its scroll position after a tick, an expand or a refresh; only a new search
 * starts the list at its top. `focus` moves the keyboard into it: its first control, or the box itself while loading.
 */
function drawPop({focus = false} = {}) {
  if (!pop) return;
  const task = taskById(pop.taskId);
  if (!task) { closePop(false); return; }
  const active = layer.contains(document.activeElement) ? document.activeElement : null;
  // A control disabled for a moment ("加入" while saving) gets the keyboard back when it is enabled again.
  const key = active?.dataset?.key || pop.heldKey, caret = active?.type === 'search' ? active.selectionStart : null;
  pop.heldKey = null;
  const oldList = layer.querySelector('.ftree');
  const scrolled = oldList && pop.drawnQuery === pop.query ? oldList.scrollTop : 0;
  const label = t(pop.kind === 'add' ? '加入文件夹' : '选择文件夹');
  const box = el('div', {class: 'popover', id: 'folder-pop', role: 'dialog', 'aria-label': label + ' · ' + M.displayName(task), tabindex: '-1', 'aria-busy': String(pop.status === 'loading'),
    onkeydown: event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePop(true); }
      else if (event.key === 'Tab') {
        const all = focusables();
        const next = all[M.nextFocus(all.indexOf(document.activeElement), all.length, event.shiftKey)];
        event.preventDefault();
        (next || box).focus();
      }
    },
    // Only the folder list scrolls: a wheel or trackpad over the title, search or buttons never scrolls the tasks behind.
    onwheel: event => { if (!event.target.closest?.('.ftree')) event.preventDefault(); }},
  el('div', {class: 'pop-head'}, el('strong', {}, label), el('span', {class: 'fine ellipsis', title: M.displayName(task)}, M.displayName(task))),
  ...popBody(task, pop));
  layer.replaceChildren(box);
  placePop();
  const list = box.querySelector('.ftree');
  if (list) list.scrollTop = scrolled;  // the browser keeps it inside the new list's range
  pop.drawnQuery = pop.query;
  const again = key && layer.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (again && !again.disabled) {
    again.focus({preventScroll: true});
    if (caret != null) again.setSelectionRange(caret, caret);
    if (list?.contains(again)) revealInList(list, again);
  } else if (again) { pop.heldKey = key; box.focus(); }
  else if (focus || active) (focusables()[0] || box).focus();
}

/** Scrolls the folder list only as far as needed to show `node` (a focused row), never the popup behind it. */
function revealInList(list, node) {
  const row = node.closest('li') || node, view = list.getBoundingClientRect(), r = row.getBoundingClientRect();
  if (r.top < view.top) list.scrollTop -= view.top - r.top;
  else if (r.bottom > view.bottom) list.scrollTop += r.bottom - view.bottom;
}

/**
 * Puts the pop-over next to its button inside the popup (r22), growing the popup when it needs room below. It is
 * measured without lifting its height cap, so the folder list keeps its scroll position (r27), and it is fitted into
 * the popup's actual height: when the popup cannot grow (a short screen) the list scrolls and the buttons stay visible,
 * covering the button when neither side of it has room for a few folders.
 */
function placePop() {
  const box = document.getElementById('folder-pop'), anchor = popAnchor();
  if (!box) return;
  if (!anchor) { closePop(false); return; }
  const width = document.documentElement.clientWidth;
  box.style.width = M.popoverPlacement({left: 0, right: 0, top: 0, bottom: 0}, 0, {width}).width + 'px';
  const list = box.querySelector('.ftree');
  const natural = box.offsetHeight + (list ? list.scrollHeight - list.clientHeight : 0);
  const rect = anchor.getBoundingClientRect();
  const grow = M.popoverPlacement(rect, natural, {width}).minBodyHeight;
  document.body.style.minHeight = grow > 0 ? Math.min(grow, M.POPUP_MAX_HEIGHT) + 'px' : '';
  const need = list ? box.offsetHeight - list.clientHeight + Math.min(list.scrollHeight, M.POPOVER_MIN_LIST) : natural;
  const place = M.popoverPlacement(rect, natural, {width, need, maxHeight: Math.min(M.POPUP_MAX_HEIGHT, window.innerHeight)});
  Object.assign(box.style, {left: place.left + 'px', top: place.top + 'px', width: place.width + 'px', maxHeight: place.maxHeight + 'px'});
  box.classList.toggle('above', place.above);
}

/**
 * The folder button of a row: 'choose' before saving, 'add' for a finished paper. No ✓ on the row (HOF-20261122-020 r2):
 * the pop-over shows the actual folders; the accessible name still says whether there are any.
 */
function folderButton(task, mode) {
  const open = pop?.taskId === task.id;
  let has, label;
  if (mode === 'add') {
    const mark = known.get(task.id);
    has = mark?.count > 0 && mark.paperId === task.paper.id;
    label = has ? t('加入文件夹') + ' · ' + t('已加入') : t('加入文件夹');
  } else {
    const count = selectedFor(task).length;
    has = count > 0;
    label = has ? t('选择文件夹') + ' · ' + t('已选 {0} 个文件夹', count) : t('选择文件夹');
  }
  return el('button', {type: 'button', class: 'icon folder', id: anchorId(task.id), title: label, 'aria-label': label, 'aria-haspopup': 'dialog',
    'aria-expanded': String(open), 'aria-controls': open ? 'folder-pop' : null, disabled: busy && !open, onclick: () => togglePop(task)},
  icon(has ? 'folder' : 'folderPlus'));
}

// Task rows (PD-EXT-002 r21/r23) ---------------------------------------------------------------------------------

/** Buttons a row offers on its right (short "保存", allow the PDF's host, retry, …) and its one ✕ (ignore or cancel). */
function actionButtons(task, rv) {
  const target = M.permissionTarget(task);
  const buttons = {
    // "保存" with the folders chosen first (none: 未分类); nothing was fetched or imported before (r18).
    start: () => el('button', {class: 'primary', title: t('保存到文献库'), 'aria-label': t('保存到文献库'), disabled: busy, onclick: () => act({type: 'start', id: task.id, folderIds: selectedFor(task)})}, t('保存')),
    // Confirmed deleted: a new import with a new request; the old notes and folders are not restored.
    reimport: () => el('button', {class: 'primary', disabled: busy, onclick: () => act({type: 'reimport', id: task.id})}, t('重新导入')),
    // Could not confirm the paper is still there: ask PaperDesk again; never treated as deleted.
    verify: () => el('button', {disabled: busy, onclick: () => act({type: 'verify', ids: [task.id]})}, t('重试')),
    allow: () => el('button', {class: 'primary', title: target.pattern, onclick: () => {
      chrome.permissions.request({origins: [target.pattern]}).then(async granted => {
        if (granted) { await rememberUserSite(task.url); await send({type: 'retry', id: task.id, folderIds: selectedFor(task)}); }
        await refresh();
      }, refresh);
    }}, t('允许 {0} 并重试', target?.host)),
    // A failed save keeps the folders chosen before; the user may change them first.
    retry: () => el('button', {disabled: busy, onclick: () => act({type: 'retry', id: task.id, folderIds: selectedFor(task)})}, t('重试')),
    // "检查更新" (PD-EXT-001 r25): fetch this URL's current PDF again and compare it with the paper; nothing is replaced
    // without the user's choice. While a check runs this row is the check itself, so a second one cannot start.
    update: () => el('button', {type: 'button', class: 'icon update', title: t('检查更新'), 'aria-label': t('检查更新') + ' · ' + M.displayName(task),
      disabled: busy, onclick: () => act({type: 'checkUpdate', id: task.id})}, icon('refresh')),
  };
  const DISMISS = {ignore: '忽略', cancel: '取消导入', stopCheck: '取消检查'};
  const dismiss = rv.dismiss && el('button', {type: 'button', class: 'icon dismiss', title: t(DISMISS[rv.dismiss]), 'aria-label': t(DISMISS[rv.dismiss]) + ' · ' + M.displayName(task),
    disabled: busy, onclick: () => act({type: 'cancel', id: task.id})}, '✕');
  return [...rv.actions.filter(name => name !== 'retry' || !target).map(name => buttons[name]()), dismiss].filter(Boolean);
}

/**
 * The name, on one line with the full name on hover; a finished paper's name opens it in the library. A same-title
 * decision (r28) names the library paper here, once, on up to two lines; a long one expands in place.
 */
function nameNode(task, rv) {
  const decision = rv.pending && M.decisionLayout(task);
  if (decision) {
    const title = decision.name;
    if (title.length <= M.LONG_TITLE) return el('span', {class: 'name two', title}, title);
    const open = openTitles.has(task.id);
    return el('button', {type: 'button', class: 'name two' + (open ? ' open' : ''), title, 'aria-expanded': String(open), 'data-focus': 'title:' + task.id,
      'aria-label': title + ' · ' + t(open ? '收起标题' : '展开标题'),
      onclick: () => { open ? openTitles.delete(task.id) : openTitles.add(task.id); render(); }}, title);
  }
  const title = M.displayName(task);
  return rv.opens
    ? el('button', {type: 'button', class: 'name', title: title + ' · ' + t('打开论文'), onclick: () => send({type: 'open', id: task.id})}, title)
    : el('span', {class: 'name', title: title}, title);
}

/** No per-task notice when an unreachable PaperDesk is already shown once above the tasks. */
function taskReason(task) {
  if (task.reason === 'offline' && M.connectionView(view.connection).key === 'offline') return '';
  return reasonText(task);
}

/**
 * The one small line under the name (r24): the state (none while waiting for "保存") and the site the PDF came from;
 * how it was found (opened, downloaded, page link) and the address are on hover. Nothing at all: no line.
 */
function subLine(task, rv) {
  const where = task.host || '';
  // A decision says what it waits for itself (r28): no "待处理" above it.
  const status = task.status !== 'discovered' && !rv.pending && el('span', {class: 'state ' + task.status + (M.unconfirmed(task) ? ' unconfirmed' : '') + (M.sameFile(task) ? ' same' : ''),
    title: task.status === 'importing' ? t('已提交，无法撤回') : null}, statusText(task));
  if (!status && !where) return null;
  const how = t(SOURCE_LABEL[task.source] || '');
  return el('div', {class: 'sub', title: [how, task.url].filter(Boolean).join(' · ')}, status, status && where && ' · ', where);
}

/**
 * A task waiting for the user (PD-EXT-001 冲突交互): confirm the paper's title, or choose what happens with a paper of
 * the same title. PaperDesk holds the PDF meanwhile and re-checks the library before it writes anything. A same-title
 * decision is one compact block (r28): a short heading with "打开" for a single paper (whose title is the row's name),
 * the notes that apply, one consequence line and the buttons; with several papers a short list to choose from.
 */
function pendingBlock(task) {
  const p = task.pending, text = pendingText(task);
  const {target, actions} = M.pendingChoices(task, chosen.get(task.id));
  const resolve = (action, extra = {}) => act({type: 'resolve', id: task.id, action, ...extra});
  const openPaper = paper => el('button', {type: 'button', class: 'link', title: t('在文献库打开'), 'aria-label': t('在文献库打开') + ' · ' + paper.title,
    onclick: () => send({type: 'openCandidate', id: task.id, paperId: paper.id})}, t('打开'));
  const notes = [text.titleNote && el('p', {class: 'reason'}, text.titleNote),
    text.changed && el('p', {class: 'reason', role: 'alert'}, text.changed),
    text.error && el('p', {class: 'reason bad', role: 'alert'}, text.error)];
  if (p.kind === 'title') {
    const box = el('div', {class: 'pending-box', role: 'group', 'aria-label': text.heading},
      el('strong', {class: 'pending-head'}, text.heading), el('p', {class: 'fine'}, text.detail), ...notes);
    const input = el('input', {class: 'title-input', value: drafts.get(task.id) ?? p.suggestion, 'aria-label': t('论文标题'), placeholder: t('论文标题'),
      autocomplete: 'off', spellcheck: 'false', maxlength: '600', 'data-task': task.id,
      oninput: event => { drafts.set(task.id, event.target.value); check.disabled = busy || !event.target.value.trim(); }});
    const options = [...new Set([p.suggestion, ...p.alternatives].filter(Boolean))];
    const check = el('button', {class: 'primary', disabled: busy || !input.value.trim(), onclick: () => resolve('check', {title: input.value})}, t('检查'));
    box.append(...[el('label', {class: 'field'}, t('论文标题'), input),
      options.length > 1 && el('div', {class: 'row'}, el('span', {class: 'fine'}, t('候选标题')),
        options.map(option => el('button', {class: 'link chip-option', title: option, onclick: () => { drafts.set(task.id, option); render(); }}, option))),
      el('div', {class: 'row'}, check, el('button', {disabled: busy, onclick: () => resolve('keep')}, t('取消')))].filter(Boolean));
    return box;
  }
  const layout = M.decisionLayout(task);
  const buttons = {
    replace: () => el('button', {class: 'primary', disabled: busy, onclick: () => resolve('replace', {paperId: target.id, revision: target.revision})}, t('替换 PDF')),
    attach: () => el('button', {class: 'primary', disabled: busy, onclick: () => resolve('attach', {paperId: target.id, revision: target.revision})}, t('添加 PDF')),
    choose: () => el('button', {class: 'primary', disabled: true, title: t('请选择一篇文献')}, t('替换 PDF')),
    import: () => el('button', {class: 'primary', disabled: busy, onclick: () => resolve('import')}, t('作为新文献导入')),
    keep: () => el('button', {disabled: busy, onclick: () => resolve('keep')}, t(p.papers.length ? '不替换' : '不导入')),
  };
  return el('div', {class: 'pending-box', role: 'group', 'aria-label': text.heading},
    el('div', {class: 'pending-line'}, el('strong', {class: 'pending-head'}, text.heading), layout.open && openPaper(layout.open)),
    layout.pdfTitle && el('p', {class: 'fine pdf-title', title: layout.pdfTitle}, t('PDF 标题：{0}', layout.pdfTitle)),
    layout.choices.length > 0 && el('ul', {class: 'cands'}, layout.choices.map(paper => el('li', {class: 'cand'},
      el('label', {class: 'cand-line', title: paper.title},
        el('input', {type: 'radio', name: 'pick-' + task.id, checked: target?.id === paper.id, disabled: busy, 'data-focus': 'pick:' + task.id + ':' + paper.id,
          onchange: () => { chosen.set(task.id, paper.id); render(); }}),
        el('span', {class: 'cand-text'}, [candidateByline(paper) || paper.title, paper.has_pdf ? '' : t('无 PDF')].filter(Boolean).join(' · '))),
      paper.short_id && openPaper(paper)))),
    ...notes,
    el('p', {class: 'fine effect'}, text.detail),
    el('div', {class: 'row'}, actions.map(name => buttons[name]())));
}

/**
 * One task, one compact row in every state (r21/r23): PDF icon, name and status on the left; folder button, the state's
 * buttons and one ✕ on the right (they move under the name only when the name would get narrower than NAME_MIN).
 * Saving, importing, success, failure and a pending decision all change this same row.
 */
function taskRow(task) {
  const rv = M.rowView(task);
  const reason = taskReason(task);
  const chosenIds = rv.folder === 'choose' ? selectedFor(task) : [];
  const actions = [rv.folder && folderButton(task, rv.folder), ...actionButtons(task, rv)].filter(Boolean);
  return el('li', {class: 'task ' + task.status, 'data-status': task.status, 'data-task': task.id},
    el('div', {class: 'task-head'},
      el('div', {class: 'main'}, icon('pdf', 'file'),
        el('div', {class: 'text'}, nameNode(task, rv), subLine(task, rv),
          rv.progress && el('progress', {'aria-label': statusText(task)}))),
      actions.length > 0 && el('div', {class: 'acts'}, actions)),
    chosenIds.length > 0 && el('p', {class: 'fine ellipsis', title: choiceText(task)}, choiceText(task)),
    reason && el('p', {class: 'reason'}, reason),
    rv.pending && pendingBlock(task));
}

/** The folders a save will use, in words: their paths when the tree is loaded, else how many (only shown when some are chosen). */
function choiceText(task) {
  const ids = selectedFor(task);
  const names = M.choiceSummary(folderPaths, ids);
  return names ? t('将保存到：{0}', names) : t('将保存到 {0} 个文件夹', ids.length);
}

function clearButton() {
  return M.hasFinished(view.tasks) && el('button', {class: 'link', disabled: busy, onclick: () => act({type: 'clearFinished'})}, t('清除已完成'));
}

// Home ----------------------------------------------------------------------------------------------------------

function siteCard() {
  const site = M.currentSite(tab, view.connection, sitePerm);
  // PaperDesk's own page: no site row at all (r17); recent tasks move up. Its address is on the status chip.
  if (!M.showsSiteRow(site)) return null;
  // Browser-restricted pages (chrome://, the Web Store, …): one short state in the site row plus one full,
  // untruncated line saying what still works. Distinct from a site that is merely not authorized (PD-EXT-002 r13).
  if (site.kind === 'restricted') return el('section', {class: 'card'},
    el('div', {class: 'line'}, el('div', {class: 'grow site-name'}, t('此页面')), el('span', {class: 'site-state'}, t('受浏览器限制'))),
    el('p', {class: 'fine'}, t('扩展不能读取浏览器自带页面。打开论文页或PDF后再试；已下载的PDF可在PaperDesk中导入。')));
  const turnedOff = S.siteTurnedOff(tab.url, siteOff);
  const right = turnedOff ? el('span', {class: 'site-state'}, t('已关闭'))
    : site.action === 'allow' ? el('button', {class: 'primary', onclick: () => requestOrigins([M.currentPattern(tab)], tab.url)}, t('允许此站点'))
    : site.action === 'allowed' ? el('button', {disabled: true}, t('已允许')) : null;
  return el('section', {class: 'card'}, el('div', {class: 'line'},
    el('div', {class: 'grow site-name ellipsis', title: site.host}, site.host), right));
}

/** "检查此页" reads the current tab once and lists what it declares; it never imports. */
async function runCheck() {
  if (check.status === 'checking') return;
  check = {...NOT_CHECKED, status: 'checking'};
  render();
  let result = null;
  try { result = await send({type: 'checkTab', tabId: tab.id, url: tab.url}); } catch (error) { result = {reason: 'error', detail: String(error?.message || error)}; }
  check = M.checkOutcome(result);
  await refresh();
}

/** Home bottom bar: the check's one-line answer, then "检查此页" and "打开文献库" side by side. */
function homeBar() {
  const connected = ['ok', 'offline'].includes(M.connectionView(view.connection).key);
  const site = M.currentSite(tab, view.connection, sitePerm);
  const ready = ['allowed', 'denied'].includes(site.kind);
  const checking = check.status === 'checking';
  const buttons = [
    connected && el('button', {disabled: checking || !ready, title: ready ? null : t('此页面无法检查'), onclick: runCheck}, t(checking ? '检查中…' : '检查此页')),
    view.connection?.server && el('button', {onclick: () => send({type: 'open'})}, t('打开文献库')),
  ].filter(Boolean);
  if (!buttons.length) return [];
  return [
    check.message && el('p', {class: 'check-msg ' + check.status, role: 'status', title: check.detail || null}, t(check.message)),
    el('div', {class: 'actions'}, buttons),
  ];
}

/**
 * The one task list (r21): candidates found on this page or while browsing, the last check's results and recent tasks,
 * each task once. No heading and no empty card; with nothing at all, one short line.
 */
function taskList(tasks, {more = 0} = {}) {
  // r26: only the extension's own list is empty, never "the library is empty"; check, connection and permission
  // states keep their own messages.
  if (!tasks.length) return el('p', {class: 'empty'}, t('暂无最近的 PDF'));
  const clear = clearButton();
  return el('section', {class: 'card list'}, el('ul', {class: 'tasks'}, tasks.map(taskRow)),
    (clear || more > 0) && el('div', {class: 'foot'}, clear || el('span'),
      more > 0 && el('button', {class: 'link', onclick: () => go('tasks')}, t('查看全部（{0}）', M.allTasks(view.tasks).length))));
}

function connectCard(lost) {
  return el('section', {class: 'card'},
    el('p', {class: 'fine'}, lost ? t('连接已在PaperDesk中撤销，请重新配对。') : t('连接后，打开或下载的PDF会列在这里，由你决定是否保存到文献库。')),
    el('button', {class: 'primary wide', onclick: () => go('pair', 'home')}, t('连接 PaperDesk')));
}

/** Compact prompt while enabled common sites still lack the browser grant. */
function commonSitesPrompt() {
  const count = S.pendingOrigins(perms, siteOff).length;
  if (!count) return null;
  return el('div', {class: 'notice'}, el('div', {class: 'line'}, el('span', {class: 'grow'}, t('{0} 个常用站点尚未授权，暂不自动处理。', count)),
    el('button', {class: 'primary', onclick: allowCommonSites}, t('允许常用站点'))));
}

function home() {
  const cv = M.connectionView(view.connection);
  const connected = cv.key === 'ok' || cv.key === 'offline';
  return [
    notice && el('p', {class: 'notice', role: 'status'}, notice),
    !connected && connectCard(cv.key === 'lost'),
    // One line for an unreachable PaperDesk: a failed retry replaces it instead of adding a second notice.
    cv.key === 'offline' && el('div', {class: 'notice'}, el('div', {class: 'line'},
      el('span', {class: 'grow'}, t(probeFailed ? '无法连接PaperDesk，请确认它正在运行且地址正确。' : 'PaperDesk未响应，恢复后自动重试。')),
      el('button', {disabled: busy, onclick: () => act({type: 'probe'}, result => { probeFailed = !result?.ok; })}, t('重试')))),
    connected && commonSitesPrompt(),
    connected && siteCard(),
    connected && (() => { const {rows, hidden} = M.homeList(view.tasks, check.urls); return taskList(rows, {more: hidden}); })(),
  ];
}

function tasksScreen() {
  return [notice && el('p', {class: 'notice', role: 'status'}, notice), taskList(M.allTasks(view.tasks))];
}

// Settings ------------------------------------------------------------------------------------------------------

const STATE_LABEL = {allowed: '已允许', off: '已关闭', pending: '未授权', restricted: '受浏览器限制'};
const isBuiltIn = site => !site.userAdded && site.group !== S.OTHER_GROUP.id;

/**
 * One site: by default only its name, authorization state and switch (plus "允许" for a site the user added). The
 * domain, publisher, test status, maintenance date, evidence link and the remove/delete actions open on demand from
 * the name; a test result other than the default "未验证" also shows on the row.
 */
function siteRow(site) {
  const perm = perms[site.id] || 'denied';
  const state = S.siteState(site, perm, siteOff);
  if (confirming === 'site:' + site.id) {
    return el('li', {class: 'site-row confirm'}, el('span', {}, t('移除对 {0} 的授权？', site.host)),
      el('div', {class: 'row'},
        el('button', {class: 'danger', onclick: () => { confirming = null; chrome.permissions.remove({origins: [site.match]}).then(refresh, refresh); }}, t('确认移除')),
        el('button', {onclick: () => { confirming = null; renderSiteList(); }}, t('取消'))));
  }
  const factsId = 'site-facts-' + site.id.replace(/[^a-z0-9-]/gi, '-');
  const open = openSites.has(site.id);
  const tested = S.rowTestStatus(site);
  const toggle = isBuiltIn(site) && el('input', {type: 'checkbox', checked: state !== 'off', 'aria-label': t('自动处理 {0}', site.name), title: t('自动处理'),
    onchange: event => setSiteEnabled(site, event.target.checked)});
  const facts = el('div', {class: 'site-facts', id: factsId, hidden: !open},
    el('dl', {}, S.siteFacts(site).map(([label, value]) => [el('dt', {}, t(label)), el('dd', {}, label === '域名' ? value : t(value))])),
    el('div', {class: 'row'},
      site.evidence && el('a', {href: site.evidence, target: '_blank', rel: 'noopener noreferrer'}, t('官网')),
      perm === 'allowed' && el('button', {onclick: () => { confirming = 'site:' + site.id; renderSiteList(); }}, t('移除授权')),
      state === 'pending' && site.userAdded && el('button', {title: t('从列表删除'), onclick: () => forgetUserSite(site.host).then(refresh)}, t('删除'))));
  const name = el('button', {class: 'grow site-name ellipsis', 'aria-expanded': String(open), 'aria-controls': factsId, title: t('{0} 的详情', site.host),
    onclick: event => {
      const show = !openSites.has(site.id);
      show ? openSites.add(site.id) : openSites.delete(site.id);
      event.currentTarget.setAttribute('aria-expanded', String(show));
      facts.hidden = !show;
    }}, t(site.name));
  return el('li', {class: 'site-row'},
    el('div', {class: 'line'}, name,
      tested && el('span', {class: 'tested ' + tested}, t(S.STATUS_LABEL[tested])),
      el('span', {class: 'perm ' + state}, t(STATE_LABEL[state])),
      state === 'pending' && site.userAdded && el('button', {onclick: () => requestOrigins([site.match], null)}, t('允许')),
      toggle),
    facts);
}

function siteListNodes() {
  const matched = S.searchSites([...sites, ...extra], query);
  const groups = S.groupSites(matched);
  if (!groups.length) return [el('p', {class: 'empty'}, t('没有匹配的站点。'))];
  return groups.map(({group, sites: list}) => {
    const allowed = list.filter(site => S.siteState(site, perms[site.id], siteOff) === 'allowed').length;
    const details = el('details', {class: 'group', open: Boolean(query) || openGroups.has(group.id) || group.id === S.OTHER_GROUP.id,
      ontoggle: event => { if (!query) event.target.open ? openGroups.add(group.id) : openGroups.delete(group.id); }},
    el('summary', {}, t(group.name), ' ', el('small', {}, `${allowed}/${list.length}`)),
    el('ul', {class: 'tasks'}, list.map(siteRow)));
    return details;
  });
}

function renderSiteList() {
  const box = document.getElementById('site-list');
  if (box) box.replaceChildren(...siteListNodes());
}

function sitesCard() {
  const current = tab?.url ? S.userSiteFor(tab.url) : null;
  const listed = current && perms[current.id] === 'allowed';
  const search = el('input', {type: 'search', value: query, placeholder: t('搜索名称、出版商、会议简称或域名'), 'aria-label': t('搜索站点'), autocomplete: 'off', spellcheck: 'false',
    oninput: event => { query = event.target.value; renderSiteList(); }});
  const addable = current && !isOwn(tab.url);
  const pending = S.pendingOrigins(perms, siteOff).length;
  return el('section', {class: 'card'}, el('h2', {}, t(SECTION.sites)),
    el('p', {class: 'fine'}, t('常用站点默认开启，均未验证；浏览器授权后才自动处理。关闭开关不撤销浏览器授权。点站点名称查看域名和验证情况。')),
    pending > 0 && el('div', {class: 'line'}, el('span', {class: 'grow fine'}, t('{0} 个常用站点尚未授权', pending)),
      el('button', {class: 'primary', onclick: allowCommonSites}, t('允许常用站点'))),
    el('div', {class: 'sites-tools'}, search,
      el('button', {disabled: !addable || listed, title: addable ? current.host : t('仅可添加当前的HTTPS网页'), onclick: () => requestOrigins([current.match], tab.url)}, t('添加当前站点'))),
    el('div', {id: 'site-list'}, siteListNodes()),
    el('p', {class: 'fine'}, t('站点表版本 {0}', S.SITES_VERSION)));
}

function isOwn(url) {
  return M.currentSite({url}, view.connection, 'denied').kind === 'own';
}

/** No automatic import (r18): found PDFs wait in the popup for "保存到文献库". */
function importCard() {
  return el('section', {class: 'card'}, el('h2', {}, t(SECTION.import)),
    el('p', {class: 'fine'}, t('打开或下载的PDF先列在扩展里；点“保存到文献库”并可选文件夹后才导入，忽略则不导入。')));
}

/**
 * The connection in one row (PD-EXT-002 r19): status (with the connected address on hover/focus), "管理" and a "⋯"
 * menu holding "更换连接" and "断开连接"; disconnecting still asks first. Unpaired or revoked: status and "连接 PaperDesk".
 * The menu opens by click, Enter or Space (and ArrowDown), moves with the arrow keys and closes with Esc (focus back on
 * "⋯"), an outside click or Tab; opening or closing it changes nothing.
 */
function connectionCard() {
  const connection = view.connection, {primary, menu} = M.connectionActions(connection);
  const server = connection?.server || DEFAULT_SERVER;
  const focusMenuButton = () => document.getElementById('connection-menu-button')?.focus();
  const setMenu = (open, focus) => {
    menuOpen = open;
    render();
    if (focus === 'first') document.querySelector('#connection-menu [role=menuitem]')?.focus();
    if (focus === 'button') focusMenuButton();
  };
  const confirmBlock = confirming === 'disconnect' && el('div', {class: 'confirm', role: 'group', 'aria-label': t('断开连接')},
    el('span', {}, t('断开后此扩展停止向PaperDesk提交PDF，已导入的论文保留。这只停止此扩展；PaperDesk中的这条连接仍然有效，需在PaperDesk设置中撤销。')),
    el('div', {class: 'row'}, el('button', {class: 'danger', onclick: () => { confirming = null; act({type: 'disconnect'}); }}, t('确认断开')),
      el('button', {onclick: () => { confirming = null; render(); focusMenuButton(); }}, t('取消'))));
  const items = {
    change: {label: '更换连接', run: () => { menuOpen = false; go('pair', 'settings', 'change'); }},
    disconnect: {label: '断开连接', danger: true, run: () => { menuOpen = false; confirming = 'disconnect'; render(); document.querySelector('.confirm .danger')?.focus(); }},
  };
  const moveFocus = (event, step) => {
    const all = [...document.querySelectorAll('#connection-menu [role=menuitem]')];
    const next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    next?.focus();
    event.preventDefault();
  };
  const menuNode = menuOpen && menu.length > 0 && el('div', {class: 'menu', role: 'menu', id: 'connection-menu', 'aria-labelledby': 'connection-menu-button',
    onkeydown: event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setMenu(false, 'button'); }
      else if (event.key === 'ArrowDown') moveFocus(event, 1);
      else if (event.key === 'ArrowUp') moveFocus(event, -1);
      else if (event.key === 'Tab') { event.preventDefault(); setMenu(false, 'button'); }
    }},
  menu.map(name => el('button', {type: 'button', role: 'menuitem', tabindex: '-1', class: items[name].danger ? 'danger' : null, onclick: items[name].run}, t(items[name].label))));
  const menuButton = menu.length > 0 && el('div', {class: 'menu-wrap'},
    el('button', {type: 'button', class: 'icon', id: 'connection-menu-button', 'aria-haspopup': 'menu', 'aria-expanded': String(menuOpen), 'aria-controls': menuOpen ? 'connection-menu' : null,
      title: t('更多连接操作'), 'aria-label': t('更多连接操作'),
      onclick: event => setMenu(!menuOpen, menuOpen ? 'button' : event.detail === 0 ? 'first' : null),
      onkeydown: event => {
        if (event.key === 'ArrowDown' && !menuOpen) { event.preventDefault(); setMenu(true, 'first'); }
        else if (event.key === 'Escape' && menuOpen) { event.preventDefault(); setMenu(false, 'button'); }
      }}, '⋯'),
    menuNode);
  return el('section', {class: 'card'}, el('h2', {}, t(SECTION.connection)),
    el('div', {class: 'line connection-row'}, statusChip('settings-status'),
      primary === 'manage'
        ? el('button', {title: t('在PaperDesk中管理浏览器扩展连接'), onclick: () => chrome.tabs.create({url: M.extensionSettingsUrl(server)})}, t('管理'))
        : el('button', {class: 'primary', onclick: () => go('pair', 'settings')}, t('连接 PaperDesk')),
      menuButton),
    confirmBlock);
}

function aboutCard() {
  return el('section', {class: 'card'}, el('h2', {}, t(SECTION.about)),
    el('dl', {class: 'about'}, el('dt', {}, t('版本')), el('dd', {}, chrome.runtime.getManifest().version)));
}

const SECTION = Object.fromEntries(M.SETTINGS_SECTIONS.map(section => [section.id, section.title]));

function settings() {
  return [notice && el('p', {class: 'notice', role: 'status'}, notice), importCard(), sitesCard(), connectionCard(), aboutCard()];
}

// Pairing -------------------------------------------------------------------------------------------------------

// Connecting or changing the connection: nothing is cleared until a new pairing succeeds; cancel keeps the current one.
function pairing() {
  const server = el('input', {id: 'server', value: pairServer ?? (view.connection?.server || DEFAULT_SERVER), autocomplete: 'off', spellcheck: 'false',
    oninput: event => { pairServer = event.target.value; }});
  const code = el('input', {id: 'code', autocomplete: 'off', spellcheck: 'false', placeholder: 'XXXX-XXXX', maxlength: '12'});
  return [
    notice && el('p', {class: 'notice', role: 'status'}, notice),
    el('form', {class: 'card', onsubmit: event => {
      event.preventDefault();
      act({type: 'pair', server: server.value, code: code.value}, async result => {
        notice = result?.ok ? '' : result?.error === 'server' ? t('请输入本机PaperDesk地址，例如 http://127.0.0.1:8421')
          : result?.error === 'offline' ? t('无法连接PaperDesk，请确认它正在运行且地址正确。') : result?.detail || t('无法连接PaperDesk，请确认它正在运行且地址正确。');
        if (result?.ok) { screen = 'home'; }
      });
    }},
    el('p', {class: 'fine'}, t('点“获取配对码”打开PaperDesk的浏览器扩展设置，生成配对码后填入下方并点“连接”。')),
    el('button', {type: 'button', class: 'wide', onclick: () => chrome.tabs.create({url: M.extensionSettingsUrl(normalizeServer(server.value) || DEFAULT_SERVER)})}, t('获取配对码')),
    el('label', {class: 'field'}, t('配对码'), code),
    el('details', {class: 'more', open: openDetails.has('advanced'), ontoggle: event => keepOpen('advanced', event)}, el('summary', {}, t('高级')), el('label', {class: 'field'}, t('本机地址'), server)),
    el('div', {class: 'row end'},
      el('button', {type: 'button', onclick: () => go(pairFrom)}, t('取消')),
      el('button', {class: 'primary', disabled: busy}, t(busy ? '正在连接…' : '连接')))),
  ];
}

// Frame ---------------------------------------------------------------------------------------------------------

function render() {
  renderTop();
  const body = {home, tasks: tasksScreen, settings, pair: pairing}[screen]();
  // Keep what the user is typing when something refreshes the page.
  const active = document.activeElement, typed = ['code', 'server'].includes(active?.id) ? [active.id, active.value] : null;
  const editing = active?.classList?.contains('title-input') ? active.dataset.task : null;
  const folderFocus = active?.id?.startsWith('fold-') && app.contains(active) ? active.id : null;
  // A control of a decision the redraw replaces (a chosen paper, an expanded title) keeps the keyboard (r28).
  const focusKey = app.contains(active) ? active.dataset?.focus : null;
  app.replaceChildren(...body.filter(Boolean));
  // Only the home page has the bottom bar; the task list scrolls above it (popup.css body.home).
  const actions = screen === 'home' ? homeBar().filter(Boolean) : [];
  document.body.classList.toggle('home', screen === 'home');
  bar.hidden = !actions.length;
  bar.replaceChildren(...actions);
  if (typed) { const field = document.getElementById(typed[0]); if (field) { field.value = typed[1]; field.focus(); } }
  const title = editing && document.querySelector(`.title-input[data-task="${CSS.escape(editing)}"]`);
  if (title) { title.focus(); title.setSelectionRange(title.value.length, title.value.length); }
  if (folderFocus) document.getElementById(folderFocus)?.focus();
  if (focusKey) app.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`)?.focus();
  // The folder pop-over stays open over a redrawn list while its task still offers that folder button; it follows the button.
  if (pop && (!['home', 'tasks'].includes(screen) || !M.popoverStays(pop, view.tasks) || !popAnchor())) closePop(false);
  else if (pop) placePop();
}

chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && !busy) refresh(); });
// An outside click closes the connection menu without doing anything else.
document.addEventListener('click', event => { if (menuOpen && !event.target.closest?.('.menu-wrap')) { menuOpen = false; render(); } });
// The folder pop-over closes on a press outside it and its button (r22); scrolling only moves it along with its button.
document.addEventListener('pointerdown', event => {
  if (pop && !layer.contains(event.target) && !event.target.closest?.('#' + CSS.escape(anchorId(pop.taskId)))) closePop(layer.contains(document.activeElement));
}, true);
document.addEventListener('scroll', event => { if (pop && !layer.contains(event.target)) placePop(); }, true);
window.addEventListener('resize', () => placePop());
chrome.permissions.onAdded?.addListener(() => refresh());
chrome.permissions.onRemoved?.addListener(() => refresh());
window.addEventListener('focus', () => refresh());

(async () => {
  [tab] = await chrome.tabs.query({active: true, currentWindow: true}).catch(() => []);
  await refresh();
  await send({type: 'markSeen'});
  // Opening the popup re-checks the recent papers: an old success is not proof the paper is still in the library.
  await confirmShown(M.homeList(view.tasks, check.urls).rows);
})();
