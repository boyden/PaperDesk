"""Paper records shared by the web API and MCP: row decoding, library listing, the one new-paper write, manual
creation, the checked update transaction, deletion, search and the bulk update of status, folders and added tags."""
import json
import math
import re
import time
import uuid

from fastapi import HTTPException

from backend.library import folders as library_folders
from backend.library import authors as paper_authors
from backend.library import ids as paper_ids
from backend.library import sidebar_order
from backend.library import terms as paper_terms
from backend.notes import rules as note_rules


def unpack(row):
    d = dict(row)
    for k in ('tags', 'rects', 'segments', 'geometry'):
        if k in d:
            d[k] = json.loads(d[k])
    if 'authors' in d and 'title' in d:
        d['authors'] = paper_authors.decode(d['authors'])
        for field in paper_terms.FIELDS:
            if field in d:
                d[field] = paper_terms.decode(d[field])
    d.pop('fulltext', None)
    return d


def library_rows(c, identifier=None):
    # Avoid loading every paper's full text and scanning notes once per paper.
    columns = ','.join('p."' + r[1].replace('"', '""') + '"' for r in c.execute('PRAGMA table_info(papers)') if r[1] != 'fulltext')
    if identifier:
        # One paper: count only its own notes through notes_paper, never the whole library (06 D2).
        rows = c.execute('SELECT ' + columns + ''',(SELECT COUNT(*) FROM notes n WHERE n.paper_id=p.id
            AND organized_note(n.kind,n.content,n.quote)=1) note_count FROM papers p
            WHERE p.id=? OR p.short_id=? ORDER BY p.updated DESC''', (identifier, identifier))
        return [unpack(r) for r in rows]
    rows = c.execute('SELECT ' + columns + ''',COALESCE(n.note_count,0) note_count FROM papers p
        LEFT JOIN (SELECT paper_id,COUNT(*) note_count FROM notes
          WHERE organized_note(kind,content,quote)=1
          GROUP BY paper_id) n ON n.paper_id=p.id ORDER BY p.updated DESC''')
    return [unpack(r) for r in rows]


# How each way of creating a paper reads its author list; every one stores the JSON name array (PD-LIB-016).
AUTHOR_RULES = {'user': paper_authors.clean, 'source': paper_authors.from_source,
                'legacy': lambda value: paper_authors.from_legacy(value)[0]}


def new_paper_row(values, authors='user'):
    """Stored columns of a new paper, shared by manual creation, PDF and ReadPaper import and restore.

    Converts the author list by its entry's rule (AUTHOR_RULES; 'user' raises paper_authors.AuthorError) and a tag
    list to JSON. Length limits and other field rules differ per entry and stay with the caller."""
    row = dict(values)
    if 'authors' in row:
        row['authors'] = paper_authors.encode(AUTHOR_RULES[authors](row['authors']))
    if isinstance(row.get('tags'), list):
        row['tags'] = json.dumps(row['tags'], ensure_ascii=False)
    return row


def insert_paper(c, row, short_id=None):
    """The one INSERT of a new paper (a new_paper_row) inside the caller's transaction; reserves its short ID."""
    c.execute('INSERT INTO papers(' + ','.join(row) + ') VALUES(' + ','.join('?' * len(row)) + ')', list(row.values()))
    return paper_ids.assign(c, row['id'], short_id)


def create_from_metadata(ctx, body):
    """Manual creation from title/authors/year/journal/DOI; an existing DOI returns that paper as the duplicate."""
    doi = str(body.get('doi', '')).strip()
    title = str(body.get('title', '')).strip()
    if not title:
        raise HTTPException(400, '标题不能为空')
    with ctx.connect() as c:
        if doi:
            row = c.execute('SELECT * FROM papers WHERE lower(doi)=lower(?)', (doi,)).fetchone()
            if row:
                return {'paper': unpack(row), 'duplicate': True}
        pid = uuid.uuid4().hex
        now = time.time()
        try:
            row = new_paper_row({'id': pid, 'title': title[:600], 'authors': body.get('authors', []), 'year': str(body.get('year', ''))[:10],
                                 'journal': str(body.get('journal', ''))[:500], 'doi': doi[:300], 'created': now, 'updated': now})
        except paper_authors.AuthorError as error:
            raise HTTPException(400, str(error))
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
    """The given columns (a constant column list) of the paper with this id or short ID, or None."""
    return c.execute('SELECT %s FROM papers WHERE id=? OR short_id=?' % columns, (identifier, identifier)).fetchone()


