// Common academic sites shipped with this extension version (PD-EXT-004).
//
// This is a recommendation list, not a support list: every entry is a candidate host that the user may allow in the
// browser. `status` is the test status recorded by the maintainers; nothing here has been exercised in a real
// browser yet, so every entry stays 'unverified' until a dated test record says otherwise. A site being listed
// never implies a PDF can be imported from it, and the table never asks the browser for any permission by itself.
// Every built-in site is enabled by default: that is the extension's own preference, kept apart from the browser
// grant. Only the user's "off" choices are stored (by stable id in `siteOff`), so a site a later table version adds
// starts enabled and waits for the browser grant. Updating the table must not touch what the user keeps in
// chrome.storage (grants live in the browser, added sites in `userSites`, off choices in `siteOff`,
// connection/tasks/auto switch elsewhere).

export const SITES_VERSION = '2026-11-19.1';
export const MAINTAINED = '2026-11-19';

export const GROUPS = [
  {id: 'publisher', name: '综合出版商'},
  {id: 'life', name: '医学与生命科学'},
  {id: 'repository', name: '论文仓储与预印本'},
  {id: 'engineering', name: '计算机与工程'},
  {id: 'conference', name: '会议论文平台'},
];
export const USER_GROUP = {id: 'user', name: '我添加的站点'};
export const OTHER_GROUP = {id: 'other', name: '其他已允许站点'};

// [id, display name, publisher or platform, group, exact hostname, conference acronyms searchable for this platform]
const ROWS = [
  ['nature', 'Nature', 'Springer Nature', 'publisher', 'www.nature.com'],
  ['springerlink', 'SpringerLink', 'Springer Nature', 'publisher', 'link.springer.com', ['MICCAI', 'ECCV']],
  ['sciencedirect', 'ScienceDirect / Elsevier', 'Elsevier', 'publisher', 'www.sciencedirect.com'],
  ['cell', 'Cell Press', 'Elsevier', 'publisher', 'www.cell.com'],
  ['science', 'Science / AAAS', 'AAAS', 'publisher', 'www.science.org'],
  ['wiley', 'Wiley Online Library', 'Wiley', 'publisher', 'onlinelibrary.wiley.com'],
  ['tandf', 'Taylor & Francis Online', 'Taylor & Francis', 'publisher', 'www.tandfonline.com'],
  ['sage', 'SAGE Journals', 'SAGE', 'publisher', 'journals.sagepub.com'],
  ['oup', 'Oxford Academic', 'Oxford University Press', 'publisher', 'academic.oup.com'],
  ['cambridge', 'Cambridge Core', 'Cambridge University Press', 'publisher', 'www.cambridge.org'],
  ['nejm', 'NEJM', 'NEJM Group', 'life', 'www.nejm.org'],
  ['jama', 'JAMA Network', 'American Medical Association', 'life', 'jamanetwork.com'],
  ['lancet', 'The Lancet', 'Elsevier', 'life', 'www.thelancet.com'],
  ['bmj', 'BMJ', 'BMJ Group', 'life', 'www.bmj.com'],
  ['plos', 'PLOS', 'PLOS', 'life', 'journals.plos.org'],
  ['frontiers', 'Frontiers', 'Frontiers Media', 'life', 'www.frontiersin.org'],
  ['mdpi', 'MDPI', 'MDPI', 'life', 'www.mdpi.com'],
  ['aacr', 'AACR', 'American Association for Cancer Research', 'life', 'aacrjournals.org'],
  ['asco', 'ASCO', 'American Society of Clinical Oncology', 'life', 'ascopubs.org'],
  ['pmc', 'PMC', 'NCBI / NLM', 'repository', 'pmc.ncbi.nlm.nih.gov'],
  ['arxiv', 'arXiv', 'Cornell University', 'repository', 'arxiv.org'],
  ['biorxiv', 'bioRxiv', 'Cold Spring Harbor Laboratory', 'repository', 'www.biorxiv.org'],
  ['medrxiv', 'medRxiv', 'Cold Spring Harbor Laboratory', 'repository', 'www.medrxiv.org'],
  ['ieee', 'IEEE Xplore', 'IEEE', 'engineering', 'ieeexplore.ieee.org', ['CVPR', 'ICCV']],
  ['acm', 'ACM Digital Library', 'ACM', 'engineering', 'dl.acm.org'],
  ['cvf', 'CVF Open Access', 'Computer Vision Foundation', 'conference', 'openaccess.thecvf.com', ['CVPR', 'ICCV', 'WACV', 'ECCV', 'ACCV']],
  ['pmlr', 'PMLR', 'Proceedings of Machine Learning Research', 'conference', 'proceedings.mlr.press', ['ICML', 'AISTATS', 'MIDL']],
  ['neurips', 'NeurIPS Proceedings', 'NeurIPS Foundation', 'conference', 'papers.nips.cc', ['NeurIPS', 'NIPS']],
  ['openreview', 'OpenReview', 'OpenReview', 'conference', 'openreview.net', ['ICLR', 'NeurIPS']],
  ['aclanthology', 'ACL Anthology', 'Association for Computational Linguistics', 'conference', 'aclanthology.org', ['ACL', 'EMNLP', 'NAACL']],
  ['aaai', 'AAAI Publications', 'AAAI', 'conference', 'ojs.aaai.org', ['AAAI']],
  ['ijcai', 'IJCAI Proceedings', 'IJCAI', 'conference', 'ijcai.org', ['IJCAI']],
];

