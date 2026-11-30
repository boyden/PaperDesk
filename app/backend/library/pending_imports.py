"""One import judgement for every new PDF, local upload or browser extension, and the imports that wait for the user
(PD-LIB-001 按实际标题查重/批量与恢复, PD-EXT-001 同标题冲突/冲突交互/后台及并发, PD-REF-003; HOF-20261119-001 r15/r16).

Judgement (`submit`): bytes first: a PDF whose exact bytes are already in the library is that paper. For the library's
own upload it settles at once ("existing", never a replacement; folders given with the upload are added to it as before,
PD-LIB-002). A caller that asks for the choice (`ask_same_file`, the browser extension: the user decided to always be
offered Replace / Keep, HOF-20261119-001) gets a wait instead: kind `same_title` with `same_file` (the view's
`same_file: true`) and that one paper (the paper owning those bytes) as the only candidate; no title step and no
`import` while that paper still owns them (see "Same file" below). Different bytes are compared by
title: the trusted titles (`rules.comparison_titles`: the checked article page's structured title, which only the
extension sends, and the PDF's metadata title and first-page heading; never the file name, tab title or URL) are matched
whole, up to `rules.title_key`, against every paper's title. Without a trusted title, or when the page and the PDF
disagree, nothing is created and the upload waits as kind `title` (the user confirms or edits the title, then `check`).
When papers with the same title exist it waits as kind `same_title` with each candidate (title, authors, year, PDF or
not, a `revision` of its id, title and file); the user picks `replace` (`pdf_import.replace_pdf` on that paper only),
`attach` (that paper has no PDF), or `keep` (nothing is written, no folder changes). No candidate left (deleted or
retitled meanwhile) offers `import`. Replace and attach never change folder memberships; a new paper gets the upload's
folders.

Atomic re-check: the last check and the write happen together under `ctx.lock` (reentrant; `pdf_import` takes it again
for its own transaction), for `submit` and for `resolve`, so a local upload and an extension import of the same title,
or two uploads of either kind, never both create a paper. A candidate whose revision changed, a vanished one, or a new
same-title paper answers pending again with `changed`, never a silent overwrite.

Staging: a waiting upload is kept on the server as `import-staging/<owner>-<token>.pdf` with its decision in the
matching `.json` (the PDF first, the decision last; each through a temporary file, fsync and an atomic rename), so it
survives a closed dialog or popup and browser or PaperDesk restarts. `owner` is `local` for the library's own upload and
the connection id for an extension connection; `key` is the client's request id (a retry or double submit of the same
key answers the same pending state). Staging is outside the library's PDFs and backups. It is removed by `keep`, by a
successful `check`/`replace`/`attach`/`import`, and at start (`recover`) when it is incomplete, unreadable, already in
the library (its bytes belong to a paper: settled before a crash removed it) (completed inputs only). A failure
leaves the library and the staged file as they were, so the user can retry. Source files on the user's disk are never
touched: the browser uploads a copy.

Venue (PD-LIB-003, HOF-20261121-003): the extension may send the article page's structured venue (`page_venue`). It is
kept with the decision only when the page's title is this PDF's trusted title (`rules.page_venue_matches`), and every
write (import, attach, replace) passes it to `pdf_import`, which combines it with the PDF's own venue by one rule.
The page's authors (`page_authors`, PD-EXT-001) are kept under the same condition and used only for a new paper.

Update check (PD-EXT-001 同一网址再次检查更新, HOF-20261119-001 r25): the extension may name the paper an upload is a
newer copy of (`update_of`, a paper id the caller has already checked it may name). Identical bytes follow the same-file
rule below (the extension asks for it, so they wait for Replace / Keep on the paper owning them). Different bytes never
create a paper: they always wait as kind `same_title` with that one paper as the
only candidate, whatever the PDF's title says; `title_match` tells the user whether the PDF's trusted title is that
paper's title (`same`), another one (`differs`) or could not be read (`unknown`). Replace / attach / keep work as above
under the same re-check; `import` is refused, and a target deleted meanwhile leaves only keep.

Same file (`ask_same_file`): the decision is re-checked under the library lock like any other; the candidate must still
own the staged bytes (else it is pending again with `changed`, or, with no candidate left, `keep` discards and `import`
answers `unknown` so the caller fetches and submits again for a fresh judgement; an update check keeps only `keep`).
`replace` writes no PDF bytes, since there are none to write: the paper's file, page texts, notes and their anchors,
figure regions and reading position stay exactly as they are; in one transaction the upload's `source` becomes the
paper's current source and the upload's venue goes through `rules.venue_change` as a replacement would (an empty or
automatic venue updated, a manual one kept with a candidate), and the outcome is `replaced`. `keep` writes no PDF,
source or venue and settles as `existing` for that paper (the caller's record keeps the outcome, as identical bytes
always did). On both, the folders chosen with the upload that still exist are added to the paper (the PD-LIB-002 rule
for identical bytes; folders deleted meanwhile are skipped, never a failure); replace of different bytes still never
changes folders. When a non-same-file wait of such a caller finds its bytes in the library at its re-check (they
arrived meanwhile), it turns into a same-file wait and answers pending with `changed`. `recover` keeps a same-file
wait whose bytes are in the library (that is its normal state); only age and incompleteness remove it.

`record(c, status, paper)`, when a caller keeps its own ledger (the extension), runs inside the library write's
transaction. `source` becomes the current source of the PDF written in that transaction (imported, attached or
replaced, including a same-file replace, PD-EXT-001 来源记录); `existing` (identical bytes, or keep on a same-file
wait), keep and failures leave the paper's source unchanged.
"""
import hashlib
import json
import os
import re
import time
import uuid
from pathlib import Path

