"""Paper records shared by the web API and MCP: row decoding, library listing, the one new-paper write with its
stable identity (and the keyword/affiliation and venue-provenance column upgrades), the recognised
venue applied to a stored one, manual creation, the checked update transaction, deletion, search and the bulk update of
status, folders and added tags."""
import json
import math
import re
import shutil
import sqlite3
import time
import uuid


from backend.shared.errors import Conflict, InvalidInput, NotFound, OperationFailed
from backend.library import folders as library_folders
from backend.library import rules as library_rules
from backend.library import sidebar_order
from backend.translation import remote_tasks


def unpack(row):
    d = dict(row)
    for k in ('tags', 'rects', 'segments', 'geometry', 'translation_source'):
        if k in d:
            d[k] = json.loads(d[k])
    if 'authors' in d and 'title' in d:
        d['authors'] = library_rules.decode_authors(d['authors'])
        for field in library_rules.TERM_FIELDS:
            if field in d:
                d[field] = library_rules.decode_terms(d[field])
    d.pop('fulltext', None)
    return d


def library_rows(c, identifier=None):
    # Avoid loading every paper's full text and scanning notes once per paper.
    columns = ','.join('p."' + r[1].replace('"', '""') + '"' for r in c.execute('PRAGMA table_info(papers)') if r[1] != 'fulltext')
    if identifier:
        # One paper: count only its own notes through notes_paper, never the whole library (06 D2).
        rows = c.execute('SELECT ' + columns + ''',(SELECT COUNT(*) FROM notes n WHERE n.paper_id=p.id
            AND organized_note(n.kind,n.content,n.quote)=1) note_count FROM papers p
            WHERE p.id=? ORDER BY p.updated DESC''', (identifier,))
        return [unpack(r) for r in rows]
    rows = c.execute('SELECT ' + columns + ''',COALESCE(n.note_count,0) note_count FROM papers p
        LEFT JOIN (SELECT paper_id,COUNT(*) note_count FROM notes
          WHERE organized_note(kind,content,quote)=1
          GROUP BY paper_id) n ON n.paper_id=p.id ORDER BY p.updated DESC''')
    return [unpack(r) for r in rows]


# How each way of creating a paper reads its author list; every one stores the JSON name array (PD-LIB-016).
AUTHOR_RULES = {'user': library_rules.clean_authors, 'source': library_rules.authors_from_source,
                'legacy': lambda value: library_rules.authors_from_legacy(value)[0]}


def new_paper_row(values, authors='user'):
    """Stored columns of a new paper, shared by manual creation, PDF and ReadPaper import and restore.

    Converts the author list by its entry's rule (AUTHOR_RULES; 'user' raises library_rules.AuthorError) and a tag
    list to JSON. Length limits and other field rules differ per entry and stay with the caller."""
    row = dict(values)
    if 'authors' in row:
        row['authors'] = library_rules.encode_authors(AUTHOR_RULES[authors](row['authors']))
    if isinstance(row.get('tags'), list):
        row['tags'] = json.dumps(row['tags'], ensure_ascii=False)
    return row


def insert_paper(c, row):
    """The single new-paper write. Its existing stable ID is also its public address."""
    c.execute('INSERT INTO papers(' + ','.join(row) + ') VALUES(' + ','.join('?' * len(row)) + ')', list(row.values()))
    return row['id']


def migrate_term_columns(c):
    """Keywords/affiliations (PD-LIB-017): additive nullable TEXT columns, so the upgrade rewrites no existing row."""
    existing = {r[1] for r in c.execute('PRAGMA table_info(papers)')}
    for field in library_rules.TERM_FIELDS:
        if field not in existing:
            c.execute('ALTER TABLE papers ADD COLUMN ' + field + ' TEXT')


VENUE_COLUMNS = {'journal_provenance': "TEXT DEFAULT ''", 'journal_candidate': "TEXT DEFAULT ''"}


def migrate_venue_columns(c):
    """Venue provenance (PD-LIB-003, PD-REF-003; rules.venue_change): additive columns with '' defaults, so no row is
    rewritten. Every venue stored before them reads provenance '' (unknown), which is protected like a manual value:
    nothing recorded which venues were automatic, so none is overwritten by a later replacement."""
    existing = {r[1] for r in c.execute('PRAGMA table_info(papers)')}
    for field, sql in VENUE_COLUMNS.items():
        if field not in existing:
            c.execute('ALTER TABLE papers ADD COLUMN ' + field + ' ' + sql)


