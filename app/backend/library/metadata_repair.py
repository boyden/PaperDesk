"""Literature discovery and multi-source metadata repair.

A deliberate search/query action executes once. Metadata candidates remain in
`ctx.repair_batches` for separate, conditional application; discovery is stateless.
The web endpoints are in library/routes.py.

Authors (PD-LIB-016, HOF-20261122-023): a paper is an author target when it has no authors, when it has exactly one
author and a DOI (one name may be only the first author of an incomplete import). The reliable list (Crossref by DOI with matching DOI, title and
authors; without a DOI the clue-selected arXiv / DBLP / preprint API) goes through `rules.author_completion`: only a
'complete' result (every stored name found in order; missing names added, stored spellings kept) can be saved, after
the user's review, and only while the stored authors are still the ones previewed. 'same' changes nothing; 'conflict'
(a stored name the reliable list does not have, possibly a manual edit) is shown but never written."""
import asyncio
import re
import secrets
import time
import unicodedata
from difflib import SequenceMatcher
from urllib.parse import quote
from xml.etree import ElementTree

import httpx

from backend.shared.errors import Busy, InvalidInput, UpstreamFailed
from backend.library import rules as library_rules
from backend.library import service as library_service

ENDPOINT = 'https://api.crossref.org/works'
FIELDS = ('doi', 'year', 'journal')
ARXIV_ENDPOINT = 'https://export.arxiv.org/api/query'
DBLP_ENDPOINT = 'https://dblp.org/search/publ/api'
PREPRINT_ENDPOINT = 'https://api.biorxiv.org/details'
ARXIV_ID = re.compile(r'(?:arxiv\s*:\s*|arxiv\.org/(?:abs|pdf)/|10\.48550/arxiv\.)(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?/\d{7}(?:v\d+)?)', re.I)
DOI_IN_TEXT = re.compile(r'10\.\d{4,9}/[-._;()/:A-Z0-9]+', re.I)
CONFERENCE_HINT = re.compile(r'\b(proceedings|conference|conf\.?|cvpr|iccv|eccv|miccai|neurips|nips|icml|iclr|aaai|ijcai|acl|emnlp|naacl|midl|wacv)\b', re.I)


async def discover(ctx, body):
    """One explicit search sends only its bound input words to Crossref."""
    q = body.get('query')
    if not isinstance(q, str) or not q.strip() or len(q) > 500:
        raise InvalidInput('请输入 1–500 个字符的搜索词')
    q = q.strip()
    try:
        async with httpx.AsyncClient(timeout=25, trust_env=False, follow_redirects=False) as client:
            response = await client.get(ENDPOINT, params={'query.bibliographic': q, 'rows': 12},
                                        headers={'User-Agent': 'PaperDeskLocal/0.1 (local literature search)'})
            response.raise_for_status()
            items = response.json()['message']['items']
            return [{'title': (i.get('title') or ['Untitled'])[0],
                     'authors': library_rules.authors_from_source(a.get('name') or ' '.join([a.get('given', ''), a.get('family', '')]) for a in i.get('author', [])),
                     'year': str((i.get('published', {}).get('date-parts') or [['']])[0][0]),
                     'doi': i.get('DOI', ''), 'journal': (i.get('container-title') or [''])[0], 'url': i.get('URL', '')} for i in items]
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        raise UpstreamFailed('Crossref 暂时无法访问，请稍后重试；本地文献库仍可使用')


def normalized(value):
    return re.sub(r'[^\w]+', '', unicodedata.normalize('NFKC', value).casefold())


def candidate(item, title):
    name = (item.get('title') or [''])[0]
    dates = item.get('published') or item.get('published-print') or item.get('published-online') or {}
    year = str((dates.get('date-parts') or [['']])[0][0])
    authors = library_rules.authors_from_source(
        ' '.join(filter(None, (a.get('given', ''), a.get('family', '')))) or a.get('name', '')
        for a in item.get('author', []) if isinstance(a, dict)
    )
    return dict(title=name, doi=item.get('DOI', ''), year=year, authors=authors,
                journal=(item.get('container-title') or [''])[0],
                similarity=round(SequenceMatcher(None, normalized(title), normalized(name)).ratio(), 4))


