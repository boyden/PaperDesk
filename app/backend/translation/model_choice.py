"""Models the AI input box's picker offers for one reader's questions (PD-AI-001 模型选择, HOF-20261121-011).

The picker lists only models that are configured and usable now, decided from the saved settings alone (no network
request, no provider probe):

- The services are the selected AI service (`provider`, `base_url`, `model`, `api_key`, `context_window`) and every
  other service stored in `model_profiles` (each keeps one address, model, key and window, PD-NET-003).
- A service is usable when it has a model name, a valid address (https, or http only to a loopback address), its key
  when the service requires one (DeepSeek, OpenAI, Claude), and a context window: a trusted preset, a window the user entered, or
  a local (loopback) Ollama, whose window is read from that Ollama when a question is previewed (budget.py).
- A usable service offers its saved model; a usable service with `offered` presets (DeepSeek, OpenAI, Claude) also offers those.
- The selected service is always listed, even when not usable, with its real reason (missing key or window), so the
  picker shows the actual state instead of a fake choice; another service that is not usable is not listed.

Short names: the service's short name ("DeepSeek", "OpenAI", "Claude", "Ollama", "其他服务"); when one service offers
more than one model, each gets the model's own short name from the service's presets ("DeepSeek Flash",
"GPT-6.2 Astra", "Claude Opus 5.5"), else the service name and the model id. Names that would still collide get the
service added. The full model id and service are always part of the entry.

Each entry's `web_search` says whether that model offers 联网搜索 (the input box enables its toggle only then) and
`web_search_reason` why not ('' when offered): '当前模型不支持联网搜索' for a model confirmed without it (or a service
without web tools), '未确认此模型支持联网搜索' for an account model whose capability is not confirmed (transports
WEB_SEARCH_MODELS, HOF-20261123-002). The same check refuses a web question in assistant.py.

Reasoning effort (PD-NET-003 推理强度, HOF-20261122-018/019): each entry carries `efforts`, the levels the provider
documents for that model ([] = no control, nothing offered or sent), and `effort`, the level it starts with in a
reader: the service's saved effort for its saved model, else '' (service default, nothing sent).

A request names its choice as {provider, model} or {provider, model, effort}; `chosen_settings` accepts only an
entry of this list that is usable and an effort that entry offers ('' or one of `efforts`; left out = the entry's
`effort`), and returns the settings with that service's own stored address, key and window and the chosen effort.
The client never sends an address or key. The choice applies to that one question; the saved settings and every
translation stay as they are."""
from urllib.parse import urlsplit

from backend.shared.errors import InvalidInput
from backend.translation import budget
from backend.translation.transports import EFFORT_UNSUPPORTED, LABELS, MODEL_SERVICES, model_efforts, web_search_reason

LOOPBACK = {'localhost', '127.0.0.1', '::1'}
MODEL_FIELDS = ('provider', 'base_url', 'model', 'api_key', 'context_window', 'reasoning_effort')


def service_profiles(settings):
    """{provider: model settings} of the selected service first, then each stored profile of a known service."""
    profiles = {settings.get('provider'): {k: settings.get(k, 0 if k == 'context_window' else '') for k in MODEL_FIELDS}}
    for provider, stored in (settings.get('model_profiles') or {}).items():
        if provider in MODEL_SERVICES and provider not in profiles and isinstance(stored, dict):
            profiles[provider] = {'provider': provider, 'base_url': stored.get('base_url', ''), 'model': stored.get('model', ''),
                                  'api_key': stored.get('key', ''), 'context_window': stored.get('context_window', 0),
                                  'reasoning_effort': stored.get('reasoning_effort') or ''}
    return profiles


def address(base_url):
    """(hostname, local) of a valid model address, or (None, False)."""
    try:
        u = urlsplit(str(base_url or ''))
        u.port
    except ValueError:
        return None, False
    if u.scheme not in {'http', 'https'} or not u.hostname or u.username or u.password or u.query or u.fragment:
        return None, False
    local = u.hostname in LOOPBACK
    if not local and u.scheme != 'https':
        return None, False
    return u.hostname, local