def apply_venue(c, pid, venue):
    """Apply a recognised venue to the paper's stored one inside the caller's transaction (rules.venue_change);
    returns the outcome."""
    row = c.execute('SELECT journal,journal_provenance,journal_candidate FROM papers WHERE id=?', (pid,)).fetchone()
    if row is None:
        raise NotFound('文献不存在')
    fields, outcome = library_rules.venue_change(row['journal'], row['journal_provenance'], row['journal_candidate'], venue)
    if fields:
        c.execute('UPDATE papers SET ' + ','.join(k + '=?' for k in fields) + ' WHERE id=?', list(fields.values()) + [pid])
    return outcome


def create_from_metadata(ctx, body):
    """Manual creation from title/authors/year/journal/DOI; an existing DOI returns that paper as the duplicate.

    The DOI check and the insert run in one locked BEGIN IMMEDIATE transaction, so two concurrent adds of the
    same DOI create one paper."""
    doi = str(body.get('doi', '')).strip()
    title = str(body.get('title', '')).strip()
    if not title:
        raise InvalidInput('标题不能为空')
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        if doi:
            row = c.execute('SELECT * FROM papers WHERE lower(doi)=lower(?)', (doi,)).fetchone()
            if row:
                return {'paper': unpack(row), 'duplicate': True}
        pid = uuid.uuid4().hex
        now = time.time()
        try:
            row = new_paper_row({'id': pid, 'title': title[:600], 'authors': body.get('authors', []), 'year': str(body.get('year', ''))[:10],
                                 'journal': str(body.get('journal', ''))[:500],
                                 'journal_provenance': 'manual' if str(body.get('journal', '')).strip() else '', 'doi': doi[:300], 'created': now, 'updated': now})
        except library_rules.AuthorError as error:
            raise InvalidInput(str(error))
        insert_paper(c, row)
    with ctx.connect() as c:
        return {'paper': library_folders.memberships(c, [unpack(ctx.paper(pid))])[0], 'duplicate': False}


def demo_paper(ctx):
    """The demonstration paper's row, or None."""
    with ctx.connect() as c:
        return c.execute('SELECT * FROM papers WHERE demo=1').fetchone()


def all_rows(c):
    return c.execute('SELECT * FROM papers').fetchall()


def exists(c, pid):
    """The paper's row marker, or None (a truthiness check)."""
    return c.execute('SELECT 1 FROM papers WHERE id=?', (pid,)).fetchone()


def stored(c, pid):
    """The paper's full stored row, or None."""
    return c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone()


def find(c, identifier, columns):
    """The given columns (a constant column list) of the paper with this stable ID, or None."""
    return c.execute('SELECT %s FROM papers WHERE id=?' % columns, (identifier,)).fetchone()


def summary(c, pid):
    """id, title and pages of one paper, or None."""
    return c.execute('SELECT id,title,pages FROM papers WHERE id=?', (pid,)).fetchone()


def summaries(c, ids):
    """id, title and pages of the listed papers that exist."""
    return [dict(row) for row in c.execute('SELECT id,title,pages FROM papers WHERE id IN (%s)' % ','.join('?' * len(ids)), list(ids))] if ids else []


def with_pdf(c, digest):
    """The id row of the paper whose PDF has this SHA-256, or None."""
    return c.execute('SELECT id FROM papers WHERE sha256=?', (digest,)).fetchone()


def same_title(c, titles):
    """Papers whose whole title equals one of `titles` up to library_rules.title_key (PD-EXT-001 同标题冲突), oldest
    first: id, title, authors (list), year, has_pdf and sha256. Comparison only; nothing is written."""
    keys = {library_rules.title_key(title) for title in titles} - {''}
    if not keys:
        return []
    rows = c.execute('SELECT id,title,authors,year,filename,sha256 FROM papers ORDER BY created, id')
    return [_candidate(row) for row in rows if library_rules.title_key(row['title']) in keys]


def candidate(c, pid):
    """One paper in the shape of a `same_title` candidate (the target of an update check, PD-EXT-001), or None."""
    row = c.execute('SELECT id,title,authors,year,filename,sha256 FROM papers WHERE id=?', (pid,)).fetchone()
    return _candidate(row) if row else None


def _candidate(row):
    return {'id': row['id'], 'title': row['title'], 'year': row['year'] or '',
            'authors': library_rules.decode_authors(row['authors']), 'has_pdf': bool(row['filename']), 'sha256': row['sha256'] or ''}