def _missing_authors(value):
    return not library_rules.author_names(value)


def _author_target(row):
    return _missing_authors(row['authors']) or bool(row.get('check_authors'))


def _standard_gap(row):
    """DOI, year or venue to fill."""
    return any(not str(row[k] or '').strip() for k in FIELDS)


AUTHOR_REASONS = {'same': '作者与可靠题录一致，无需修改',
                  'conflict': '现有作者与可靠题录不一致（可能经过人工修改），不会自动替换；可在作者列表中手动核对'}


def _completed(row, found):
    """(candidate with its completion against the stored list, reason) — see the module docstring."""
    if not found:
        return None, ''
    completion = library_rules.author_completion(row['authors'], found['authors'])
    result = dict(found, status=completion['status'], proposed=completion['proposed'], added=completion['added'])
    result['eligible'] = completion['status'] == 'complete'
    return result, AUTHOR_REASONS.get(completion['status'], '')


def _normalize_doi(value):
    return library_rules.doi_key(value)


def _author_lookup_plan(row, source_urls):
    """Choose metadata-only API lookups for an author gap; never opens or reads a PDF."""
    clues = ' '.join(str(value) for value in ([row.get('title', ''), row.get('journal', '')] + list(source_urls)) if value).strip()
    plan = []
    arxiv = ARXIV_ID.search(clues)
    if arxiv or re.search(r'arxiv\.org|\barxiv\b', clues, re.I):
        plan.append({'source': 'arXiv', 'kind': 'arxiv', 'query': arxiv.group(1) if arxiv else row['title']})
    preprint_server = 'medrxiv' if re.search(r'medrxiv', clues, re.I) else 'biorxiv' if re.search(r'biorxiv', clues, re.I) else ''
    if preprint_server:
        doi_match = DOI_IN_TEXT.search(clues)
        if doi_match:
            plan.append({'source': preprint_server, 'kind': 'preprint', 'server': preprint_server,
                         'query': doi_match.group(0).rstrip('.,;)')})
    if re.search(r'dblp\.org', clues, re.I) or CONFERENCE_HINT.search(row.get('journal', '')):
        plan.append({'source': 'DBLP', 'kind': 'dblp', 'query': row['title']})
    return plan


def _crossref_candidate(message, row):
    doi = _normalize_doi(message.get('DOI', ''))
    requested = _normalize_doi(row.get('doi', ''))
    title_match = candidate(message, row['title'])
    exact = bool(requested and doi == requested)
    title_match['similarity'] = round(SequenceMatcher(None, normalized(row['title']), normalized(title_match['title'])).ratio(), 4)
    title_match['eligible'] = exact and title_match['similarity'] >= .92 and bool(title_match['authors'])
    title_match['reason'] = '' if title_match['eligible'] else 'DOI、题名或作者列表未能同时确认'
    title_match['source'] = 'Crossref（DOI）'
    return title_match