def summary(c, pid):
    """id, short_id, title and pages of one paper, or None."""
    return c.execute('SELECT id,short_id,title,pages FROM papers WHERE id=?', (pid,)).fetchone()


def summaries(c, ids):
    """id, short_id, title and pages of the listed papers that exist."""
    return [dict(row) for row in c.execute('SELECT id,short_id,title,pages FROM papers WHERE id IN (%s)' % ','.join('?' * len(ids)), list(ids))] if ids else []


def with_pdf(c, digest):
    """The id row of the paper whose PDF has this SHA-256, or None."""
    return c.execute('SELECT id FROM papers WHERE sha256=?', (digest,)).fetchone()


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


def delete_paper(ctx, pid):
    """Delete a paper row, its stored PDF and its analysis cache."""
    p = ctx.paper(pid)
    with ctx.lock, ctx.connect() as c:
        c.execute('DELETE FROM papers WHERE id=?', (pid,))
        if p['filename']:
            (ctx.files / p['filename']).unlink(missing_ok=True)
    if p['sha256']:
        ctx.analysis.forget(p['sha256'])


def update_paper_transaction(c, pid, body):
    row = c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone()
    if row is None:
        raise HTTPException(404, '文献不存在')
    p = dict(row)
    if {'page','read_offset','last_read_at','reading_progress','read_position_known','read_position_evidence'} & body.keys():
        raise HTTPException(400,'资料更新不能写阅读位置，请通过真实 PDF 阅读交互保存')
    if 'folder_id' in body:
        raise HTTPException(400, '文件夹归属请使用 folder_ids 数组')
    allowed = {'title', 'authors', 'year', 'journal', 'doi', 'abstract', 'tags', 'status', 'remarks', 'takeaway', 'importance', 'impact_factor', 'quartile', 'metric_year', *paper_terms.FIELDS}
    if 'expected_fields' in body:
        expected = body['expected_fields']
        submitted = set(body) & (allowed | {'folder_ids'})
        if not isinstance(expected, dict) or set(expected) != submitted:
            raise HTTPException(400, 'expected_fields 必须与本次修改字段完全对应，文件夹请使用 folder_ids')
        current = library_folders.memberships(c, [unpack(row)])[0]
        def normalized(field, value):
            if field == 'authors':
                if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
                    raise HTTPException(400, '预期作者必须是姓名字符串数组')
                return [v.strip() for v in value]
            if field in paper_terms.FIELDS:
                if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
                    raise HTTPException(400, '预期关键词或单位必须是字符串数组')
                return list(dict.fromkeys(v.strip() for v in value if v.strip()))
            if field in {'tags', 'folder_ids'}:
                if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
                    raise HTTPException(400, '预期标签或文件夹必须是字符串数组')
                return sorted({v.strip() for v in value if v.strip()})
            if field == 'importance':
                try:
                    number = float(value or 0)
                    if not math.isfinite(number):
                        raise ValueError()
                    return number
                except (ValueError, TypeError):
                    raise HTTPException(400, '预期重要度必须是有效数字')
            return '' if value is None else str(value)
        conflicts = [field for field, value in expected.items() if normalized(field, current.get(field)) != normalized(field, value)]
        if conflicts:
            raise HTTPException(409, '文献信息已变化，请重新核对：' + '、'.join(conflicts))
    values = {k: v for k, v in body.items() if k in allowed}
    if 'title' in values and not str(values['title']).strip():
        raise HTTPException(400, '标题不能为空')
    # Same field rules as the web form and in-place editors (PD-LIB-004); only submitted fields are checked.
    for field, label in (('year', '年份'), ('metric_year', '指标年份')):
        if field in values:
            text = '' if values[field] is None else str(values[field]).strip()
            if text and not (re.fullmatch(r'\d{4}', text) and 1000 <= int(text) <= 9999):
                raise HTTPException(400, label + '须为空或 1000–9999 的整数；原资料未修改')
            values[field] = text
    if 'impact_factor' in values:
        text = '' if values['impact_factor'] is None else str(values['impact_factor']).strip()
        try:
            if text and not math.isfinite(float(text)):
                raise ValueError()
        except ValueError:
            raise HTTPException(400, '影响因子须为数字；原资料未修改')
        values['impact_factor'] = text
    if 'doi' in values and str(values['doi'] or '') != str(p.get('doi') or ''):
        values['doi'] = re.sub(r'^doi:\s*', '', re.sub(r'^(?:https?://)?(?:dx\.)?doi\.org/', '', str(values['doi'] or '').strip(), flags=re.I), flags=re.I).strip()
    if {'impact_factor', 'quartile', 'metric_year'} & values.keys():
        merged = {field: str(values.get(field, p.get(field)) or '').strip() for field in ('impact_factor', 'quartile', 'metric_year')}
        if (merged['impact_factor'] or merged['quartile']) and not merged['metric_year']:
            raise HTTPException(400, '填写影响因子或分区时须同时填写指标年份；原资料未修改')
    if 'authors' in values:
        try:
            values['authors'] = paper_authors.encode(paper_authors.clean(values['authors']))
        except paper_authors.AuthorError as error:
            raise HTTPException(400, str(error))
    for field in paper_terms.FIELDS:
        if field in values:
            try:
                values[field] = paper_terms.encode(paper_terms.clean(values[field]))
            except paper_terms.TermError as error:
                raise HTTPException(400, str(error))
    if 'status' in values and values['status'] not in {'unread', 'reading', 'done'}:
        raise HTTPException(400, '阅读状态无效')
    if 'tags' in values:
        if not isinstance(values['tags'], list) or not all(isinstance(t, str) for t in values['tags']):
            raise HTTPException(400, '标签格式无效')
        cleaned_tags = list(dict.fromkeys(t.strip() for t in values['tags'] if t.strip()))
        if len(cleaned_tags) > 30:
            raise HTTPException(400, '文献标签最多30个，请减少后保存；原资料未修改')
        values['tags'] = json.dumps(cleaned_tags, ensure_ascii=False)
    if 'importance' in values:
        try:
            values['importance'] = max(0, min(5, int(values['importance'])))
        except (ValueError, TypeError):
            raise HTTPException(400, '重要度无效')
    values['updated'] = time.time()
    if 'takeaway' in values:
        if not isinstance(values['takeaway'], str) or len(values['takeaway']) > 1000:
            raise HTTPException(400, '阅读要点最多 1000 个字符，请缩短后保存；原内容未修改')
        values['takeaway'] = values['takeaway'].strip()
    if 'folder_ids' in body:
        ids = library_folders.validate(c, body['folder_ids'])
        library_folders.replace(c, pid, ids)
    c.execute('UPDATE papers SET ' + ','.join(k + '=?' for k in values) + ' WHERE id=?', list(values.values()) + [pid])
    result = library_folders.memberships(c, [unpack(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone())])[0]
    return result


