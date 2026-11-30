"""Settings use cases: health, reading and saving settings, the full-library backup and restore, and the
settings-page admin session.

`save_settings` is the one settings transaction, shared by the settings page (`save`, which takes the write lock)
and MCP `update_preferences` (whose caller already holds it). The backup is built on disk under the write lock;
the restore merge itself is settings/restore.py.

Settings-page principal for local admin endpoints (pairing and revoking local clients, `BrowserAdmin`): the settings
page opens a session explicitly; the server sets an HttpOnly, SameSite=Strict cookie scoped to the admin path and
returns a CSRF token the page keeps only in memory. Every admin call must carry both, come from the PaperDesk origin
itself (Fetch Metadata same-origin) and carry no Authorization header, so a paired client's bearer secret can never
act as an admin. Used by the browser-extension pairing (PD-EXT-002); the MCP settings keep their equivalent check in
`mcp_access` until that module is moved onto this one."""
import hmac
import json
import math
import os
import re
import secrets
import tempfile
import time
import uuid
import zipfile
from pathlib import Path
from urllib.parse import urlparse

from backend.shared.errors import Conflict, InvalidInput, OperationFailed, PreconditionFailed
from backend.settings import restore as restore_library
from backend.settings import feature_tree
from backend.settings import portable
from backend.storage import library_identity
from backend.translation import model_choice
from backend.translation.transports import (DICTIONARY_PROVIDERS, EFFORT_UNSUPPORTED, ENGINES, MODEL_SERVICES, MODEL_WINDOW_RANGE,
                                           dictionary_engines, model_efforts, preset_effort, service_availability)


SETTINGS_EDIT_FIELDS = {'provider', 'base_url', 'model', 'context_window', 'reasoning_effort', 'translation_provider',
                        'translation_url', 'translation_target', 'dictionary_provider', 'selection_action', 'ai_instructions'}
SETTINGS_CREDENTIAL_FIELDS = {'api_key', 'clear_key', 'translation_key', 'clear_translation_key', 'dictionary_key', 'clear_dictionary_key'}


def read_feature_tree(ctx):
    return feature_tree.read(ctx)


def read_settings(ctx):
    s = ctx.get_settings()
    s.setdefault('settings_revision', '')
    # The AI input box's model picker (HOF-20261121-011): configured, usable models only, from saved settings.
    s['ai_models'] = model_choice.choices(s)
    s['translation_engines'] = {provider: {**engine, **service_availability(s, provider)} for provider, engine in ENGINES.items()}
    s['dictionary_engines'] = dictionary_engines(s)
    s['has_key'] = bool(s.pop('api_key', ''))
    s['has_translation_key'] = bool(s.pop('translation_key', ''))
    s['translation_profiles'] = {p: {'url': v['url'], 'has_key': bool(v.get('key'))} for p, v in s.pop('translation_keys').items()}
    s['model_services'] = MODEL_SERVICES
    # Reasoning effort of the selected service's saved model (PD-NET-003): '' = service default (nothing sent), whether
    # chosen or never set; the file keeps the difference (an unset effort is never written as a value).
    s['reasoning_effort'] = s.get('reasoning_effort') or ''
    s['model_profiles'] = {p: {'base_url': v.get('base_url', ''), 'model': v.get('model', ''), 'has_key': bool(v.get('key')),
                               **({'context_window': v['context_window']} if v.get('context_window') else {}),
                               **({'reasoning_effort': v['reasoning_effort']} if v.get('reasoning_effort') else {})}
                           for p, v in s.pop('model_profiles').items()}
    # The pre-r1 character limit stays in the file only; the page has no character field (PD-NET-004).
    s.pop('legacy_context_chars', None)
    s['data_dir'] = str(ctx.data)
    return s