async def _author_candidate(client, source, row):
    """Query one clue-selected source. A miss/ambiguous result returns None so the caller can try the next source."""
    try:
        if source['kind'] == 'arxiv':
            query = source['query']
            params = {'id_list': query} if ARXIV_ID.fullmatch(query) else {'search_query': 'ti:"' + query + '"', 'max_results': 5}
            response = await client.get(ARXIV_ENDPOINT, params=params, headers={'User-Agent': 'PaperDeskLocal/0.1'})
            response.raise_for_status()
            root = ElementTree.fromstring(response.text)
            entries = []
            for entry in root.findall('{http://www.w3.org/2005/Atom}entry'):
                title = ' '.join((entry.findtext('{http://www.w3.org/2005/Atom}title') or '').split())
                authors = library_rules.authors_from_source(a.findtext('{http://www.w3.org/2005/Atom}name') or '' for a in entry.findall('{http://www.w3.org/2005/Atom}author'))
                identifier = ARXIV_ID.search(entry.findtext('{http://www.w3.org/2005/Atom}id') or '')
                entries.append(dict(title=title, authors=authors, doi='', year='', journal='arXiv', source='arXiv',
                                    identifier=identifier.group(1) if identifier else ''))
        elif source['kind'] == 'dblp':
            response = await client.get(DBLP_ENDPOINT, params={'q': source['query'], 'format': 'json', 'h': 5}, headers={'User-Agent': 'PaperDeskLocal/0.1'})
            response.raise_for_status()
            hits = response.json().get('result', {}).get('hits', {}).get('hit', [])
            if isinstance(hits, dict):
                hits = [hits]
            entries = []
            for hit in hits:
                info = hit.get('info', {})
                raw_authors = info.get('authors', {}).get('author', [])
                if isinstance(raw_authors, (str, dict)):
                    raw_authors = [raw_authors]
                names = [a.get('text', '') if isinstance(a, dict) else str(a) for a in raw_authors]
                entries.append(dict(title=info.get('title', ''), authors=library_rules.authors_from_source(names),
                                    doi=info.get('doi', ''), year=str(info.get('year', '')),
                                    journal=info.get('venue', ''), source='DBLP'))
        elif source['kind'] == 'preprint':
            url = f"{PREPRINT_ENDPOINT}/{source['server']}/{quote(source['query'], safe='/')}/na/json"
            response = await client.get(url, headers={'User-Agent': 'PaperDeskLocal/0.1'})
            response.raise_for_status()
            records = response.json().get('collection', [])
            entries = []
            for item in records:
                authors = item.get('authors', '')
                names = authors.split(';') if isinstance(authors, str) else authors
                date = str(item.get('date', ''))
                entries.append(dict(title=item.get('title', ''), authors=library_rules.authors_from_source(names),
                                    doi=item.get('doi', ''), year=date[:4], journal=source['server'], source=source['server'],
                                    lookup_doi=source['query']))
        else:
            return None
        if source['kind'] == 'arxiv' and ARXIV_ID.fullmatch(source['query']):
            entries = [entry for entry in entries if entry.get('identifier') and entry['identifier'].casefold() == source['query'].casefold()]
        if source['kind'] == 'preprint':
            entries = [entry for entry in entries if _normalize_doi(entry.get('doi')) == _normalize_doi(entry.get('lookup_doi'))]
        ranked = sorted(((SequenceMatcher(None, normalized(row['title']), normalized(item['title'])).ratio(), item) for item in entries if item.get('authors')),
                        key=lambda pair: pair[0], reverse=True)
        if not ranked or ranked[0][0] < .92 or (len(ranked) > 1 and ranked[0][0] - ranked[1][0] < .03):
            return None
        score, result = ranked[0]
        result['similarity'] = round(score, 4)
        result['eligible'] = True
        result['reason'] = ''
        return result
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError, ElementTree.ParseError):
        return None


def _review_batch(ctx, body):
    item = ctx.repair_batches.get(body.get('token', ''))
    if not item or item['expires'] < time.time() or item['stage'] != 'review':
        raise InvalidInput('候选已过期或不可用，请重新查询')
    return item


def _prepare_batch(ctx, body):
    # Read and register atomically with deletion; provider awaits remain outside this lock.
    with ctx.lock:
        previews = ctx.repair_batches
        ids = body.get('ids')
        if not isinstance(ids, list) or not ids or len(ids) > 50 or not all(isinstance(pid, str) for pid in ids):
            raise InvalidInput('每批请选择 1–50 篇文献')
        with ctx.connect() as c:
            rows = [dict(r) for pid in dict.fromkeys(ids) for r in c.execute('SELECT id,title,authors,doi,year,journal FROM papers WHERE id=?', (pid,))]
            for row in rows:
                row['authors_raw'] = row.get('authors')
                row['authors'] = library_rules.author_names(row.get('authors'))
                current = library_service.paper_source(c, row['id'])
                row['source_urls'] = [current['url']] if current and current['kind'] == 'web' else []
                row['check_authors'] = len(row['authors']) == 1 and bool(str(row['doi'] or '').strip())
        rows = [r for r in rows if _standard_gap(r) or _author_target(r)]
        if not rows:
            raise InvalidInput('所选文献没有待补全字段')
        for key in list(previews):
            if previews[key]['expires'] < time.time():
                previews.pop(key, None)
        if len(previews) >= 30:
            raise Busy('待确认批次过多，请稍后重试')
        for row in rows:
            row['author_lookups'] = _author_lookup_plan(row, row['source_urls']) if _author_target(row) and not str(row['doi'] or '').strip() else []
        token = secrets.token_urlsafe(28)
        previews[token] = dict(rows=rows, expires=time.time()+1800, stage='running')
        return token, previews[token]


