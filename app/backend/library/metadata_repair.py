"""Crossref, the library's one external service: literature discovery and title-only metadata repair.

Both are local preview -> explicit Send -> result. Discovery previews live in the data directory's request previews
(`ctx.previews`, engine 'discovery'); pending repair batches (preview -> run -> review -> apply) in
`ctx.repair_batches`. The web endpoints are in library/routes.py."""
import asyncio
import re
import secrets
import time
import unicodedata
from difflib import SequenceMatcher

import httpx

from backend.shared.errors import Busy, InvalidInput, PreconditionFailed, UpstreamFailed
from backend.library import rules as library_rules

ENDPOINT = 'https://api.crossref.org/works'
FIELDS = ('doi', 'year', 'journal')


def discovery_preview(ctx, body):
    """Remember the reviewed search words for one explicit Send; returns the token and the exact endpoint."""
    q = body.get('query')
    if not isinstance(q, str) or not q.strip() or len(q) > 500:
        raise InvalidInput('请输入 1–500 个字符的搜索词')
    q = q.strip()
    for key in list(ctx.previews):
        if ctx.previews[key]['expires'] < time.time():
            ctx.previews.pop(key, None)
    if len(ctx.previews) >= 100:
        raise Busy('待确认请求过多，请关闭旧预览后重试')
    token = secrets.token_urlsafe(28)
    ctx.previews[token] = {'engine': 'discovery', 'query': q, 'expires': time.time()+900}
    return {'token': token, 'query': q, 'endpoint': ENDPOINT}


async def discovery_run(ctx, body):
    """Send the previewed search words (only them) to Crossref after the explicit approval; up to 12 works."""
    item = ctx.previews.get(body.get('token', ''))
    if not item or item.get('engine') != 'discovery' or item['expires'] < time.time():
        raise InvalidInput('搜索预览已过期，请重新准备')
    if body.get('approval') not in {'Send', 'I approve submission'}:
        raise PreconditionFailed('请核对完整搜索词后点击 Send')
    ctx.previews.pop(body['token'], None)
    q = item['query']
    if not q.strip():
        return []
    try:
        async with httpx.AsyncClient(timeout=25, trust_env=False, follow_redirects=False) as client:
            r = await client.get(ENDPOINT, params={'query.bibliographic': q, 'rows': 12}, headers={'User-Agent': 'PaperDeskLocal/0.1 (local literature search)'})
            r.raise_for_status()
            items = r.json()['message']['items']
    except Exception:
        raise UpstreamFailed('Crossref 暂时无法访问，请稍后重试；本地文献库仍可使用')
    return [{'title': (i.get('title') or ['Untitled'])[0], 'authors': library_rules.authors_from_source(a.get('name') or ' '.join([a.get('given', ''), a.get('family', '')]) for a in i.get('author', [])), 'year': str((i.get('published', {}).get('date-parts') or [['']])[0][0]), 'doi': i.get('DOI', ''), 'journal': (i.get('container-title') or [''])[0], 'url': i.get('URL', '')} for i in items]


def normalized(value):
    return re.sub(r'[^\w]+', '', unicodedata.normalize('NFKC', value).casefold())


def candidate(item, title):
    name = (item.get('title') or [''])[0]
    dates = item.get('published') or item.get('published-print') or item.get('published-online') or {}
    year = str((dates.get('date-parts') or [['']])[0][0])
    return dict(title=name, doi=item.get('DOI', ''), year=year,
                journal=(item.get('container-title') or [''])[0],
                similarity=round(SequenceMatcher(None, normalized(title), normalized(name)).ratio(), 4))


def get_preview(ctx, body, stage):
    item = ctx.repair_batches.get(body.get('token', ''))
    if not item or item['expires'] < time.time() or item['stage'] != stage:
        raise InvalidInput('预览已过期或已使用，请重新预览')
    return item