from backend.library import folders as library_folders
from backend.library import pdf_import
from backend.library import records
from backend.library import rules
from backend.library import service as library_service
from backend.shared.errors import Conflict, InvalidInput, NotFound, TooLarge

STAGING_DIR = 'import-staging'
OLD_STAGING_DIR = 'extension-staging'  # the r15 extension-only staging, adopted once by `recover`
MAX_PENDING = 50          # per extension connection
MAX_LOCAL_PENDING = 1000  # the library's own uploads (a folder import may hold many untitled PDFs)
LOCAL = 'local'
KEY = re.compile(r'[A-Za-z0-9._:-]{8,128}')
OUTCOMES = ('imported', 'existing', 'replaced', 'attached')
ACTIONS = ('check', 'replace', 'attach', 'import', 'keep')
TOO_MANY_PENDING = '待处理的导入过多，请先处理已有的待处理导入'
UPDATE_GONE = '找不到要检查更新的文献，可能已在PaperDesk中删除；未写入任何内容'
UPDATE_NO_IMPORT = '检查更新不会新增文献，请选择替换或不替换'
BAD_KEY = 'request_id 需为8至128个字母、数字或 ._:- 字符'


def valid_key(value):
    if not isinstance(value, str) or not KEY.fullmatch(value):
        raise InvalidInput(BAD_KEY)
    return value


def revision(paper):
    """What the user saw of one same-title candidate: its id, title and current PDF."""
    return hashlib.sha256('\0'.join((paper['id'], paper['title'] or '', paper['sha256'] or '')).encode()).hexdigest()[:16]


# ---------------------------------------------------------------- staging

def _folder(ctx):
    return Path(ctx.data) / STAGING_DIR


def _path(ctx, owner, key):
    return _folder(ctx) / (owner + '-' + hashlib.sha256(key.encode()).hexdigest()[:32] + '.json')


def _write_file(path, data):
    temporary = path.with_name(path.name + '.tmp')
    fd = os.open(temporary, os.O_CREAT | os.O_TRUNC | os.O_WRONLY, 0o600)
    try:
        with os.fdopen(fd, 'wb') as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def _load(path):
    """The decision stored at `path` when its PDF is complete, else None."""
    try:
        meta = json.loads(path.read_text())
        if path.with_suffix('.pdf').stat().st_size != meta['size'] or not isinstance(meta['owner'], str) or not isinstance(meta['key'], str):
            return None
    except (OSError, ValueError, KeyError, TypeError):
        return None
    return meta