def _query_details(token, item):
    rows = item['rows']
    requests = []
    for row in rows:
        if str(row['doi'] or '').strip() and (_standard_gap(row) or _author_target(row)):
            requests.append(dict(paper_id=row['id'], title=row['title'], source='Crossref（DOI 精确查询）', query=str(row['doi'] or '').strip()))
        elif _standard_gap(row):
            requests.append(dict(paper_id=row['id'], title=row['title'], source='Crossref（标题查询）', query=row['title']))
        for lookup in row['author_lookups']:
            requests.append(dict(paper_id=row['id'], title=row['title'], source=lookup['source'], query=lookup['query']))
    unresolved_authors = [dict(paper_id=r['id'], title=r['title']) for r in rows
                          if _author_target(r) and not str(r['doi'] or '').strip() and not r['author_lookups']]
    return dict(token=token, endpoint=ENDPOINT, titles=[r['title'] for r in rows], requests=requests,
                unresolved_authors=unresolved_authors, count=len(rows))


async def query(ctx, body):
    token, item = _prepare_batch(ctx, body)
    results = []
    crossref_limited = False
    # Send only this selection's titles, DOI values, or API identifiers. Authors, notes and PDF text stay local.
    async with httpx.AsyncClient(timeout=25, trust_env=False, follow_redirects=False) as client:
        for row in list(item['rows']):
            if row['id'] not in {current['id'] for current in item['rows']}:
                continue
            response = None
            best, safe = None, False
            author_candidate, author_reason = None, ''
            standard_reason = ''
            try:
                missing_standard = _standard_gap(row)
                if str(row['doi'] or '').strip() and (missing_standard or _author_target(row)):
                    if not crossref_limited:
                        response = await client.get(ENDPOINT + '/' + quote(str(row['doi'] or '').strip(), safe=''), headers={'User-Agent': 'PaperDeskLocal/0.1'})
                        if response.status_code == 429:
                            crossref_limited = True
                        response.raise_for_status()
                        message = response.json().get('message', {})
                        exact_candidate = _crossref_candidate(message, row)
                        best = exact_candidate
                        safe = bool(missing_standard and exact_candidate['doi'] and exact_candidate['similarity'] >= .92 and
                                    _normalize_doi(exact_candidate['doi']) == _normalize_doi(row['doi']))
                        if _author_target(row):
                            author_candidate, author_reason = _completed(row, exact_candidate if exact_candidate['eligible'] else None)
                            if not author_candidate:
                                author_reason = exact_candidate['reason']
                    elif _author_target(row):
                        author_reason = 'Crossref 达到请求限额；作者保持不变，请稍后重试'
                elif missing_standard:
                    if not crossref_limited:
                        try:
                            response = await client.get(ENDPOINT, params={'query.title': row['title'], 'rows': 3,
                                'select': 'DOI,title,published,container-title'}, headers={'User-Agent': 'PaperDeskLocal/0.1'})
                            if response.status_code == 429:
                                crossref_limited = True
                            response.raise_for_status()
                            choices = sorted([candidate(i, row['title']) for i in response.json()['message']['items']], key=lambda i: i['similarity'], reverse=True)
                            best = choices[0] if choices else None
                            safe = bool(best and best['doi'] and best['similarity'] >= .92 and
                                (len(choices) == 1 or best['similarity'] - choices[1]['similarity'] >= .03) and
                                not str(row['doi'] or '').strip())
                        except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError):
                            best, safe = None, False
                            standard_reason = 'Crossref 查询失败或限流；这些字段未确认'
                    else:
                        best, safe = None, False
                        standard_reason = 'Crossref 达到请求限额；这些字段未确认'
                if _author_target(row) and not str(row['doi'] or '').strip():
                    for lookup in row.get('author_lookups', []):
                        author_candidate = await _author_candidate(client, lookup, row)
                        if author_candidate:
                            break
                    author_candidate, author_reason = _completed(row, author_candidate)
                    if not author_candidate:
                        author_reason = '没有明确的适用来源线索，或适用 API 未返回唯一匹配；作者保持不变'
                results.append(dict(id=row['id'], title=row['title'], before=row, candidate=best,
                                    eligible=safe, reason='' if safe else (standard_reason or ('候选不够确定，请手工核对' if missing_standard else '')),
                                    author_candidate=author_candidate, authors_eligible=bool(author_candidate and author_candidate['eligible']),
                                    author_source=(author_candidate or {}).get('source', ''), author_reason=author_reason))
            except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError):
                results.append(dict(id=row['id'], title=row['title'], before=row, candidate=None, eligible=False,
                                    reason='Crossref 查询失败，可重试', author_candidate=None,
                                    authors_eligible=False, author_source='', author_reason='查询失败或未能确认，作者保持不变'))
            await asyncio.sleep(.2)
    with ctx.lock:
        if ctx.repair_batches.get(token) is not item:
            raise InvalidInput('查询对象已删除或批次已过期')
        remaining = {row['id'] for row in item['rows']}
        results = [row for row in results if row['id'] in remaining]
        item.update(stage='review', results=results, expires=time.time()+3600)
        return {**_query_details(token, item), 'results': results}


