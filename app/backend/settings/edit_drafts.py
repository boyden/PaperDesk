"""Private, local pending edits. Never projected into portable backups or MCP reads."""
import hashlib
import json
import os
import re
import uuid

from backend.shared.errors import Conflict, InvalidInput, NotFound, OperationFailed, TooLarge

MAX_BYTES = 8 * 1024 * 1024
UNRESTORED = '未保存的修改尚未恢复，原始材料已保留；已保存内容仍可查看。'


def _valid_key(key):
    return isinstance(key, str) and re.fullmatch(r'[A-Za-z0-9:._-]{1,240}', key) is not None


def _draft_format(path, data):
    """Recognize supported one-time material and the current stored record."""
    if not isinstance(data, dict) or not re.fullmatch(r'[a-f0-9]{64}\.json', path.name):
        return None
    if set(data) == {'revision', 'value'}:
        if type(data['revision']) is int and data['revision'] >= 0:
            if data['value'] is None:
                return 'legacy-empty'
            if isinstance(data['value'], dict):
                return 'legacy'
        return None
    if set(data) != {'revision', 'value', 'key', 'paper_id'} or not isinstance(data['value'], dict):
        return None
    current = isinstance(data['revision'], str) and re.fullmatch(r'[a-f0-9]{32}', data['revision']) is not None
    # The accepted integer-revision upgrade control retains full reliable
    # metadata; it is migrated once, never accepted by the current read path.
    attributed_legacy = type(data['revision']) is int and data['revision'] > 0
    if not current and not attributed_legacy:
        return None
    key, pid = data['key'], data['paper_id']
    if pid is not None and (not isinstance(pid, str) or not pid):
        return None
    if key is None:
        return 'current' if current and pid is None else None
    if not _valid_key(key) or hashlib.sha256(key.encode()).hexdigest() + '.json' != path.name:
        return None
    return 'current' if current else 'legacy-attributed'


def _managed_empty(path, raw):
    # The current writer owns only hash-named regular files in edit-drafts.
    # A literal zero-byte residue has no input to recover; whitespace or any
    # other nonempty material still takes the normal error-preserving path.
    return not raw and re.fullmatch(r'[a-f0-9]{64}\.json', path.name) is not None


def _path(ctx, key):
    if not _valid_key(key):
        raise InvalidInput('编辑草稿标识无效')
    folder = ctx.data / 'edit-drafts'
    if folder.is_symlink():
        raise OperationFailed('无法读取编辑草稿，请保留当前输入')
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    folder.chmod(0o700)
    return folder / (hashlib.sha256(key.encode()).hexdigest() + '.json')


def _read(path, expected_owner):
    if path.is_symlink():
        raise OperationFailed('无法读取编辑草稿，请保留当前输入')
    if not path.exists():
        return {'revision': None, 'value': None}
    try:
        raw = path.read_text()
        if _managed_empty(path, raw):
            path.unlink()
            return {'revision': None, 'value': None}
        data = json.loads(raw)
        if _draft_format(path, data) != 'current':
            raise OperationFailed(UNRESTORED)
        if data['key'] is not None and data['paper_id'] != expected_owner:
            raise OperationFailed(UNRESTORED)
        return {'revision': data['revision'], 'value': data['value']}
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise OperationFailed(UNRESTORED)
    except (OSError, ValueError, KeyError, TypeError):
        raise OperationFailed('编辑草稿读取失败，请保留当前输入后重试')


def owner(ctx, key):
    if not _valid_key(key):
        raise InvalidInput('编辑草稿标识无效')
    parts = key.split(':')
    if parts[0] in {'paper', 'takeaway', 'note', 'note-new', 'selection'} and len(parts) >= 2:
        pid = parts[1]
        # A deleted paper's old tab cannot create a new private draft.
        ctx.paper(pid)
        return pid
    if parts[0] == 'ai-note' and len(parts) == 2:
        with ctx.connect() as c:
            row = c.execute('SELECT paper_id FROM ai_turns WHERE answer_id=?', (parts[1],)).fetchone()
        if row is None:
            raise NotFound('回答不存在，草稿未写入')
        ctx.paper(row['paper_id'])
        return row['paper_id']
    return None


