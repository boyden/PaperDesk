"""One explicit, fixed text request to the saved model; no library access or history writes."""
from datetime import datetime, timezone

from backend.shared.errors import Conflict, InvalidInput, UpstreamFailed
from backend.translation import model_choice, service
from backend.translation.transports import MODEL_SERVICES, model_request

FIELDS = ('provider', 'base_url', 'model', 'reasoning_effort')
SYSTEM = 'You are testing a model connection.'
PROMPT = 'Reply with OK.'
TIMEOUT = 30


async def test_connection(ctx, body):
    """Use the exact saved configuration the caller displayed, including its credential revision.

    The client supplies identity only, never a URL, credential or message to send. The minimal
    test does not validate reasoning controls, images, search or a paper's context capacity.
    """
    if (set(body) != {'expected_revision', 'expected_fields'}
            or not isinstance(body.get('expected_revision'), str)
            or not isinstance(body.get('expected_fields'), dict)
            or set(body['expected_fields']) != set(FIELDS)
            or any(not isinstance(body['expected_fields'][name], str) for name in FIELDS)):
        raise InvalidInput('请载入当前模型设置后再测试连接')
    saved = ctx.get_settings()
    if (body['expected_revision'] != saved.get('settings_revision', '')
            or any(body['expected_fields'][name] != (saved.get(name) or '') for name in FIELDS)):
        raise Conflict('模型设置已变化，请核对当前设置后重新测试')
    settings = {name: saved.get(name) or '' for name in (*FIELDS, 'api_key')}
    selected = MODEL_SERVICES.get(settings['provider'])
    if not selected:
        raise InvalidInput('请选择可用的模型服务')
    if not model_choice.address(settings['base_url'])[0]:
        raise InvalidInput('请填写有效的模型服务地址')
    if not settings['model'].strip():
        raise InvalidInput('请填写模型名称')
    if selected.get('required_key') and not settings['api_key']:
        raise InvalidInput('请先填写并保存 API 密钥')
    payload, endpoint = model_request(settings, SYSTEM, PROMPT, 1024)
    unit = {'kind': 'model_single', 'request': payload, 'endpoint': endpoint}
    content, truncated, _, _ = await service.send_answer(settings, unit, False, TIMEOUT)
    if not content.strip() or truncated:
        raise UpstreamFailed('连接测试未取得完整的文本响应，请检查所选模型后重试')
    return {'ok': True, **{name: settings[name] for name in ('provider', 'model', 'base_url')},
            'tested_at': datetime.now(timezone.utc).isoformat()}