def read(ctx, owner, key):
    """The decision of one waiting upload, or None (no complete staging for it)."""
    meta = _load(_path(ctx, owner, key))
    return meta if meta and meta['owner'] == owner and meta['key'] == key else None


def waiting(ctx, owner):
    """Every complete waiting upload of `owner`, oldest first."""
    folder = _folder(ctx)
    if not folder.is_dir():
        return []
    found = [meta for path in folder.glob(owner + '-*.json') if (meta := _load(path)) and meta['owner'] == owner]
    return sorted(found, key=lambda meta: (meta.get('created', 0), meta['key']))


def _save(ctx, meta):
    meta['updated'] = time.time()
    _write_file(_path(ctx, meta['owner'], meta['key']), json.dumps(meta, ensure_ascii=False).encode())


def _stage(ctx, raw, meta, limit):
    """Keep the PDF and its decision until the user settles it: the PDF first, the decision last (what makes it pending)."""
    folder = _folder(ctx)
    folder.mkdir(exist_ok=True)
    path = _path(ctx, meta['owner'], meta['key'])
    if not path.exists() and len(list(folder.glob(meta['owner'] + '-*.json'))) >= limit:
        raise Conflict(TOO_MANY_PENDING)
    _write_file(path.with_suffix('.pdf'), raw)
    meta['created'] = time.time()
    _save(ctx, meta)


def discard(ctx, owner, key):
    """Remove only this upload's staged files; a failed removal is left to the next start."""
    path = _path(ctx, owner, key)
    for item in (path, path.with_suffix('.pdf')):
        try:
            item.unlink(missing_ok=True)
        except OSError:
            pass


def _candidates(c, meta):
    """The papers a waiting upload may replace, read fresh: the paper still owning a same-file upload's bytes, the update
    check's own paper, or every same-title paper."""
    if meta.get('same_file'):
        target = records.candidate(c, meta['same_file'])
        return [target] if target and target['sha256'] == meta['sha256'] else []
    if meta.get('update_of'):
        target = records.candidate(c, meta['update_of'])
        return [target] if target else []
    return records.same_title(c, meta['titles']) if meta['kind'] == 'same_title' else []


def view(c, meta, changed=False):
    """A waiting upload as the user sees it; same-title candidates are read fresh from the library."""
    papers = _candidates(c, meta)
    update = {'update_of': meta['update_of'], 'title_match': meta['title_match']} if meta.get('update_of') else {}
    same = {'same_file': True} if meta.get('same_file') else {}
    return {**update, **same, 'kind': meta['kind'], 'reason': meta['reason'], 'title': meta['titles'][0] if meta['titles'] else meta['suggestion'],
            'suggestion': meta['suggestion'], 'alternatives': meta['alternatives'], 'filename': meta['filename'], 'changed': changed,
            'papers': [{'id': p['id'], 'title': p['title'], 'authors': p['authors'][:3],
                        'more_authors': len(p['authors']) > 3, 'year': p['year'], 'has_pdf': p['has_pdf'], 'revision': revision(p)}
                       for p in papers]}


def pending(ctx, owner, key):
    """{'status': 'pending', 'pending': view} for a waiting upload, or None."""
    meta = read(ctx, owner, key)
    if meta is None:
        return None
    with ctx.connect() as c:
        return {'status': 'pending', 'pending': view(c, meta)}


def _adopt_old_staging(ctx):
    """One-time move of the r15 extension staging (`extension-staging/<connection>-<token>`, keyed by connection_id and
    request_id) into the shared staging with the current decision fields; the old directory is removed afterwards."""
    old = Path(ctx.data) / OLD_STAGING_DIR
    if not old.is_dir():
        return
    folder = _folder(ctx)
    folder.mkdir(exist_ok=True)
    for path in sorted(old.glob('*.json')):
        try:
            meta = json.loads(path.read_text())
            owner, key = meta.pop('connection_id'), meta.pop('request_id')
            url = meta.pop('article_url', '')
            meta.update(owner=owner, key=key, source=['web', url] if url else None, folders=[])
            target = _path(ctx, owner, key)
            if path.with_suffix('.pdf').is_file() and not target.exists():
                os.replace(path.with_suffix('.pdf'), target.with_suffix('.pdf'))
                _write_file(target, json.dumps(meta, ensure_ascii=False).encode())
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            continue
    for path in old.iterdir():
        if path.is_file():
            path.unlink(missing_ok=True)
    try:
        old.rmdir()
    except OSError:
        pass