def touch(c, pid, now):
    """Mark the paper as changed at now (folder membership edits from other entries)."""
    c.execute('UPDATE papers SET updated=? WHERE id=?', (now, pid))


def add_to_folders(c, pid, ids):
    """Add the paper to every listed folder inside c, never removing one; False and nothing written if any folder is missing.

    A paper that had no folder leaves the independent unfiled order; the paper is marked changed when a membership was added."""
    known = {r[0] for r in c.execute('SELECT id FROM folders')}
    if any(fid not in known for fid in ids):
        return False
    before = c.execute('SELECT COUNT(*) FROM paper_folders WHERE paper_id=?', (pid,)).fetchone()[0]
    if library_folders.link(c, pid, ids):
        if not before:
            sidebar_order.forget(c, pid, [sidebar_order.UNFILED])
        touch(c, pid, time.time())
    return True


def reference_targets(c):
    """id, title and DOI of every paper, for matching parsed references to the library."""
    return [dict(row) for row in c.execute('SELECT id,title,doi FROM papers')]


def search(ctx, q):
    """IDs of papers whose full text, remarks or note content/quote contain q (case-insensitive)."""
    if not q.strip():
        return []
    with ctx.connect() as c:
        rows = c.execute('SELECT DISTINCT p.id FROM papers p LEFT JOIN notes n ON n.paper_id=p.id WHERE instr(lower(p.fulltext),lower(?))>0 OR instr(lower(n.content),lower(?))>0 OR instr(lower(n.quote),lower(?))>0 OR instr(lower(p.remarks),lower(?))>0', (q, q, q, q)).fetchall()
    return [r['id'] for r in rows]


def update_paper(ctx, pid, body):
    """The web edit: update_paper_transaction in its own write transaction."""
    with ctx.lock, ctx.connect() as c:
        c.execute('BEGIN IMMEDIATE')
        return update_paper_transaction(c, pid, body)


# Backups of replaced PDFs made before HOF-20261120-016 r2: <data>/replaced-pdfs/<paper id>/<folder>/. Replacing no
# longer adds any; the ones left belong to one paper and are removed only when that paper is deleted (PD-LIB-013).
REPLACED_DIR = 'replaced-pdfs'
PAPER_ID = re.compile(r'[a-f0-9]{32}')


def _replaced_folder(ctx, pid):
    if not isinstance(pid, str) or not PAPER_ID.fullmatch(pid):
        raise InvalidInput('文献编号无效')
    return ctx.data / REPLACED_DIR / pid


def replaced_backups(ctx, pid):
    """How many old-PDF backups of the paper are stored: {'count': n} (0 when there are none)."""
    p = ctx.paper(pid)
    folder = _replaced_folder(ctx, p['id'])
    if folder.is_symlink() or not folder.is_dir():
        return {'count': 0}
    return {'count': sum(1 for entry in folder.iterdir() if entry.is_dir() and not entry.is_symlink())}


def _remove_replaced(ctx, pid):
    """Remove only replaced-pdfs/<pid>/ (a symbolic link there is removed, never followed). Raises OSError."""
    folder = _replaced_folder(ctx, pid)
    if folder.is_symlink():
        folder.unlink()
    elif folder.exists():
        shutil.rmtree(folder)
    return not folder.exists()


CLEANUP_FAILED = '文献已删除，但部分文件或分析缓存未能清理（{0}）；可重试清理'


def _require_finished_tasks(ctx, pid, c):
    """Called with workers.lock then ctx.lock, the same order used to start/resume a local task."""
    active = [run for run in ctx.ai_runs.values() if run.paper_id == pid and run.task and not run.task.done()]
    if any(run.kind == 'translation' for run in active):
        raise Conflict('这篇文献的翻译尚未结束，请等待翻译完成或停止后再删除。')
    if active:
        raise Conflict('这篇文献的 AI 回答尚未结束，请等待回答完成或停止后再删除。')
    jobs = c.execute('SELECT id,status FROM translation_jobs WHERE paper_id=?', (pid,)).fetchall()
    if any(row['status'] in {'running', 'pausing'} or (
            row['id'] in ctx.translation_jobs.threads and ctx.translation_jobs.threads[row['id']].is_alive())
           for row in jobs):
        raise Conflict('这篇文献的本机翻译尚未结束，请等待任务结束或停止后再删除。')


