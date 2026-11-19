// Extension panel: pairing, auto-import switch, site permission and the recent task list (PD-EXT-002).
import {t} from './lib/i18n.js';
import {DEFAULT_SERVER} from './lib/paperdesk.js';
import {isOwnUrl, isRestrictedUrl, isWebUrl, ownOrigins, sitePattern} from './lib/detect.js';
import {canCancel, canRetry, canStart} from './lib/tasks.js';
import {reasonText, SOURCE_LABEL, statusText} from './lib/labels.js';

const app = document.getElementById('app');
const send = message => chrome.runtime.sendMessage(message);
let view = {connection: null, tasks: []}, tab = null, notice = '', busy = false, folders = null, pairingOpen = false, permission = 'restricted';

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

async function refresh() {
  view = await send({type: 'state'});
  permission = await sitePermission(tab?.url);
  render();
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

function statusChip() {
  const chip = document.getElementById('status');
  const connection = view.connection;
  const [text, kind] = !connection?.paired ? ['未连接', 'off'] : connection.status === 'revoked' || connection.status === 'unpaired' ? ['连接已撤销', 'bad']
    : connection.status === 'offline' ? ['PaperDesk未响应', 'warn'] : ['已连接', 'ok'];
  chip.textContent = t(text);
  chip.className = 'chip ' + kind;
}

function pairingForm() {
  const server = el('input', {id: 'server', value: view.connection?.server || DEFAULT_SERVER, autocomplete: 'off', spellcheck: 'false'});
  const code = el('input', {id: 'code', autocomplete: 'off', spellcheck: 'false', placeholder: 'XXXX-XXXX', maxlength: '12'});
  const auto = el('input', {type: 'checkbox', id: 'auto'});
  auto.checked = view.connection ? view.connection.autoImport !== false : true;
  return el('form', {class: 'card', onsubmit: event => {
    event.preventDefault();
    act({type: 'pair', server: server.value, code: code.value, autoImport: auto.checked}, result => {
      notice = result?.ok ? '' : result?.error === 'server' ? t('请输入本机PaperDesk地址，例如 http://127.0.0.1:8421')
        : result?.error === 'offline' ? t('无法连接PaperDesk，请确认它正在运行且地址正确。') : result?.detail || t('无法连接PaperDesk，请确认它正在运行且地址正确。');
      if (result?.ok) pairingOpen = false;
    });
  }},
  el('h2', {}, t('连接本机PaperDesk')),
  el('ol', {class: 'steps'}, el('li', {}, t('在PaperDesk“设置 → 浏览器扩展”中点“生成配对码”。')), el('li', {}, t('在下方填入PaperDesk地址和配对码，点“连接”。'))),
  el('label', {class: 'field'}, t('PaperDesk地址'), server),
  el('label', {class: 'field'}, t('配对码'), code),
  el('label', {class: 'toggle'}, auto, el('span', {}, t('发现PDF后自动导入'))),
  el('p', {class: 'fine'}, t('开启后，在你允许的网站上实际打开或下载PDF时，扩展用浏览器自己的访问权限获取文件，确认是PDF后导入PaperDesk的“全部文献”，不放入任何文件夹。只浏览论文页不会导入；点“检查此页”可列出页面写明的PDF，再逐条点“导入”。不会发送你的网站登录信息给PaperDesk。')),
  el('p', {class: 'fine'}, t('关闭后只列出发现的PDF，由你逐条点“导入”。')),
  el('button', {class: 'primary', disabled: busy}, t(busy ? '正在连接…' : '连接')));
}

function connectionCard() {
  const connection = view.connection;
  const auto = el('input', {type: 'checkbox', id: 'auto-import', disabled: busy, onchange: event => act({type: 'setAutoImport', value: event.target.checked})});
  auto.checked = connection.autoImport !== false;
  return el('section', {class: 'card'},
    el('p', {class: 'connected'}, el('strong', {}, connection.name || 'PaperDesk'), ' · ', connection.server),
    el('label', {class: 'toggle'}, auto, el('span', {}, t('发现PDF后自动导入'))),
    el('p', {class: 'fine'}, t(connection.autoImport !== false
      ? '开启后，在你允许的网站上实际打开或下载PDF时，扩展用浏览器自己的访问权限获取文件，确认是PDF后导入PaperDesk的“全部文献”，不放入任何文件夹。只浏览论文页不会导入；点“检查此页”可列出页面写明的PDF，再逐条点“导入”。不会发送你的网站登录信息给PaperDesk。'
      : '关闭后只列出发现的PDF，由你逐条点“导入”。')),
    el('div', {class: 'row'},
      el('button', {onclick: () => send({type: 'open'})}, t('打开文献库')),
      el('button', {onclick: () => { pairingOpen = !pairingOpen; render(); }}, t('重新配对')),
      el('button', {title: t('此扩展在本机忘记连接；如需阻止旧连接，请在PaperDesk设置中撤销。'), onclick: () => act({type: 'disconnect'})}, t('断开'))));
}

async function sitePermission(url) {
  if (!url || isRestrictedUrl(url) || !isWebUrl(url)) return 'restricted';
  if (view.connection?.server && isOwnUrl(url, ownOrigins(view.connection.server))) return 'own';
  return await chrome.permissions.contains({origins: [sitePattern(url)]}) ? 'allowed' : 'denied';
}

function siteCard(permission) {
  const host = tab?.url && isWebUrl(tab.url) ? new URL(tab.url).host : '';
  const request = origins => chrome.permissions.request({origins}).then(refresh, refresh);
  const check = () => act({type: 'checkTab', tabId: tab.id, url: tab.url}, result => {
    notice = result?.found ? t('在此页找到 {0} 个PDF。', result.found) : result?.reason === 'none' ? t('此页没有发现明确的PDF。') : t('无法读取此页。');
  });
  const text = {
    allowed: t('已允许自动获取'), denied: t('未允许访问'), own: t('PaperDesk本身，不会触发导入'),
    restricted: t('浏览器受限页面，扩展无法读取；请下载后在PaperDesk手动导入。'),
  }[permission];
  return el('section', {class: 'card'},
    el('h2', {}, t('当前网站'), host ? el('code', {}, host) : null),
    el('p', {class: 'site ' + permission}, text),
    ['allowed', 'denied'].includes(permission) && el('div', {class: 'row'},
      permission === 'denied' && el('button', {onclick: () => request([sitePattern(tab.url)])}, t('允许此网站')),
      permission === 'allowed' && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(tab.url) && el('button', {onclick: () => chrome.permissions.remove({origins: [sitePattern(tab.url)]}).then(refresh, refresh)}, t('移除此网站')),
      el('button', {onclick: () => request(['http://*/*', 'https://*/*'])}, t('允许所有网站')),
      view.connection?.paired && el('button', {disabled: busy, onclick: check}, t('检查此页'))),
    el('p', {class: 'fine'}, t('只有你允许的网站会被自动检查；本机地址（127.0.0.1、localhost）默认允许。')));
}

function folderPicker(task) {
  if (!folders?.length) return null;
  const select = el('select', {'aria-label': t('加入文件夹…'), disabled: busy, onchange: event => {
    if (event.target.value) act({type: 'addToFolder', id: task.id, folderId: event.target.value}, result => { notice = result?.ok ? t('已加入文件夹') : result?.detail || ''; });
  }}, el('option', {value: ''}, t('加入文件夹…')), folders.map(folder => el('option', {value: folder.id}, folder.name)));
  return select;
}

function taskItem(task) {
  const reason = reasonText(task);
  const actions = el('div', {class: 'row'},
    canStart(task) && el('button', {disabled: busy, onclick: () => act({type: 'start', id: task.id})}, t('导入')),
    canCancel(task) && el('button', {disabled: busy, onclick: () => act({type: 'cancel', id: task.id})}, t('取消')),
    task.status === 'importing' && el('span', {class: 'fine'}, t('已提交，无法撤回')),
    canRetry(task) && el('button', {disabled: busy, onclick: () => act({type: 'retry', id: task.id})}, t('重试')),
    task.paper?.short_id && el('button', {onclick: () => send({type: 'open', id: task.id})}, t('打开论文')),
    task.paper?.short_id && folderPicker(task));
  return el('li', {class: 'task ' + task.status, 'data-status': task.status},
    el('div', {class: 'task-head'}, el('span', {class: 'name', title: task.url}, task.paper?.title || task.filename),
      el('span', {class: 'badge ' + task.status}, statusText(task))),
    el('div', {class: 'fine'}, [task.host, t(SOURCE_LABEL[task.source] || '')].filter(Boolean).join(' · ')),
    ['fetching', 'importing'].includes(task.status) && el('progress', {'aria-label': statusText(task)}),
    reason && el('p', {class: 'reason'}, reason),
    actions);
}

function tasksCard() {
  return el('section', {class: 'card'},
    el('div', {class: 'task-title'}, el('h2', {}, t('最近任务')),
      view.tasks.some(task => ['imported', 'existing', 'failed', 'cancelled'].includes(task.status)) && el('button', {class: 'link', onclick: () => act({type: 'clearFinished'})}, t('清除已完成'))),
    view.tasks.length ? el('ul', {class: 'tasks'}, view.tasks.map(taskItem)) : el('p', {class: 'fine'}, t('暂无任务。')));
}

function render() {
  statusChip();
  const connection = view.connection;
  const lost = connection?.paired && ['revoked', 'unpaired'].includes(connection.status);
  app.replaceChildren(...[
    notice && el('p', {class: 'notice', role: 'status'}, notice),
    connection?.paired && !lost && connectionCard(),
    (!connection?.paired || lost || pairingOpen) && pairingForm(),
    siteCard(permission),
    tasksCard(),
  ].filter(Boolean));
}

document.getElementById('title').textContent = 'PaperDesk Importer';
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local') refresh(); });
(async () => {
  [tab] = await chrome.tabs.query({active: true, currentWindow: true}).catch(() => []);
  await refresh();
  await send({type: 'markSeen'});
  if (view.connection?.paired && view.tasks.some(task => task.paper)) {
    const result = await send({type: 'folders'});
    folders = result?.folders || null;
    render();
  }
})();
