"""按 DOI 查找关键词 (PD-LIB-017, HOF-20261123-004): the user's explicit lookup of one paper's article keywords by its
stored DOI. Local preview of the exact requests (only the DOI leaves) -> explicit Send -> candidates grouped by source
and kind -> the user ticks some -> they are appended to papers.keywords, only while the stored keywords and DOI are
still the previewed ones. Nothing is sent when a page loads; nothing is written without that last confirmation.

Sources and fields (checked against each source's documentation and real responses, HOF-20261123-004 r1):
- PubMed (NCBI E-utilities): esearch `"<doi>"[doi]` -> PMIDs, then efetch XML of those PMIDs. Only
  MedlineCitation/KeywordList[@Owner="NOTNLM"] is read: NLM documents it as author keywords supplied by the publisher.
  Other owners (NLM, NASA, KIE, PIP, HHS, NLM-AUTO: indexer or partner terms) and MeSH headings (NLM's controlled
  subject headings) are not article keywords; they are only counted. The record's own DOI is its PubmedData
  ArticleIdList / ELocationID, never a DOI from its reference list.
- DataCite REST (/dois/<doi>): `subjects` are "subject, keyword, classification code or key phrase". An entry with a
  subjectScheme / schemeUri / valueUri / classificationCode is a classification (arXiv categories, OECD FOS, ...) and is
  only counted; a free-text entry is offered as a separate kind (自由主题词), never as an author keyword, and is not
  ticked by default, because DataCite does not say whether the depositor meant a keyword or a subject.
- Not used: Crossref `subject` (journal-level categories), OpenAlex keywords/topics (machine-assigned), Europe PMC
  keywordList (its documentation does not say which keyword owners it merges; its MEDLINE records are PubMed's).
A candidate is offered only when the returned record's DOI equals the looked-up DOI (rules.doi_key). A returned title
that differs from the stored one (similarity < 0.92, as metadata repair) is shown, and its keywords are not ticked by
default; a short alias title stays the user's choice."""
import asyncio
import secrets
import time
from difflib import SequenceMatcher
from urllib.parse import quote, urlencode
from xml.etree import ElementTree

import httpx

from backend.shared.errors import Busy, Conflict, InvalidInput, NotFound, PreconditionFailed
from backend.library import records
from backend.library import rules as library_rules
from backend.library.metadata_repair import normalized

ESEARCH = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi'
EFETCH = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi'
DATACITE = 'https://api.datacite.org/dois/'
HEADERS = {'User-Agent': 'PaperDeskLocal/0.1 (local literature manager)'}
ENGINE = 'doi-keywords'
TITLE_MATCH = .92
MAX_PMIDS = 5
SOURCES = ('pubmed', 'datacite')
SOURCE_NAMES = {'pubmed': 'PubMed（NCBI E-utilities）', 'datacite': 'DataCite'}
# kind -> whether it is an author keyword (ticked by default when the title also matches)
KINDS = {'author_keywords': True, 'free_subjects': False}


def _esearch_url(doi):
    return ESEARCH + '?' + urlencode({'db': 'pubmed', 'term': '"' + doi + '"[doi]', 'retmode': 'json', 'retmax': MAX_PMIDS, 'tool': 'PaperDeskLocal'})


def _efetch_url(pmids):
    return EFETCH + '?' + urlencode({'db': 'pubmed', 'id': ','.join(pmids), 'retmode': 'xml', 'tool': 'PaperDeskLocal'})


def _datacite_url(doi):
    return DATACITE + quote(doi, safe='')


def _prune(ctx):
    now = time.time()
    for key in list(ctx.previews):
        if ctx.previews[key]['expires'] < now:
            ctx.previews.pop(key, None)


