"""Private, local pending edits. Never projected into portable backups or MCP reads."""
import hashlib
import json
import os
import re
import uuid

from backend.shared.errors import Conflict, InvalidInput, OperationFailed, TooLarge

MAX_BYTES = 8 * 1024 * 1024


def _path(ctx, key):
    if not isinstance(key, str) or not re.fullmatch(r'[A-Za-z0-9:._-]{1,240}', key):
        raise InvalidInput('编辑草稿标识无效')
    folder = ctx.data / 'edit-drafts'
    if folder.is_symlink():
        raise OperationFailed('无法读取编辑草稿，请保留当前输入')
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    folder.chmod(0o700)
    return folder / (hashlib.sha256(key.encode()).hexdigest() + '.json')


def _read(path):
    if path.is_symlink():
        raise OperationFailed('无法读取编辑草稿，请保留当前输入')
    if not path.exists():
        return {'revision': 0, 'value': None}
    try:
        data = json.loads(path.read_text())
        if type(data['revision']) is not int or data['revision'] < 0 or not isinstance(data['value'], (dict, type(None))):
            raise ValueError()
        return data
    except (OSError, ValueError, KeyError, TypeError):
        raise OperationFailed('编辑草稿读取失败，请保留当前输入后重试')


def read(ctx, key):
    with ctx.lock:
        return _read(_path(ctx, key))


def write(ctx, key, body, *, clear=False):
    allowed = {'expected_revision'} if clear else {'expected_revision', 'value'}
    if not isinstance(body, dict) or set(body) != allowed or type(body.get('expected_revision')) is not int:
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
        path = _path(ctx, key)
        current = _read(path)
        if body['expected_revision'] != current['revision']:
            raise Conflict('此编辑内容已在另一窗口变化，请保留当前输入并重新打开核对')
        result = {'revision': current['revision'] + 1, 'value': value}
        temporary = path.with_name(uuid.uuid4().hex + '.tmp')
        try:
            fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, 'w') as stream:
                json.dump(result, stream, ensure_ascii=False, allow_nan=False)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, path)
        except OSError:
            raise OperationFailed('编辑草稿保存失败，当前输入仍需保留')
        finally:
            temporary.unlink(missing_ok=True)
        return result