def save_settings(ctx, body):
    """The one settings transaction (web route and MCP update_preferences); the caller holds ctx.lock."""
    s = ctx.get_settings()
    if set(body) - (SETTINGS_EDIT_FIELDS | SETTINGS_CREDENTIAL_FIELDS | {'expected_fields', 'expected_revision'}):
        raise InvalidInput('设置字段无效，请重新读取设置后保存')
    fields = set(body) & SETTINGS_EDIT_FIELDS
    for flag in ('clear_key', 'clear_translation_key', 'clear_dictionary_key'):
        if flag in body and type(body[flag]) is not bool:
            raise InvalidInput('清除凭据标志无效')
    for field in ('api_key', 'translation_key', 'dictionary_key'):
        if field in body and not isinstance(body[field], str):
            raise InvalidInput('凭据格式无效')
    credentials = any(body.get(field) for field in SETTINGS_CREDENTIAL_FIELDS)
    if not fields and not credentials:
        return read_settings(ctx)
    expected = body.get('expected_fields')
    if not isinstance(expected, dict) or set(expected) != fields:
        raise InvalidInput('expected_fields 必须与本次修改的设置字段完全对应')
    def normalized(field, value):
        if field == 'context_window':
            # Model window in tokens for a model without a trusted preset; 0 (or empty) = not entered (PD-NET-004).
            if value in (None, ''):
                return 0
            try:
                if isinstance(value, bool) or not math.isfinite(float(value)) or float(value) != int(value):
                    raise ValueError()
                value = int(value)
            except (ValueError, TypeError, OverflowError):
                raise InvalidInput('模型窗口必须是 token 整数')
            if value and not MODEL_WINDOW_RANGE[0] <= value <= MODEL_WINDOW_RANGE[1]:
                raise InvalidInput('模型窗口须在 %d 到 %d token 之间' % MODEL_WINDOW_RANGE)
            return value
        if field == 'reasoning_effort' and value is None:
            # Never set reads as the service default (''), the value the settings page displays.
            return ''
        if not isinstance(value, str):
            raise InvalidInput('设置值格式无效')
        if field == 'ai_instructions':
            # The reading assistant's custom instructions (PD-AI-001), appended after its default system prompt.
            value = value.strip()
            if len(value) > 2000:
                raise InvalidInput('自定义指令最多 2000 字')
        return value
    conflicts = [field for field in fields if normalized(field, expected[field]) != normalized(field, s.get(field))]
    if conflicts:
        raise Conflict('设置已被其他入口修改，请保留草稿并重新核对：' + '、'.join(sorted(conflicts)))
    if credentials and 'expected_revision' not in body:
        raise InvalidInput('修改凭据前请重新读取设置版本')
    if 'expected_revision' in body and (not isinstance(body['expected_revision'], str) or body['expected_revision'] != s.get('settings_revision', '')):
        raise Conflict('设置版本已变化，请保留凭据草稿并重新核对')
    previous_provider = s['translation_provider']
    previous_model = {k: s.get(k, 0 if k == 'context_window' else '') for k in ('provider', 'base_url', 'model', 'api_key', 'context_window')}
    previous_effort = s.get('reasoning_effort')
    for k in fields:
        s[k] = normalized(k, body[k])
    if 'provider' in fields and s['provider'] not in MODEL_SERVICES:
        raise InvalidInput('模型服务类型无效')
    service = MODEL_SERVICES.get(s['provider'], {})
    if s['provider'] != previous_model['provider']:
        # Switching services keeps each service's own address, model and key (PD-NET-003): the one left is stored
        # under its name, the one chosen comes back from its stored profile or else from its preset.
        profiles = s['model_profiles']
        profiles[previous_model['provider']] = {'base_url': previous_model['base_url'], 'model': previous_model['model'], 'key': previous_model['api_key'],
                                                **({'context_window': previous_model['context_window']} if previous_model['context_window'] else {}),
                                                # Kept exactly: an effort never set stays unset (PD-NET-003 推理强度).
                                                **({'reasoning_effort': previous_effort} if previous_effort is not None else {})}
        first_pick = s['provider'] not in profiles
        stored = profiles.pop(s['provider'], {})
        if 'base_url' not in fields:
            s['base_url'] = stored.get('base_url') or service['url']
        if 'model' not in fields:
            s['model'] = stored.get('model') or service['model']
        if 'context_window' not in fields:
            s['context_window'] = stored.get('context_window', 0)
        if 'reasoning_effort' not in fields:
            # A stored service keeps its own effort (or none); a first pick starts at the service's preset level
            # (Claude Sonnet 5.5 · Medium, DeepSeek Flash · High, OpenAI Terra · Medium; HOF-20261122-019).
            effort = preset_effort(s['provider'], s['model']) if first_pick else stored.get('reasoning_effort')
            if effort is None or (first_pick and not effort):
                s.pop('reasoning_effort', None)
            else:
                s['reasoning_effort'] = effort
        s['api_key'] = stored.get('key', '')
    if service.get('fixed_url') and s['base_url'] != service['url']:
        raise InvalidInput('此模型服务使用官方接口地址')
    if fields & {'provider', 'model', 'reasoning_effort'} and s.get('reasoning_effort') and s['reasoning_effort'] not in model_efforts(s['provider'], s['model']):
        # Only a level the provider documents for this model is saved; nothing is replaced silently.
        raise InvalidInput(EFFORT_UNSUPPORTED)
    if s['dictionary_provider'] not in DICTIONARY_PROVIDERS:
        raise InvalidInput('查词服务类型无效')
    # The Merriam-Webster key (the only keyed dictionary) is kept with the other per-service keys.
    if body.get('clear_dictionary_key'):
        s['translation_keys'].pop('merriam_webster', None)
    elif body.get('dictionary_key'):
        s['translation_keys']['merriam_webster'] = {'url': ENGINES['merriam_webster']['url'], 'key': str(body['dictionary_key']).strip()}
    if 'dictionary_provider' in fields:
        availability = dictionary_engines(s)[s['dictionary_provider']]
        if not availability['available']:
            raise InvalidInput(availability['disabled_reason'])
    if s['selection_action'] not in {'translate', 'toolbar'}:
        raise InvalidInput('选中文字后的操作无效')
    if body.get('clear_key'):
        s['api_key'] = ''
    elif body.get('api_key'):
        s['api_key'] = body['api_key']
    provider = s['translation_provider']
    if not isinstance(provider, str) or provider not in ENGINES:
        raise InvalidInput('翻译服务类型无效')
    engine = ENGINES[provider]
    profile = s['translation_keys'].get(provider, {})
    if provider != previous_provider and 'translation_url' not in body:
        s['translation_url'] = profile.get('url') or engine['url'] or ENGINES['microsoft']['url']
    if provider != 'model' and not engine.get('custom_url') and s['translation_url'] != engine['url']:
        raise InvalidInput('此引擎使用固定接口地址')
    tu = urlparse(str(s['translation_url']))
    if tu.scheme not in {'http', 'https'} or not tu.hostname or tu.username or tu.password or tu.query or tu.fragment:
        raise InvalidInput('翻译接口地址无效')
    if tu.hostname not in {'127.0.0.1', 'localhost', '::1'} and tu.scheme != 'https':
        raise InvalidInput('远程翻译接口必须使用 HTTPS')
    if not re.fullmatch(r'[A-Za-z-]{2,12}', str(s['translation_target'])):
        raise InvalidInput('目标语言代码无效')
    if engine.get('languages') and s['translation_target'] not in engine['languages']:
        raise InvalidInput('此引擎暂不支持所选目标语言')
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
        raise InvalidInput('请输入完整服务地址，如 http://127.0.0.1:11434/v1')
    if u.hostname not in {'127.0.0.1', 'localhost', '::1'} and u.scheme != 'https':
        raise InvalidInput('远程模型地址必须使用 HTTPS')
    if provider != previous_provider:
        availability = service_availability(s, provider)
        if not availability['available']:
            raise InvalidInput(availability['disabled_reason'])
    s['settings_revision'] = uuid.uuid4().hex
    temp = ctx.settings_path.with_suffix('.tmp')
    try:
        temp.write_text(json.dumps(s, ensure_ascii=False))
        temp.chmod(0o600)
        temp.replace(ctx.settings_path)
    except OSError:
        raise OperationFailed('设置保存失败，原设置未修改；请保留草稿后重试')
    finally:
        temp.unlink(missing_ok=True)
    return read_settings(ctx)