def preview(ctx, body):
    previews = ctx.repair_batches
    ids = body.get('ids')
    if not isinstance(ids, list) or not ids or len(ids) > 50 or not all(isinstance(pid, str) for pid in ids):
        raise InvalidInput('每批请选择 1–50 篇文献')
    with ctx.connect() as c:
        rows = [dict(r) for pid in dict.fromkeys(ids) for r in c.execute('SELECT id,title,doi,year,journal FROM papers WHERE id=?', (pid,))]
    rows = [r for r in rows if any(not r[k].strip() for k in FIELDS)]
    if not rows:
        raise InvalidInput('所选文献没有待补全字段')
    for key in list(previews):
        if previews[key]['expires'] < time.time():
            previews.pop(key, None)
    if len(previews) >= 30:
        raise Busy('待确认批次过多，请稍后重试')
    token = secrets.token_urlsafe(28)
    previews[token] = dict(rows=rows, expires=time.time()+1800, stage='preview')
    return dict(token=token, endpoint=ENDPOINT, titles=[r['title'] for r in rows], count=len(rows))


async def run(ctx, body):
    item = get_preview(ctx, body, 'preview')
    if body.get('approval') not in {'Send', 'I approve submission'}:
        raise PreconditionFailed('请先核对完整标题列表，再点击 Send')
    item['stage'] = 'running'
    results = []
    # Query strings contain exactly the reviewed title. IDs, DOI, authors,
    # notes and PDF text stay local. Never follow redirects to another host.
    async with httpx.AsyncClient(timeout=25, trust_env=False, follow_redirects=False) as client:
        for row in item['rows']:
            response = None
            try:
                response = await client.get(ENDPOINT, params={'query.title': row['title'], 'rows': 3,
                    'select': 'DOI,title,published,container-title'}, headers={'User-Agent': 'PaperDeskLocal/0.1'})
                response.raise_for_status()
                choices = sorted([candidate(i, row['title']) for i in response.json()['message']['items']], key=lambda i: i['similarity'], reverse=True)
                best = choices[0] if choices else None
                safe = bool(best and best['doi'] and best['similarity'] >= .92 and
                    (len(choices) == 1 or best['similarity'] - choices[1]['similarity'] >= .03) and
                    (not row['doi'].strip() or row['doi'].casefold().strip() == best['doi'].casefold()))
                results.append(dict(id=row['id'], title=row['title'], before=row, candidate=best,
                                    eligible=safe, reason='' if safe else '候选不够确定，请手工核对'))
            except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError):
                results.append(dict(id=row['id'], title=row['title'], before=row, candidate=None, eligible=False, reason='Crossref 查询失败，可重新预览并重试'))
            if response is not None and response.status_code == 429:
                results.extend(dict(id=r['id'], title=r['title'], before=r, candidate=None, eligible=False, reason='达到请求限额，请稍后重试') for r in item['rows'][len(results):])
                break
            await asyncio.sleep(.2)
    item.update(stage='review', results=results, expires=time.time()+3600)
    return dict(token=body['token'], results=results)


def apply(ctx, body):
    item = get_preview(ctx, body, 'review')
    ids = body.get('ids')
    if not isinstance(ids, list) or not all(isinstance(pid, str) for pid in ids):
        raise InvalidInput('请选择已核对的候选')
    eligible = {r['id']: r for r in item['results'] if r['eligible']}
    if any(pid not in eligible for pid in ids):
        raise InvalidInput('存在需要手工核对的候选')
    updated, stale = 0, 0
    with ctx.lock, ctx.connect() as c:
        for pid in dict.fromkeys(ids):
            r = eligible[pid]
            current = c.execute('SELECT title,doi,year,journal FROM papers WHERE id=?', (pid,)).fetchone()
            if not current or any(current[k] != r['before'][k] for k in ('title', *FIELDS)):
                stale += 1
                continue
            values = {k: r['candidate'][k] for k in FIELDS if not current[k].strip() and r['candidate'][k]}
            if values:
                c.execute('UPDATE papers SET '+','.join(k+'=?' for k in values)+',updated=? WHERE id=?', [*values.values(), time.time(), pid])
                updated += 1
    item['stage'] = 'applied'
    return dict(updated=updated, stale=stale)
