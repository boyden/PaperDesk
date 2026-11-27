"""The portable current-results format; internal rollback snapshots never use it.

The table list is an explicit allow-list. Adding a durable result relation must
extend this list and the corresponding domain restore owner together.
"""
import hashlib
import json
import re
import uuid
from urllib.parse import urlparse
from backend.shared.errors import InvalidInput
from backend.storage import library_identity, portable_database
from backend.translation.transports import DICTIONARY_PROVIDERS, ENGINES, MODEL_SERVICES, MODEL_WINDOW_RANGE
from backend.translation import service as translation_service
from backend.translation import chat_records
from backend.notes import service as notes_service

FORMAT_VERSION = 2
SCHEMA_VERSION = library_identity.SCHEMA_VERSION
TABLES = ('papers', 'paper_short_ids', 'folders', 'folder_order', 'paper_folders', 'sidebar_order',
          'readpaper_sources', 'readpaper_migrations', 'page_text', 'notes', 'note_origins',
          'translation_task_notes', 'translation_task_note_members',
          'chats', 'translations', 'translation_batches', 'attachments', 'reading_activity',
          'figure_regions', 'paper_sources', 'paper_citations', 'library_identity', 'ai_turns', 'ai_answer_notes', 'ai_note_sources',
          'remote_translation_tasks', 'remote_translation_units', 'translation_jobs', 'translation_job_units')
# Reviewed columns, not SELECT * of whatever a future runtime happens to add.
# A new column blocks export until its owner classifies it; no user field is silently dropped.
COLUMNS = {table: fields.split() for table, fields in {
    'papers': 'id title authors year journal doi abstract filename sha256 pages tags status page created updated fulltext demo takeaway last_read_at reading_progress remarks importance impact_factor quartile metric_year read_offset version_group read_position_known read_position_evidence short_id keywords affiliations journal_provenance journal_candidate folder_id',
    'paper_short_ids': 'short_id paper_id', 'folders': 'id name parent_id', 'folder_order': 'folder_id sort_order',
    'paper_folders': 'paper_id folder_id', 'sidebar_order': 'scope paper_id position',
    'readpaper_sources': 'source_id paper_id source_json', 'readpaper_migrations': 'source_id paper_id report_json',
    'page_text': 'paper_id page text',
    'notes': 'id paper_id page kind content quote rects color tags created updated segments geometry sort_order anchor_sha',
    'note_origins': 'source_library_id source_note_id variant local_note_id paper_id provenance',
    'translation_task_notes': 'task_token paper_id note_id provider target model created result_id',
    'translation_task_note_members': 'task_token paper_id note_id result_id',
    'chats': 'id paper_id role content created kind',
    'translations': 'id paper_id page original translated provider batch created anchor_sha',
    'translation_batches': 'batch paper_id partial completed total provider target model source_quote source_page mode source_segments source_pages skipped_pages completeness_known classification_basis',
    'attachments': 'id paper_id name size content created', 'reading_activity': 'paper_id day seconds',
    'figure_regions': 'id paper_id page rect caption kind source cells hidden created updated',
    'paper_sources': 'paper_id kind url created pdf_sha256', 'library_identity': 'id schema_version',
    'paper_citations': 'paper_id format doi pdf_sha256 content source_url created',
    'ai_turns': 'id paper_id question_id answer_id question source_json answer state created answered',
    'ai_answer_notes': 'answer_id paper_id note_id generation created',
    'ai_note_sources': 'note_id answer_id paper_id question answer source_json created',
    'remote_translation_tasks': 'id paper_id batch status plan_json config_json settings_fingerprint pdf_sha256 generation dispatch_hash created updated error recorded_generation',
    'remote_translation_units': 'id task_id paper_id seq page kind original request_json status generation result_id error error_code attempts_json',
    'translation_jobs': 'id paper_id status model endpoint target source_pages created updated error',
    'translation_job_units': 'id job_id paper_id seq page original status error',
}.items()}
FIELDS = ('provider', 'base_url', 'model', 'context_window', 'reasoning_effort', 'translation_provider',
          'translation_url', 'translation_target', 'dictionary_provider', 'selection_action', 'ai_instructions')
PROFILE_FIELDS = ('base_url', 'model', 'context_window', 'reasoning_effort')


def database(source, destination):
    """Copy rows into newly allocated pages: deleted text/freelist never enters the output."""
    def rows(c, table, cols):
        if table == 'ai_note_sources':
            return notes_service.portable_backup_rows(c, table, cols)
        if table == 'ai_turns':
            return chat_records.portable_backup_rows(c, table, cols)
        if table in {'remote_translation_tasks', 'remote_translation_units', 'translation_jobs', 'translation_job_units'}:
            return translation_service.portable_backup_rows(c, table, cols)
        return c.execute('SELECT ' + ','.join(cols) + ' FROM ' + table)
    portable_database.project(source, destination, TABLES, SCHEMA_VERSION, rows, COLUMNS)


def settings(s):
    result = {k: s[k] for k in FIELDS if k in s}
    result['model_profiles'] = {p: {k: profile[k] for k in PROFILE_FIELDS if k in profile}
                                for p, profile in s.get('model_profiles', {}).items()}
    return validate_settings(result)