def delete_paper(ctx, pid):
    """Delete a paper row, then its stored PDF, its old-PDF backups and its analysis cache.

    The database delete commits first. Removing replaced-pdfs/<id>/ touches only that paper's folder (never another
    paper's, the user's original import files or exported backup archives). If it fails the answer says so instead of
    full success: {'ok': False, 'deleted': True, 'cleanup_failed': 'paper_content', 'detail'}; cleanup can then be
    retried with `retry_deleted_cleanup`."""
    p = ctx.paper(pid)
    with ctx.translation_jobs.lock, ctx.lock, ctx.connect() as c:
        _require_finished_tasks(ctx, p['id'], c)
    # Revoke remote generations and wait outside the write lock; a provider that cannot settle blocks deletion.
    remote_tasks.cancel_paper(ctx, p['id'])
    with ctx.translation_jobs.lock, ctx.lock:
        from backend.storage import retention
        with ctx.connect() as c:
            c.execute('BEGIN IMMEDIATE')
            # A local task or AI question may have started while remote cancellation settled.
            _require_finished_tasks(ctx, p['id'], c)
            ctx.delete_paper_copies(c, p['id'])
            c.execute('UPDATE paper_number_reservations SET deleted_at=COALESCE(deleted_at,?) WHERE paper_id=?', (time.time(), p['id']))
            for relative in ([str((ctx.files / p['filename']).relative_to(ctx.data))] if p['filename'] else []) + ['replaced-pdfs/' + p['id']]:
                retention.queue_delete(c, relative)
            c.execute('DELETE FROM papers WHERE id=?', (p['id'],))
        # Connection exit commits first. A rejected statement or commit must keep
        # the original reviewed candidates and previews usable without re-query.
        ctx.forget_deleted_paper(p['id'])
        try:
            _remove_replaced(ctx, p['id'])
            retention.sweep(ctx)
            failure = None
        except (OSError, sqlite3.Error) as error:
            failure = type(error).__name__
    if failure:
        return {'ok': False, 'deleted': True, 'cleanup_failed': 'paper_content', 'detail': CLEANUP_FAILED.format(failure)}
    return {'ok': True}


def retry_deleted_cleanup(ctx, pid):
    """Remove the old-PDF backups left by a deleted paper whose cleanup failed. A paper still in the library keeps
    them (Conflict): they go only with the paper itself."""
    folder = _replaced_folder(ctx, pid)
    with ctx.lock:
        with ctx.connect() as c:
            if c.execute('SELECT 1 FROM papers WHERE id=?', (pid,)).fetchone():
                raise Conflict('这篇文献仍在文献库中；旧 PDF 备份只随删除文献一起删除')
        existed = folder.exists() or folder.is_symlink()
        try:
            _remove_replaced(ctx, pid)
            from backend.storage import retention
            retention.sweep(ctx)
        except (OSError, sqlite3.Error) as error:
            raise OperationFailed('部分文件或分析缓存仍未能清理（' + type(error).__name__ + '），请检查文件权限后重试') from error
    return {'ok': True, 'removed': existed}