/** Host permission pattern for exactly one hostname (no subdomains, no other hosts). */
export const originPattern = host => `https://${host}/*`;

export const SITES = Object.freeze(ROWS.map(([id, name, publisher, group, host, aliases = []]) => Object.freeze({
  id, name, publisher, group, host, match: originPattern(host), aliases: Object.freeze(aliases),
  maintained: MAINTAINED, evidence: `https://${host}/`, status: 'unverified', userAdded: false,
})));

/** Maintainer test status of a site: 'unverified' (default for every row today) | 'verified' | 'failed' (待核验). */
export const STATUS_LABEL = {unverified: '未验证', verified: '已验证', failed: '待核验'};

/**
 * Test status the row itself shows. The default "未验证" is stated once for the whole list and kept in each site's
 * details, so it is not repeated on every row; any other result (verified, failed) is shown on the row.
 */
export const rowTestStatus = site => site.status && site.status !== 'unverified' ? site.status : null;

/**
 * Facts a site row shows on demand, as [label, value] pairs in display order: domain, publisher/platform, test status,
 * maintenance date and where the entry comes from. Empty facts are left out; the evidence link is drawn separately.
 */
export function siteFacts(site) {
  const source = site.userAdded ? '我添加' : builtIn(site) ? '内置常用站点' : '';
  return [['域名', site.host], ['出版商/平台', site.publisher], ['测试状态', STATUS_LABEL[site.status] || site.status],
    ['维护日期', site.maintained], ['来源', source]].filter(([, value]) => value);
}