def recover(ctx, completed=()):
    """At start: keep each complete waiting upload; remove temporary files, halves of a pair, unreadable decisions,
    uploads proved settled by their transactional receipt. Matching PDF bytes alone do not prove the waiting
    request finished (complete undecided uploads never expire). Returns {'kept', 'removed'}."""
    _adopt_old_staging(ctx)
    folder = _folder(ctx)
    if not folder.is_dir():
        return {'kept': 0, 'removed': 0}
    kept = removed = 0
    with ctx.connect() as c:
        for path in sorted(folder.iterdir()):
            if path.suffix == '.json' and path.with_suffix('.pdf').is_file():
                meta = _load(path)
                try:
                    fresh = meta is not None and (meta['owner'],meta['key']) not in completed
                except (KeyError, TypeError):
                    fresh = False
                if fresh:
                    kept += 1
                    continue
                path.with_suffix('.pdf').unlink(missing_ok=True)
                path.unlink(missing_ok=True)
                removed += 2
            elif path.suffix == '.pdf' and path.with_suffix('.json').is_file():
                continue
            elif path.is_file():
                path.unlink(missing_ok=True)
                removed += 1
    return {'kept': kept, 'removed': removed}


# ---------------------------------------------------------------- writes

def _import(ctx, raw, name, meta, record, title=None, parsed=None):
    """A new paper (or the byte duplicate) with the upload's folders, its source and the caller's record."""
    def wrapped(c, result):
        if record is not None:
            record(c, 'existing' if result['duplicate'] else 'imported', result['paper'])
    result = pdf_import.ingest(ctx, raw, name, meta['folders'], record=wrapped, source=_source(meta), parsed=parsed, title=title,
                               page_venue=meta.get('page_venue', ''), page_authors=meta.get('page_authors', []))
    return {'status': 'existing' if result['duplicate'] else 'imported', 'paper': result['paper']}


def _source(meta):
    return tuple(meta['source']) if meta.get('source') else None


def _replace(ctx, raw, name, meta, pid, record):
    def wrapped(c, result):
        if record is not None:
            record(c, 'replaced', result['paper'])
    result = pdf_import.replace_pdf(ctx, pid, raw, name, record=wrapped, source=_source(meta), page_venue=meta.get('page_venue', ''))
    return {'status': 'replaced', 'paper': result['paper'], 'venue': result['venue']}


def _attach(ctx, raw, name, meta, pid, record):
    def wrapped(c, result):
        if record is not None:
            record(c, 'existing' if result['duplicate'] else 'attached', result['paper'])
    result = pdf_import.ingest(ctx, raw, name, attach_to=pid, record=wrapped, source=_source(meta), page_venue=meta.get('page_venue', ''))
    return {'status': 'existing' if result['duplicate'] else 'attached', 'paper': result['paper']}