def update_paper_transaction(c, pid, body):
    row = c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone()
    if row is None:
        raise NotFound('文献不存在')
    p = dict(row)
    if {'page','read_offset','last_read_at','reading_progress','read_position_known','read_position_evidence'} & body.keys():
        raise InvalidInput('资料更新不能写阅读位置，请通过真实 PDF 阅读交互保存')
    if 'folder_id' in body:
        raise InvalidInput('文件夹归属请使用 folder_ids 数组')
    allowed = {'title', 'authors', 'year', 'journal', 'journal_candidate', 'doi', 'abstract', 'tags', 'status', 'remarks', 'takeaway', 'importance', 'impact_factor', 'quartile', 'metric_year', *library_rules.TERM_FIELDS}
    submitted = set(body) - {'expected_fields'}
    if not submitted or submitted - (allowed | {'folder_ids'}):
        raise InvalidInput('资料更新必须只包含本次修改字段，文件夹请使用 folder_ids')
    expected = body.get('expected_fields')
    if not isinstance(expected, dict) or set(expected) != submitted:
        raise InvalidInput('expected_fields 必须与本次修改字段完全对应，文件夹请使用 folder_ids')
    list_fields = {'authors', 'tags', 'folder_ids', *library_rules.TERM_FIELDS}
    if any(field not in list_fields and (isinstance(body[field], bool) or not isinstance(body[field], (str, int, float, type(None))))
           for field in submitted):
        raise InvalidInput('资料字段类型无效；文字字段不能提交对象、数组或布尔值')
    current = library_folders.memberships(c, [unpack(row)])[0]
    def normalized(field, value):
        if field == 'authors':
            if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
                raise InvalidInput('预期作者必须是姓名字符串数组')
            return [v.strip() for v in value]
        if field in library_rules.TERM_FIELDS:
            if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
                raise InvalidInput('预期关键词或单位必须是字符串数组')
            return list(dict.fromkeys(v.strip() for v in value if v.strip()))
        if field in {'tags', 'folder_ids'}:
            if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
                raise InvalidInput('预期标签或文件夹必须是字符串数组')
            return sorted({v.strip() for v in value if v.strip()})
        if field == 'importance':
            if isinstance(value, bool) or not isinstance(value, (str, int, float, type(None))):
                raise InvalidInput('预期重要度必须是有效数字')
            try:
                number = float(value or 0)
                if not math.isfinite(number):
                    raise ValueError()
                return number
            except (ValueError, TypeError):
                raise InvalidInput('预期重要度必须是有效数字')
        if isinstance(value, bool) or not isinstance(value, (str, int, float, type(None))):
            raise InvalidInput('预期资料字段必须是文字或空值')
        return '' if value is None else str(value)
    conflicts = [field for field, value in expected.items() if normalized(field, current.get(field)) != normalized(field, value)]
    if conflicts:
        raise Conflict('文献信息已变化，请重新核对：' + '、'.join(conflicts))
    values = {k: v for k, v in body.items() if k in allowed}
    if 'title' in values and not str(values['title']).strip():
        raise InvalidInput('标题不能为空')
    # Same field rules as the web form and in-place editors (PD-LIB-004); only submitted fields are checked.
    for field, label in (('year', '年份'), ('metric_year', '指标年份')):
        if field in values:
            text = '' if values[field] is None else str(values[field]).strip()
            if text and not (re.fullmatch(r'\d{4}', text) and 1000 <= int(text) <= 9999):
                raise InvalidInput(label + '须为空或 1000–9999 的整数；原资料未修改')
            values[field] = text
    if 'impact_factor' in values:
        text = '' if values['impact_factor'] is None else str(values['impact_factor']).strip()
        try:
            if text and not math.isfinite(float(text)):
                raise ValueError()
        except ValueError:
            raise InvalidInput('影响因子须为数字；原资料未修改')
        values['impact_factor'] = text
    if 'doi' in values and str(values['doi'] or '') != str(p.get('doi') or ''):
        values['doi'] = re.sub(r'^doi:\s*', '', re.sub(r'^(?:https?://)?(?:dx\.)?doi\.org/', '', str(values['doi'] or '').strip(), flags=re.I), flags=re.I).strip()
    if {'impact_factor', 'quartile', 'metric_year'} & values.keys():
        merged = {field: str(values.get(field, p.get(field)) or '').strip() for field in ('impact_factor', 'quartile', 'metric_year')}
        if (merged['impact_factor'] or merged['quartile']) and not merged['metric_year']:
            raise InvalidInput('填写影响因子或分区时须同时填写指标年份；原资料未修改')
    if 'authors' in values:
        try:
            values['authors'] = library_rules.encode_authors(library_rules.clean_authors(values['authors']))
        except library_rules.AuthorError as error:
            raise InvalidInput(str(error))
    for field in library_rules.TERM_FIELDS:
        if field in values:
            try:
                values[field] = library_rules.encode_terms(library_rules.clean_terms(values[field]))
            except library_rules.TermError as error:
                raise InvalidInput(str(error))
    if 'status' in values and values['status'] not in {'unread', 'reading', 'done'}:
        raise InvalidInput('阅读状态无效')
    if 'tags' in values:
        try:
            values['tags'] = json.dumps(library_rules.replace_tags(json.loads(p['tags'] or '[]'), values['tags']), ensure_ascii=False)
        except library_rules.TagError as error:
            raise InvalidInput(str(error))
    if 'importance' in values:
        try:
            values['importance'] = max(0, min(5, int(values['importance'])))
        except (ValueError, TypeError):
            raise InvalidInput('重要度无效')
    # A venue written by a person is manual: later imports keep it and only offer their value (PD-REF-003). The offered
    # candidate can only be dismissed here (''); adopting it is a venue write, which settles the offer as well.
    if 'journal_candidate' in values and values['journal_candidate'] not in ('', None):
        raise InvalidInput('识别到的发表载体只能采用或忽略；原资料未修改')
    if 'journal' in values:
        values['journal_provenance'] = 'manual'
        values['journal_candidate'] = ''
    elif 'journal_candidate' in values:
        values['journal_candidate'] = ''
    values['updated'] = time.time()
    if 'takeaway' in values:
        if not isinstance(values['takeaway'], str) or len(values['takeaway']) > 1000:
            raise InvalidInput('阅读要点最多 1000 个字符，请缩短后保存；原内容未修改')
        values['takeaway'] = values['takeaway'].strip()
    if 'folder_ids' in body:
        ids = library_folders.validate(c, body['folder_ids'])
        library_folders.replace(c, pid, ids)
    c.execute('UPDATE papers SET ' + ','.join(k + '=?' for k in values) + ' WHERE id=?', list(values.values()) + [pid])
    result = library_folders.memberships(c, [unpack(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone())])[0]
    return result