def unusable_reason(profile, model):
    """'' when `model` of this service can be asked now, else the real reason (from saved settings only)."""
    service = MODEL_SERVICES.get(profile['provider'], {})
    host, local = address(profile['base_url'])
    if not str(model or '').strip():
        return '尚未填写模型名称'
    if not host:
        return '服务尚未配置有效接口'
    if service.get('required_key') and not profile.get('api_key'):
        return '尚未配置 API 密钥'
    window, _ = budget.model_window({**profile, 'model': model})
    if window is None and not (profile['provider'] == 'ollama' and local):
        return '需要在设置中填写模型窗口'
    return ''


def choices(settings):
    """The picker's entries: [{provider, model, service, short, host, local, available, reason, default}]."""
    entries = []
    for provider, profile in service_profiles(settings).items():
        service = MODEL_SERVICES.get(provider)
        if not service:
            continue
        default = provider == settings.get('provider')
        saved = str(profile.get('model') or '').strip()
        reason = unusable_reason(profile, saved)
        if reason and not default:
            continue
        offered = [m for m in service.get('offered', []) if not unusable_reason(profile, m)]
        models = [saved] if reason or not offered else ([] if saved in offered else [saved]) + offered
        host, local = address(profile['base_url'])
        short = service.get('short', LABELS.get(provider, provider))
        for model in models:
            name = short if len(models) == 1 else service.get('names', {}).get(model) or short + ' ' + model
            efforts = model_efforts(provider, model)
            web_reason = web_search_reason(provider, model)
            saved_effort = (profile.get('reasoning_effort') or '') if model == saved else ''
            entries.append({'provider': provider, 'model': model, 'service': LABELS.get(provider, provider), 'short': name,
                            'host': host or '', 'local': local, 'available': not reason, 'reason': reason,
                            'default': default and model == saved,
                            # 联网搜索 is offered only for a model the capability table confirms (transports.WEB_SEARCH_MODELS).
                            'web_search': not web_reason, 'web_search_reason': web_reason,
                            # PD-NET-003 推理强度: the documented levels of this model and the one a reader starts with.
                            'efforts': efforts, 'effort': saved_effort if saved_effort in efforts else ''})
    # Names that would collide (e.g. the same model id under two services) get the service as the one needed
    # distinction (PD-AI-001 模型菜单); every other name stays a single short line.
    counts = {}
    for entry in entries:
        counts[entry['short']] = counts.get(entry['short'], 0) + 1
    for entry in entries:
        if counts[entry['short']] > 1:
            entry['short'] += ' · ' + entry['service']
    return entries


def chosen_settings(settings, choice):
    """`settings` with the picked service and model applied to one question, or unchanged when `choice` is None.
    Only a usable entry of `choices(settings)` is accepted; its address, key and window come from the stored
    settings of that service, never from the request."""
    if choice is None:
        return settings
    if (not isinstance(choice, dict) or set(choice) not in ({'provider', 'model'}, {'provider', 'model', 'effort'})
            or not all(isinstance(choice[k], str) for k in choice)):
        raise InvalidInput('所选模型无效，请重新选择')
    entry = next((e for e in choices(settings) if e['provider'] == choice['provider'] and e['model'] == choice['model']), None)
    if entry is None:
        raise InvalidInput('所选模型已不在已配置的模型中，请重新选择或在 设置 → AI 模型 中配置')
    if not entry['available']:
        raise InvalidInput('所选模型暂不可用（' + entry['reason'] + '），请在 设置 → AI 模型 中配置')
    effort = choice.get('effort', entry['effort'])
    if effort and effort not in entry['efforts']:
        raise InvalidInput(EFFORT_UNSUPPORTED)
    profile = service_profiles(settings)[choice['provider']]
    return {**settings, **profile, 'model': choice['model'], 'reasoning_effort': effort}
