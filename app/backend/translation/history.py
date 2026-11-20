"""Conservative task provenance shared by history, saves and offline export.

The upgrade entry point is deliberately explicit: startup only adds columns;
classification of an existing library must first be exercised on a copy.
"""
import hashlib
import json
import time
import uuid

from backend.shared.errors import InvalidInput, NotFound


MODES = {'dictionary', 'translate_selection', 'translate_page', 'translate_full', 'unknown'}
LABELS = {'microsoft': '微软翻译', 'youdao_dict': '有道词典', 'youdao': '有道翻译',
          'ollama': '本机 Ollama', 'compatible': '兼容模型 API', 'deepseek': 'DeepSeek', 'openai': 'OpenAI API',
          'tencent': '腾讯翻译', 'baidu': '百度翻译', 'deepl': 'DeepL'}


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
                  'target': meta.get('target', ''), 'model': meta.get('model', '')}


def history(c, pid, maximum):
    results = []
    batches = [r[0] for r in c.execute('SELECT DISTINCT batch FROM translations WHERE paper_id=? ORDER BY created', (pid,))]
    for batch in batches:
        rows, meta = task(c, pid, batch, maximum)
        for row in rows:
            binding = c.execute('SELECT note_id FROM translation_task_notes WHERE task_token=? AND result_id=? AND paper_id=?', (batch, row['id'], pid)).fetchone()
            if not binding:
                binding = c.execute("SELECT note_id FROM translation_task_note_members WHERE task_token=? AND result_id='' AND paper_id=?", (batch, pid)).fetchone()
            exists = bool(binding and c.execute('SELECT 1 FROM notes WHERE id=?', (binding['note_id'],)).fetchone())
            results.append({**row, **{key: meta[key] for key in ('mode', 'source_pages', 'source_segments', 'skipped_pages', 'missing_pages', 'source_provider', 'provider_label', 'model', 'target', 'partial', 'completed', 'total', 'completeness_known', 'classification_basis')},
                            'page': row['page'] if type(row['page']) is int and 1 <= row['page'] <= maximum else None,
                            'raw_page': row['page'], 'note_id': binding['note_id'] if exists else None,
                            'note_deleted': bool(binding and not exists)})
    return results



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
    c.execute('INSERT INTO translations VALUES(?,?,?,?,?,?,?,?)', (result_id or uuid.uuid4().hex, pid, page, original, translated, provider, batch, time.time()))
    c.execute('''INSERT OR REPLACE INTO translation_batches(
        batch,paper_id,partial,completed,total,provider,target,model,source_quote,source_page,mode,source_segments,source_pages,completeness_known,classification_basis,skipped_pages)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
        (batch, pid, int(partial), 0 if partial else 1, 1, source_provider or provider, target, model, source_quote, source_page, mode, json.dumps(source_segments or [], ensure_ascii=False), json.dumps(source_pages if source_pages is not None else list(dict.fromkeys(s['page'] for s in source_segments or [])) or [source_page or page]), 1, 'task_snapshot', json.dumps(skipped_pages or [])))