def health(ctx):
    return {'ok': True, 'app': 'PaperDesk', 'version': '0.1.0', 'data_dir': str(ctx.data), 'pid': os.getpid()}


def save(ctx, body):
    """The settings page's save: save_settings under the write lock."""
    with ctx.lock:
        return save_settings(ctx, body)


def backup(ctx):
    """Build a portable current-results ZIP, safe settings, manifest and PDF resources in a new temporary directory.

    Returns (zip path, cleanup); the caller streams the file and calls cleanup() afterwards. Real libraries can be
    several GB, so the ZIP is built on disk rather than in memory. On failure the directory is removed here."""
    temp = tempfile.TemporaryDirectory(prefix='paperdesk-backup-')
    try:
        with ctx.lock:
            target = Path(temp.name) / 'library.sqlite3'
            archive = Path(temp.name) / 'paperdesk-backup.zip'
            with ctx.connect() as source:
                portable.database(source, target)
                source_id = library_identity.read(source)
            with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
                z.write(target, 'library.sqlite3')
                z.writestr('settings.json', json.dumps(portable.settings(ctx.get_settings()), ensure_ascii=False))
                for p in ctx.files.glob('*.pdf'):
                    z.write(p, 'pdfs/' + p.name)
                # Old PDFs and their anchors kept by PDF replacement (PD-REF-003), restored by restore_library.apply.
                replaced = ctx.data / restore_library.REPLACED_DIR
                for p in sorted(replaced.rglob('*')) if replaced.is_dir() else []:
                    if p.is_file() and restore_library.replaced_entry(p.relative_to(ctx.data).as_posix()):
                        z.write(p, p.relative_to(ctx.data).as_posix())
                restore_library.write_manifest(z, source_id)
        return archive, temp.cleanup
    except BaseException:
        temp.cleanup()
        raise


