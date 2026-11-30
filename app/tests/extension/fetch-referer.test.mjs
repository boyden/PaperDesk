// The temporary, request-scoped Referer of the extension's PDF fetch (HOF-20261121-006 r2), the 401/403 split (r1)
// and the 320 px popup frame (HOF-20261119-001 r20).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRefererRules, refererFor, ruleFor, urlFilterFor, RESOURCE_TYPES} from '../../extension/lib/referer.js';
import {fetchPdf, FetchError} from '../../extension/lib/fetch-pdf.js';
import {reasonText} from '../../extension/lib/labels.js';
import {BAR_BUTTON_MIN, NAME_MIN, POPUP_WIDTH, popupLayout} from '../../extension/lib/popup-model.js';

const PDF = 'https://www.publisher.example/action/showPdf?pii=S0001';
const PAGE = 'https://www.publisher.example/journal/fulltext/S0001#figures';
const pdfBytes = '%PDF-1.7\n' + 'x'.repeat(2048);

function fakeDnr({stale = [], failAdd = false} = {}) {
  return {
    rules: new Map(stale.map(id => [id, {id}])), adds: [], removes: [],
    async getSessionRules() { return [...this.rules.values()]; },
    async updateSessionRules({removeRuleIds = [], addRules = []}) {
      if (addRules.length && failAdd) throw new Error('host access missing');
      removeRuleIds.forEach(id => { this.rules.delete(id); this.removes.push(id); });
      for (const rule of addRules) { if (this.rules.has(rule.id)) throw new Error('duplicate id'); this.rules.set(rule.id, rule); this.adds.push(rule); }
    },
  };
}
const pdfResponse = (url, {status = 200, body = pdfBytes, finalUrl = url} = {}) => {
  const response = new Response(body, {status});
  Object.defineProperty(response, 'url', {value: finalUrl});
  return response;
};

test('Referer value: the page the user was on (as the browser would send it), else the PDF address', () => {
  assert.equal(refererFor(PDF, PAGE), 'https://www.publisher.example/journal/fulltext/S0001', 'same origin: full page, no fragment');
  assert.equal(refererFor(PDF, 'https://other.example/article/1?q=2'), 'https://other.example/', 'cross origin: page origin only');
  assert.equal(refererFor('http://plain.example/a.pdf', 'https://secure.example/p'), 'http://plain.example/a.pdf', 'never downgraded from https');
  assert.equal(refererFor(PDF, ''), PDF, 'no known page: the PDF address itself');
  assert.equal(refererFor(PDF, 'chrome://newtab/'), PDF);
  assert.equal(refererFor('file:///x.pdf', PAGE), '');
});

test('the rule matches only that address, only this extension, only outside tabs, and sets only Referer', () => {
  assert.equal(urlFilterFor(PDF + '#page=2'), `|${PDF}|`);
  assert.equal(urlFilterFor('https://a.example/x*y.pdf'), '|https://a.example/x', 'urlFilter has no escape: cut before a special character');
  const rule = ruleFor(5, PDF, PAGE, 'ext-id');
  assert.deepEqual(rule.action, {type: 'modifyHeaders', requestHeaders: [{header: 'Referer', operation: 'set', value: PAGE}]});
  assert.deepEqual(rule.condition, {urlFilter: `|${PDF}|`, isUrlFilterCaseSensitive: true, resourceTypes: ['xmlhttprequest', 'other'],
                                    initiatorDomains: ['ext-id'], tabIds: [-1]});
  assert.deepEqual(RESOURCE_TYPES, ['xmlhttprequest', 'other']);
});

test('stale session rules are removed when the worker starts', async () => {
  const dnr = fakeDnr({stale: [3, 99]});
  const rules = createRefererRules({dnr, extensionId: 'ext'});
  assert.equal(await rules.ready, 2);
  assert.equal(dnr.rules.size, 0);
});

