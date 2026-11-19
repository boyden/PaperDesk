// What the popup shows, decided without touching the DOM (PD-EXT-002). popup.js only draws these results.
import {canCancel, canRetry, canStart, FINAL, hostOf} from './tasks.js';
import {isOwnUrl, isRestrictedUrl, isWebUrl, ownOrigins, sitePattern} from './detect.js';

export const HOME_TASKS = 3;

const newest = (a, b) => (b.created || 0) - (a.created || 0);

/** Home list: the newest tasks first, at most `limit`. Page candidates still waiting for "导入" are listed apart. */
export const recentTasks = (tasks, limit = HOME_TASKS) => tasks.filter(task => task.status !== 'discovered').sort(newest).slice(0, limit);
export const allTasks = tasks => tasks.filter(task => task.status !== 'discovered').sort(newest);
export const pendingCandidates = tasks => tasks.filter(task => task.status === 'discovered').sort(newest);
export const hasFinished = tasks => tasks.some(task => FINAL.has(task.status));
export const hiddenCount = (tasks, limit = HOME_TASKS) => Math.max(0, allTasks(tasks).length - limit);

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
 * What the connection section offers. A paired extension (connected or only unreachable for now) shows
 * "管理连接" with "更换连接" and "断开连接" under "更多"; unpaired or revoked shows "连接 PaperDesk".
 */
export function connectionActions(connection) {
  const view = connectionView(connection);
  if (view.key === 'ok' || view.key === 'offline') return {view, primary: 'manage', more: ['change', 'disconnect']};
  return {view, primary: 'connect', more: []};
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
  if (task.status === 'failed' && task.reason === 'no_permission') actions.push('allow');
  if (canRetry(task)) actions.push('retry');
  if (canCancel(task)) actions.push('cancel');
  return actions;
}

export const opensPaper = task => ['imported', 'existing'].includes(task.status) && Boolean(task.paper?.short_id);

/** The PDF's own host when it is not authorized: named to the user, who may allow exactly that host and retry. */
export function permissionTarget(task) {
  if (task.status !== 'failed' || task.reason !== 'no_permission') return null;
  const host = hostOf(task.url);
  const pattern = sitePattern(task.url);
  return host && pattern ? {host, pattern} : null;
}
