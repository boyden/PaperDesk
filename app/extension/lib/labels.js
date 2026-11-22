// Visible status and reason text for one task (PD-EXT-002: each state and actionable reason is shown).
import {t} from './i18n.js';
import {ACTIVE, hostOf, IN_LIBRARY, sameFile} from './tasks.js';

export const STATUS_LABEL = {
  discovered: '待保存', queued: '等待中', fetching: '导入中', importing: '导入中',
  imported: '成功', existing: '已在文献库', failed: '失败', cancelled: '已取消', deleted: '已从文献库删除',
  pending: '待处理', replaced: '已替换 PDF', attached: '已添加 PDF', kept: '未导入',
};
const UNCONFIRMED = '无法确认';
const FOLDER_GONE = '文件夹不存在';  // PaperDesk's answer when a chosen folder no longer exists

export const SOURCE_LABEL = {response: '已打开的PDF', download: '下载', page: '论文页链接'};

export const REASONS = {
  offline: 'PaperDesk未运行或无法连接，恢复后自动重试。',
  server: 'PaperDesk处理出错，稍后自动重试。',
  restarted: '浏览器或扩展重启后恢复，将重新获取。',
  restaged: 'PaperDesk 未保留待处理的文件，将重新获取后再检查。',
  no_receipt: '未收到PaperDesk回执，将先核对是否已导入再重试。',
  revoked: '连接已在PaperDesk中撤销，请重新配对。',
  unpaired: '尚未连接PaperDesk。',
  site_off: '已在扩展设置中关闭此站点的自动处理。',
  no_permission: '文件位于 {0}，尚未允许访问该站点。授权后可重试。',
  login: '网站要求登录（HTTP {0}）。请在浏览器中登录后重试，或下载后在PaperDesk手动导入。',
  // 403 is the site refusing the extension's request; it does not by itself mean the user is signed out (r1).
  forbidden: '无法从此页面获取 PDF：网站拒绝了此次请求（HTTP {0}），不一定是未登录。请在浏览器中打开该 PDF 确认能查看或检查访问权限后重试。',
  timeout: '网站在 {0} 秒内没有响应，已停止获取，可重试。',
  not_found: '网站上找不到该文件（HTTP {0}）。',
  http: '网站返回错误（HTTP {0}）。',
  network: '无法从网站获取（网络错误或网站不允许读取）。',
  not_pdf: '获取到的内容不是PDF（可能是登录页或错误页）。',
  too_large: '文件超过80 MB上限。',
  redirected_own: '链接指向PaperDesk本身，已忽略。',
  generated: '此下载由网页临时生成，扩展无法再次获取；请在PaperDesk手动导入已下载的文件。',
  internal: '扩展内部错误：{0}',
};

const unconfirmed = task => IN_LIBRARY.has(task.status) && task.presence === 'unknown';

export function statusText(task) {
  if (unconfirmed(task)) return t(UNCONFIRMED);
  // An update check (PD-EXT-001 r25): running, or settled with the library copy's exact bytes.
  if (task.update && ACTIVE.has(task.status)) return t('正在检查更新');
  if (sameFile(task)) return t('文件相同');
  return t(STATUS_LABEL[task.status] || task.status);
}

/** Reason shown under a task; PaperDesk's own rejection message is shown as PaperDesk wrote it. */
export function reasonText(task) {
  if (task.status === 'kept') return t('保留了文献库中的原文献，此 PDF 未导入。');
  if (task.status === 'deleted') return t('论文已从文献库删除，可重新导入；旧笔记和文件夹不会恢复。');
  if (unconfirmed(task)) return t('暂时无法确认论文是否仍在文献库，可重试。');
  if (task.updateNote === 'kept' && IN_LIBRARY.has(task.status)) return t('已保留文献库中的版本，未替换。');
  if (task.identical && task.status === 'replaced') return t('与库中文件相同：PDF 内容和笔记未改动，来源已更新为此网页。');
  if (!task.reason || task.reason === 'cancelled') return '';
  // A folder chosen before saving was deleted in PaperDesk meanwhile: nothing was imported and the choice is kept (r18).
  if (task.reason === 'rejected' && task.detail === FOLDER_GONE) return t('所选文件夹已在PaperDesk中删除，未导入；请重新选择文件夹后重试。');
  if (task.reason === 'rejected') return task.detail || '';
  const template = REASONS[task.reason];
  const detail = task.reason === 'no_permission' ? hostOf(task.url) : task.detail || '';
  if (!template) return task.reason;
  // The site sent the request on to another host: said so (host only), since the temporary Referer is set on the
  // first address only.
  const moved = task.redirectHost ? ' ' + t('网站将请求转到 {0}，临时来源页仅设置在原地址。', task.redirectHost) : '';
  return t(template, detail) + moved;
}