def submit(ctx, raw, name, owner, key, page_title='', source=None, folders=(), record=None, limit=None, page_venue='', update_of=None,
           ask_same_file=False, page_authors=()):
    """Judge one uploaded PDF: {'status': 'imported'|'existing', 'paper'} or {'status': 'pending', 'pending': view}.
    A key that is already waiting answers its pending state again (`replayed`) without reading the new bytes.
    `update_of` (an existing paper's id) makes it an update check: see the module docstring; never a new paper.
    `ask_same_file`: identical bytes wait for Replace / Keep on the paper owning them instead of settling `existing`."""
    if len(raw) > pdf_import.MAX_BYTES:
        raise TooLarge('单个 PDF 最大 80 MB')
    replay = pending(ctx, owner, key)
    if replay:
        return dict(replay, replayed=True)
    folders = list(folders)
    digest = hashlib.sha256(raw).hexdigest()
    meta = {'owner': owner, 'key': key, 'sha256': digest, 'size': len(raw), 'filename': name,
            'source': list(source) if source else None, 'folders': folders, 'ask_same_file': bool(ask_same_file)}
    with ctx.connect() as c:
        if folders:
            library_folders.validate(c, folders)
        target = records.candidate(c, update_of) if update_of else None
        if update_of and target is None:
            raise NotFound(UPDATE_GONE)
        known = records.with_pdf(c, digest)
    if known and not ask_same_file:
        return _import(ctx, raw, name, meta, record)
    parsed = pdf_import.read_pdf(raw, name)  # validation: readable, unencrypted, page limit
    judged = rules.comparison_titles(page_title, parsed['title_evidence'], name)
    if rules.page_venue_matches(page_title, judged, name):
        meta['page_authors'] = rules.page_authors(list(page_authors))
    if known:
        meta['page_venue'] = rules.clean_venue(page_venue) if rules.page_venue_matches(page_title, judged, name) else ''
        _same_file(meta, known['id'], judged, update_of)
        return _hold(ctx, raw, meta, limit)
    if update_of:
        return _hold_update(ctx, raw, name, meta, record, judged, target, page_title, page_venue, limit)
    meta.update(titles=judged['titles'], reason=judged['reason'], suggestion=judged['suggestion'],
                alternatives=judged['alternatives'], kind='title' if judged['reason'] else 'same_title',
                page_venue=rules.clean_venue(page_venue) if rules.page_venue_matches(page_title, judged, name) else '')
    if meta['kind'] == 'same_title':
        # Atomic re-check right before the write: two same-title uploads cannot both create a paper.
        with ctx.lock:
            with ctx.connect() as c:
                same = records.with_pdf(c, digest)
                held = not same and records.same_title(c, judged['titles'])
            if same and ask_same_file:  # the same bytes reached the library meanwhile
                _same_file(meta, same['id'], judged, None)
                return _hold(ctx, raw, meta, limit)
            if not held:
                return _import(ctx, raw, name, meta, record, parsed=parsed)
    return _hold(ctx, raw, meta, limit)


def _hold(ctx, raw, meta, limit):
    _stage(ctx, raw, meta, limit or MAX_PENDING)
    with ctx.connect() as c:
        return {'status': 'pending', 'pending': view(c, meta)}


def _same_file(meta, paper_id, judged, update_of):
    """Turn `meta` into a same-file wait on `paper_id` (the paper owning the bytes): Replace / Keep, no title step."""
    titles = judged['titles'] or [title for title in [judged['suggestion'], *judged['alternatives']] if title]
    meta.update(titles=titles, reason='', suggestion=titles[0] if titles else '', alternatives=titles[1:], kind='same_title',
                same_file=paper_id)
    if update_of:
        meta.update(update_of=update_of, title_match='same')


def _hold_update(ctx, raw, name, meta, record, judged, target, page_title, page_venue, limit):
    """Different bytes for an update check: always wait for the user's choice on `target`, never a new paper."""
    titles = judged['titles'] or [title for title in [judged['suggestion'], *judged['alternatives']] if title]
    keys = {rules.title_key(title) for title in titles} - {''}
    match = 'same' if rules.title_key(target['title']) in keys else 'unknown' if not keys else 'differs'
    meta.update(titles=titles, reason='', suggestion=titles[0] if titles else '', alternatives=titles[1:], kind='same_title',
                update_of=target['id'], title_match=match,
                page_venue=rules.clean_venue(page_venue) if rules.page_venue_matches(page_title, judged, name) else '')
    with ctx.lock:
        with ctx.connect() as c:
            same = records.with_pdf(c, meta['sha256'])
        if same and meta.get('ask_same_file'):  # the same bytes reached the library meanwhile
            _same_file(meta, same['id'], judged, target['id'])
            return _hold(ctx, raw, meta, limit)
        if same:
            return _import(ctx, raw, name, meta, record)
        _stage(ctx, raw, meta, limit or MAX_PENDING)
    with ctx.connect() as c:
        return {'status': 'pending', 'pending': view(c, meta)}