def apply(ctx, body):
    ids = body.get('ids')
    if not isinstance(ids, list) or not all(isinstance(pid, str) for pid in ids):
        raise InvalidInput('请选择已核对的候选')
    ids = list(dict.fromkeys(ids))
    with ctx.lock:
        item = _review_batch(ctx, body)
        eligible = {r['id']: r for r in item['results'] if r['authors_eligible'] or r['eligible']}
        if any(pid not in eligible for pid in ids):
            raise InvalidInput('存在需要手工核对的候选')
        confirmed = item.get('applied', {})
        outcomes = {}
        with ctx.connect() as c:
            c.execute('BEGIN IMMEDIATE')
            for pid in ids:
                if pid in confirmed:
                    continue
                r = eligible[pid]
                current = c.execute('SELECT title,authors,doi,year,journal FROM papers WHERE id=?', (pid,)).fetchone()
                if not current or any(current[k] != (r['before']['authors_raw'] if k == 'authors' else r['before'][k]) for k in ('title', *FIELDS, 'authors')):
                    outcomes[pid] = 'stale'
                    continue
                values = {k: r['candidate'][k] for k in FIELDS if r['eligible'] and not str(current[k] or '').strip() and r['candidate'] and r['candidate'][k]}
                if r['authors_eligible']:
                    # The frozen authors baseline still matches; keep the existing spellings.
                    values['authors'] = library_rules.encode_authors(r['author_candidate']['proposed'])
                if 'journal' in values:
                    values.update(journal_provenance='manual', journal_candidate='')
                if values:
                    c.execute('UPDATE papers SET '+','.join(k+'=?' for k in values)+',updated=? WHERE id=?', [*values.values(), time.time(), pid])
                outcomes[pid] = 'updated' if values else 'unchanged'
        # Record only after the database commit. A lost response can reuse this
        # batch's confirmation without consuming the other selected candidates.
        confirmed.update(outcomes)
        item['applied'] = confirmed
        updated_ids = [pid for pid in ids if confirmed[pid] == 'updated']
        stale_ids = [pid for pid in ids if confirmed[pid] == 'stale']
        return dict(updated=len(updated_ids), stale=len(stale_ids), updated_ids=updated_ids,
                    stale_ids=stale_ids, processed_ids=ids)


def forget_paper(ctx, pid):
    """After paper deletion commits, remove its query copies without renewing the batch."""
    with ctx.lock:
        for token, item in list(ctx.repair_batches.items()):
            item['rows'] = [row for row in item.get('rows', []) if row.get('id') != pid]
            if 'results' in item:
                item['results'] = [row for row in item['results'] if row.get('id') != pid]
            item.get('applied', {}).pop(pid, None)
            if not item['rows']:
                ctx.repair_batches.pop(token, None)
