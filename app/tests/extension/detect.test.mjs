import test from 'node:test';
import assert from 'node:assert/strict';
import {
  candidateFromDownload, candidateFromResponse, candidatesFromPage, dispositionFilename, hasPdfSignature,
  isRestrictedUrl, ownOrigins, sitePattern, normalizeUrl, displayFilename,
} from '../../extension/lib/detect.js';

const own = ownOrigins('http://127.0.0.1:8421');
const response = (overrides = {}) => ({
  type: 'main_frame', tabId: 4, statusCode: 200, url: 'https://journal.example/paper.pdf#page=2',
  responseHeaders: [{name: 'Content-Type', value: 'application/pdf'}], ...overrides,
});
const bytes = text => new TextEncoder().encode(text);

test('a PDF loaded in a frame becomes one candidate without its fragment', () => {
  assert.deepEqual(candidateFromResponse(response(), own),
    {url: 'https://journal.example/paper.pdf', source: 'response', filename: 'paper.pdf', tabId: 4, pageUrl: 'https://journal.example/paper.pdf'});
  // An opened PDF is the page the user is on (its source); an embedded one leaves the page to the worker (the tab's address).
  const embedded = candidateFromResponse(response({type: 'sub_frame', responseHeaders: [{name: 'content-type', value: 'application/x-pdf; charset=binary'}]}), own);
  assert.equal(embedded.source, 'response');
  assert.equal(embedded.pageUrl, '');
  const generic = response({url: 'https://repo.example/download?id=7', responseHeaders: [
    {name: 'Content-Type', value: 'application/octet-stream'}, {name: 'Content-Disposition', value: 'attachment; filename="Smith 2024.pdf"'}]});
  assert.equal(candidateFromResponse(generic, own).filename, 'Smith 2024.pdf');
});

test('URL suffix, HTML, other request types, errors and the extension\'s own fetches are not candidates', () => {
  const html = [{name: 'Content-Type', value: 'text/html'}];
  assert.equal(candidateFromResponse(response({responseHeaders: html}), own), null); // .pdf URL serving a login page
  assert.equal(candidateFromResponse(response({responseHeaders: [{name: 'Content-Type', value: 'application/octet-stream'}]}), own), null);
  assert.equal(candidateFromResponse(response({type: 'xmlhttprequest'}), own), null);
  assert.equal(candidateFromResponse(response({type: 'image'}), own), null);
  assert.equal(candidateFromResponse(response({statusCode: 302}), own), null);
  assert.equal(candidateFromResponse(response({statusCode: 403}), own), null);
  assert.equal(candidateFromResponse(response({tabId: -1}), own), null); // worker fetch, not a page
  assert.equal(candidateFromResponse(response({url: 'ftp://x.example/a.pdf'}), own), null);
});

test('PaperDesk itself never triggers an import, including its localhost alias and pages it initiates', () => {
  assert.equal(candidateFromResponse(response({url: 'http://127.0.0.1:8421/api/papers/abc/pdf'}), own), null);
  assert.equal(candidateFromResponse(response({url: 'http://localhost:8421/api/papers/abc/pdf'}), own), null);
  assert.equal(candidateFromResponse(response({type: 'sub_frame', initiator: 'http://127.0.0.1:8421'}), own), null);
  assert.notEqual(candidateFromResponse(response({url: 'http://127.0.0.1:9000/paper.pdf'}), own), null);
  assert.equal(candidateFromDownload({id: 1, url: 'http://127.0.0.1:8421/api/papers/x/export/pdf', mime: 'application/pdf', filename: '/d/x.pdf'}, own), null);
  assert.deepEqual(candidatesFromPage({url: 'http://127.0.0.1:8421/papers/abcdef', citation: ['/x.pdf']}, own), []);
});