def resolve(ctx, owner, key, action, paper_id=None, revision_seen=None, title=None, record=None):
    """The user's choice for a waiting upload: check | replace | attach | import | keep.

    Returns a written outcome ({'status': one of OUTCOMES, 'paper'}), pending again ({'status': 'pending', 'pending'},
    with `changed` when the choice no longer fits), {'status': 'discarded'} or {'status': 'unknown'} (nothing is
    waiting under this key: settled, discarded or never staged). `replayed` tells whether nothing was waiting."""
    if action not in ACTIONS:
        raise InvalidInput('无效的导入选择')
    with ctx.lock:
        staged = read(ctx, owner, key)
        if staged is None:
            return {'status': 'discarded' if action == 'keep' else 'unknown', 'replayed': True}
        if staged.get('same_file'):
            outcome = _settle_same(ctx, staged, action, paper_id, revision_seen, record)
            if outcome['status'] in OUTCOMES:
                discard(ctx, owner, key)
            return dict(outcome, replayed=False)
        if action == 'keep':
            if record is not None:
                with ctx.connect() as c:
                    record(c, 'discarded', {'id': ''})
            discard(ctx, owner, key)
            return {'status': 'discarded', 'replayed': False}
        outcome = _settle(ctx, staged, action, paper_id, revision_seen, title, record)
        if outcome['status'] in OUTCOMES:
            discard(ctx, owner, key)
        return dict(outcome, replayed=False)


def _settle(ctx, staged, action, paper_id, revision_seen, title, record):
    """Runs under the library lock: re-checks the bytes, the title and the chosen paper, then writes once."""
    owner, key, name = staged['owner'], staged['key'], staged['filename']
    try:
        raw = _path(ctx, owner, key).with_suffix('.pdf').read_bytes()
    except OSError:
        raw = b''
    if hashlib.sha256(raw).hexdigest() != staged['sha256']:
        discard(ctx, owner, key)
        return {'status': 'unknown'}  # the staged file is gone or changed: choose the file again
    with ctx.connect() as c:
        same = records.with_pdf(c, staged['sha256'])
        if same and staged.get('ask_same_file'):
            # The same file reached the library meanwhile: the caller asks for that choice, so it is offered now.
            staged.update(kind='same_title', titles=staged['titles'] or [t for t in [staged['suggestion'], *staged['alternatives']] if t],
                          reason='', same_file=same['id'])
            staged.update(suggestion=staged['titles'][0] if staged['titles'] else '', alternatives=staged['titles'][1:])
            if staged.get('update_of'):
                staged['title_match'] = 'same'
            _save(ctx, staged)
            return {'status': 'pending', 'pending': view(c, staged, changed=True)}
        if same:
            # The same file reached the library meanwhile: byte de-duplication wins, nothing is replaced.
            return _import(ctx, raw, name, staged, record)
        if action == 'check':
            if staged['kind'] != 'title':
                raise Conflict('这项导入不需要确认标题')
            title = re.sub(r'\s+', ' ', title if isinstance(title, str) else '').strip()
            if not rules.title_key(title) or len(title) > rules.MAX_TITLE:
                raise InvalidInput('请填写论文的实际标题（最多 600 字）')
            staged.update(kind='same_title', titles=[title], reason='', suggestion=title, alternatives=[])
            if records.same_title(c, [title]):
                _save(ctx, staged)
                return {'status': 'pending', 'pending': view(c, staged)}
            return _import(ctx, raw, name, staged, record, title=title)
        if staged['kind'] != 'same_title':
            raise Conflict('请先确认论文标题')
        if action == 'import' and staged.get('update_of'):
            raise Conflict(UPDATE_NO_IMPORT)
        matches = _candidates(c, staged)
        if action == 'import':
            if matches:
                return {'status': 'pending', 'pending': view(c, staged, changed=True)}
            return _import(ctx, raw, name, staged, record)
        target = next((p for p in matches if p['id'] == paper_id), None)
        if target is None or revision(target) != revision_seen or target['has_pdf'] != (action == 'replace'):
            return {'status': 'pending', 'pending': view(c, staged, changed=True)}
    if action == 'replace':
        return _replace(ctx, raw, name, staged, target['id'], record)
    return _attach(ctx, raw, name, staged, target['id'], record)


