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
// Disclosures ("更多", "高级") stay as the user left them when a refresh redraws the page.
const openDetails = new Set();
let view = {connection: null, tasks: []}, tab = null, sitePerm = 'denied';
let notice = '', busy = false, probeFailed = false;
// The last "检查此页" on the home page: its state, the URLs it found and its one-line message (PD-EXT-002).
const NOT_CHECKED = {status: 'idle', urls: [], message: '', detail: ''};
let check = NOT_CHECKED;
// Folder pickers by task id (one per task, bound to that task's paper_id), the last fresh membership read per task,
// and the tasks whose membership this popup has already asked PaperDesk for.
const pickers = new Map(), known = new Map(), asked = new Set();
// Pending decisions (PD-EXT-001): the same-title candidate the user picked and the title being edited, per task.
const chosen = new Map(), drafts = new Map();
let userSites = [], perms = {}, sites = [], extra = [], query = '', confirming = null, siteOff = new Set();
const openGroups = new Set([S.USER_GROUP.id]);
// Site rows whose details the user opened; kept across re-renders of the list.
const openSites = new Set();

const ICONS = {
  gear: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  folder: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  folderPlus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10.5v5M9.5 13h5"/></svg>',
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
const icon = name => { const span = el('span', {'aria-hidden': 'true'}); span.innerHTML = ICONS[name]; return span; };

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
  pickers.clear();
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

function renderTop() {
  if (screen === 'home') {
    const cv = M.connectionView(view.connection);
    top.replaceChildren(
      el('div', {class: 'brand'}, el('img', {src: 'icons/paperdesk-32.png', width: 20, height: 20, alt: ''}), el('h1', {}, 'PaperDesk Importer')),
      el('span', {class: 'chip ' + cv.kind}, t(cv.text)),
      el('button', {class: 'icon', title: t('设置'), 'aria-label': t('设置'), onclick: () => go('settings')}, icon('gear')));
    return;
  }
  const title = {tasks: '全部任务', settings: '设置', pair: pairMode === 'change' ? '更换连接' : '连接 PaperDesk'}[screen];
  top.replaceChildren(
    el('button', {class: 'icon', title: t('返回'), 'aria-label': t('返回'), onclick: () => go(screen === 'pair' ? pairFrom : 'home')}, icon('back')),
    el('div', {class: 'brand'}, el('h1', {}, t(title))));
}

// Folder picker (PD-EXT-002): every open and every row mark comes from a fresh PaperDesk read, never a local copy.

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

async function openPicker(task) {
  if (pickers.has(task.id)) { pickers.delete(task.id); render(); return; }
  const read = await send({type: 'membership', id: task.id});
  if (read?.ok && read.paper?.id === task.paper?.id) {
    rememberRead(task, read);
    pickers.set(task.id, {state: F.openPicker(task.id, read), query: '', expanded: new Set(), failed: ''});
  } else {
    pickers.set(task.id, {state: null, query: '', expanded: new Set(), failed: read?.detail || t('读取文件夹失败')});
  }
  render();
}

async function savePicker(task) {
  const entry = pickers.get(task.id);
  if (!entry?.state || !F.canSubmit(entry.state)) return;
  const sent = entry.state;
  entry.state = F.startSave(sent);
  render();
  const result = await send({type: 'addFolders', id: task.id, folderIds: sent.pending});
  const current = pickers.get(task.id);
  if (!current?.state) return;
  if (result?.ok && result.paper?.id === sent.paperId) {
    current.state = F.applyRead(current.state, result);
    rememberRead(task, result);
  } else {
    current.state = F.failSave(current.state, result?.detail || t('加入失败，未改变已有文件夹，你的选择已保留，可重试。'));
  }
  render();
}

const doneMark = () => el('span', {class: 'ok-mark', role: 'img', 'aria-label': t('已加入'), title: t('已加入')}, '✓');

function pickerNode(task) {
  const entry = pickers.get(task.id);
  const box = el('div', {class: 'picker', role: 'group', 'aria-label': t('加入文件夹'), onkeydown: event => { if (event.key === 'Escape') { event.stopPropagation(); pickers.delete(task.id); render(); } }});
  if (!entry.state) {
    box.append(el('p', {class: 'reason'}, entry.failed), el('div', {class: 'row'}, el('button', {onclick: () => { pickers.delete(task.id); openPicker(task); }}, t('重试')),
      el('button', {onclick: () => send({type: 'open'})}, t('打开文献库'))));
    return box;
  }
  const state = entry.state;
  const list = el('ul', {class: 'ftree'});
  const footer = el('div', {class: 'pfoot'});
  const draw = () => {
    const rows = F.visibleRows(state.folders, {query: entry.query, expanded: entry.expanded});
    list.replaceChildren(...(rows.length ? rows.map(row => {
      const mode = F.rowState(state, row.id);
      const box = el('input', {type: 'checkbox', checked: mode !== 'none', disabled: mode === 'confirmed' || state.status === 'saving', 'aria-label': row.path + (mode === 'confirmed' ? ' · ' + t('已加入') : mode === 'pending' ? ' · ' + t('待加入') : ''),
        onchange: () => { entry.state = F.toggle(entry.state, row.id); render(); }});
      return el('li', {class: 'frow', style: `padding-left:${row.depth * 14}px`},
        row.hasChildren && !entry.query ? el('button', {class: 'link twist', 'aria-expanded': String(entry.expanded.has(row.id)), title: t(entry.expanded.has(row.id) ? '收起' : '展开'),
          onclick: () => { entry.expanded.has(row.id) ? entry.expanded.delete(row.id) : entry.expanded.add(row.id); draw(); }}, entry.expanded.has(row.id) ? '▾' : '▸') : el('span', {class: 'twist'}),
        el('label', {class: 'fname', title: row.path}, box, el('span', {class: 'ellipsis'}, row.name),
          entry.query && row.path !== row.name && el('span', {class: 'fine ellipsis'}, row.path),
          mode === 'confirmed' && doneMark(), mode === 'pending' && el('span', {class: 'pending'}, t('待加入'))));
    }) : [el('li', {class: 'empty'}, t(state.folders.length ? '没有匹配的文件夹。' : 'PaperDesk中还没有文件夹，请先在文献库创建。'))]));
  };
  draw();
  const count = state.pending.length;
  footer.append(
    state.error && el('p', {class: 'reason', role: 'alert'}, state.error),
    el('div', {class: 'line'}, el('span', {class: 'fine'}, t('已在 {0} 个文件夹', state.confirmed.length)),
      el('div', {class: 'row'},
        el('button', {onclick: () => { pickers.delete(task.id); render(); }}, t('取消')),
        el('button', {class: 'primary', disabled: !F.canSubmit(state), onclick: () => savePicker(task)},
          state.status === 'saving' ? t('正在加入…') : t(state.status === 'failed' ? '重试加入 {0} 个文件夹' : '加入 {0} 个文件夹', count)))));
  box.append(state.folders.length > 6 && el('input', {type: 'search', value: entry.query, placeholder: t('搜索文件夹'), 'aria-label': t('搜索文件夹'), autocomplete: 'off', spellcheck: 'false',
    oninput: event => { entry.query = event.target.value; draw(); }}), list, footer);
  return box;
}

/** Buttons a task offers (import, allow the PDF's host, retry, cancel); success rows open by their title instead. */
function actionButtons(task, {compact = false} = {}) {
  const target = M.permissionTarget(task);
  const buttons = {
    start: () => el('button', {class: 'primary', disabled: busy, onclick: () => act({type: 'start', id: task.id})}, t('导入')),
    // Confirmed deleted: a new import with a new request; the old notes and folders are not restored.
    reimport: () => el('button', {class: 'primary', disabled: busy, onclick: () => act({type: 'reimport', id: task.id})}, t('重新导入')),
    // Could not confirm the paper is still there: ask PaperDesk again; never treated as deleted.
    verify: () => el('button', {disabled: busy, onclick: () => act({type: 'verify', ids: [task.id]})}, t('重试')),
    allow: () => el('button', {class: 'primary', title: target.pattern, onclick: () => {
      chrome.permissions.request({origins: [target.pattern]}).then(async granted => {
        if (granted) { await rememberUserSite(task.url); await send({type: 'retry', id: task.id}); }
        await refresh();
      }, refresh);
    }}, t('允许 {0} 并重试', target?.host)),
    retry: () => el('button', {disabled: busy, onclick: () => act({type: 'retry', id: task.id})}, t('重试')),
    cancel: () => compact
      ? el('button', {class: 'icon', title: t('取消'), 'aria-label': t('取消'), disabled: busy, onclick: () => act({type: 'cancel', id: task.id})}, '✕')
      : el('button', {disabled: busy, onclick: () => act({type: 'cancel', id: task.id})}, t('取消')),
  };
  return M.taskActions(task).filter(name => name !== 'retry' || !target).map(name => buttons[name]());
}

function nameNode(task) {
  const title = M.displayName(task);
  return M.opensPaper(task)
    ? el('button', {class: 'name', title: title + ' · ' + t('打开论文'), onclick: () => send({type: 'open', id: task.id})}, title)
    : el('span', {class: 'name', title: task.url}, title);
}

/** The compact folder button of a finished paper: folder-plus without folders, folder with one ✓ when it has some. */
function folderButton(task) {
  const mark = known.get(task.id);
  const has = mark?.count > 0 && mark.paperId === task.paper.id;
  return el('button', {class: 'icon folder', title: t('加入文件夹'), 'aria-label': has ? t('加入文件夹') + ' · ' + t('已加入') : t('加入文件夹'), 'aria-expanded': String(pickers.has(task.id)), disabled: busy,
    onclick: () => openPicker(task)}, icon(has ? 'folder' : 'folderPlus'), has && doneMark());
}

/** No per-task notice when an unreachable PaperDesk is already shown once above the tasks. */
function taskReason(task) {
  if (task.reason === 'offline' && M.connectionView(view.connection).key === 'offline') return '';
  return reasonText(task);
}

/**
 * A task waiting for the user (PD-EXT-001 冲突交互): confirm the paper's title, or choose what happens with a paper of
 * the same title. PaperDesk holds the PDF meanwhile and re-checks the library before it writes anything.
 */
function pendingBlock(task) {
  const p = task.pending, text = pendingText(task);
  const {target, actions} = M.pendingChoices(task, chosen.get(task.id));
  const resolve = (action, extra = {}) => act({type: 'resolve', id: task.id, action, ...extra});
  const box = el('div', {class: 'pending-box', role: 'group', 'aria-label': text.heading},
    el('strong', {class: 'pending-head'}, text.heading),
    el('p', {class: 'fine'}, text.detail),
    text.changed && el('p', {class: 'reason', role: 'alert'}, text.changed),
    text.error && el('p', {class: 'reason bad', role: 'alert'}, text.error));
  if (p.kind === 'title') {
    const input = el('input', {class: 'title-input', value: drafts.get(task.id) ?? p.suggestion, 'aria-label': t('论文标题'), placeholder: t('论文标题'),
      autocomplete: 'off', spellcheck: 'false', maxlength: '600', 'data-task': task.id,
      oninput: event => { drafts.set(task.id, event.target.value); check.disabled = busy || !event.target.value.trim(); }});
    const options = [...new Set([p.suggestion, ...p.alternatives].filter(Boolean))];
    const check = el('button', {class: 'primary', disabled: busy || !input.value.trim(), onclick: () => resolve('check', {title: input.value})}, t('检查'));
    box.append(el('label', {class: 'field'}, t('论文标题'), input),
      options.length > 1 && el('div', {class: 'row'}, el('span', {class: 'fine'}, t('候选标题')),
        options.map(option => el('button', {class: 'link chip-option', title: option, onclick: () => { drafts.set(task.id, option); render(); }}, option))),
      el('div', {class: 'row'}, check, el('button', {disabled: busy, onclick: () => resolve('keep')}, t('取消'))));
    return box;
  }
  if (p.papers.length) {
    box.append(el('p', {class: 'cand-title', title: p.title}, p.title));
    if (p.papers.length > 1) box.append(el('p', {class: 'fine'}, t('替换后旧 PDF 不保留，旧笔记位置可能无法定位。')));
    box.append(el('ul', {class: 'cands'}, p.papers.map(paper => el('li', {class: 'cand'},
      el('label', {class: 'cand-line'},
        p.papers.length > 1 && el('input', {type: 'radio', name: 'pick-' + task.id, checked: target?.id === paper.id, disabled: busy,
          onchange: () => { chosen.set(task.id, paper.id); render(); }}),
        el('span', {class: 'cand-text'}, el('span', {class: 'cand-name'}, paper.title),
          el('span', {class: 'fine'}, [candidateByline(paper), paper.has_pdf ? '' : t('无 PDF')].filter(Boolean).join(' · ')))),
      paper.short_id && el('button', {class: 'link', title: t('在文献库打开'), onclick: () => send({type: 'openCandidate', id: task.id, paperId: paper.id})}, t('打开'))))));
  }
  const buttons = {
    replace: () => el('button', {class: 'primary', disabled: busy, onclick: () => resolve('replace', {paperId: target.id, revision: target.revision})}, t('替换 PDF')),
    attach: () => el('button', {class: 'primary', disabled: busy, onclick: () => resolve('attach', {paperId: target.id, revision: target.revision})}, t('添加 PDF')),
    choose: () => el('button', {class: 'primary', disabled: true, title: t('请选择一篇文献')}, t('替换 PDF')),
    import: () => el('button', {class: 'primary', disabled: busy, onclick: () => resolve('import')}, t('作为新文献导入')),
    keep: () => el('button', {disabled: busy, onclick: () => resolve('keep')}, t(p.papers.length ? '不替换' : '不导入')),
  };
  box.append(el('div', {class: 'row'}, actions.map(name => buttons[name]())));
  return box;
}

function taskRow(task) {
  const reason = taskReason(task);
  const actions = actionButtons(task);
  return el('li', {class: 'task ' + task.status, 'data-status': task.status},
    el('div', {class: 'task-head'}, nameNode(task), M.canAddFolders(task) && folderButton(task),
      el('span', {class: 'badge ' + task.status + (M.unconfirmed(task) ? ' unconfirmed' : ''), title: task.status === 'importing' ? t('已提交，无法撤回') : null}, statusText(task))),
    el('div', {class: 'fine ellipsis', title: task.url}, [task.host, t(SOURCE_LABEL[task.source] || '')].filter(Boolean).join(' · ')),
    ['fetching', 'importing'].includes(task.status) && el('progress', {'aria-label': statusText(task)}),
    reason && el('p', {class: 'reason'}, reason),
    actions.length > 0 && el('div', {class: 'row'}, actions),
    M.pendingChoices(task).actions.length > 0 && pendingBlock(task),
    pickers.has(task.id) && pickerNode(task));
}

/** One check result: the name and its Import button, or where that PDF already is. */
function resultRow(task) {
  const reason = (task.status === 'failed' || M.unconfirmed(task)) && taskReason(task);
  return el('li', {class: 'task result ' + task.status, 'data-status': task.status},
    el('div', {class: 'task-head'}, nameNode(task),
      el('div', {class: 'row'},
        task.status !== 'discovered' && el('span', {class: 'badge ' + task.status + (M.unconfirmed(task) ? ' unconfirmed' : '')}, M.inLibrary(task) ? t('已在文献库') : statusText(task)),
        actionButtons(task, {compact: true}))),
    reason && el('p', {class: 'reason'}, reason));
}

function clearButton() {
  return M.hasFinished(view.tasks) && el('button', {class: 'link', disabled: busy, onclick: () => act({type: 'clearFinished'})}, t('清除已完成'));
}

// Home ----------------------------------------------------------------------------------------------------------

function siteCard() {
  const site = M.currentSite(tab, view.connection, sitePerm);
  // Browser-restricted pages (chrome://, the Web Store, …): one short state in the site row plus one full,
  // untruncated line saying what still works. Distinct from a site that is merely not authorized (PD-EXT-002 r13).
  if (site.kind === 'restricted') return el('section', {class: 'card'},
    el('div', {class: 'line'}, el('div', {class: 'grow site-name'}, t('此页面')), el('span', {class: 'site-state'}, t('受浏览器限制'))),
    el('p', {class: 'fine'}, t('扩展不能读取浏览器自带页面。打开论文页或PDF后再试；已下载的PDF可在PaperDesk中导入。')));
  const turnedOff = S.siteTurnedOff(tab.url, siteOff);
  const right = turnedOff ? el('span', {class: 'site-state'}, t('已关闭'))
    : site.action === 'allow' ? el('button', {class: 'primary', onclick: () => requestOrigins([M.currentPattern(tab)], tab.url)}, t('允许此站点'))
    : site.action === 'allowed' ? el('button', {disabled: true}, t('已允许'))
    : site.kind === 'own' ? el('span', {class: 'site-state'}, t('PaperDesk本身')) : null;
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

function resultsCard() {
  const rows = M.resultRows(view.tasks, check.urls);
  return rows.length > 0 && el('section', {class: 'card'}, el('ul', {class: 'tasks'}, rows.map(resultRow)));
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

function recentCard() {
  const recent = M.recentTasks(view.tasks), more = M.hiddenCount(view.tasks);
  return el('section', {class: 'card'},
    el('div', {class: 'head'}, el('h2', {}, t('最近任务')), clearButton()),
    recent.length ? el('ul', {class: 'tasks'}, recent.map(taskRow)) : el('p', {class: 'empty'}, t('打开或下载PDF后，导入记录会出现在这里')),
    more > 0 && el('div', {class: 'foot'}, el('button', {class: 'link', onclick: () => go('tasks')}, t('查看全部（{0}）', M.allTasks(view.tasks).length))));
}

function connectCard(lost) {
  return el('section', {class: 'card'},
    el('p', {class: 'fine'}, lost ? t('连接已在PaperDesk中撤销，请重新配对。') : t('连接后，打开或下载的PDF会导入你的文献库。')),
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
    connected && resultsCard(),
    connected && recentCard(),
  ];
}

function tasksScreen() {
  const all = M.allTasks(view.tasks);
  return [
    notice && el('p', {class: 'notice', role: 'status'}, notice),
    el('section', {class: 'card'}, el('div', {class: 'head'}, el('h2', {}, t('最近任务')), clearButton()),
      all.length ? el('ul', {class: 'tasks'}, all.map(taskRow)) : el('p', {class: 'empty'}, t('打开或下载PDF后，导入记录会出现在这里'))),
  ];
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

function importCard() {
  const connection = view.connection;
  const auto = el('input', {type: 'checkbox', id: 'auto-import', disabled: busy || !connection?.paired, onchange: event => act({type: 'setAutoImport', value: event.target.checked})});
  auto.checked = Boolean(connection?.paired) && connection.autoImport !== false;
  return el('section', {class: 'card'}, el('h2', {}, t(SECTION.import)),
    el('label', {class: 'toggle'}, auto, el('span', {}, t('发现PDF后自动导入'))),
    el('p', {class: 'fine'}, t('自动导入实际打开或下载的PDF')));
}

function connectionCard() {
  const connection = view.connection, {view: cv, primary, more} = M.connectionActions(connection);
  const server = connection?.server || DEFAULT_SERVER;
  const confirmBlock = confirming === 'disconnect' && el('div', {class: 'confirm'},
    el('span', {}, t('断开后此扩展停止向PaperDesk提交PDF，已导入的论文保留。这只停止此扩展；PaperDesk中的这条连接仍然有效，需在PaperDesk设置中撤销。')),
    el('div', {class: 'row'}, el('button', {class: 'danger', onclick: () => { confirming = null; act({type: 'disconnect'}); }}, t('确认断开')),
      el('button', {onclick: () => { confirming = null; render(); }}, t('取消'))));
  const moreBlock = more.length > 0 && el('details', {class: 'more', open: confirming === 'disconnect' || openDetails.has('more'), ontoggle: event => keepOpen('more', event)},
    el('summary', {}, t('更多')),
    el('div', {class: 'row'},
      el('button', {onclick: () => go('pair', 'settings', 'change')}, t('更换连接')),
      confirming !== 'disconnect' && el('button', {class: 'danger', onclick: () => { confirming = 'disconnect'; render(); }}, t('断开连接'))),
    confirmBlock);
  return el('section', {class: 'card'}, el('h2', {}, t(SECTION.connection)),
    el('div', {class: 'line'}, el('span', {class: 'chip ' + cv.kind}, t(cv.text)),
      primary === 'manage'
        ? el('button', {onclick: () => chrome.tabs.create({url: M.extensionSettingsUrl(server)})}, t('管理连接'))
        : el('button', {class: 'primary', onclick: () => go('pair', 'settings')}, t('连接 PaperDesk'))),
    moreBlock);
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
  const auto = el('input', {type: 'checkbox', id: 'auto'});
  auto.checked = view.connection ? view.connection.autoImport !== false : true;
  return [
    notice && el('p', {class: 'notice', role: 'status'}, notice),
    el('form', {class: 'card', onsubmit: event => {
      event.preventDefault();
      act({type: 'pair', server: server.value, code: code.value, autoImport: auto.checked}, async result => {
        notice = result?.ok ? '' : result?.error === 'server' ? t('请输入本机PaperDesk地址，例如 http://127.0.0.1:8421')
          : result?.error === 'offline' ? t('无法连接PaperDesk，请确认它正在运行且地址正确。') : result?.detail || t('无法连接PaperDesk，请确认它正在运行且地址正确。');
        if (result?.ok) { screen = 'home'; }
      });
    }},
    el('p', {class: 'fine'}, t('点“获取配对码”打开PaperDesk的浏览器扩展设置，生成配对码后填入下方并点“连接”。')),
    el('button', {type: 'button', class: 'wide', onclick: () => chrome.tabs.create({url: M.extensionSettingsUrl(normalizeServer(server.value) || DEFAULT_SERVER)})}, t('获取配对码')),
    el('label', {class: 'field'}, t('配对码'), code),
    el('label', {class: 'toggle'}, auto, el('span', {}, t('发现PDF后自动导入'))),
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
  app.replaceChildren(...body.filter(Boolean));
  // Only the home page has the bottom bar; the task list scrolls above it (popup.css body.home).
  const actions = screen === 'home' ? homeBar().filter(Boolean) : [];
  document.body.classList.toggle('home', screen === 'home');
  bar.hidden = !actions.length;
  bar.replaceChildren(...actions);
  if (typed) { const field = document.getElementById(typed[0]); if (field) { field.value = typed[1]; field.focus(); } }
  const title = editing && document.querySelector(`.title-input[data-task="${CSS.escape(editing)}"]`);
  if (title) { title.focus(); title.setSelectionRange(title.value.length, title.value.length); }
}

chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && !busy) refresh(); });
chrome.permissions.onAdded?.addListener(() => refresh());
chrome.permissions.onRemoved?.addListener(() => refresh());
window.addEventListener('focus', () => refresh());

(async () => {
  [tab] = await chrome.tabs.query({active: true, currentWindow: true}).catch(() => []);
  await refresh();
  await send({type: 'markSeen'});
  // Opening the popup re-checks the recent papers: an old success is not proof the paper is still in the library.
  await confirmShown(M.recentTasks(view.tasks));
})();
