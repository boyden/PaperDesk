"""Translation unit execution and result commit shared by web and MCP adapters.

Adapters own authority and lifetime; this module owns the provider request and the
single result write. A caller checks its authority again inside the write lock.
"""
import httpx
from urllib.parse import urlsplit

from backend.translation import service


class Truncated(ValueError):
    pass


async def send(settings, unit, transport=None):
    async with service.provider_client(unit['kind'], transport) as client:
        return await service.send_unit(client, settings, unit)


def commit(c, item, settings, batch, unit, content, result_id, *, current, truncated=False):
    """No successful write can cross a caller's cancellation/generation fence."""
    if not current():
        return False
    service.save_result(c, item, settings, batch, unit, content, truncated, result_id=result_id)
    return True


def failure(exc, settings, kind, *, mode=None):
    """Provider outcome classification, independent of either adapter's error protocol."""
    model = kind != 'engine'
    try:
        host = urlsplit(str(settings.get('base_url' if model else 'translation_url') or '')).hostname
    except ValueError:
        host = None
    address = host or '配置地址'
    engine = service.ENGINES.get(settings.get('translation_provider'), {}).get('name', '翻译服务')
    dictionary = not model and (mode == 'dictionary' or service.ENGINES.get(settings.get('translation_provider'), {}).get('dictionary'))
    name = service.service_label(settings) if model else '%s（%s）' % (engine, address)
    if isinstance(exc, Truncated):
        return 'TRUNCATED', '模型输出达到长度限制并被截断，本段未计为完成。', False
    if isinstance(exc, service.LookupFailed):
        return 'INVALID_RESPONSE', service.engine_failure(exc, settings).message, False
    if isinstance(exc, httpx.HTTPStatusError):
        status = exc.response.status_code
        detail = service.request_failure(settings, exc, service.MODEL_TIMEOUT).message if model else service.engine_failure(exc, settings).message if dictionary else None
        if status == 402 or status in (400, 403, 429) and service.QUOTA_WORDS.search(service.upstream_detail(exc.response, settings).lower()):
            return 'QUOTA_EXHAUSTED', detail or '%s 账户余额或额度不足（HTTP %d）。' % (name, status), False
        if status in (401, 403):
            return 'AUTH_FAILED', detail or '%s 拒绝了凭据（HTTP %d），请检查此服务的密钥。' % (name, status), False
        if status == 429:
            return 'RATE_LIMITED', detail or '%s 限流（HTTP 429），稍后重新预览缺译段再重试。' % name, False
        return 'PROVIDER_ERROR', detail or '%s 返回错误（HTTP %d），本段未计为完成。' % (name, status), False
    if isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout)):
        if dictionary:
            return 'PROVIDER_UNREACHABLE', service.engine_failure(exc, settings).message, False
        if model:
            detail = service.request_failure(settings, exc).message
            # A named cloud service is still bound to its reviewed host. Only the
            # actual loopback Ollama request gets the local startup guidance.
            return 'PROVIDER_UNREACHABLE', detail + '（请求地址：%s）' % address, False
        return 'PROVIDER_UNREACHABLE', '无法连接 %s。请检查网络和此翻译服务的地址；请求未送达，可直接重试。' % name, False
    if isinstance(exc, (httpx.ReadTimeout, httpx.WriteTimeout)):
        if dictionary:
            return 'TIMEOUT', service.engine_failure(exc, settings).message, True
        detail = service.request_failure(settings, exc, service.MODEL_TIMEOUT).message if model else '%s 响应超时，当前段是否已处理未知；不会自动重发。' % name
        return 'TIMEOUT', detail, True
    if isinstance(exc, httpx.RequestError):
        if dictionary:
            return 'CONNECTION_LOST', service.engine_failure(exc, settings).message, True
        detail = service.request_failure(settings, exc).message if model else '%s 连接中断，当前段是否已处理未知；不会自动重发。' % name
        return 'CONNECTION_LOST', detail, True
    if isinstance(exc, (ValueError, KeyError, IndexError, TypeError, AttributeError)):
        if dictionary:
            return 'INVALID_RESPONSE', service.engine_failure(exc, settings).message, False
        return 'INVALID_RESPONSE', '译文为空、格式不兼容或输出被截断，本段未计为完成。', False
    return 'EXECUTION_UNKNOWN', '当前段意外中断，结果未知；不会自动重发。', True