const norm = text => String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Hostname typed or pasted by the user (a bare host or a full URL), or ''. */
export function hostFromQuery(text) {
  const raw = String(text || '').trim();
  if (!raw || /\s/.test(raw)) return '';
  try { return new URL(/^[a-z]+:\/\//i.test(raw) ? raw : 'https://' + raw).hostname.toLowerCase(); } catch { return ''; }
}

/** Site entry for a user-added HTTPS site (not a built-in candidate, never verified). */
export function userSiteFor(url, added = Date.now()) {
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
  const host = parsed.hostname.toLowerCase();
  return {id: 'user:' + host, name: host, publisher: '', group: USER_GROUP.id, host, match: originPattern(host),
          aliases: [], maintained: '', evidence: '', status: 'unverified', userAdded: true, added};
}

export const siteForHost = host => SITES.find(site => site.host === String(host || '').toLowerCase()) || null;

/**
 * Built-in sites plus user-added ones. A user-added host that a later table version ships is shown once, as built-in.
 * `stored` is the persisted list ({host, added}), kept as plain data so a table upgrade never rewrites it.
 */
export function allSites(stored = []) {
  const seen = new Set(SITES.map(site => site.host));
  const mine = [];
  for (const entry of Array.isArray(stored) ? stored : []) {
    const site = typeof entry?.host === 'string' ? userSiteFor('https://' + entry.host, entry.added) : null;
    if (site && !seen.has(site.host)) { seen.add(site.host); mine.push(site); }
  }
  return [...SITES, ...mine];
}

/** Case-insensitive match on name, publisher, conference acronym or domain; empty query matches everything. */
export function searchSites(sites, query) {
  const q = norm(query);
  if (!q) return sites;
  const host = hostFromQuery(query);
  return sites.filter(site => [site.name, site.publisher, site.host, ...site.aliases].some(field => norm(field).includes(q))
    || (host && site.host === host));
}

/** [{group, sites}] in table order, skipping empty groups. */
export function groupSites(sites) {
  return [...GROUPS, USER_GROUP, OTHER_GROUP].map(group => ({group, sites: sites.filter(site => site.group === group.id)})).filter(entry => entry.sites.length);
}

/**
 * Browser permission of one site, read from chrome.permissions (the source of truth):
 * 'allowed' | 'denied' | 'restricted' (the browser cannot answer for this origin).
 */
export async function permissionOf(permissions, site) {
  try { return await permissions.contains({origins: [site.match]}) ? 'allowed' : 'denied'; } catch { return 'restricted'; }
}

/** Fresh state for every site: {id: 'allowed'|'denied'|'restricted'}. Only reads; never requests anything. */
export async function readPermissions(permissions, sites) {
  const states = await Promise.all(sites.map(site => permissionOf(permissions, site)));
  return Object.fromEntries(sites.map((site, i) => [site.id, states[i]]));
}

/**
 * Origins the browser has granted that the table and the user's list do not cover (for example from an earlier
 * version): shown so the user can remove them. Loopback addresses belong to the extension itself and are omitted.
 */
export function unlistedGrants(origins, sites) {
  const known = new Set(sites.map(site => site.match));
  const found = [];
  for (const origin of origins || []) {
    if (known.has(origin) || /^https?:\/\/(127\.0\.0\.1|localhost)\//.test(origin)) continue;
    const parsed = /^(https?):\/\/([^/]+)\/\*$/.exec(origin);
    const host = parsed ? parsed[2] : origin;
    const name = host === '*' ? (parsed[1] === 'https' ? '所有 HTTPS 站点' : '所有 HTTP 站点') : host;
    found.push({id: 'other:' + origin, name, publisher: '', group: OTHER_GROUP.id, host, match: origin,
                aliases: [], maintained: '', evidence: '', status: 'unverified', userAdded: false});
  }
  return found;
}

// Per-site preference (PD-EXT-004) ------------------------------------------------------------------------------

/** chrome.storage.local key holding the ids of built-in sites the user turned off. */
export const OFF_KEY = 'siteOff';

/** The stored off list as a Set of ids; anything malformed is ignored. */
export const offSet = stored => new Set(Array.isArray(stored) ? stored.filter(id => typeof id === 'string') : []);

/** Stored list after turning one built-in site on or off. */
export function withSiteOff(stored, id, off) {
  const ids = offSet(stored);
  off ? ids.add(id) : ids.delete(id);
  return [...ids];
}

const builtIn = site => SITES.some(entry => entry.id === site.id);

/**
 * What a site row shows: 'allowed' (on and granted) | 'off' (turned off here; the browser grant is untouched) |
 * 'pending' (on but the browser has not granted it) | 'restricted' (the browser cannot answer). Only built-in sites
 * have the switch; user-added and other granted sites follow the browser alone.
 */
export function siteState(site, permission, off) {
  if (builtIn(site) && off.has(site.id)) return 'off';
  if (permission === 'restricted') return 'restricted';
  return permission === 'allowed' ? 'allowed' : 'pending';
}

/** Exactly one HTTPS hostname; never a wildcard host. */
const exactOrigin = origin => /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+\/\*$/.test(origin);

/**
 * Origins for the one "允许常用站点" request: every enabled built-in site the browser has not granted yet.
 * `perms` is the fresh {id: state} read from chrome.permissions.
 */
export const pendingOrigins = (perms, off) => SITES
  .filter(site => !off.has(site.id) && perms[site.id] === 'denied')
  .map(site => site.match).filter(exactOrigin);

/** Automatic handling skips a PDF whose host is a built-in site the user turned off. */
export function siteTurnedOff(url, off) {
  let host = '';
  try { host = new URL(url).hostname; } catch { return false; }
  const site = siteForHost(host);
  return Boolean(site && off.has(site.id));
}