def read(ctx, key):
    with ctx.lock:
        paper_id = owner(ctx, key)
        return _read(_path(ctx, key), paper_id)


def selection_key(ctx, pid, result_id):
    """Find this result's attributed current draft only when its editor opens.

    Native selection coordinates contain harmless floating-point noise. The
    saved result identifies its existing private key; it does not create a new
    key protocol, read other editors on display, or guess among pending inputs.
    """
    with ctx.lock:
        paper = ctx.paper(pid)
        pid = paper['id']
        with ctx.connect() as c:
            result = c.execute('''SELECT t.id,t.batch,t.anchor_sha FROM translations t
                JOIN translation_batches b ON b.batch=t.batch AND b.paper_id=t.paper_id
                WHERE t.id=? AND t.paper_id=? AND b.mode='translate_selection' ''', (result_id, pid)).fetchone()
        if result is None:
            raise NotFound('选区译文不存在')
        if not result['anchor_sha'] or not paper.get('sha256'):
            raise Conflict('译文的PDF来源尚未确认，原稿已保留。')
        if result['anchor_sha'] and result['anchor_sha'] != paper.get('sha256'):
            raise Conflict('译文来源与当前PDF不匹配，原稿已保留。')
        folder = ctx.data / 'edit-drafts'
        if folder.is_symlink():
            raise OperationFailed('无法读取编辑草稿，请保留当前输入')
        matches = []
        for path in folder.glob('*.json'):
            if path.is_symlink() or not path.is_file() or not re.fullmatch(r'[a-f0-9]{64}\.json', path.name):
                continue
            try:
                data = json.loads(path.read_text())
            except (json.JSONDecodeError, UnicodeDecodeError):
                continue  # Unknown material stays in place; never inferred as an empty draft.
            except OSError:
                raise OperationFailed('编辑草稿读取失败，请保留当前输入后重试')
            if _draft_format(path, data) != 'current' or data['paper_id'] != pid:
                continue
            key = data['key']
            if not isinstance(key, str) or not key.startswith('selection:' + pid + ':'):
                continue
            value = data['value']
            state = value.get('state')
            if not isinstance(value.get('content'), str) or not isinstance(state, dict):
                continue
            tokens = state.get('taskTokens', [state.get('token')])
            if not isinstance(tokens, list) or result['batch'] not in tokens or state.get('token') not in tokens:
                continue
            rows = state.get('rows')
            if isinstance(rows, list) and any(isinstance(row, dict) and row.get('id') == result_id
                    and row.get('batch') == result['batch'] and row.get('paper_id') == pid for row in rows):
                matches.append(key)
        if len(matches) > 1:
            raise Conflict('这段译文有多份未保存的修改，原稿已保留，暂时无法自动恢复。')
        return {'key': matches[0] if matches else None}


def write(ctx, key, body, *, clear=False):
    allowed = {'expected_revision'} if clear else {'expected_revision', 'value'}
    if not isinstance(body, dict) or set(body) != allowed or not (body.get('expected_revision') is None or isinstance(body.get('expected_revision'), str) and re.fullmatch(r'[a-f0-9]{32}', body['expected_revision'])):
        raise InvalidInput('编辑草稿版本无效')
    value = None if clear else body['value']
    if not clear and not isinstance(value, dict):
        raise InvalidInput('编辑草稿内容无效')
    try:
        # Validate size and JSON values before touching the previous durable draft.
        encoded = json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
    except (ValueError, TypeError):
        raise InvalidInput('编辑草稿内容无效')
    if len(encoded) > MAX_BYTES:
        raise TooLarge('编辑内容过大，草稿尚未保存')
    with ctx.lock:
        paper_id = owner(ctx, key)
        path = _path(ctx, key)
        current = _read(path, paper_id)
        if body['expected_revision'] != current['revision']:
            raise Conflict('此编辑内容已在另一窗口变化，请保留当前输入并重新打开核对')
        if clear:
            path.unlink(missing_ok=True)
            return {'revision': None, 'value': None}
        result = {'revision': uuid.uuid4().hex, 'value': value}
        stored = {**result, 'key': key, 'paper_id': paper_id}
        temporary = path.with_name(uuid.uuid4().hex + '.tmp')
        try:
            fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, 'w') as stream:
                json.dump(stored, stream, ensure_ascii=False, allow_nan=False)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, path)
        except OSError:
            raise OperationFailed('编辑草稿保存失败，当前输入仍需保留')
        finally:
            temporary.unlink(missing_ok=True)
        return result