test('the rule is in place during the request and removed after success, failure and cancel', async () => {
  const dnr = fakeDnr();
  const rules = createRefererRules({dnr, extensionId: 'ext'});
  let seen = null;
  const ok = await fetchPdf(PDF, {referer: refererFor(PDF, PAGE), withReferer: rules.withReferer, fetchImpl: async url => {
    seen = [...dnr.rules.values()].map(rule => [rule.condition.urlFilter, rule.action.requestHeaders[0].value]);
    return pdfResponse(url);
  }});
  assert.deepEqual(seen, [[`|${PDF}|`, 'https://www.publisher.example/journal/fulltext/S0001']]);
  assert.equal(ok.refererApplied, true);
  assert.equal(dnr.rules.size, 0, 'removed after success');

  await assert.rejects(fetchPdf(PDF, {referer: PDF, withReferer: rules.withReferer, fetchImpl: async () => { throw new TypeError('Failed to fetch'); }}),
    error => error instanceof FetchError && error.code === 'network');
  assert.equal(dnr.rules.size, 0, 'removed after a network failure');

  await assert.rejects(fetchPdf(PDF, {referer: PDF, withReferer: rules.withReferer, fetchImpl: async url => pdfResponse(url, {status: 403})}),
    error => error.code === 'forbidden');
  assert.equal(dnr.rules.size, 0, 'removed after an HTTP failure');

  const controller = new AbortController();
  const pending = fetchPdf(PDF, {signal: controller.signal, referer: PDF, withReferer: rules.withReferer, fetchImpl: (url, {signal}) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  })});
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(dnr.rules.size, 1, 'in place while the request runs');
  controller.abort();
  await assert.rejects(pending, error => error.code === 'cancelled');
  assert.equal(dnr.rules.size, 0, 'removed after cancel');
});

test('a request with no response headers in time is stopped, reported as a timeout and its rule removed', async () => {
  const dnr = fakeDnr();
  const rules = createRefererRules({dnr, extensionId: 'ext'});
  await assert.rejects(fetchPdf(PDF, {referer: PDF, withReferer: rules.withReferer, timeoutMs: 20, fetchImpl: (url, {signal}) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  })}), error => error.code === 'timeout' && error.detail === '0');
  assert.equal(dnr.rules.size, 0);
});

test('concurrent requests get their own rule ids and values; each removes only its own', async () => {
  const dnr = fakeDnr();
  const rules = createRefererRules({dnr, extensionId: 'ext'});
  const gates = [];
  const run = (url, referer) => fetchPdf(url, {referer, withReferer: rules.withReferer,
    fetchImpl: async target => { await new Promise(resolve => gates.push(resolve)); return pdfResponse(target); }});
  const a = run('https://a.example/1.pdf', 'https://a.example/page');
  const b = run('https://b.example/2.pdf', 'https://b.example/2.pdf');
  while (gates.length < 2) await new Promise(resolve => setTimeout(resolve, 1));
  const ids = [...dnr.rules.keys()];
  assert.equal(new Set(ids).size, 2);
  assert.deepEqual([...dnr.rules.values()].map(rule => [rule.condition.urlFilter, rule.action.requestHeaders[0].value]).sort(),
    [['|https://a.example/1.pdf|', 'https://a.example/page'], ['|https://b.example/2.pdf|', 'https://b.example/2.pdf']]);
  gates[0]();
  await a;
  assert.equal(dnr.rules.size, 1, 'the other request keeps its rule');
  gates[1]();
  await b;
  assert.equal(dnr.rules.size, 0);
});

test('without declarativeNetRequest or host access the request still runs and says no Referer was applied', async () => {
  const plain = await fetchPdf(PDF, {referer: PDF, withReferer: createRefererRules({}).withReferer, fetchImpl: async url => pdfResponse(url)});
  assert.equal(plain.refererApplied, false);
  const dnr = fakeDnr({failAdd: true});
  const denied = await fetchPdf(PDF, {referer: PDF, withReferer: createRefererRules({dnr, extensionId: 'ext'}).withReferer, fetchImpl: async url => pdfResponse(url)});
  assert.equal(denied.refererApplied, false);
  assert.equal(dnr.rules.size, 0);
});

