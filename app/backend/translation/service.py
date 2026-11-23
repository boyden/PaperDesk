"""Translation use cases and records (ADR-07 D11 public module): the translation history and its conservative task
provenance, and the run of one reviewed snapshot (send its provider requests exactly as reviewed and record the
results), plus the translation part of a backup restore.

Task provenance is shared by history, saves and offline export. The upgrade entry point is deliberately explicit:
startup only adds columns; classification of an existing library must first be exercised on a copy.

The web Send/run endpoints and the MCP translation tasks share the run units, provider calls and history writes;
each caller keeps its own approval checks and transaction boundaries (every write opens ctx.connect() as before).
Previews are planned in translation/plans.py; local Ollama jobs run in translation/jobs.py.
"""
import hashlib
import html
import json
import re
import time
import uuid
from urllib.parse import urlparse

import httpx

from backend.shared.errors import InvalidInput, NotFound, UpstreamFailed, UpstreamTimeout
from backend.translation import assistant, chat_kinds, streaming
from backend.translation.transports import (CLAUDE_WEB_CONTINUATIONS, ENGINES, LABELS, MODEL_SERVICES, ModelBodyError, ModelOutputExhausted, ModelRefused,
                                           local_ollama, model_answer, model_endpoint, model_headers, model_protocol, parse_response,
                                           responses_answer, responses_web, web_body_error, web_usage, with_credentials, LookupFailed, NOT_FOUND)

MODES = {'dictionary', 'translate_selection', 'translate_page', 'translate_full', 'unknown'}


def load(value, default):
    try:
        result = json.loads(value) if isinstance(value, str) else value
        return result if isinstance(result, type(default)) else default
    except (ValueError, TypeError):
        return default


def page_numbers(values, maximum):
    return list(dict.fromkeys(p for p in values if type(p) is int and 1 <= p <= maximum))


def task(c, pid, batch, maximum):
    metadata = c.execute('SELECT * FROM translation_batches WHERE batch=?', (batch,)).fetchone()
    rows = [dict(r) for r in c.execute('SELECT * FROM translations WHERE batch=? ORDER BY created,id', (batch,))]
    if (metadata and metadata['paper_id'] != pid) or any(r['paper_id'] != pid for r in rows):
        raise InvalidInput('翻译批次不属于这篇论文，不能回退到其他批次')
    if not rows:
        raise NotFound('这批任务没有已保存的结果')
    current = c.execute('SELECT sha256 FROM papers WHERE id=?', (pid,)).fetchone()
    for r in rows:
        r['old_file'] = old_file(r, current['sha256'] if current else None)
    old = all(r['old_file'] for r in rows)
    if old:
        # Results of a replaced PDF keep their own page numbers as history: they are checked against the import limit,
        # not the new PDF's page count, and are never used to jump into the new file.
        maximum = OLD_FILE_PAGES
    meta = dict(metadata) if metadata else {}
    mode = meta.get('mode') if meta.get('mode') in MODES else 'unknown'
    source = load(meta.get('source_pages'), [])
    pieces = load(meta.get('source_segments'), [])
    pieces = [s for s in pieces if isinstance(s, dict) and type(s.get('page')) is int and 1 <= s['page'] <= maximum]
    reliable = page_numbers(source, maximum)
    if not reliable:
        reliable = page_numbers([s['page'] for s in pieces] + [r['page'] for r in rows], maximum)
    # A malformed recorded scope is not safe to classify as a whole-page task.
    if mode in {'translate_page', 'translate_full'} and (not source or reliable != source):
        mode = 'unknown'
    known = bool(meta.get('completeness_known'))
    skipped = page_numbers(load(meta.get('skipped_pages'), []), maximum)
    reliable_rows = {r['page'] for r in rows if r['page'] in reliable}
    aggregate_complete = known and not meta.get('partial') and any(r['page'] == 0 for r in rows)
    missing = [] if aggregate_complete else [n for n in reliable if n not in skipped and n not in reliable_rows]
    return rows, {**meta, 'mode': mode, 'source_pages': reliable, 'source_segments': pieces,
                  'skipped_pages': skipped, 'missing_pages': missing,
                  'partial': bool(meta.get('partial', False)), 'completeness_known': known,
                  'completed': meta.get('completed') if known else None,
                  'total': meta.get('total') if known else None,
                  'classification_basis': meta.get('classification_basis') or 'unconfirmed',
                  'source_provider': meta.get('provider') or rows[0]['provider'] or '',
                  'provider_label': LABELS.get(meta.get('provider') or rows[0]['provider'], '服务名称未确认'),
                  'target': meta.get('target', ''), 'model': meta.get('model', ''), 'old_file': old}


def history(c, pid, maximum):
    results = []
    batches = [r[0] for r in c.execute('SELECT DISTINCT batch FROM translations WHERE paper_id=? ORDER BY created', (pid,))]
    for batch in batches:
        rows, meta = task(c, pid, batch, maximum)
        for row in rows:
            limit = OLD_FILE_PAGES if row['old_file'] else maximum
            binding = c.execute('SELECT note_id FROM translation_task_notes WHERE task_token=? AND result_id=? AND paper_id=?', (batch, row['id'], pid)).fetchone()
            if not binding:
                binding = c.execute("SELECT note_id FROM translation_task_note_members WHERE task_token=? AND result_id='' AND paper_id=?", (batch, pid)).fetchone()
            exists = bool(binding and c.execute('SELECT 1 FROM notes WHERE id=?', (binding['note_id'],)).fetchone())
            results.append({**row, **{key: meta[key] for key in ('mode', 'source_pages', 'source_segments', 'skipped_pages', 'missing_pages', 'source_provider', 'provider_label', 'model', 'target', 'partial', 'completed', 'total', 'completeness_known', 'classification_basis')},
                            'page': row['page'] if type(row['page']) is int and 1 <= row['page'] <= limit else None,
                            'raw_page': row['page'], 'note_id': binding['note_id'] if exists else None,
                            'note_deleted': bool(binding and not exists)})
    return results