def restore_preview(ctx, upload, name):
    """Stage and check an uploaded backup ZIP (a readable file object) and preview the merge; changes nothing in the
    library (PD-DAT-002). Returns the preview with its id for restore_apply or restore_cancel."""
    return restore_library.preview(ctx, upload, name)


def restore_read(ctx, preview_id):
    return restore_library.read(ctx, preview_id)


def restore_apply(ctx, preview_id, body=None):
    """Apply a previewed restore: restore point, one transaction, files placed after the commit; returns the report."""
    return restore_library.apply(ctx, preview_id, body)


def restore_configure(ctx, preview_id, body):
    return restore_library.configure(ctx, preview_id, body)


def restore_cancel(ctx, preview_id):
    return restore_library.cancel(ctx, preview_id)


def restore_reports(ctx):
    """The newest saved restore reports and where reports and restore points are kept (PD-DAT-006)."""
    return restore_library.reports(ctx)


def recover_restores(ctx):
    """At start: finish or discard an interrupted apply and remove stale restore previews."""
    result = restore_library.recover(ctx)
    if result['pending']:
        ctx.restore_pending = '仍有中断恢复未结算；暂存、已放文件和恢复点已保留，请排除磁盘错误后重启。未开放文献库写入。'
        raise OperationFailed(ctx.restore_pending)
    return result


# The settings-page admin session (see the module docstring).

SESSION_SECONDS = 3600


class BrowserAdmin:
    def __init__(self, cookie, path, denied, expired):
        self.cookie, self.path, self.denied, self.expired = cookie, path, denied, expired
        self.sessions = {}

    def _same_origin(self, request, require_origin):
        origin = request.headers.get('origin')
        if (request.headers.get('sec-fetch-site') != 'same-origin'
                or request.headers.get('sec-fetch-mode') not in ('cors', 'same-origin')
                or request.headers.get('authorization')
                or (require_origin and not origin)
                or (origin and origin != str(request.base_url).rstrip('/'))):
            raise PreconditionFailed(self.denied)

    def open(self, request):
        """Start an admin session; returns (cookie value, csrf token). The route sets the cookie (`self.cookie`,
        `self.path`, SESSION_SECONDS) and answers the csrf token."""
        self._same_origin(request, True)
        now = time.time()
        self.sessions = {key: value for key, value in self.sessions.items() if value[1] > now}
        cookie, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        self.sessions[cookie] = (csrf, now + SESSION_SECONDS)
        return cookie, csrf

    def check(self, request):
        # Fetch GET may omit Origin; writes must carry it. CSRF + Fetch Metadata + cookie are always required.
        self._same_origin(request, request.method != 'GET')
        session = self.sessions.get(request.cookies.get(self.cookie, ''))
        supplied = request.headers.get('x-paperdesk-csrf', '')
        if not session or session[1] < time.time() or not hmac.compare_digest(session[0].encode(), supplied.encode()):
            raise PreconditionFailed(self.expired)


def register_retention(ctx):
    return restore_library.register_retention(ctx)


def cleanup_retention(ctx, now):
    return restore_library.cleanup_retention(ctx, now)