def migrate(ctx):
    """One-time material conversion. Unknown nonempty inputs remain preserved, never guessed away."""
    folder = ctx.data / 'edit-drafts'
    if not folder.is_dir() or folder.is_symlink():
        return {'converted': 0, 'empty': 0, 'unattributed': 0, 'damaged': 0}
    keys = ['settings-model', 'settings-translation', 'settings-mcp']
    with ctx.connect() as c:
        for row in c.execute('SELECT id FROM papers'):
            keys.extend(prefix + row['id'] for prefix in ('paper:', 'takeaway:'))
        for row in c.execute('SELECT id,paper_id FROM notes'):
            keys.append('note:' + row['paper_id'] + ':' + row['id'])
        for row in c.execute('SELECT answer_id FROM ai_turns WHERE answer_id IS NOT NULL'):
            keys.append('ai-note:' + row['answer_id'])
    known = {hashlib.sha256(key.encode()).hexdigest() + '.json': key for key in keys}
    counts = {'converted': 0, 'empty': 0, 'unattributed': 0, 'damaged': 0}
    for path in folder.glob('*.json'):
        if path.is_symlink() or not path.is_file() or not re.fullmatch(r'[a-f0-9]{64}\.json', path.name):
            counts['unattributed'] += 1
            continue
        try:
            raw = path.read_text()
            if not raw:
                if _managed_empty(path, raw):
                    path.unlink()
                    counts['empty'] += 1
                else:
                    counts['unattributed'] += 1
                continue
            data = json.loads(raw)
        except (json.JSONDecodeError, UnicodeDecodeError):
            # Preserve the exact nonempty material in place. This file has not
            # migrated; its own editor still reports the read failure explicitly.
            counts['damaged'] += 1
            continue
        material = _draft_format(path, data)
        if material is None:
            counts['damaged'] += 1
            continue
        if material == 'legacy-empty':
            path.unlink()
            counts['empty'] += 1
            continue
        key = data['key'] if material in {'current', 'legacy-attributed'} else known.get(path.name)
        if not key:
            counts['unattributed'] += 1
        pid = None
        if key:
            try:
                pid = owner(ctx, key)
            except NotFound:
                counts['unattributed'] += 1
                continue
            if material in {'current', 'legacy-attributed'} and data['paper_id'] != pid:
                counts['damaged'] += 1
                continue
        if material in {'legacy', 'legacy-attributed'}:
            data.update(revision=uuid.uuid4().hex, key=key, paper_id=pid)
            temporary = path.with_suffix('.tmp')
            fd = os.open(temporary, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            with os.fdopen(fd, 'w') as stream:
                json.dump(data, stream, ensure_ascii=False)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, path)
            counts['converted'] += 1
    return counts


def delete_paper(ctx, c, pid):
    folder = ctx.data / 'edit-drafts'
    if not folder.is_dir() or folder.is_symlink():
        return
    for path in folder.glob('*.json'):
        if path.is_symlink() or not path.is_file() or not re.fullmatch(r'[a-f0-9]{64}\.json', path.name):
            continue
        try:
            raw = path.read_text()
            if not raw:
                if _managed_empty(path, raw):
                    from backend.storage import retention
                    retention.queue_delete(c, path.relative_to(ctx.data).as_posix())
                continue
            value = json.loads(raw)
        except (json.JSONDecodeError, UnicodeDecodeError):
            # Undecodable nonempty bytes cannot establish their owner. Keep
            # them without blocking an independent paper's transaction.
            continue
        material = _draft_format(path, value)
        if material == 'legacy-empty':
            from backend.storage import retention
            retention.queue_delete(c, path.relative_to(ctx.data).as_posix())
            continue
        if material != 'current' or value['key'] is None:
            continue
        try:
            actual_owner = owner(ctx, value['key'])
        except NotFound:
            continue
        if actual_owner == pid and value['paper_id'] == actual_owner:
            from backend.storage import retention
            retention.queue_delete(c, path.relative_to(ctx.data).as_posix())