def bulk_update(c, ids, values):
    """Apply one bulk edit to every listed paper inside c; any missing paper or invalid value applies nothing.

    Added tags follow the paper tag rule (library.rules.add_tags). Every paper's result is checked before anything is
    written: one paper over 30 distinct tags refuses the whole batch, with no truncation and no partial save."""
    papers = []
    for pid in ids:
        p = c.execute('SELECT id,tags FROM papers WHERE id=?', (pid,)).fetchone()
        if p is None:
            raise NotFound('文献不存在，批量操作未应用')
        papers.append(dict(p))
    if 'status' in values and values['status'] not in {'unread', 'reading', 'done'}:
        raise InvalidInput('阅读状态无效')
    folder_ids = library_folders.validate(c, values['folder_ids']) if 'folder_ids' in values else None
    tags, over = {}, 0
    if 'add_tags' in values:
        try:
            library_rules.clean_tags(values['add_tags'])
        except library_rules.TagError as error:
            raise InvalidInput(str(error))
        for p in papers:
            try:
                tags[p['id']] = library_rules.add_tags(json.loads(p['tags'] or '[]'), values['add_tags'])
            except library_rules.TagError:
                over += 1
        if over:
            raise InvalidInput('批量加标签未应用：%d 篇文献加入后将超过每篇 %d 个标签；请减少后再试，所有文献均未修改' % (over, library_rules.MAX_PAPER_TAGS))
    for p in papers:
        fields = {k:v for k,v in values.items() if k not in {'add_tags', 'folder_ids'}}
        if 'add_tags' in values:
            fields['tags'] = json.dumps(tags[p['id']], ensure_ascii=False)
        fields['updated'] = time.time()
        if folder_ids is not None:
            library_folders.replace(c, p['id'], folder_ids)
        c.execute('UPDATE papers SET ' + ','.join(k+'=?' for k in fields) + ' WHERE id=?', list(fields.values())+[p['id']])


def migrate_number_reservations(c):
    c.execute('CREATE TABLE IF NOT EXISTS paper_number_reservations(code TEXT PRIMARY KEY,paper_id TEXT NOT NULL UNIQUE,deleted_at REAL)')


def expire_number_reservations(c, now):
    c.execute('DELETE FROM paper_number_reservations WHERE deleted_at IS NOT NULL AND deleted_at<=?', (now - 30 * 86400,))


def migrate_upload_receipts(c):
    c.execute('''CREATE TABLE IF NOT EXISTS library_uploads(
        request_id TEXT PRIMARY KEY,paper_id TEXT NOT NULL,status TEXT NOT NULL,file_sha256 TEXT NOT NULL,created REAL NOT NULL)''')


def upload_receipt(c, request_id, digest=None):
    row=c.execute('SELECT * FROM library_uploads WHERE request_id=? AND created>?', (request_id, time.time()-30*86400)).fetchone()
    if row is None:
        return None
    if digest is not None and digest!=row['file_sha256']:
        raise Conflict('此导入编号已用于另一份文件，请重新选择文件')
    if row['status']=='discarded':
        return {'status':'discarded','replayed':True}
    stored_row=stored(c,row['paper_id'])
    if stored_row is None:
        return {'status':'deleted','replayed':True}
    return {'status':row['status'],'paper':library_folders.memberships(c,[unpack(stored_row)])[0],'replayed':True}


def record_upload(c, request_id, status, paper_id, digest):
    c.execute('INSERT OR IGNORE INTO library_uploads VALUES(?,?,?,?,?)', (request_id,paper_id,status,digest,time.time()))


def expire_uploads(c, now):
    c.execute('DELETE FROM library_uploads WHERE created<=?', (now-30*86400,))


def completed_uploads(c):
    return {r[0] for r in c.execute('SELECT request_id FROM library_uploads')}