const PENDING_ERRORS = {
  offline: 'PaperDesk未运行或无法连接，选择未提交，可重试。',
  server: 'PaperDesk处理出错，选择未提交，可重试。',
  revoked: '连接已在PaperDesk中撤销，请重新配对。',
  unpaired: '尚未连接PaperDesk。',
};

/** What a pending task asks of the user (PD-EXT-001): its heading, explanation and the last error of a choice. */
export function pendingText(task) {
  const p = task.pending || {};
  const error = task.error ? (PENDING_ERRORS[task.error] ? t(PENDING_ERRORS[task.error]) : task.error) : '';
  if (p.kind === 'title') {
    return {heading: t('确认论文标题'), error,
            detail: t(p.reason === 'mismatch' ? '网页标题与 PDF 标题不一致，请确认论文实际标题后检查；确认前不会导入。'
              : '未能可靠识别论文标题，请填写论文实际标题后检查；确认前不会导入。')};
  }
  const papers = p.papers || [];
  if (p.sameFile) {
    // The exact bytes are already this paper's PDF (HOF-20261119-001): Replace PDF / Keep existing on that paper only.
    if (!papers.length) {
      return {heading: t('文献库中的这篇文献已不存在'), changed: '', error, titleNote: '',
              detail: p.update ? t('检查更新不会新增文献，可关闭此项。') : t('可重新检查后导入，或不导入。')};
    }
    return {heading: t('与库中文件相同'), detail: t('替换不会改动 PDF 内容和笔记，只把来源更新为此网页；不替换则保持原样。'),
            changed: p.changed ? t('文献库中的文献已变化，请重新确认。') : '', error, titleNote: ''};
  }
  if (p.update) {
    // An update check: only the row's own paper is offered; it is never imported as a new paper.
    if (!papers.length) return {heading: t('文献库中的这篇文献已不存在'), detail: t('检查更新不会新增文献，可关闭此项。'), changed: '', error, titleNote: ''};
    return {heading: t('网站上的 PDF 与库中版本不同'), detail: papers[0].has_pdf ? t('替换会删除旧 PDF，笔记位置可能失效。') : t('这篇文献还没有 PDF，可把此 PDF 添加给它。'),
            changed: p.changed ? t('文献库中的同标题文献已变化，请重新确认。') : '', error,
            titleNote: p.titleMatch === 'differs' ? t('PDF 标题与库中文献标题不同，请确认是同一篇后再替换。')
              : p.titleMatch === 'unknown' ? t('未能识别 PDF 的标题，请确认是同一篇后再替换。') : ''};
  }
  // r28: one short heading and one consequence line (what replacing does is never hidden); the paper's title is shown
  // once, on the row itself.
  return {
    heading: !papers.length ? t('同标题文献已不在文献库') : papers.length > 1 ? t('有 {0} 篇同标题文献，请选择一篇', papers.length) : t('文献已在库'),
    detail: !papers.length ? t('可作为新文献导入，或不导入。')
      : papers.length > 1 || papers[0].has_pdf ? t('替换会删除旧 PDF，笔记位置可能失效。') : t('这篇文献还没有 PDF，可把此 PDF 添加给它。'),
    changed: p.changed ? t('文献库中的同标题文献已变化，请重新确认。') : '',
    error,
  };
}

/** One candidate's byline: authors (with "等" when more) and year. */
export function candidateByline(paper) {
  const authors = (paper.authors || []).join(', ') + (paper.more_authors ? ' ' + t('等') : '');
  return [authors, paper.year].filter(Boolean).join(' · ');
}