# Page limit for results of a replaced PDF (the import limit, library.pdf_import.MAX_PAGES).
OLD_FILE_PAGES = 1500


def old_file(row, current_sha):
    """Whether a stored result belongs to a PDF the paper no longer has (its anchor_sha is another file's)."""
    return bool(row.get('anchor_sha')) and row['anchor_sha'] != current_sha


def mark_history_file(c, pid, sha):
    """Inside the caller's transaction (a PDF replacement), mark the paper's results of its current PDF as belonging
    to the PDF with `sha`, which is being replaced (PD-REF-003 翻译历史与旧来源). Results already marked keep their
    file; nothing else changes. Returns the number of results marked."""
    return c.execute('UPDATE translations SET anchor_sha=? WHERE paper_id=? AND anchor_sha IS NULL', (sha or None, pid)).rowcount


def result_anchor(c, pid, rid):
    """The replaced PDF a stored result of this paper belongs to, or None when it is the current PDF's (or missing)."""
    row = c.execute('SELECT t.anchor_sha, p.sha256 FROM translations t JOIN papers p ON p.id=t.paper_id WHERE t.id=? AND t.paper_id=?', (rid, pid)).fetchone()
    return row['anchor_sha'] if row and old_file(dict(row), row['sha256']) else None


def result_owner(c, rid):
    """batch and paper_id of one stored translation result, or None."""
    return c.execute('SELECT batch,paper_id FROM translations WHERE id=?', (rid,)).fetchone()