test('downloads count by MIME or PDF file name; page-generated downloads are reported, not fetched', () => {
  assert.deepEqual(candidateFromDownload({id: 3, url: 'https://a.example/get?id=1', finalUrl: 'https://cdn.example/f/1.pdf', mime: 'application/pdf', filename: '/Users/me/Downloads/Paper.pdf'}, own),
    {url: 'https://cdn.example/f/1.pdf', source: 'download', filename: 'Paper.pdf'});
  assert.equal(candidateFromDownload({id: 4, url: 'https://a.example/x.pdf', mime: '', filename: ''}, own).filename, 'x.pdf');
  assert.equal(candidateFromDownload({id: 5, url: 'https://a.example/data.csv', mime: 'text/csv', filename: '/d/data.csv'}, own), null);
  assert.equal(candidateFromDownload({id: 6, url: 'https://a.example/x.pdf', mime: 'text/html', filename: '/d/x.html'}, own), null);
  assert.deepEqual(candidateFromDownload({id: 7, url: 'blob:https://a.example/123', mime: 'application/pdf', filename: '/d/gen.pdf'}, own),
    {url: 'download:7', source: 'download', filename: 'gen.pdf', blocked: 'generated'});
});

test('paper pages contribute only declared PDF links, resolved and de-duplicated', () => {
  const page = {url: 'https://journal.example/article/42', citation: ['/article/42.pdf', 'https://journal.example/article/42.pdf#x', 'javascript:alert(1)'],
    alternates: ['https://journal.example/article/42.pdf', 'https://cdn.example/42-supplement.pdf']};
  // The citation meta wins; the alternate supplement is not taken for the article.
  assert.deepEqual(candidatesFromPage(page, own).map(c => [c.url, c.source, c.pageUrl]), [
    ['https://journal.example/article/42.pdf', 'page', 'https://journal.example/article/42'],
  ]);
  assert.deepEqual(candidatesFromPage({url: page.url, citation: [], alternates: ['/a.pdf']}, own).map(c => c.url), ['https://journal.example/a.pdf']);
  assert.equal(candidatesFromPage({...page, title: '  Deep\n learning  '}, own)[0].title, 'Deep learning');
  assert.deepEqual(candidatesFromPage({url: 'https://journal.example/a', citation: [], alternates: []}, own), []);
  assert.equal(candidatesFromPage({url: 'https://j.example/a', citation: ['1.pdf', '2.pdf', '3.pdf', '4.pdf']}, own).length, 3);
});

test('the PDF signature is required within the first kilobyte', () => {
  assert.equal(hasPdfSignature(bytes('%PDF-1.7\n...')), true);
  assert.equal(hasPdfSignature(bytes('\n\r junk %PDF-1.4')), true);
  assert.equal(hasPdfSignature(bytes('<!doctype html><title>Sign in</title>')), false);
  assert.equal(hasPdfSignature(bytes('%PDF')), false);
  assert.equal(hasPdfSignature(bytes(' '.repeat(1024) + '%PDF-1.4')), false);
  assert.equal(hasPdfSignature(new Uint8Array()), false);
});

test('content-disposition names, restricted pages and site patterns', () => {
  assert.equal(dispositionFilename(`attachment; filename*=UTF-8''%E8%AE%BA%E6%96%87.pdf; filename="fallback.pdf"`), '论文.pdf');
  assert.equal(dispositionFilename('inline; filename=report.pdf'), 'report.pdf');
  assert.equal(dispositionFilename('attachment; filename="../../etc/x.pdf"'), 'x.pdf');
  assert.equal(dispositionFilename(''), '');
  assert.equal(displayFilename('', 'download'), 'download.pdf');
  for (const url of ['chrome://settings', 'chrome-extension://abc/popup.html', 'file:///tmp/a.pdf', 'https://chromewebstore.google.com/detail/x', 'about:blank']) assert.equal(isRestrictedUrl(url), true);
  assert.equal(isRestrictedUrl('https://arxiv.org/abs/1'), false);
  assert.equal(sitePattern('https://www.nature.com:8443/articles/x'), 'https://www.nature.com/*');
  assert.equal(sitePattern('chrome://settings'), '');
  assert.equal(normalizeUrl('https://a.example/x.pdf#page=3'), 'https://a.example/x.pdf');
});
