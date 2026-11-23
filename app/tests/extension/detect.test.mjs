import test from 'node:test';
import assert from 'node:assert/strict';
import {
  candidateFromDownload, candidateFromResponse, candidatesFromPage, dispositionFilename, hasPdfSignature,
  isRestrictedUrl, ownOrigins, sitePattern, normalizeUrl, displayFilename, readDeclaredPdfLinks, siteOf,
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

const WILEY = 'https://pathsocjournals.onlinelibrary.wiley.com/doi/epdf/10.1002/path.70120';
const fromLinks = (links, extra = {}) => candidatesFromPage({url: WILEY, citation: [], alternates: [], links, ...extra}, own);

test('a reader page without declared PDFs offers its own labelled PDF download link (Wiley epdf)', () => {
  const found = fromLinks([
    {href: '/doi/epdf/10.1002/path.70120', text: ['Read online']},
    {href: 'https://pathsocjournals.onlinelibrary.wiley.com/doi/pdfdirect/10.1002/path.70120?download=true', text: ['PDF • 9.9 MB']},
  ]);
  assert.deepEqual(found.map(c => [c.url, c.source, c.filename, c.pageUrl]), [
    ['https://pathsocjournals.onlinelibrary.wiley.com/doi/pdfdirect/10.1002/path.70120?download=true', 'page', 'path.70120.pdf', WILEY],
  ]);
  // Offered both ways, the plain link is kept and listed once.
  assert.deepEqual(fromLinks([
    {href: '/doi/pdfdirect/10.1002/path.70120?download=true', text: ['PDF • 9.9 MB']},
    {href: '/doi/pdfdirect/10.1002/path.70120#top', text: ['Download PDF']},
  ]).map(c => c.url), ['https://pathsocjournals.onlinelibrary.wiley.com/doi/pdfdirect/10.1002/path.70120']);
});

test('generic "Download PDF" buttons and PDF paths count; other sites, the reader itself and supplements do not', () => {
  const page = 'https://www.journal.example/article/5';
  const check = links => candidatesFromPage({url: page, links}, own).map(c => c.url);
  assert.deepEqual(check([{href: 'https://cdn.journal.example/get?id=5', text: ['Download PDF']}]), ['https://cdn.journal.example/get?id=5']);
  assert.deepEqual(check([{href: '/action/showPdf?doi=5', text: ['Full text']}]), ['https://www.journal.example/action/showPdf?doi=5']);
  assert.deepEqual(check([{href: '/content/5.pdf', text: 'Article'}, {href: '/doi/pdf/5', text: []}]),
    ['https://www.journal.example/content/5.pdf', 'https://www.journal.example/doi/pdf/5']);
  // Labelled buttons are listed before bare PDF paths.
  assert.deepEqual(check([{href: '/content/5.pdf', text: ['Article']}, {href: '/dl/5', text: ['download pdf (2.1 MB)']}]),
    ['https://www.journal.example/dl/5', 'https://www.journal.example/content/5.pdf']);
  assert.deepEqual(check([
    {href: 'https://other.example/5.pdf', text: ['PDF']},             // another site
    {href: 'https://journal.example.evil.test/5.pdf', text: ['PDF']}, // look-alike host
    {href: 'http://127.0.0.1:8421/api/papers/x/pdf', text: ['PDF']}, // PaperDesk itself
    {href: page + '#pdf', text: ['PDF']},                             // the page itself
    {href: 'javascript:void(0)', text: ['Download PDF']},
    {href: '/doi/epdf/5', text: ['PDF']},                             // the HTML reader
    {href: '/doi/suppl/5/file/appendix.pdf', text: ['PDF']},          // supplement
    {href: '/content/5-s1.pdf', text: ['Supplementary PDF']},
    {href: '/article/6', text: ['PDF tools for authors']},            // mentions PDF, is not the file
  ]), []);
  assert.equal(siteOf('pathsocjournals.onlinelibrary.wiley.com'), 'wiley.com');
  assert.equal(siteOf('www.journals.ac.uk'), 'journals.ac.uk');
});

test('declared metadata takes priority over anchors, and the limit holds', () => {
  const links = [{href: '/doi/pdfdirect/10.1002/path.70120', text: ['PDF']}];
  assert.deepEqual(fromLinks(links, {citation: ['/doi/pdf/declared']}).map(c => c.url), ['https://pathsocjournals.onlinelibrary.wiley.com/doi/pdf/declared']);
  assert.deepEqual(fromLinks(links, {alternates: ['/alt.pdf']}).map(c => c.url), ['https://pathsocjournals.onlinelibrary.wiley.com/alt.pdf']);
  assert.equal(fromLinks(['1', '2', '3', '4', '5'].map(n => ({href: `/files/${n}.pdf`, text: ['PDF']}))).length, 3);
});

test('the in-page reader collects only anchors that mention PDF, with their text, aria-label and title', () => {
  const anchor = (href, text, attrs = {}) => ({href, textContent: text, getAttribute: name => attrs[name] ?? null});
  const anchors = [anchor(WILEY.replace('epdf', 'pdfdirect') + '?download=true', '\n PDF • 9.9 MB '), anchor('https://x.example/about', 'About'),
    anchor('https://x.example/dl', '', {'aria-label': 'Download PDF'})];
  globalThis.location = {href: WILEY};
  globalThis.document = {contentType: 'text/html', querySelectorAll: selector => (selector === 'a[href]' ? anchors : [])};
  try {
    const page = readDeclaredPdfLinks();
    assert.deepEqual(page.links, [{href: anchors[0].href, text: ['PDF • 9.9 MB']}, {href: 'https://x.example/dl', text: ['Download PDF']}]);
    assert.deepEqual(page.citation, []);
    assert.deepEqual(candidatesFromPage(page, own).map(c => c.url), [anchors[0].href]);
  } finally {
    delete globalThis.document;
    delete globalThis.location;
  }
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

test('a paper page passes its declared authors in order, trimmed (PD-EXT-001)', () => {
  const page = {url: 'https://journal.example/article/7', citation: ['/article/7.pdf'], authors: ['  Ann\n Lee ', '', 'Bo Chen', 7]};
  assert.deepEqual(candidatesFromPage(page, own)[0].authors, ['Ann Lee', 'Bo Chen', '7']);
  assert.deepEqual(candidatesFromPage({...page, authors: undefined}, own)[0].authors, []);
});
