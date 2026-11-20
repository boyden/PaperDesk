"""Title-only Crossref lookup. Local preview -> explicit Send -> local review."""
import asyncio
import re
import secrets
import time
import unicodedata
from difflib import SequenceMatcher

import httpx
from fastapi import APIRouter, HTTPException

ENDPOINT = 'https://api.crossref.org/works'
FIELDS = ('doi', 'year', 'journal')


def normalized(value):
    return re.sub(r'[^\w]+', '', unicodedata.normalize('NFKC', value).casefold())


def candidate(item, title):
    name = (item.get('title') or [''])[0]
    dates = item.get('published') or item.get('published-print') or item.get('published-online') or {}
    year = str((dates.get('date-parts') or [['']])[0][0])
    return dict(title=name, doi=item.get('DOI', ''), year=year,
                journal=(item.get('container-title') or [''])[0],
                similarity=round(SequenceMatcher(None, normalized(title), normalized(name)).ratio(), 4))


def router(ctx):
    api = APIRouter()
    connect, lock = ctx.connect, ctx.lock
    # Pending batches (preview -> run -> review -> apply) belong to this data directory.
    previews = ctx.repair_batches

    def get_preview(body, stage):
        item = previews.get(body.get('token', ''))
        if not item or item['expires'] < time.time() or item['stage'] != stage:
            raise HTTPException(400, '预览已过期或已使用，请重新预览')
        return item

    @api.post('/api/metadata-repair/preview')
    def preview(body: dict):
        ids = body.get('ids')
        if not isinstance(ids, list) or not ids or len(ids) > 50 or not all(isinstance(pid, str) for pid in ids):
            raise HTTPException(400, '每批请选择 1–50 篇文献')
        with connect() as c:
            rows = [dict(r) for pid in dict.fromkeys(ids) for r in c.execute('SELECT id,title,doi,year,journal FROM papers WHERE id=?', (pid,))]
        rows = [r for r in rows if any(not r[k].strip() for k in FIELDS)]
        if not rows:
            raise HTTPException(400, '所选文献没有待补全字段')
        for key in list(previews):
            if previews[key]['expires'] < time.time():
                previews.pop(key, None)
        if len(previews) >= 30:
            raise HTTPException(429, '待确认批次过多，请稍后重试')
        token = secrets.token_urlsafe(28)
        previews[token] = dict(rows=rows, expires=time.time()+1800, stage='preview')
        return dict(token=token, endpoint=ENDPOINT, titles=[r['title'] for r in rows], count=len(rows))

    @api.post('/api/metadata-repair/run')
    async def run(body: dict):
        item = get_preview(body, 'preview')
        if body.get('approval') not in {'Send', 'I approve submission'}:
            raise HTTPException(403, '请先核对完整标题列表，再点击 Send')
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

    @api.post('/api/metadata-repair/apply')
    def apply(body: dict):
        item = get_preview(body, 'review')
        ids = body.get('ids')
        if not isinstance(ids, list) or not all(isinstance(pid, str) for pid in ids):
            raise HTTPException(400, '请选择已核对的候选')
        eligible = {r['id']: r for r in item['results'] if r['eligible']}
        if any(pid not in eligible for pid in ids):
            raise HTTPException(400, '存在需要手工核对的候选')
        updated, stale = 0, 0
        with lock, connect() as c:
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

    return api
