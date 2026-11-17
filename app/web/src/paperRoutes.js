// Six-letter public IDs are persisted separately from legacy database IDs.
const PAPER_ID = /^(?:[a-z]{6}|[a-f0-9]{32})$/;

export function paperPath(paper, page) {
  const id = typeof paper === 'string' ? paper : paper?.short_id || paper?.id;
  if (!PAPER_ID.test(id)) throw new Error('文献编号无效');
  const suffix = Number.isSafeInteger(page) && page > 0 ? `?page=${page}` : '';
  return `/papers/${id}${suffix}`;
}

export function readPaperRoute(location) {
  if (location.pathname === '/' || location.pathname === '/index.html') return {kind: 'library'};
  const match = location.pathname.match(/^\/papers\/([a-z]{6}|[a-f0-9]{32})\/?$/);
  if (!match) return {kind: 'missing'};
  const rawPage = new URLSearchParams(location.search).get('page');
  const page = /^\d+$/.test(rawPage || '') ? Number(rawPage) : 0;
  return {kind: 'paper', id: match[1], ...(Number.isSafeInteger(page) && page > 0 ? {page} : {})};
}

export function resolvePaperRoute(papers, route) {
  return route.kind === 'paper' ? papers.find(paper => paper.short_id === route.id || paper.id === route.id) || null : null;
}

export function canonicalPaperPath(paper, route, hash='') {
  return paperPath(paper, route.page) + hash;
}

export function isPlainLinkClick(event) {
  return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export async function copyPaperLink(id) {
  await navigator.clipboard.writeText(new URL(paperPath(id), window.location.origin).href);
}