def bulk_update(c, ids, values):
    """Apply one bulk edit to every listed paper inside c; any missing paper or invalid value applies nothing.

    Added tags use the note tag rule (trim, drop a leading #, case-insensitive dedupe, at most 30)."""
    papers = []
    for pid in ids:
        p = c.execute('SELECT id,tags FROM papers WHERE id=?', (pid,)).fetchone()
        if p is None:
            raise HTTPException(404, '文献不存在，批量操作未应用')
        papers.append(dict(p))
    if 'status' in values and values['status'] not in {'unread', 'reading', 'done'}:
        raise HTTPException(400, '阅读状态无效')
    folder_ids = library_folders.validate(c, values['folder_ids']) if 'folder_ids' in values else None
    try:
        added = note_rules.tags(values.get('add_tags', []))
        for p in papers:
            fields = {k:v for k,v in values.items() if k not in {'add_tags', 'folder_ids'}}
            if 'add_tags' in values:
                fields['tags'] = json.dumps(note_rules.tags(json.loads(p['tags']) + added), ensure_ascii=False)
            fields['updated'] = time.time()
            if folder_ids is not None:
                library_folders.replace(c, p['id'], folder_ids)
            c.execute('UPDATE papers SET ' + ','.join(k+'=?' for k in fields) + ' WHERE id=?', list(fields.values())+[p['id']])
    except note_rules.NoteError as error:
        raise HTTPException(error.status, error.detail) from None