SAME_FILE_ACTIONS = ('replace', 'keep', 'import')


def _settle_same(ctx, staged, action, paper_id, revision_seen, record):
    """A same-file wait, under the library lock: replace (source and venue only, no PDF bytes) or keep (`existing`),
    both adding the upload's still existing folders; see the module docstring."""
    if action not in SAME_FILE_ACTIONS:
        raise Conflict('这个 PDF 与库中文件相同，请选择替换或不替换')
    owner, key = staged['owner'], staged['key']
    with ctx.connect() as c:
        papers = _candidates(c, staged)
        if not papers:
            if action == 'keep':
                if record is not None:
                    record(c, 'discarded', {'id': ''})
                    c.commit()
                discard(ctx, owner, key)
                return {'status': 'discarded'}
            if action == 'import' and not staged.get('update_of'):
                discard(ctx, owner, key)
                return {'status': 'unknown'}  # the paper no longer owns these bytes: fetch and judge them again
            return {'status': 'pending', 'pending': view(c, staged, changed=True)}
        target = papers[0]
        if action == 'import' or (action == 'replace' and (paper_id != target['id'] or revision(target) != revision_seen)):
            return {'status': 'pending', 'pending': view(c, staged, changed=True)}
    venue = None
    if action == 'replace':
        try:
            raw = _path(ctx, owner, key).with_suffix('.pdf').read_bytes()
        except OSError:
            raw = b''
        if hashlib.sha256(raw).hexdigest() != staged['sha256']:
            discard(ctx, owner, key)
            return {'status': 'unknown'}  # the staged file is gone or changed: choose the file again
        venue = rules.import_venue(staged.get('page_venue', ''), pdf_import.read_pdf(raw, staged['filename']).get('venue', ''))
    pid = target['id']
    c = ctx.connect()
    try:
        c.execute('BEGIN IMMEDIATE')
        if not c.execute('SELECT 1 FROM papers WHERE id=? AND sha256=?', (pid, staged['sha256'])).fetchone():
            c.rollback()
            return {'status': 'pending', 'pending': view(c, staged, changed=True)}
        present = [fid for fid in dict.fromkeys(staged.get('folders') or []) if c.execute('SELECT 1 FROM folders WHERE id=?', (fid,)).fetchone()]
        if present:
            records.add_to_folders(c, pid, present)
        result = {}
        if action == 'replace':
            if _source(staged):
                library_service.record_source(c, pid, *_source(staged), staged['sha256'])
            result['venue'] = {'outcome': records.apply_venue(c, pid, venue), 'value': venue}
        status = 'replaced' if action == 'replace' else 'existing'
        paper = library_folders.memberships(c, [records.unpack(records.stored(c, pid))])[0]
        if record is not None:
            record(c, status, paper)
        c.commit()
    except BaseException:
        c.rollback()
        raise
    finally:
        c.close()
    return {'status': status, 'paper': paper, 'same_file': True, **result}


# ---------------------------------------------------------------- the library's own upload (web file picker, drop, folder)

def _local_item(c, meta):
    return {'id': meta['key'], 'created': meta.get('created', 0), 'folders': meta['folders'], **view(c, meta)}