def _url(value):
    if not isinstance(value, str):
        raise InvalidInput('备份设置地址格式无效')
    try:
        u = urlparse(value)
        port = u.port
    except ValueError:
        raise InvalidInput('备份设置地址格式无效')
    if (u.scheme not in {'http', 'https'} or not u.hostname or u.username or u.password or u.query or u.fragment
            or (u.hostname not in {'127.0.0.1', 'localhost', '::1'} and u.scheme != 'https')):
        raise InvalidInput('备份设置地址不安全')
    return value


def validate_settings(s):
    if not isinstance(s, dict) or set(s) - set(FIELDS) - {'model_profiles'}:
        raise InvalidInput('备份设置包含非便携字段')
    for key, value in s.items():
        if key == 'model_profiles':
            if not isinstance(value, dict):
                raise InvalidInput('备份模型设置无效')
            for provider, profile in value.items():
                if provider not in MODEL_SERVICES or not isinstance(profile, dict) or set(profile) - set(PROFILE_FIELDS):
                    raise InvalidInput('备份模型设置无效')
                validate_settings(profile)
        elif key == 'context_window':
            if type(value) is not int or value != 0 and not MODEL_WINDOW_RANGE[0] <= value <= MODEL_WINDOW_RANGE[1]:
                raise InvalidInput('备份模型窗口无效')
        elif not isinstance(value, str):
            raise InvalidInput('备份设置值格式无效')
        elif key in {'base_url', 'translation_url'}:
            if not (key == 'translation_url' and value == '' and s.get('translation_provider') == 'model'):
                _url(value)
        elif key == 'provider' and value not in MODEL_SERVICES or key == 'translation_provider' and value not in ENGINES or key == 'dictionary_provider' and value not in DICTIONARY_PROVIDERS:
            raise InvalidInput('备份服务类型无效')
        elif key == 'selection_action' and value not in {'translate', 'toolbar'}:
            raise InvalidInput('备份选区操作无效')
        elif key == 'translation_target' and not re.fullmatch(r'[A-Za-z-]{2,12}', value):
            raise InvalidInput('备份语言代码无效')
        elif key == 'ai_instructions' and len(value) > 2000:
            raise InvalidInput('备份自定义指令过长')
    if s.get('provider') in MODEL_SERVICES:
        service = MODEL_SERVICES[s['provider']]
        if service.get('fixed_url') and 'base_url' in s and s['base_url'] != service['url']:
            raise InvalidInput('备份模型官方地址不符')
    if s.get('translation_provider') in ENGINES:
        engine = ENGINES[s['translation_provider']]
        if s['translation_provider'] != 'model' and not engine.get('custom_url') and 'translation_url' in s and s['translation_url'] != engine['url']:
            raise InvalidInput('备份翻译固定地址不符')
    return s


def revision(ctx):
    return hashlib.sha256(ctx.settings_path.read_bytes() if ctx.settings_path.exists() else b'').hexdigest()


def settings_preview(ctx, incoming):
    current = settings(ctx.get_settings())
    configured = ctx.settings_path.exists()
    blocked = profile_conflicts(ctx.get_settings(), (incoming or {}).get('model_profiles', {}))
    return {'revision': revision(ctx), 'configured': configured, 'missing': incoming is None,
            'fields': [{'field': k, 'current': current.get(k), 'incoming': v,
                        'blocked': bool(blocked) if k == 'model_profiles' else False,
                        'default': 'keep' if configured or k == 'model_profiles' and blocked else 'source'} for k, v in (incoming or {}).items()]}


def profile_conflicts(original, incoming):
    return [provider for provider, profile in incoming.items()
            if original.get('model_profiles', {}).get(provider, {}).get('key')
            and original['model_profiles'][provider].get('base_url') != profile.get('base_url')]


def merged_settings(ctx, incoming, selected):
    """Restore parameters without letting the old active key follow a new address."""
    original = ctx.get_settings()
    result = {**original}
    selected = set(selected)
    if selected - set(incoming or {}):
        raise InvalidInput('恢复设置选择无效')
    if 'model_profiles' in selected and profile_conflicts(original, incoming['model_profiles']):
        raise InvalidInput('其他模型配置含不同地址的本机凭据，已保留本机绑定；请取消该字段后恢复')
    for key in selected:
        result[key] = incoming[key]
    validate_settings(settings(result))
    if (result.get('provider'), result.get('base_url')) != (original.get('provider'), original.get('base_url')):
        profiles = {k: dict(v) for k, v in original.get('model_profiles', {}).items()}
        if 'model_profiles' in selected:
            for provider, profile in incoming['model_profiles'].items():
                old = profiles.get(provider, {})
                profiles[provider] = {**profile, **({'key': old['key']} if old.get('base_url') == profile.get('base_url') and old.get('key') else {})}
        # Keep the previous credential in its previous endpoint's profile only.
        profiles[original['provider']] = {k: original.get(k) for k in PROFILE_FIELDS if k in original}
        profiles[original['provider']]['key'] = original.get('api_key', '')
        result['model_profiles'] = profiles
        result['api_key'] = ''
    elif 'model_profiles' in selected:
        profiles = {k: dict(v) for k, v in original.get('model_profiles', {}).items()}
        for provider, profile in incoming['model_profiles'].items():
            old = original.get('model_profiles', {}).get(provider, {})
            profiles[provider] = {**profile, **({'key': old['key']} if old.get('base_url') == profile.get('base_url') and old.get('key') else {})}
        result['model_profiles'] = profiles
    result.pop('translation_key', None)
    result['settings_revision'] = uuid.uuid4().hex
    return json.dumps(result, ensure_ascii=False).encode()
