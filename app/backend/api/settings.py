"""Health, settings, and full-library backup/restore."""
import hashlib
import json
import math
import os
import re
import shutil
import sqlite3
import tempfile
import time
import uuid
import zipfile
from pathlib import Path
from urllib.parse import urlparse

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from backend import paper_authors
from backend import paper_ids
from backend.translations import DICTIONARY_PROVIDERS, ENGINES, dictionary_engines, service_availability


SETTINGS_EDIT_FIELDS = {'provider', 'base_url', 'model', 'context_chars', 'translation_provider',
                        'translation_url', 'translation_target', 'dictionary_provider', 'selection_action'}
SETTINGS_CREDENTIAL_FIELDS = {'api_key', 'clear_key', 'translation_key', 'clear_translation_key'}


def router(ctx):
    api = APIRouter()

    @api.get('/api/health')
    def health():
        return {'ok': True, 'app': 'PaperDesk', 'version': '0.1.0', 'data_dir': str(ctx.data), 'pid': os.getpid()}

    @api.get('/api/settings')
    def settings_read():
        s = ctx.get_settings()
        s.setdefault('settings_revision', '')
        s['translation_engines'] = {provider: {**engine, **service_availability(s, provider)} for provider, engine in ENGINES.items()}
        s['dictionary_engines'] = dictionary_engines(s)
        s['has_key'] = bool(s.pop('api_key', ''))
        s['has_translation_key'] = bool(s.pop('translation_key', ''))
        s['translation_profiles'] = {p: {'url': v['url'], 'has_key': bool(v.get('key'))} for p, v in s.pop('translation_keys').items()}
        s['data_dir'] = str(ctx.data)
        return s

    @api.put('/api/settings')
    def settings_save(body: dict):
        with ctx.lock:
            return settings_save_transaction(body)

    def settings_save_transaction(body):
        s = ctx.get_settings()
        if set(body) - (SETTINGS_EDIT_FIELDS | SETTINGS_CREDENTIAL_FIELDS | {'expected_fields', 'expected_revision'}):
            raise HTTPException(400, '设置字段无效，请重新读取设置后保存')
        fields = set(body) & SETTINGS_EDIT_FIELDS
        for flag in ('clear_key', 'clear_translation_key'):
            if flag in body and type(body[flag]) is not bool:
                raise HTTPException(400, '清除凭据标志无效')
        for field in ('api_key', 'translation_key'):
            if field in body and not isinstance(body[field], str):
                raise HTTPException(400, '凭据格式无效')
        credentials = any(body.get(field) for field in SETTINGS_CREDENTIAL_FIELDS)
        if not fields and not credentials:
            return settings_read()
        expected = body.get('expected_fields')
        if not isinstance(expected, dict) or set(expected) != fields:
            raise HTTPException(400, 'expected_fields 必须与本次修改的设置字段完全对应')
        def normalized(field, value):
            if field == 'context_chars':
                try:
                    if isinstance(value, bool) or not math.isfinite(float(value)):
                        raise ValueError()
                    return int(value)
                except (ValueError, TypeError, OverflowError):
                    raise HTTPException(400, '上下文长度必须是有效整数')
            if not isinstance(value, str):
                raise HTTPException(400, '设置值格式无效')
            return value
        conflicts = [field for field in fields if normalized(field, expected[field]) != normalized(field, s.get(field))]
        if conflicts:
            raise HTTPException(409, '设置已被其他入口修改，请保留草稿并重新核对：' + '、'.join(sorted(conflicts)))
        if credentials and 'expected_revision' not in body:
            raise HTTPException(400, '修改凭据前请重新读取设置版本')
        if 'expected_revision' in body and (not isinstance(body['expected_revision'], str) or body['expected_revision'] != s.get('settings_revision', '')):
            raise HTTPException(409, '设置版本已变化，请保留凭据草稿并重新核对')
        previous_provider = s['translation_provider']
        for k in fields:
            s[k] = normalized(k, body[k])
        if s['dictionary_provider'] not in DICTIONARY_PROVIDERS:
            raise HTTPException(400, '查词服务类型无效')
        if s['selection_action'] not in {'translate', 'toolbar'}:
            raise HTTPException(400, '选中文字后的操作无效')
        if body.get('clear_key'):
            s['api_key'] = ''
        elif body.get('api_key'):
            s['api_key'] = body['api_key']
        provider = s['translation_provider']
        if not isinstance(provider, str) or provider not in ENGINES:
            raise HTTPException(400, '翻译服务类型无效')
        engine = ENGINES[provider]
        profile = s['translation_keys'].get(provider, {})
        if provider != previous_provider and 'translation_url' not in body:
            s['translation_url'] = profile.get('url') or engine['url'] or ENGINES['microsoft']['url']
        if provider != 'model' and not engine.get('custom_url') and s['translation_url'] != engine['url']:
            raise HTTPException(400, '此引擎使用固定接口地址')
        tu = urlparse(str(s['translation_url']))
        if tu.scheme not in {'http', 'https'} or not tu.hostname or tu.username or tu.password or tu.query or tu.fragment:
            raise HTTPException(400, '翻译接口地址无效')
        if tu.hostname not in {'127.0.0.1', 'localhost', '::1'} and tu.scheme != 'https':
            raise HTTPException(400, '远程翻译接口必须使用 HTTPS')
        if not re.fullmatch(r'[A-Za-z-]{2,12}', str(s['translation_target'])):
            raise HTTPException(400, '目标语言代码无效')
        if engine.get('languages') and s['translation_target'] not in engine['languages']:
            raise HTTPException(400, '此引擎暂不支持所选目标语言')
        key = profile.get('key', '') if profile.get('url') == s['translation_url'] else ''
        if body.get('clear_translation_key'):
            key = ''
        elif body.get('translation_key'):
            key = str(body['translation_key']).strip()
        if engine.get('key_label'):
            s['translation_keys'][provider] = {'url': s['translation_url'], 'key': key}
        s.pop('translation_key', None)
        u = urlparse(str(s['base_url']))
        if u.scheme not in {'http', 'https'} or not u.hostname or u.username or u.password or u.query or u.fragment:
            raise HTTPException(400, '请输入完整服务地址，如 http://127.0.0.1:11434/v1')
        if u.hostname not in {'127.0.0.1', 'localhost', '::1'} and u.scheme != 'https':
            raise HTTPException(400, '远程模型地址必须使用 HTTPS')
        if provider != previous_provider:
            availability = service_availability(s, provider)
            if not availability['available']:
                raise HTTPException(400, availability['disabled_reason'])
        s['context_chars'] = max(4000, min(200000, int(s['context_chars'])))
        s['settings_revision'] = uuid.uuid4().hex
        temp = ctx.settings_path.with_suffix('.tmp')
        try:
            temp.write_text(json.dumps(s, ensure_ascii=False))
            temp.chmod(0o600)
            temp.replace(ctx.settings_path)
        except OSError:
            raise HTTPException(500, '设置保存失败，原设置未修改；请保留草稿后重试')
        finally:
            temp.unlink(missing_ok=True)
        return settings_read()

    @api.get('/api/backup')
    def backup():
        # Real libraries can be several GB. Build on disk and stream the response
        # rather than allocating the entire ZIP (twice) in application memory.
        temp = tempfile.TemporaryDirectory(prefix='paperdesk-backup-')
        try:
            with ctx.lock:
                target = Path(temp.name) / 'library.sqlite3'
                archive = Path(temp.name) / 'paperdesk-backup.zip'
                with ctx.connect() as source, sqlite3.connect(target) as dest:
                    source.backup(dest)
                with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
                    z.write(target, 'library.sqlite3')
                    z.writestr('manifest.json', json.dumps({'app': 'PaperDesk', 'version': 1, 'created': time.time()}))
                    for p in ctx.files.glob('*.pdf'):
                        z.write(p, 'pdfs/' + p.name)
            return FileResponse(archive, media_type='application/zip', filename='paperdesk-backup.zip', background=BackgroundTask(temp.cleanup))
        except BaseException:
            temp.cleanup()
            raise

    @api.post('/api/restore')
    async def restore(file: UploadFile = File(...)):
        # Merge into the library. Existing records are never overwritten.
        if file.size is not None and file.size > 16 * 1024 ** 3:
            raise HTTPException(413, 'Backup ZIP exceeds 16 GB')
        await file.seek(0)
        try:
            # fileno() publicly rolls a SpooledTemporaryFile onto disk. A duplicate
            # descriptor supplies seekable() on Python 3.9 without closing the upload.
            with os.fdopen(os.dup(file.file.fileno()), 'rb') as uploaded, zipfile.ZipFile(uploaded) as z:
                entries = z.infolist()
                # SQLite contains all legal attachment bytes and can itself exceed
                # 512 MiB. Keep the archive/expanded/entry-count budgets, exempting
                # only the one required database member from the per-resource cap.
                if (len(entries) > 50000 or len({i.filename for i in entries}) != len(entries)
                        or sum(i.file_size for i in entries) > 20 * 1024 ** 3
                        or any(i.file_size > 512 * 1024 ** 2 and i.filename != 'library.sqlite3' for i in entries)):
                    raise ValueError('backup too large')
                manifest = json.loads(z.read('manifest.json'))
                if manifest.get('app') != 'PaperDesk' or manifest.get('version') != 1:
                    raise ValueError('unsupported backup')
                with tempfile.TemporaryDirectory() as temp:
                    source = Path(temp) / 'library.sqlite3'
                    with z.open('library.sqlite3') as incoming, source.open('wb') as target:
                        shutil.copyfileobj(incoming, target, length=1024 * 1024)
                    old = sqlite3.connect('file:' + str(source) + '?mode=ro', uri=True)
                    old.row_factory = sqlite3.Row
                    old.execute('PRAGMA trusted_schema=OFF')
                    tables = {r[0] for r in old.execute("SELECT name FROM sqlite_master WHERE type='table'")}
                    if not {'papers', 'folders', 'notes', 'page_text', 'chats'}.issubset(tables):
                        raise ValueError('invalid schema')
                    papers = [dict(r) for r in old.execute('SELECT * FROM papers')]
                    for p in papers:
                        if not re.fullmatch(r'[a-f0-9]{32}', p['id']):
                            raise ValueError('invalid paper id')
                        if p['filename'] and p['filename'] != p['id'] + '.pdf':
                            raise ValueError('invalid filename')
                        if p['filename']:
                            content = z.read('pdfs/' + p['filename'])
                            if hashlib.sha256(content).hexdigest() != p['sha256']:
                                raise ValueError('PDF checksum mismatch')
                    imported = 0
                    legacy_folders = []
                    with ctx.lock, ctx.connect() as c:
                        accepted = set()
                        if 'paper_short_ids' in tables:
                            paper_ids.restore_reservations(c, old.execute('SELECT short_id,paper_id FROM paper_short_ids'))
                        for p in papers:
                            exists = c.execute('SELECT id FROM papers WHERE id=? OR (sha256 IS NOT NULL AND sha256=?)', (p['id'], p['sha256'])).fetchone()
                            if exists:
                                continue
                            cols = [r[1] for r in c.execute('PRAGMA table_info(papers)') if r[1] in p and r[1] != 'short_id']
                            # Old packages stored authors as one string: converted once here (PD-DAT-009), never kept as text.
                            p['authors'] = paper_authors.encode(paper_authors.from_legacy(p.get('authors'))[0])
                            # Old packages kept a single folder in papers.folder_id: it becomes a membership once folders exist.
                            if p.get('folder_id'):
                                legacy_folders.append((p['id'], p['folder_id']))
                            c.execute('INSERT INTO papers(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [p[k] for k in cols])
                            paper_ids.assign(c, p['id'], p.get('short_id'))
                            if p['filename']:
                                (ctx.files / p['filename']).write_bytes(z.read('pdfs/' + p['filename']))
                            accepted.add(p['id'])
                            imported += 1
                        for table in ('folders', 'folder_order', 'paper_folders', 'readpaper_sources', 'readpaper_migrations', 'page_text', 'notes', 'note_creation_receipts', 'translation_task_notes', 'translation_task_note_members', 'chats', 'translations', 'translation_batches', 'attachments', 'reading_activity', 'translation_jobs', 'translation_job_units', 'figure_regions'):
                            if table not in tables:
                                continue
                            old_cols = {r[1] for r in old.execute('PRAGMA table_info(' + table + ')')}
                            cols = [r[1] for r in c.execute('PRAGMA table_info(' + table + ')') if r[1] in old_cols]
                            for row in old.execute('SELECT * FROM ' + table):
                                d = dict(row)
                                if table not in ('folders', 'folder_order') and d['paper_id'] not in accepted:
                                    continue
                                if table == 'translation_jobs' and d.get('status') in {'running', 'pausing'}:
                                    d['status'] = 'paused'
                                if table == 'translation_job_units' and d.get('status') == 'running':
                                    d['status'] = 'pending'
                                c.execute('INSERT OR IGNORE INTO ' + table + '(' + ','.join(cols) + ') VALUES(' + ','.join('?' for _ in cols) + ')', [d[k] for k in cols])
                        c.executemany('INSERT OR IGNORE INTO paper_folders(paper_id,folder_id) SELECT ?,? WHERE EXISTS(SELECT 1 FROM folders WHERE id=?)',
                                      [(pid, fid, fid) for pid, fid in legacy_folders])
                    old.close()
            return {'imported': imported, 'skipped': len(papers) - imported}
        except (ValueError, KeyError, zipfile.BadZipFile, sqlite3.Error):
            raise HTTPException(400, '备份包无效或已损坏，请使用 PaperDesk 导出的完整备份')

    return api