def upload(ctx, raw, name, key='', folder='', attach_to=''):
    """The web upload: {'status', 'paper'} or {'status': 'pending', 'id', 'pending'} (PD-LIB-001).

    `attach_to` is the explicit "add PDF" of a paper chosen on its page: no title judgement, that paper only.
    Otherwise the shared judgement above, with `key` the client's request id (one per file; generated when absent)
    and `folder` the target folder of a new paper (the current folder, or a folder import's directory)."""
    from backend.shared import request_identity
    name = Path(name or '').name[:200] or 'document.pdf'
    key = key or f'r1.{int(time.time()*1000):013d}.' + uuid.uuid4().hex
    try:
        request_identity.issued_at(key)
    except ValueError as error:
        raise InvalidInput(str(error))
    digest=hashlib.sha256(raw).hexdigest()
    def record(c,status,paper):
        records.record_upload(c,key,status,paper['id'],digest)
    with ctx.lock:
        with ctx.connect() as c:
            prior=records.upload_receipt(c,key,digest)
        if prior:
            return prior
        if read(ctx, LOCAL, key) is None:
            try:
                request_identity.require_executable(key)
            except ValueError as error:
                raise Conflict(str(error))
        if attach_to:
            result=pdf_import.ingest(ctx,raw,name,[folder] if folder else [],attach_to,source=('local',''),
                                    record=lambda c,result: record(c,'existing' if result['duplicate'] else 'attached',result['paper']))
            return {'status':'existing' if result['duplicate'] else 'attached','paper':result['paper']}
        result=submit(ctx,raw,name,LOCAL,key,source=('local',''),folders=[folder] if folder else [],limit=MAX_LOCAL_PENDING,record=record)
        return dict(result,id=key) if result['status']=='pending' else result


def local_waiting(ctx):
    """The library's own uploads still waiting for a decision, oldest first: {'items': [...]}."""
    items = waiting(ctx, LOCAL)
    with ctx.connect() as c:
        return {'items': [_local_item(c, meta) for meta in items]}


def local_resolve(ctx, key, body):
    """A choice for one waiting local upload; body {action, paper_id?, revision?, title?}."""
    if not isinstance(body, dict) or set(body) - {'action', 'paper_id', 'revision', 'title'} or 'action' not in body:
        raise InvalidInput('无效的导入选择')
    if body['action'] not in ACTIONS:
        raise InvalidInput('无效的导入选择')
    for field in ('paper_id', 'revision', 'title'):
        if field in body and (not isinstance(body[field], str) or len(body[field]) > 1200):
            raise InvalidInput('无效的导入选择')
    from backend.shared import request_identity
    try:
        request_identity.issued_at(key)
    except ValueError as error:
        raise InvalidInput(str(error))
    with ctx.lock:
        with ctx.connect() as c:
            prior=records.upload_receipt(c,key)
        if prior:
            return dict(prior,id=key)
        meta=read(ctx,LOCAL,key)
        if meta is None:
            return {'status':'unknown','id':key,'replayed':True}
        def record(c,status,paper):
            records.record_upload(c,key,status,paper['id'],meta['sha256'])
        result=resolve(ctx,LOCAL,key,body['action'],body.get('paper_id'),body.get('revision'),body.get('title'),record=record)
        return dict(result,id=key)


def migrate_request_keys(ctx, upgrade, completed=()):
    """One-time conversion at the persisted extension-input boundary; no old request alias."""
    for path in _folder(ctx).glob('*.json'):
        item = _load(path)
        if not item:
            continue
        key = upgrade(item['key'])
        if (item['owner'],key) in completed:
            discard(ctx,item['owner'],item['key'])
            continue
        if key == item['key']:
            continue
        target = _path(ctx, item['owner'], key)
        desired = {**item, 'key': key}
        if target.exists() and _load(target) != desired:
            raise Conflict('导入暂存编号升级冲突，原件已保留')
        if not target.with_suffix('.pdf').exists():
            # A hard link is another name for immutable staged input, not a copy of
            # mutable library data. It makes interruption retry safe without losing
            # the original before its new metadata has been committed.
            os.link(path.with_suffix('.pdf'), target.with_suffix('.pdf'))
        if hashlib.sha256(target.with_suffix('.pdf').read_bytes()).hexdigest() != item['sha256']:
            raise Conflict('导入暂存升级校验失败，原件已保留')
        _write_file(target, json.dumps(desired, ensure_ascii=False).encode())
        path.unlink()
        path.with_suffix('.pdf').unlink()