test('401 asks for sign-in, 403 is a refusal (not "signed out"), other statuses stay distinct; HTML is never a PDF', async () => {
  const code = async (status, extra = {}) => fetchPdf(PDF, {fetchImpl: async url => pdfResponse(url, {status, ...extra})}).then(() => 'ok', error => error);
  const e401 = await code(401), e403 = await code(403), e404 = await code(404), e500 = await code(500);
  assert.deepEqual([e401.code, e403.code, e404.code, e500.code], ['login', 'forbidden', 'not_found', 'http']);
  const moved = await code(403, {finalUrl: 'https://cdn.assets.example/signed/abc.pdf?token=secret'});
  assert.equal(moved.redirectHost, 'cdn.assets.example', 'host only, never the signed address');
  assert.equal(e403.redirectHost, '');
  const html = await fetchPdf(PDF, {fetchImpl: async url => pdfResponse(url, {body: '<!doctype html><title>Sign in</title>' + ' '.repeat(2048)})}).catch(error => error);
  assert.equal(html.code, 'not_pdf');

  const text = (reason, detail, extra = {}) => reasonText({status: 'failed', reason, detail, url: PDF, ...extra});
  const login = text('login', '401'), forbidden = text('forbidden', '403');
  assert.match(login, /401/);
  assert.match(forbidden, /403/);
  assert.notEqual(login, forbidden);
  assert.ok([
    '网站拒绝下载PDF（403）。请在浏览器中确认PDF可打开后重试。',
    'The site blocked the PDF download (403). Check that it opens in your browser, then retry.',
  ].includes(forbidden), 'the exact concise current-language refusal keeps the real status and next step');
  assert.doesNotMatch(forbidden, /signed out|未登录|退出登录/);
  assert.doesNotMatch(forbidden, /Sign in and retry|请在浏览器中登录后重试/);
  assert.equal(text('forbidden', '403', {redirectHost: 'cdn.assets.example'}), forbidden, 'the real failure stays; no extra Referer mechanism paragraph');
  assert.match(text('timeout', '60'), /60/);
});

test('the popup is 320 CSS px wide and its rows wrap instead of overflowing', () => {
  const css = readFileSync(new URL('../../extension/popup.css', import.meta.url), 'utf8');
  assert.equal(POPUP_WIDTH, 320);
  assert.match(css, new RegExp(`body\\{[^}]*width:${POPUP_WIDTH}px`));
  assert.doesNotMatch(css, /360px/);
  assert.match(css, new RegExp(`\\.task-head>\\.main\\{flex:1 1 ${NAME_MIN}px[;}]`));
  assert.match(css, new RegExp(`minmax\\(min\\(100%,${BAR_BUTTON_MIN}px\\),1fr\\)`));
  assert.match(css, /\.task-head\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.connection-row\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.tasks\{[^}]*grid-template-columns:minmax\(0,1fr\)/, 'a long host line cannot widen the task list');
  assert.match(css, /\.task-head>\.acts\{[^}]*flex-wrap:wrap/, 'row actions may wrap');

  const layout = popupLayout();
  assert.deepEqual([layout.content, layout.card], [296, 270]);
  assert.equal(layout.barSideBySide, true, '检查此页 and 打开文献库 stay side by side at 320');
  assert.equal(popupLayout(270).barSideBySide, false, 'narrower than the browser allows: stacked');
  assert.equal(layout.actionsBesideName(28 + 8 + 45), true, 'folder button and status badge stay beside the title');
  assert.equal(layout.actionsBesideName(28 + 4 + 48 + 4 + 28), true, 'save candidate (r23): folder, short 保存 and ✕ stay beside the title');
  assert.equal(layout.actionsBesideName(171), false, 'longer buttons move under the title');
});