def preview(ctx, pid):
    """The exact requests Send will make for this paper's stored DOI; nothing is sent here."""
    paper = ctx.paper(pid)
    stored = str(paper.get('doi') or '').strip()
    if not stored:
        raise InvalidInput('这篇文献还没有 DOI；请先填写并保存 DOI，再查找关键词')
    doi = library_rules.doi_key(stored)
    if not library_rules.valid_doi(doi):
        raise InvalidInput('DOI 格式无效（应形如 10.1000/xyz）；请先修正并保存 DOI')
    keywords = library_rules.term_values(paper.get('keywords'))
    _prune(ctx)
    if len(ctx.previews) >= 100:
        raise Busy('待确认请求过多，请关闭旧预览后重试')
    token = secrets.token_urlsafe(28)
    ctx.previews[token] = {'engine': ENGINE, 'stage': 'preview', 'paper_id': pid, 'doi': doi, 'stored_doi': stored,
                           'title': paper.get('title') or '', 'keywords': keywords, 'expires': time.time() + 900}
    return {'token': token, 'doi': doi, 'keywords': keywords, 'requests': [
        {'source': SOURCE_NAMES['pubmed'], 'url': _esearch_url(doi), 'then': _efetch_url(['PMID']).replace('id=PMID', 'id=<PMID>')},
        {'source': SOURCE_NAMES['datacite'], 'url': _datacite_url(doi), 'then': ''},
    ]}


def _item(ctx, token, stage):
    item = ctx.previews.get(token if isinstance(token, str) else '')
    if not item or item.get('engine') != ENGINE or item['expires'] < time.time() or item['stage'] != stage:
        raise InvalidInput('查找预览已过期或已使用，请重新查找')
    return item


def _text(element):
    return ' '.join(''.join(element.itertext()).split()) if element is not None else ''


def _similarity(stored, found):
    return round(SequenceMatcher(None, normalized(stored), normalized(found)).ratio(), 4) if found else 0.0


def _failure(error):
    if isinstance(error, httpx.TimeoutException):
        return 'timeout'
    if isinstance(error, httpx.HTTPStatusError) and error.response.status_code == 429:
        return 'rate_limited'
    if isinstance(error, httpx.HTTPError):
        return 'network'
    return 'unreadable'


async def _pubmed(client, doi):
    """{'status', 'title', 'groups': {kind: [terms]}, 'excluded': {label: count}} for the PubMed record of this DOI."""
    response = await client.get(_esearch_url(doi), headers=HEADERS)
    response.raise_for_status()
    pmids = [str(p) for p in response.json()['esearchresult'].get('idlist', []) if str(p).isdigit()][:MAX_PMIDS]
    if not pmids:
        return {'status': 'none'}
    await asyncio.sleep(.35)  # NCBI asks for at most 3 requests per second without an API key
    response = await client.get(_efetch_url(pmids), headers=HEADERS)
    response.raise_for_status()
    root = ElementTree.fromstring(response.content)
    matched = []
    for article in root.findall('PubmedArticle'):
        own = {_text(a).casefold() for a in article.findall('PubmedData/ArticleIdList/ArticleId[@IdType="doi"]')}
        own |= {_text(a).casefold() for a in article.findall('MedlineCitation/Article/ELocationID[@EIdType="doi"]')}
        if doi in {library_rules.doi_key(value) for value in own}:
            matched.append(article)
    if not matched:
        return {'status': 'mismatch'}
    if len(matched) > 1:
        return {'status': 'ambiguous'}
    article = matched[0].find('MedlineCitation')
    keywords, other = [], 0
    for group in article.findall('KeywordList'):
        terms = [_text(k) for k in group.findall('Keyword')]
        if group.get('Owner', 'NLM') == 'NOTNLM':
            keywords += terms
        else:
            other += len(terms)
    excluded = {}
    if other:
        excluded['indexer_keywords'] = other
    mesh = len(article.findall('MeshHeadingList/MeshHeading'))
    if mesh:
        excluded['mesh'] = mesh
    return {'status': 'found', 'title': _text(article.find('Article/ArticleTitle')),
            'groups': {'author_keywords': keywords}, 'excluded': excluded}


async def _datacite(client, doi):
    response = await client.get(_datacite_url(doi), headers=HEADERS)
    if response.status_code == 404:
        return {'status': 'none'}
    response.raise_for_status()
    attributes = response.json()['data']['attributes']
    if library_rules.doi_key(attributes.get('doi')) != doi:
        return {'status': 'mismatch'}
    titles = [t for t in attributes.get('titles') or [] if isinstance(t, dict)]
    title = next((t.get('title', '') for t in titles if not t.get('titleType')), titles[0].get('title', '') if titles else '')
    free, classified = [], 0
    for subject in attributes.get('subjects') or []:
        if not isinstance(subject, dict) or not isinstance(subject.get('subject'), str):
            continue
        if any(subject.get(k) for k in ('subjectScheme', 'schemeUri', 'valueUri', 'classificationCode')):
            classified += 1
        else:
            free.append(subject['subject'])
    return {'status': 'found', 'title': ' '.join(str(title).split()), 'groups': {'free_subjects': free},
            'excluded': {'classifications': classified} if classified else {}}