def preservation(c):
    rows = c.execute('SELECT id,paper_id,page,original,translated,provider,batch,created FROM translations ORDER BY id').fetchall()
    digest = hashlib.sha256()
    for row in rows:
        # JSON framing preserves NULL, exact Unicode, ownership and identifiers.
        digest.update(json.dumps(list(row), ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
        digest.update(b'\n')
    return {'count': len(rows), 'sha256': digest.hexdigest(),
            'original_bytes': sum(len((r['original'] or '').encode('utf-8')) for r in rows),
            'translated_bytes': sum(len((r['translated'] or '').encode('utf-8')) for r in rows)}


def upgrade_copy(c):
    """One transaction; callers must supply an isolated copied connection.

    No provider/length/page-count heuristics. Existing explicit modes with
    trustworthy snapshots can survive. Everything else is unknown.
    """
    before = preservation(c)
    report = {'before': before, 'batches': [], 'already_upgraded': False}
    c.execute('SAVEPOINT translation_history_upgrade')
    try:
        c.execute('CREATE TABLE IF NOT EXISTS translation_history_upgrades(version TEXT PRIMARY KEY, report TEXT NOT NULL, created REAL)')
        prior = c.execute("SELECT report FROM translation_history_upgrades WHERE version='pm012-r2'").fetchone()
        if prior:
            c.execute('RELEASE translation_history_upgrade')
            return {**json.loads(prior[0]), 'already_upgraded': True}
        for batch, in c.execute('SELECT DISTINCT batch FROM translations ORDER BY batch').fetchall():
            rows = [dict(r) for r in c.execute('SELECT * FROM translations WHERE batch=?', (batch,))]
            ownership = {r['paper_id'] for r in rows}
            meta_row = c.execute('SELECT * FROM translation_batches WHERE batch=?', (batch,)).fetchone()
            meta = dict(meta_row) if meta_row else {}
            pid = rows[0]['paper_id']
            maximum = c.execute('SELECT pages FROM papers WHERE id=?', (pid,)).fetchone()[0]
            source = load(meta.get('source_pages'), [])
            parts = load(meta.get('source_segments'), [])
            mode = meta.get('mode')
            basis = 'unconfirmed'
            reason = '没有原始任务范围证据'
            job = c.execute('SELECT * FROM translation_jobs WHERE id=?', (batch,)).fetchone()
            job = dict(job) if job else {}
            explicit_job = job.get('scope') in {'page', 'full'} and job.get('paper_id') == pid
            if explicit_job and mode not in MODES:
                requested = load(job.get('source_pages'), [])
                source = [v.get('page') if isinstance(v, dict) else v for v in requested]
                mode = 'translate_page' if job['scope'] == 'page' else 'translate_full'
            if len(ownership) != 1 or (meta and meta.get('paper_id') != pid):
                mode, reason = 'unknown', '批次归属冲突'
            elif mode in {'dictionary', 'translate_selection'} and meta.get('source_quote') and (
                    page_numbers([meta.get('source_page')], maximum)) and all(
                        isinstance(s, dict) and page_numbers([s.get('page')], maximum) and isinstance(s.get('quote'), str) for s in parts):
                mode, basis, reason = mode, 'upgraded_verified', '原始选区快照'
                source = page_numbers([s.get('page') for s in parts if isinstance(s, dict)] or [meta.get('source_page')], maximum)
            elif mode in {'translate_page', 'translate_full'} and source and page_numbers(source, maximum) == source and (mode != 'translate_page' or len(source) == 1):
                basis, reason = 'upgraded_verified', '原始任务范围快照'
            else:
                mode = 'unknown'
                source = page_numbers([r['page'] for r in rows], maximum)
            if mode != 'unknown' and any(type(r['page']) is not int or (r['page'] != 0 and r['page'] not in source) for r in rows):
                mode, basis, reason = 'unknown', 'unconfirmed', '结果页码与任务快照冲突'
            if mode in {'dictionary', 'translate_selection'} and parts and '\n\n'.join(s['quote'] for s in parts) != meta.get('source_quote'):
                mode, basis, reason = 'unknown', 'unconfirmed', '选区片段与原始任务快照冲突'
            if explicit_job and mode != 'unknown' and mode != ('translate_page' if job['scope'] == 'page' else 'translate_full'):
                mode, basis, reason = 'unknown', 'unconfirmed', '后台任务范围与批次快照冲突'
            # Never promote the old schema's default 1/1 into evidence.
            known = int(bool(meta.get('completeness_known')))
            if not meta_row:
                c.execute('INSERT INTO translation_batches(batch,paper_id) VALUES(?,?)', (batch, pid))
            if explicit_job and mode in {'translate_page', 'translate_full'}:
                c.execute('UPDATE translation_batches SET provider=?,model=?,target=? WHERE batch=?',
                          ('ollama', job.get('model', ''), job.get('target', ''), batch))
            c.execute('UPDATE translation_batches SET mode=?,source_pages=?,classification_basis=?,completeness_known=? WHERE batch=?',
                      (mode, json.dumps(source), basis, known, batch))
            report['batches'].append({'batch': batch, 'paper_ids': sorted(ownership), 'mode': mode,
                                      'reason': reason, 'raw_pages': [r['page'] for r in rows], 'source_pages': source,
                                      'row_ids': [r['id'] for r in rows]})
        report['after'] = preservation(c)
        if before != report['after']:
            raise RuntimeError('翻译记录保全检查失败，升级已回滚')
        c.execute('INSERT INTO translation_history_upgrades VALUES(?,?,?)', ('pm012-r2', json.dumps(report, ensure_ascii=False), time.time()))
        c.execute('RELEASE translation_history_upgrade')
    except Exception:
        c.execute('ROLLBACK TO translation_history_upgrade')
        c.execute('RELEASE translation_history_upgrade')
        raise
    return report


def save_translation(c, pid, page, original, translated, provider, batch, partial=False,
                     target='', source_provider=None, model='', source_quote='', source_page=0, mode='', source_segments=None, source_pages=None, skipped_pages=None,
                     result_id=None):
    """One result row plus its batch provenance, inside the caller's connection or transaction c."""
    c.execute('INSERT INTO translations(id,paper_id,page,original,translated,provider,batch,created) VALUES(?,?,?,?,?,?,?,?)', (result_id or uuid.uuid4().hex, pid, page, original, translated, provider, batch, time.time()))
    c.execute('''INSERT OR REPLACE INTO translation_batches(
        batch,paper_id,partial,completed,total,provider,target,model,source_quote,source_page,mode,source_segments,source_pages,completeness_known,classification_basis,skipped_pages)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (batch, pid, int(partial), 0 if partial else 1, 1, source_provider or provider, target, model, source_quote, source_page, mode, json.dumps(source_segments or [], ensure_ascii=False), json.dumps(source_pages if source_pages is not None else list(dict.fromkeys(s['page'] for s in source_segments or [])) or [source_page or page]), 1, 'task_snapshot', json.dumps(skipped_pages or [])))


ENGINE_TIMEOUT, MODEL_TIMEOUT = 90, 180
# A local Ollama answers a whole paper only after reading all of it (measured on an M4 Pro with a 4B model: about 260
# prompt tokens per second, so ~42K tokens take ~160 s before the first answer token), and /api/chat replies at the
# end. Its wait therefore grows with the reviewed input: 2 min + 1 s per 40 input tokens + 5 min for the answer,
# at most 30 min. Remote services keep MODEL_TIMEOUT.
LOCAL_TIMEOUT_CAP = 1800


def local_model_timeout(input_tokens):
    return min(LOCAL_TIMEOUT_CAP, max(MODEL_TIMEOUT, 120 + int(input_tokens or 0) // 40 + 300))


# A remote service reads a long paper much faster, but a whole-paper question to a 1M-token window can still take
# minutes before a non-streamed answer arrives (and reasoning models think first): 5 min + 1 s per 1,000 input
# tokens, at most 20 min. The answer is never resent automatically when the wait runs out.
REMOTE_TIMEOUT_CAP = 1200


def remote_model_timeout(input_tokens):
    return min(REMOTE_TIMEOUT_CAP, 300 + int(input_tokens or 0) // 1000)


# 联网搜索: the provider searches and reads pages before answering, so a web-search question waits 5 min longer, at
# most 25 min. Like every httpx timeout this applies to each request (connect / each read), so a Claude answer continued
# after pause_turn may take up to 1 + CLAUDE_WEB_CONTINUATIONS requests.
WEB_EXTRA_TIMEOUT, WEB_TIMEOUT_CAP = 300, 1500


def web_model_timeout(input_tokens):
    return min(WEB_TIMEOUT_CAP, remote_model_timeout(input_tokens) + WEB_EXTRA_TIMEOUT)


WEB_PAUSED_NOTE = '\n\n> 联网搜索在续接 %d 次后仍未结束，以上回答可能不完整；未继续发送。' % CLAUDE_WEB_CONTINUATIONS


def refusal_message(exc, provider='claude'):
    """The refusal of the request's own service (Claude stop_reason "refusal", OpenAI Responses `refusal` part)."""
    category = str(exc.args[0]) if exc.args and exc.args[0] else ''
    return '%s 拒绝了这个请求%s；未自动重试，可换个问法或换用其他模型' % (LABELS.get(provider, 'Claude'), '（类别：' + category + '）' if category else '')
TRUNCATED_NOTE = '\n\n> 模型输出达到长度限制，以上内容可能不完整。请缩小范围后继续。'


def plan_units(item):
    """The provider requests of one reviewed snapshot, in order; each is one unit of a run (web Send or MCP task)."""
    if item['engine'] == 'translation':
        return [{'kind': 'engine', 'page': c['page'], 'original': c['original'], 'request': c['request']} for c in item['chunks']]
    if 'requests' in item:
        return [{'kind': 'model_request', 'page': r['page'], 'original': r['original'], 'request': r['json']} for r in item['requests']]
    return [{'kind': 'model_single', 'page': item['pages'][0] if len(item['pages']) == 1 else 0, 'original': item.get('context', ''), 'request': item['payload'],
             'endpoint': item.get('endpoint'), 'transport': item.get('transport', 'openai')}]


def provider_client(kind, transport=None, timeout=None):
    """HTTP client of one run; never takes proxy settings from the environment."""
    timeout = timeout or (ENGINE_TIMEOUT if kind == 'engine' else MODEL_TIMEOUT)
    return httpx.AsyncClient(timeout=timeout, trust_env=False, **({'transport': transport} if transport else {}))


def web_refusal(data):
    """ModelRefused when a DeepSeek web answer ended with finish_reason "content_filter" and no text (api-docs.deepseek.com
    guides/web_tools.md "Chat Completions API" Output: content review refused, content is ""), else None."""
    choices = data.get('choices') if isinstance(data, dict) else None
    choice = choices[0] if isinstance(choices, list) and choices and isinstance(choices[0], dict) else {}
    message = choice.get('message') if isinstance(choice.get('message'), dict) else {}
    content = message.get('content')
    if choice.get('finish_reason') == 'content_filter' and not (isinstance(content, str) and content.strip()):
        return ModelRefused('')
    return None


async def send_web_unit(client, settings, unit, sink=None):
    """Send one web-search question exactly as reviewed; (text, truncated, usage, paused).

    Claude: a response with stop_reason "pause_turn" (its server-side search loop paused) is continued by sending the
    same request with the returned content appended as an assistant message, at most CLAUDE_WEB_CONTINUATIONS times;
    the answer is the text of all responses, the search count and sources come from all of them. DeepSeek: one request;
    an `error` in a 200 body is reported as a failure, finish_reason "content_filter" (content review refused; the
    content is then "") as a refusal. OpenAI: one Responses API request (transports.responses_answer).
    With a `sink` (a watched run of a service that streams web answers, streaming.can_stream) each request is streamed
    and its text handed to the sink as it arrives; the response rebuilt from the stream (streaming.web_response) is
    read here exactly like a whole one, so sources, counts, notes and errors are the same (HOF-20261123-001)."""
    headers = model_headers(settings)
    provider = settings['provider']

    async def fetch(url, request):
        if sink is not None:
            return await streaming.web_response(client, settings, url, request, sink)
        response = await client.post(url, headers=headers, json=request)
        response.raise_for_status()
        return response.json()
    data = await fetch(model_endpoint(settings, web=True), unit['request'])
    web_body_error(data)
    if responses_web(provider):
        text, truncated = responses_answer(data)
        return text, truncated, web_usage(provider, data), False
    if model_protocol(provider) != 'anthropic':
        refused = web_refusal(data)
        if refused is not None:
            raise refused
        text, truncated = model_answer(provider, data)
        return text, truncated, web_usage(provider, data), False
    responses = [data]
    request = unit['request']
    while data.get('stop_reason') == 'pause_turn' and len(responses) <= CLAUDE_WEB_CONTINUATIONS:
        content = data.get('content') if isinstance(data.get('content'), list) else []
        request = {**request, 'messages': request['messages'] + [{'role': 'assistant', 'content': content}]}
        data = await fetch(model_endpoint(settings), request)
        web_body_error(data)
        responses.append(data)
    paused = data.get('stop_reason') == 'pause_turn'
    blocks = [b for r in responses for b in (r.get('content') if isinstance(r.get('content'), list) else [])]
    text, truncated = model_answer(provider, {'content': blocks, 'stop_reason': data.get('stop_reason'), 'stop_details': data.get('stop_details')})
    return text, truncated, web_usage(provider, responses), paused


async def send_unit(client, settings, unit):
    """Send one unit exactly as reviewed and return (text, truncated). Credentials are added only here."""
    if unit['kind'] == 'engine':
        provider = settings['translation_provider']
        request = with_credentials(provider, unit['request'], settings['translation_key'])
        method, path = request.pop('method'), request.pop('path', None)
        url = settings['translation_url'] + ('/' + path if path is not None else '')
        response = await client.request(method, url, **request)
        if ENGINES[provider].get('dictionary') and path is not None:
            # Word-in-path dictionaries answer 404 for an unknown word; Merriam-Webster answers a bad key in plain text.
            if response.status_code == 404:
                raise LookupFailed(NOT_FOUND)
            response.raise_for_status()
            try:
                data = response.json()
            except ValueError:
                raise LookupFailed('韦氏词典不接受此 API 密钥，或该密钥未订阅 Collegiate 词典；请在 设置 → 词典 中检查。'
                                   if 'key' in response.text.lower() else '词典返回的内容无法识别，请稍后重试。')
            return html.unescape(parse_response(provider, data, unit.get('original', ''))), False
        response.raise_for_status()
        if ENGINES[provider].get('html'):
            # A dictionary read from its web page (Bing): the parser already decoded the page's entities.
            return parse_response(provider, response.text, unit.get('original', '')), False
        return html.unescape(parse_response(provider, response.json())), False
    headers = model_headers(settings)
    if unit.get('transport') == 'ollama':
        # An assistant question to Ollama's native /api/chat with an explicit num_ctx (translation/budget.py).
        response = await client.post(unit['endpoint'], headers=headers, json=unit['request'])
        response.raise_for_status()
        data = response.json()
        content = data['message']['content']
        if not isinstance(content, str) or not content.strip():
            raise ValueError('empty model response')
        return content, data.get('done_reason') == 'length'
    # Chat Completions or Claude's Messages API, by the selected service's protocol (transports.model_request).
    response = await client.post(model_endpoint(settings), headers=headers, json=unit['request'])
    response.raise_for_status()
    return model_answer(settings['provider'], response.json())


def save_result(c, item, settings, batch, unit, translated, truncated=False, result_id=None):
    """Save one unit's result into the paper's translation history with the snapshot's task provenance, inside c."""
    common = dict(mode=item.get('mode', ''), source_segments=item.get('source_segments', []), source_pages=item['pages'],
                  skipped_pages=item.get('skipped_pages', []), result_id=result_id)
    if unit['kind'] == 'engine':
        provider = settings['translation_provider']
        automatic = ENGINES[provider].get('automatic_target') or ENGINES[provider].get('dictionary')
        save_translation(c, item['pid'], unit['page'], unit['original'], translated, provider, batch, partial=True,
                                  target='auto' if automatic else settings['translation_target'],
                                  source_quote=item.get('source_quote', ''), source_page=item.get('source_page', 0), **common)
    elif unit['kind'] == 'model_request':
        save_translation(c, item['pid'], unit['page'], unit['original'], translated, settings['model'], batch, partial=True,
                                  target=settings['translation_target'], source_provider=settings['provider'], model=settings['model'], **common)
    else:
        save_translation(c, item['pid'], unit['page'], unit['original'], translated, settings['model'], batch, partial=truncated,
                                  target=settings['translation_target'], source_provider=settings['provider'], model=settings['model'],
                                  source_quote=item.get('source_quote', ''), source_page=item.get('source_page', 0), **common)


def result_section(item, unit, translated):
    return '### 第 %d 页\n\n**原文**\n\n%s\n\n**%s**\n\n%s' % (unit['page'], unit['original'], '释义' if item.get('mode') == 'dictionary' else '译文', translated)


def run_summary(sections, total, error):
    content = '\n\n---\n\n'.join(sections)
    if error:
        content += '\n\n> 已完成 %d / %d 段。%s 未完成部分没有被标记为成功。' % (len(sections), total, error)
    return content


def chat_question(item, settings):
    return item['question'] if item['engine'] == 'ai' else '使用 ' + ENGINES[settings['translation_provider']]['name'] + ' 查询所选内容'


def chat_kind(mode):
    """The chats.kind a run of task `mode` records (chat_kinds.py): a lookup, a translation, else an AI question."""
    return chat_kinds.LOOKUP if mode == 'dictionary' else chat_kinds.TRANSLATION if str(mode or '').startswith('translate') else chat_kinds.AI


def record_coverage(c, pid, batch, completed, total):
    c.execute('UPDATE translation_batches SET partial=?,completed=?,total=? WHERE batch=? AND paper_id=?',
              (int(completed < total), completed, total, batch, pid))


def chats(ctx, pid):
    """The paper's AI reading conversation, oldest first: AI questions and answers, unfinished answers (kind
    'ai_unfinished') and old rows of unknown kind; lookups and translations are in the translation history (chat_kinds.py)."""
    with ctx.connect() as c:
        return [dict(r) for r in c.execute('SELECT * FROM chats WHERE paper_id=? AND ' + chat_kinds.SHOWN + ' ORDER BY created', (pid,))]


def translations(ctx, pid):
    """The paper's translation history, oldest task first (`history`)."""
    p = ctx.paper(pid)
    with ctx.connect() as c:
        return history(c, p['id'], p['pages'])


def record_chat(c, pid, question, content, kind):
    """Record one question and its answer as chats rows of `kind` ('ai', 'lookup' or 'translation', chat_kind; or
    'ai_unfinished' for an answer stopped mid-stream, asking.save_unfinished)."""
    if kind not in {chat_kinds.AI, chat_kinds.LOOKUP, chat_kinds.TRANSLATION, chat_kinds.UNFINISHED}:
        raise RuntimeError('unknown chat kind: %r' % kind)
    now = time.time()
    c.executemany('INSERT INTO chats(id,paper_id,role,content,created,kind) VALUES(?,?,?,?,?,?)',
                  [(uuid.uuid4().hex, pid, 'user', question, now, kind), (uuid.uuid4().hex, pid, 'assistant', content, now + .001, kind)])


def upstream_detail(response, settings):
    """The provider's own error text of a failed response, at most 300 characters, with any key-like value masked."""
    try:
        data = response.json()
        error = data.get('error') if isinstance(data, dict) else None
        detail = error.get('message') if isinstance(error, dict) else error if isinstance(error, str) else data.get('message', '') if isinstance(data, dict) else ''
    except (ValueError, AttributeError):
        detail = response.text
    return upstream_detail_text(detail, settings)


def upstream_detail_text(detail, settings):
    """A provider error text as shown: one line, at most 300 characters, any key-like value masked."""
    detail = ' '.join(str(detail or '').split())
    key = settings.get('api_key') or ''
    if key:
        detail = detail.replace(key, '***')
    return re.sub(r'\b(sk-|Bearer\s+)[^\s,;]+', r'\1***', detail)[:300]


def context_too_long(e):
    """Whether a provider's error clearly says the request exceeded the model's context (413, or 400/422 naming the
    context, a maximum, tokens or "too long"): such a request was rejected, not processed."""
    status, lowered = e.response.status_code, upstream_detail(e.response, {}).lower()
    return status == 413 or status in {400, 422} and any(word in lowered for word in ('context', 'maximum', 'too long', 'token'))


# A provider's own words for an exhausted balance or quota (DeepSeek 402 "Insufficient Balance", OpenAI 429
# "insufficient_quota" / "exceeded your current quota", Claude 400 "credit balance is too low"), told apart from a
# rate limit that only asks to wait.
QUOTA_WORDS = re.compile(r'quota|insufficient[ _]balance|credit balance|billing')


def assistant_failure(e, settings):
    """PD-AI-001 / PD-NET-003: the real reason of a failed model request (an assistant answer or a model translation)
    with the next step; never retried."""
    status, detail = e.response.status_code, upstream_detail(e.response, settings)
    lowered = detail.lower()
    if context_too_long(e):
        hint = '内容超过模型实际窗口；未自动重发，请缩小页码范围或章节后再发送。'
    elif status == 402 or status in {400, 403, 429} and QUOTA_WORDS.search(lowered):
        hint = '服务账户余额或额度不足，请在服务商控制台检查。'
    elif status in {400, 404} and 'model' in lowered:
        hint = '指定模型不可用；请在 设置 → AI 模型 中选择可用的模型，不会自动改用其他模型。'
    elif status == 401:
        hint = '请在 设置 → AI 模型 中检查 API 密钥。'
    elif status == 403:
        hint = '此密钥没有使用该模型或接口的权限，请在服务商控制台检查。'
    elif status == 429:
        hint = '请求过于频繁（限流），请稍后手动重试；未自动重发。'
    elif status in {500, 502, 503, 529}:
        hint = '服务暂时不可用或过载，请稍后手动重试；未自动重发。'
    else:
        hint = '请检查模型名称、密钥或服务额度。'
    return UpstreamFailed('模型服务返回 HTTP %d%s。%s' % (status, '：' + detail if detail else '', hint))


LOCAL_OLLAMA_UNREACHABLE = '无法连接本机 Ollama。请确认 Ollama 正在运行并已下载所选模型；请求未送达，可直接重试。'


def service_label(settings):
    """The model service a request was bound to, named as the settings and the model picker name it: "DeepSeek",
    "OpenAI", "Claude", "本机 Ollama" (Ollama at a loopback address), "Ollama" (at another address), else
    "其他服务（host）"."""
    provider = settings.get('provider')
    if local_ollama(settings):
        return LABELS['ollama']
    if provider in MODEL_SERVICES and provider != 'compatible':
        return MODEL_SERVICES[provider]['short']
    try:
        host = urlparse(str(settings.get('base_url') or '')).hostname
    except ValueError:
        host = None
    return LABELS['compatible'] + ('（%s）' % host if host else '')


def request_failure(settings, exc, seconds=None):
    """PD-NET-003 连接失败提示 (HOF-20261122-012): the error of one failed model request, from the service that very
    request was bound to (`settings` are the request's own, a picked model included) and the error's real category.
    Nothing is resent here; the caller keeps the failed question.

    - An HTTP status: assistant_failure (authentication, permission, balance or quota, rate limit, overload...).
    - No connection made (connect error or connect/pool timeout): the request never left. Only a request to local
      Ollama is told to check that Ollama runs; any other service is named with its network and settings to check.
    - A read or write timeout (UpstreamTimeout): the service may still process the request.
    - Any other transport error: the connection ended before the answer; whether it was processed is unknown.
    A cause the error does not show is not guessed."""
    if isinstance(exc, httpx.HTTPStatusError):
        return assistant_failure(exc, settings)
    name = service_label(settings)
    if isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout)):
        if local_ollama(settings):
            return UpstreamFailed(LOCAL_OLLAMA_UNREACHABLE)
        return UpstreamFailed('无法连接 %s。请检查网络，并在 设置 → AI 模型 中核对该服务的地址和密钥；请求未送达，可直接重试。' % name)
    if isinstance(exc, httpx.TimeoutException):
        return UpstreamTimeout('%s 响应超时%s；可缩小范围或更换模型，未自动重发。' % (name, '（等待 %d 秒）' % seconds if seconds else ''))
    return UpstreamFailed('%s 在回答完成前断开了连接；无法确认是否已处理，未自动重发。' % name)


# PD-NET-003 模型列表 (HOF-20261122-017): "刷新模型列表" asks the provider's documented list-models endpoint, only when
# the user clicks it, with the key saved for that service. OpenAI also lists image, audio, realtime, embedding and
# moderation models that cannot answer a Chat Completions question; ids naming those are left out.
MODEL_LIST_TIMEOUT = 20
NOT_CHAT_MODEL = re.compile(r'image|dall-e|realtime|audio|transcribe|tts|whisper|embedding|moderation|live|sora|cyber', re.I)


async def account_models(ctx, provider, transport=None):
    """{'provider', 'models': [{id, name, preset, account}], 'account_count'}: the service's presets (in their order)
    merged with the models its saved key can use (account-only ones after, sorted). One GET, never automatic; the key
    is sent only in the request header and never returned; any failure is the provider's real error (request_failure)."""
    service = MODEL_SERVICES.get(provider) if isinstance(provider, str) else None
    if not service or not service.get('list_models'):
        raise InvalidInput('此服务没有可刷新的模型列表，请直接填写模型名称')
    saved = ctx.get_settings()
    key = saved.get('api_key') if saved.get('provider') == provider else ((saved.get('model_profiles') or {}).get(provider) or {}).get('key')
    if not key:
        raise InvalidInput('请先填写并保存 ' + service['name'] + ' 的 API 密钥，再刷新模型列表')
    settings = {'provider': provider, 'base_url': service['url'], 'api_key': key}
    try:
        async with httpx.AsyncClient(timeout=MODEL_LIST_TIMEOUT, trust_env=False, follow_redirects=False,
                                     **({'transport': transport} if transport else {})) as client:
            response = await client.get(service['url'] + service['list_models'], headers=model_headers(settings),
                                        params={'limit': 1000} if model_protocol(provider) == 'anthropic' else None)
            response.raise_for_status()
            data = response.json()
    except httpx.HTTPError as e:
        raise request_failure(settings, e, MODEL_LIST_TIMEOUT)
    except ValueError:
        raise UpstreamFailed('模型列表的返回格式无法识别；模型列表未改变。')
    rows = data.get('data') if isinstance(data, dict) else None
    if not isinstance(rows, list):
        raise UpstreamFailed('模型列表的返回格式无法识别；模型列表未改变。')
    found = {}
    for row in rows:
        model = row.get('id') if isinstance(row, dict) else None
        if isinstance(model, str) and model.strip() and len(model) <= 200 and not (provider == 'openai' and NOT_CHAT_MODEL.search(model)):
            found[model.strip()] = str(row.get('display_name') or '').strip()
    names = service.get('names', {})
    presets = [{'id': m, 'name': names.get(m, m), 'preset': True, 'account': m in found} for m in service.get('models', [])]
    extra = [{'id': m, 'name': found[m] or m, 'preset': False, 'account': True} for m in sorted(found) if m not in names and m not in service.get('models', [])]
    return {'provider': provider, 'models': presets + extra, 'account_count': len(found)}


class ContextTooLong(Exception):
    """A provider rejected an assistant request as longer than its context (context_too_long); `failure` is the error
    shown when no automatic compaction retry follows (asking.py retries at most once)."""

    def __init__(self, failure, detail=''):
        super().__init__(failure.message)
        self.failure, self.detail = failure, detail


# PD-NET-003 推理强度: the output limit ran out while the model was still reasoning, before any answer text.
OUTPUT_EXHAUSTED = '模型在给出回答前用完了输出上限（推理也计入上限）；未自动重发，可降低推理强度或缩小范围后重试。'
# Extra High / Max reasoning effort thinks much longer before a non-streamed answer arrives: 5 min more, same caps.
HIGH_EFFORT_EXTRA_TIMEOUT = 300


def answer_timeout(item, input_tokens):
    """The wait of one assistant answer request: in proportion to its reviewed input (local Ollama or remote), longer
    with 联网搜索 and with Extra High / Max reasoning effort; translation keeps MODEL_TIMEOUT."""
    high = (item.get('settings') or {}).get('reasoning_effort') in {'xhigh', 'max'}
    if item.get('web'):
        return min(WEB_TIMEOUT_CAP, web_model_timeout(input_tokens) + (HIGH_EFFORT_EXTRA_TIMEOUT if high else 0))
    if item.get('transport') == 'ollama':
        return local_model_timeout(input_tokens)
    if input_tokens is None:
        return None
    return min(REMOTE_TIMEOUT_CAP, remote_model_timeout(input_tokens) + (HIGH_EFFORT_EXTRA_TIMEOUT if high else 0))


async def send_answer(s, unit, web, timeout, retry_too_long=False, sink=None):
    """Send one reviewed answer request exactly as planned; (content, truncated, usage, paused). Errors become the
    user-facing failure of the request's own service (request_failure); nothing is resent. With `retry_too_long`, a
    clear "too long" rejection raises ContextTooLong. With a `sink` (a watched run, asking.Run) a service that streams
    sends its text there as it arrives (streaming.py; a web answer too, where its service streams it), and the sink
    learns whether it does (`streamed`); an error or lost connection mid-stream is reported the same way."""
    usage, paused = None, False
    stream = sink is not None and streaming.can_stream(s, unit, web)
    if sink is not None:
        sink.streamed = stream
    try:
        async with provider_client(unit['kind'], timeout=timeout) as client:
            if web:
                content, truncated, usage, paused = await send_web_unit(client, s, unit, sink if stream else None)
            elif stream:
                content, truncated = await streaming.send(client, s, unit, sink)
            else:
                content, truncated = await send_unit(client, s, unit)
    except httpx.HTTPStatusError as e:
        if retry_too_long and context_too_long(e):
            raise ContextTooLong(assistant_failure(e, s), upstream_detail(e.response, s))
        raise assistant_failure(e, s)
    except httpx.RequestError as e:
        raise request_failure(s, e, timeout or MODEL_TIMEOUT)
    except ModelRefused as e:
        raise UpstreamFailed(refusal_message(e, s.get('provider')))
    except ModelOutputExhausted:
        raise UpstreamFailed(OUTPUT_EXHAUSTED)
    except ModelBodyError as e:
        detail = upstream_detail_text(str(e), s)
        raise UpstreamFailed('模型服务在生成回答时返回错误%s；未自动重发' % ('：' + detail if detail else ''))
    except (ValueError, KeyError, IndexError, TypeError):
        api = ('Claude Messages API' if s.get('provider') == 'claude'
               else 'OpenAI Responses API' if web and responses_web(s.get('provider')) else 'OpenAI Chat Completions')
        raise UpstreamFailed('模型返回为空或格式不符合所选服务的接口（%s）' % api)
    return content, truncated, usage, paused


# PD-AI-001 回答流式显示 (HOF-20261122-024): the line an answer stopped or broken off mid-stream is saved with, before its
# compaction details and footer. Such an answer is recorded as chat_kinds.UNFINISHED: shown and deletable, never sent
# as conversation context or compacted.
UNFINISHED_NOTE = '\n\n> 回答未完成：%s以上是停止前已收到的部分，不是完整回答，也不会作为之后提问的对话上下文。'
STOPPED = '已停止生成，未自动重发。'


def unfinished_content(text, reason, footer, note=''):
    """The saved form of an unfinished answer: the text received, the unfinished line naming why, then as usual."""
    reason = ' '.join(str(reason or '').split())
    return answer_content(text.rstrip() + UNFINISHED_NOTE % (reason + ('' if reason.endswith(('。', '.')) else '。') if reason else ''),
                          False, None, False, footer, note)


def answer_content(content, truncated, usage, paused, footer, note=''):
    """The saved answer: the model's text, a truncation or pause note, a web answer's sources, the compaction note,
    then one footer line naming its model and scope (assistant.ANSWER_FOOTER, HOF-20261121-011/014) and, for a web
    answer, how often the provider searched."""
    if truncated:
        content += TRUNCATED_NOTE
    elif paused:
        content += WEB_PAUSED_NOTE
    if usage is not None:
        content += assistant.web_answer_section(usage)
    content += note
    if footer:
        content += '\n\n> ' + footer + (' · ' + assistant.web_footer_part(usage) if usage is not None else '')
    return content


async def run_model_single(ctx, item, token, retry_too_long=False, run=None):
    """Send one reviewed model request (assistant answer or selection translation) and record it.

    An assistant answer ends with one line naming its model and the scope it was given (`answer_footer`); a provider
    error is shown as is and nothing is resent (PD-AI-001 异常); asking.py may compact once after a clear "too long".
    A watched `run` (asking.Run) receives the streamed text and how an unfinished answer would be saved."""
    s = item['settings']
    unit = plan_units(item)[0]
    translating = item.get('mode', '').startswith('translate')
    timeout = answer_timeout(item, (item.get('budget') or {}).get('input_tokens'))
    if run is not None:
        run.unfinished = lambda text, reason: unfinished_content(text, reason, item.get('answer_footer'), item.get('answer_note', ''))
    content, truncated, usage, paused = await send_answer(s, unit, bool(item.get('web')), timeout, retry_too_long, sink=run)
    # An ordinary question sent with the saved conversation summary carries its details line (answer_note).
    content = answer_content(content, truncated, usage, paused, item.get('answer_footer'), item.get('answer_note', ''))
    with ctx.connect() as c:
        record_chat(c, item['pid'], item['question'], content, chat_kind(item.get('mode')))
    if translating:
        with ctx.connect() as c:
            save_result(c, item, s, token, unit, content, truncated)
    partial = truncated or paused
    return {'content': content, 'partial': partial, 'completed': 0 if partial else 1, 'total': 1,
            'mode': item.get('mode'), 'batch': token, 'paper_id': item['pid'], 'source_pages': item['pages']}


async def run_model_requests(ctx, item, token):
    """Send exactly the reviewed requests in order; keep completed pieces when a later one fails (PD-AI-004/006)."""
    s = item['settings']
    units = plan_units(item)
    total, results, error, status = len(units), [], '', 502
    async with provider_client('model_request') as client:
        for index, unit in enumerate(units):
            where = '第 %d 页（请求 %d / %d）' % (unit['page'], index + 1, total)
            try:
                content, truncated = await send_unit(client, s, unit)
            except (httpx.HTTPStatusError, httpx.RequestError) as e:
                failure = request_failure(s, e, MODEL_TIMEOUT)
                status, error = failure.status, where + failure.message
            except ModelRefused as e:
                error = where + refusal_message(e) + '。'
            except (ValueError, KeyError, IndexError, TypeError):
                error = where + '模型返回为空或格式不兼容 OpenAI Chat Completions。'
            else:
                if truncated:
                    error = where + '模型输出达到长度限制，本段未计为完成；可缩小范围或换用输出更长的模型。'
                else:
                    with ctx.connect() as c:
                        save_result(c, item, s, token, unit, content)
                    results.append(result_section(item, unit, content))
                    continue
            break
    if not results:
        raise (UpstreamTimeout if status == 504 else UpstreamFailed)(error)
    content = run_summary(results, total, error)
    with ctx.connect() as c:
        record_coverage(c, item['pid'], token, len(results), total)
        record_chat(c, item['pid'], item['question'], content, chat_kind(item['mode']))
    return {'content': content, 'partial': bool(error), 'completed': len(results), 'total': total,
            'mode': item['mode'], 'batch': token, 'paper_id': item['pid'], 'source_pages': item['pages']}


async def run_engine_requests(ctx, item, token):
    """Send every reviewed engine/dictionary chunk in order; keep completed chunks when a later one fails."""
    s = item['settings']
    units = plan_units(item)
    results, error = [], ''
    async with provider_client('engine') as client:
        for unit in units:
            try:
                translated, _ = await send_unit(client, s, unit)
            except LookupFailed as e:
                error = e.message
                break
            except httpx.HTTPStatusError as e:
                error = '词典暂时无法连接，请稍后重试。' if item['mode']=='dictionary' else '翻译 API 返回 HTTP %d，请检查接口地址、密钥、额度和目标语言。' % e.response.status_code
                break
            except (httpx.RequestError, KeyError, IndexError, ValueError, TypeError, AttributeError):
                error = '暂时没有查到释义，请稍后重试。' if item['mode']=='dictionary' else '翻译服务暂不可用或响应不兼容，请检查接口设置。'
                break
            with ctx.connect() as c:
                save_result(c, item, s, token, unit, translated)
            results.append(result_section(item, unit, translated))
    if not results:
        raise UpstreamFailed(error or '翻译服务未返回内容')
    content = run_summary(results, len(units), error)
    with ctx.connect() as c:
        record_coverage(c, item['pid'], token, len(results), len(units))
        record_chat(c, item['pid'], chat_question(item, s), content, chat_kind(item['mode']))
    return {'content': content, 'partial': bool(error), 'completed': len(results), 'total': len(units),
            'mode': item['mode'], 'batch': token, 'paper_id': item['pid'], 'source_pages': item['pages']}


# The translation part of a backup restore (settings/restore.py), inside the restore's transaction `c`.

# Translation tables whose backup rows are merged after the papers; existing rows win.
BACKUP_TABLES = ('chats', 'translations', 'translation_batches', 'translation_jobs', 'translation_job_units')


def merge_backup_rows(c, table, cols, rows):
    """Insert the backup rows (dicts) of one translation table, columns `cols`, in order; a row already present is kept;
    returns {'new', 'existing'} row counts. A job or unit that was running in the backup arrives paused (pending), as after a restart (jobs.migrate).
    Chats of a backup from before chats.kind are classified like the library's own old rows (chat_kinds.classify_merged)."""
    if table not in BACKUP_TABLES:
        raise RuntimeError('not a translation backup table: ' + table)
    counts, merged = {'new': 0, 'existing': 0}, []
    for d in rows:
        if table == 'translation_jobs' and d.get('status') in {'running', 'pausing'}:
            d['status'] = 'paused'
        if table == 'translation_job_units' and d.get('status') == 'running':
            d['status'] = 'pending'
        added = c.execute('INSERT OR IGNORE INTO ' + table + '(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [d[k] for k in cols]).rowcount
        counts['new' if added else 'existing'] += 1
        if added and table == 'chats':
            merged.append(d['id'])
    if table == 'chats' and 'kind' not in cols:
        chat_kinds.classify_merged(c, merged)
    return counts
