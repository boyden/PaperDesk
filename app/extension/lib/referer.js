// Request-scoped Referer for the extension's own PDF fetch (PD-EXT-001 临时 Referer, HOF-20261121-006 r2).
// One declarativeNetRequest session rule per fetch: it matches only that exact address, only requests this extension
// makes outside any tab, and is removed as soon as the response headers arrive or the request fails, is cancelled or
// times out. Leftover rules (a worker stopped mid-fetch) are removed when the worker starts. Nothing here is logged or
// stored: the rule lives in Chrome's session rule set only for the request it serves. The Referer is never the Source.

export const RESOURCE_TYPES = ['xmlhttprequest', 'other'];
export const TAB_ID_NONE = -1; // chrome.tabs.TAB_ID_NONE: a request made by the service worker, not by a page
export const PRIORITY = 1;

const URL_FILTER_SPECIAL = /[|*^]/;

/** The address as the network sees it: http(s) only, without a fragment; '' when it is not one. */
function requestAddress(value) {
  let url;
  try { url = new URL(String(value || '')); } catch { return ''; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  url.hash = '';
  return url.href;
}

/**
 * The Referer value for fetching `pdfUrl`: the page the user was on when it is known, sent the way the browser's own
 * default policy (strict-origin-when-cross-origin) would send it from that page; otherwise the PDF address itself.
 *   same origin            -> the full page address (no fragment)
 *   cross origin           -> the page's origin + "/"
 *   https page, http PDF   -> the PDF address (the browser would send no Referer from the page; never downgrade it)
 */
export function refererFor(pdfUrl, pageUrl = '') {
  const pdf = requestAddress(pdfUrl);
  if (!pdf) return '';
  const page = requestAddress(pageUrl);
  if (!page) return pdf;
  const from = new URL(page), to = new URL(pdf);
  if (from.protocol === 'https:' && to.protocol === 'http:') return pdf;
  return from.origin === to.origin ? page : from.origin + '/';
}

/**
 * urlFilter matching exactly this address. '|' anchors both ends; urlFilter has no escape, so an address containing
 * one of its special characters (| * ^) is matched up to that character only (still anchored at the start).
 */
export function urlFilterFor(url) {
  const address = requestAddress(url);
  if (!address) return '';
  const cut = address.search(URL_FILTER_SPECIAL);
  return cut < 0 ? `|${address}|` : `|${address.slice(0, cut)}`;
}

/** The one session rule for one request. */
export function ruleFor(id, url, referer, extensionId) {
  return {
    id, priority: PRIORITY,
    action: {type: 'modifyHeaders', requestHeaders: [{header: 'Referer', operation: 'set', value: referer}]},
    condition: {
      urlFilter: urlFilterFor(url), isUrlFilterCaseSensitive: true, resourceTypes: RESOURCE_TYPES,
      initiatorDomains: [extensionId], tabIds: [TAB_ID_NONE],
    },
  };
}

/**
 * createRefererRules({dnr, extensionId}) -> {ready, cleanStale, withReferer, active}
 * `dnr` is chrome.declarativeNetRequest (absent or failing: requests run without a Referer rule and say so).
 * withReferer(url, referer, request) runs `request()` with the rule in place and resolves to
 * {response, applied}; the rule is removed on every exit path before the promise settles.
 */
export function createRefererRules({dnr, extensionId} = {}) {
  const active = new Set();
  let next = 1;
  const usable = Boolean(dnr?.updateSessionRules && extensionId);

  async function cleanStale() {
    if (!usable) return 0;
    try {
      const stale = (await dnr.getSessionRules()).map(rule => rule.id).filter(id => !active.has(id));
      if (stale.length) await dnr.updateSessionRules({removeRuleIds: stale});
      return stale.length;
    } catch {
      return 0;
    }
  }
  // A fresh worker removes anything a stopped worker left behind before adding its own rules.
  const ready = cleanStale();

  function takeId() {
    while (active.has(next)) next += 1;
    const id = next;
    next = next >= 0x7fffffff ? 1 : next + 1;
    active.add(id);
    return id;
  }

  async function remove(id) {
    try { await dnr.updateSessionRules({removeRuleIds: [id]}); } catch { /* gone already */ }
    active.delete(id);
  }

  async function withReferer(url, referer, request) {
    const filter = urlFilterFor(url);
    if (!usable || !filter || !referer) return {response: await request(), applied: false};
    await ready;
    const id = takeId();
    let applied = false;
    try {
      try {
        await dnr.updateSessionRules({removeRuleIds: [id], addRules: [ruleFor(id, url, referer, extensionId)]});
        applied = true;
      } catch {
        applied = false; // no host access or rule rejected: the request still runs, without the Referer
      }
      return {response: await request(), applied};
    } finally {
      await remove(id);
    }
  }

  return {ready, cleanStale, withReferer, active};
}