LOOKUPS = {'pubmed': _pubmed, 'datacite': _datacite}


async def _lookup(client, source, doi):
    try:
        return await LOOKUPS[source](client, doi)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, ElementTree.ParseError) as error:
        return {'status': _failure(error)}


def _candidates(item, found):
    """Per source: status, returned title, whether it matches, and the offered terms with their state against the
    stored keywords and the earlier sources ('new' can be ticked; 'existing' and 'repeat' are shown, not offered)."""
    seen = {library_rules.term_key(k) for k in item['keywords']}
    offered, results = set(), []
    for source in SOURCES:
        raw = found[source]
        result = {'source': source, 'name': SOURCE_NAMES[source], 'status': raw['status'], 'title': raw.get('title', ''),
                  'similarity': 0.0, 'title_match': False, 'groups': [], 'excluded': raw.get('excluded', {})}
        if raw['status'] == 'found':
            result['similarity'] = _similarity(item['title'], result['title'])
            result['title_match'] = result['similarity'] >= TITLE_MATCH
            for kind, terms in raw['groups'].items():
                listed, keys = [], set()
                for text in terms:
                    text = ' '.join(str(text).split())
                    key = library_rules.term_key(text)
                    if not text or len(text) > library_rules.MAX_TERM_TEXT or key in keys:
                        continue
                    keys.add(key)
                    state = 'existing' if key in seen else 'repeat' if key in offered else 'new'
                    offered.add(key)
                    listed.append({'id': source + ':' + str(len(listed)) + ':' + kind, 'text': text, 'state': state,
                                   'default': state == 'new' and KINDS[kind] and result['title_match']})
                if listed:
                    result['groups'].append({'kind': kind, 'author_keywords': KINDS[kind], 'terms': listed})
            if not result['groups']:
                result['status'] = 'no_keywords'
        results.append(result)
    return results


async def run(ctx, body):
    """Send only the previewed DOI (and the PMIDs PubMed returns for it) after the explicit approval."""
    item = _item(ctx, body.get('token'), 'preview')
    if body.get('approval') not in {'Send', 'I approve submission'}:
        raise PreconditionFailed('请核对将发送的 DOI 后点击 Send')
    item['stage'] = 'running'
    try:
        async with httpx.AsyncClient(timeout=20, trust_env=False, follow_redirects=False) as client:
            found = dict(zip(SOURCES, await asyncio.gather(*(_lookup(client, s, item['doi']) for s in SOURCES))))
    except BaseException:
        item['stage'] = 'preview'
        raise
    results = _candidates(item, found)
    item.update(stage='review', results=results, expires=time.time() + 1800)
    return {'token': body['token'], 'doi': item['doi'], 'keywords': item['keywords'], 'results': results}


def apply(ctx, body):
    """Append the ticked candidates to the stored keywords, only while keywords and DOI are still the previewed ones."""
    item = _item(ctx, body.get('token'), 'review')
    ids = body.get('ids')
    if not isinstance(ids, list) or not ids or not all(isinstance(i, str) for i in ids):
        raise InvalidInput('请至少勾选一个关键词')
    offered = {term['id']: term['text'] for result in item['results'] for group in result['groups']
               for term in group['terms'] if term['state'] == 'new'}
    if any(i not in offered for i in ids):
        raise InvalidInput('只能添加本次查找列出的新关键词')
    chosen = [offered[i] for i in offered if i in set(ids)]
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        row = c.execute('SELECT doi,keywords FROM papers WHERE id=?', (item['paper_id'],)).fetchone()
        if row is None:
            ctx.previews.pop(body['token'], None)
            raise NotFound('文献不存在')
        current = library_rules.term_values(row['keywords'])
        if current != item['keywords'] or str(row['doi'] or '').strip() != item['stored_doi']:
            ctx.previews.pop(body['token'], None)
            raise Conflict('关键词或 DOI 在查找后已被修改，未添加；请重新查找')
        merged, added = library_rules.merge_terms(current, chosen)
        if added:
            # The one paper write path: term validation and limits, `updated`; a refusal leaves the review open.
            records.update_paper_transaction(c, item['paper_id'], {'keywords': merged, 'expected_fields': {'keywords': current}})
    ctx.previews.pop(body['token'], None)
    return {'added': added, 'keywords': merged}
