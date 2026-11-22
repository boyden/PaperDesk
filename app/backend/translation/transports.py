"""Translation transports and locally configured service availability.

Credentials are injected only after request approval; availability never probes a provider."""
from copy import deepcopy
from urllib.parse import urlparse


from backend.shared.errors import DomainError, InvalidInput


# Display names of every translation and model service, shown in settings and the translation history.
LABELS = {'microsoft': '微软翻译', 'youdao_dict': '有道词典', 'youdao': '有道翻译',
          'ollama': '本机 Ollama', 'compatible': '其他服务', 'deepseek': 'DeepSeek', 'openai': 'OpenAI', 'claude': 'Claude',
          'tencent': '腾讯翻译', 'baidu': '百度翻译', 'deepl': 'DeepL'}

ENGINES = {
    'microsoft': {'name': '微软翻译 · 默认', 'url': 'https://edge.microsoft.com/translate/translatetext'},
    'youdao_dict': {'name': '有道单词查询', 'url': 'https://dict.youdao.com/jsonapi', 'dictionary': True},
    'youdao': {'name': '有道句子翻译', 'url': 'https://dict.youdao.com/jsonapi_s', 'automatic_target': True},
    'tencent': {'name': '腾讯翻译', 'url': 'https://transmart.qq.com/api/imt', 'key_label': 'client_key', 'required_key': True},
    'google_web': {'name': 'Google 网页翻译', 'url': 'https://translate-pa.googleapis.com/v1/translateHtml', 'key_label': 'x-goog-api-key', 'required_key': True},
    'caiyun': {'name': '彩云小译', 'url': 'https://api.interpreter.caiyunai.com/v1/translator', 'key_label': 'x-authorization token', 'required_key': True, 'languages': ['zh', 'en', 'ja']},
    'model': {'name': '本机模型 / 当前 AI 服务', 'url': ''},
    'libretranslate': {'name': 'LibreTranslate API', 'url': 'https://libretranslate.com/translate', 'key_label': 'API 密钥（按实例需要）', 'custom_url': True},
    'deepl': {'name': 'DeepL 官方 API', 'url': 'https://api-free.deepl.com/v2/translate', 'key_label': 'API 密钥', 'required_key': True, 'custom_url': True},
    'google': {'name': 'Google Cloud 官方 API', 'url': 'https://translation.googleapis.com/language/translate/v2', 'key_label': 'API 密钥', 'required_key': True, 'custom_url': True},
}

# AI model services (PD-NET-003, HOF-20261121-012): the AI assistant and the "current AI service" translation use the
# selected one. Listed in the order the settings page offers them. Each names its request protocol: `openai` (Chat
# Completions, the default) or `anthropic` (Claude Messages API, plain HTTP). A fixed_url service always uses its
# official address; text_only marks a service whose image input is not connected, so figure questions are refused.
# `short` is the name the AI input box's model picker shows (HOF-20261121-011); `offered` lists the models of a usable
# service that the picker offers besides the saved one, and `names` gives each a short, distinct one-line name.
# `windows` are trusted context windows (tokens) per model, `output_tokens` the answer reservation an assistant
# question asks for (budget.output_reserve), `estimate_scale` how much more the conservative estimate is multiplied
# for a provider whose tokenizer may count more than the DeepSeek rule of thumb (budget.py).
MODEL_SERVICES = {
    'deepseek': {'name': 'DeepSeek', 'url': 'https://api.deepseek.com', 'model': 'deepseek-flash', 'short': 'DeepSeek',
                 'models': ['deepseek-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner'],
                 # The two current models of the docs read on 2026-11-21; deepseek-chat / deepseek-reasoner were
                 # announced for retirement, so the picker offers them only when one is the saved model.
                 'offered': ['deepseek-flash', 'deepseek-v4-pro'],
                 'names': {'deepseek-flash': 'DeepSeek Flash', 'deepseek-v4-pro': 'DeepSeek Pro',
                           'deepseek-chat': 'DeepSeek Chat', 'deepseek-reasoner': 'DeepSeek Reasoner'},
                 # Trusted context windows (tokens) per model name, checked against DeepSeek's public API docs on
                 # 2026-11-21 (HOF-20261121-009): deepseek-chat / deepseek-reasoner keep their documented 128K window
                 # (V3.1 release note; during the announced retirement they are routed to a larger-window model, so
                 # 128K stays a safe lower bound); deepseek-flash / deepseek-v4-pro report 1M (1048576) in the
                 # Models & Pricing page and the list-models endpoint. A model name not listed here needs a window
                 # entered in the settings.
                 'windows': {'deepseek-chat': 131072, 'deepseek-reasoner': 131072,
                             'deepseek-flash': 1048576, 'deepseek-v4-pro': 1048576},
                 'window_source': 'DeepSeek 官方文档（2026-11-21 核对）',
                 'fixed_url': True, 'required_key': True, 'text_only': True},
    # OpenAI (HOF-20261121-012 r2): the four "Flagship models" of developers.openai.com/api/docs/models and their model
    # pages, read on 2026-11-21: each supports v1/chat/completions and text + image input, has a 1,050,000-token
    # context window with "Maximum input tokens: 922,000" and 128,000 max output tokens; the page recommends
    # gpt-6.2-astra "if you're not sure where to start". The window kept here is the documented maximum input
    # (922,000), so a question never exceeds it. Chat Completions documents max_tokens as deprecated in favour of
    # max_completion_tokens, which also counts reasoning tokens; OpenAI's reasoning guide recommends reserving at least
    # 25,000 tokens for reasoning and output, hence output_tokens. temperature and reasoning_effort are not sent (the
    # pages do not confirm temperature support; gpt-6.2-sol rejects reasoning effort "none").
    'openai': {'name': 'OpenAI', 'url': 'https://api.openai.com/v1', 'model': 'gpt-6.2-astra', 'short': 'OpenAI',
               'models': ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'],
               'offered': ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'],
               'names': {'gpt-6.2-astra': 'GPT-6.2 Astra', 'gpt-6.2-sol': 'GPT-6.2 Sol', 'gpt-6.1-terra': 'GPT-6.1 Terra',
                         'gpt-6-luna': 'GPT-6 Luna'},
               'windows': {'gpt-6.2-astra': 922000, 'gpt-6.2-sol': 922000, 'gpt-6.1-terra': 922000, 'gpt-6-luna': 922000},
               'window_source': 'OpenAI 官方文档最大输入（2026-11-21 核对）',
               'output_tokens': 25000, 'fixed_url': True, 'required_key': True},
    # Claude (HOF-20261121-012 r3): the Messages API over plain HTTP (POST <url>/messages with x-api-key and
    # anthropic-version; no temperature/top_p/top_k), per Anthropic's API reference as given on 2026-11-21: each model
    # has a 1,000,000-token context window and 128,000 max output tokens; claude-opus-5-5 is the default. Claude's
    # tokenizer differs from the DeepSeek rule of thumb and is not available offline (its count_tokens endpoint would
    # send the paper before the user sends), so the estimate gets an extra 25% (estimate_scale).
    'claude': {'name': 'Claude', 'url': 'https://api.anthropic.com/v1', 'model': 'claude-opus-5-5', 'short': 'Claude',
               'protocol': 'anthropic',
               'models': ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
               'offered': ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
               'names': {'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-haiku-5-5': 'Claude Haiku 5.5'},
               'windows': {'claude-opus-5-5': 1000000, 'claude-sonnet-5-5': 1000000, 'claude-haiku-5-5': 1000000},
               'window_source': 'Anthropic 官方文档（2026-11-21 核对）',
               'estimate_scale': 1.25, 'fixed_url': True, 'required_key': True},
    'ollama': {'name': 'Ollama', 'url': 'http://127.0.0.1:11434/v1', 'model': 'qwen3-vl:4b', 'short': 'Ollama'},
    # "其他服务 / Other services" (HOF-20261121-012 r1): any OpenAI-compatible endpoint the user enters; the stored id
    # stays `compatible`, so existing configurations keep their address, model, key and window.
    'compatible': {'name': '其他服务', 'url': '', 'model': '', 'short': '其他服务'},
}

# Claude Messages API version header (Anthropic API reference, 2026-11-21).
ANTHROPIC_VERSION = '2026-10-21'


def model_protocol(provider):
    """'anthropic' for Claude's Messages API, else 'openai' (Chat Completions, also Ollama's /v1 and other services)."""
    return MODEL_SERVICES.get(provider, {}).get('protocol', 'openai')


def model_endpoint(settings):
    """The request URL of the selected service's protocol (credentials are never part of it)."""
    base = str(settings.get('base_url', '')).rstrip('/')
    return base + ('/messages' if model_protocol(settings.get('provider')) == 'anthropic' else '/chat/completions')


def model_request(settings, system, text, max_tokens, image_b64='', extra=None):
    """(payload, endpoint) of one model request in the selected service's own protocol, without credentials.

    - Claude: {model, max_tokens, system, messages:[one user message]}; an image block comes before the text block;
      no temperature/top_p/top_k and no assistant prefill.
    - OpenAI: Chat Completions with max_completion_tokens (max_tokens is deprecated there) and no temperature.
    - Ollama /v1 and other services: Chat Completions as before (temperature 0.2, max_tokens, plus `extra`)."""
    provider = settings.get('provider')
    if model_protocol(provider) == 'anthropic':
        content = ([{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': image_b64}},
                    {'type': 'text', 'text': text}] if image_b64 else text)
        payload = {'model': settings['model'], 'max_tokens': max_tokens, 'system': system,
                   'messages': [{'role': 'user', 'content': content}]}
        return payload, model_endpoint(settings)
    content = ([{'type': 'text', 'text': text}, {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,' + image_b64}}]
               if image_b64 else text)
    payload = {'model': settings['model'], 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': content}]}
    if provider == 'openai':
        payload['max_completion_tokens'] = max_tokens
    else:
        payload.update({'temperature': 0.2, 'max_tokens': max_tokens, **(extra or {})})
    return payload, model_endpoint(settings)


def model_headers(settings):
    """Request headers with the service's credentials; added only when a reviewed request is sent."""
    key = settings.get('api_key') or ''
    if model_protocol(settings.get('provider')) == 'anthropic':
        return {'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json'}
    return {'Authorization': 'Bearer ' + key} if key else {}


class ModelRefused(Exception):
    """The model declined the request (Claude stop_reason "refusal"); shown as such and never retried."""


def model_answer(provider, data):
    """(text, truncated) of a model response in the service's protocol; ValueError/KeyError on an empty or unknown
    shape, ModelRefused when Claude declined. Claude: only `text` blocks count (thinking blocks are ignored)."""
    if model_protocol(provider) == 'anthropic':
        if data.get('stop_reason') == 'refusal':
            details = data.get('stop_details')
            category = details.get('category') if isinstance(details, dict) else None
            raise ModelRefused(category if isinstance(category, str) else '')
        blocks = data['content']
        if not isinstance(blocks, list):
            raise ValueError('unexpected content')
        content = ''.join(b.get('text') or '' for b in blocks if isinstance(b, dict) and b.get('type') == 'text')
        if not content.strip():
            raise ValueError('empty model response')
        return content, data.get('stop_reason') == 'max_tokens'
    choice = data['choices'][0]
    content = choice['message']['content']
    if not isinstance(content, str) or not content.strip():
        raise ValueError('empty model response')
    return content, choice.get('finish_reason') == 'length'


# Range of a model window (tokens) a user may enter for a model without a trusted preset (PD-NET-004).
MODEL_WINDOW_RANGE = (2048, 10_000_000)

# Model service settings when no AI service was ever saved (a new data directory): DeepSeek (PD-NET-003 r1).
NEW_INSTALL_MODEL = {'provider': 'deepseek', 'base_url': MODEL_SERVICES['deepseek']['url'], 'model': MODEL_SERVICES['deepseek']['model']}
# The values every existing settings file was read with before r1; a file that lacks a model field keeps them, so an
# existing user's effective AI service, and a translation that follows it, never changes on upgrade.
LEGACY_MODEL = {'provider': 'ollama', 'base_url': MODEL_SERVICES['ollama']['url'], 'model': MODEL_SERVICES['ollama']['model']}


def build_request(provider, text, target):
    """No credentials here: this exact text-bearing request is shown for review."""
    request = {'method': 'POST', 'params': {}, 'headers': {'Content-Type': 'application/json'}}
    if provider == 'microsoft':
        request.update(params={'to': 'zh-Hans' if target == 'zh' else target}, json=[text])
    elif provider in {'youdao', 'youdao_dict'}:
        request.update(method='GET', params={'q': text, 'doctype': 'json', 'jsonversion': '4' if provider == 'youdao' else '2'})
        request['headers'] = {'Accept': 'application/json'}
    elif provider == 'tencent':
        request['json'] = {'header': {'fn': 'auto_translation'}, 'type': 'plain', 'model_category': 'normal',
                           'source': {'lang': 'auto', 'text_list': [text]}, 'target': {'lang': target}}
    elif provider == 'google_web':
        request['headers']['Content-Type'] = 'application/json+protobuf'
        request['json'] = [[[text], 'auto', 'zh-CN' if target == 'zh' else target], 'wt_lib']
    elif provider == 'caiyun':
        request['json'] = {'source': [text], 'trans_type': 'auto2' + target, 'detect': True, 'media': 'text', 'request_id': 'paperdesk'}
    elif provider == 'deepl':
        request['json'] = {'text': [text], 'target_lang': target.upper()}
    elif provider == 'google':
        request['json'] = {'q': text, 'target': target, 'format': 'text'}
    elif provider == 'libretranslate':
        request['json'] = {'q': text, 'source': 'auto', 'target': target, 'format': 'text'}
    else:
        raise ValueError('Unknown translation provider')
    return request


def with_credentials(provider, request, key):
    request = deepcopy(request)
    if provider == 'tencent':
        request['json']['header']['client_key'] = key
    elif provider == 'google_web':
        request['headers']['x-goog-api-key'] = key
    elif provider == 'caiyun':
        request['headers']['x-authorization'] = key if key.startswith('token ') else 'token ' + key
    elif provider == 'deepl':
        request['headers']['Authorization'] = 'DeepL-Auth-Key ' + key
    elif provider == 'google':
        request['params']['key'] = key
    elif provider == 'libretranslate' and key:
        request['json']['api_key'] = key
    return request


def text_list(value):
    if isinstance(value, str):
        return value
    if isinstance(value, list) and all(isinstance(item, str) for item in value):
        return '\n'.join(value)
    raise ValueError('Unexpected translation format')


def dictionary_result(data):
    meanings, pronunciation, forms = [], [], []
    for language in ('ec', 'ce'):
        words = data.get(language, {}).get('word', [])
        if isinstance(words, dict):
            words = [words]
        for word in words:
            for field, label in (('ukphone', '英'), ('usphone', '美')):
                if word.get(field):
                    pronunciation.append(label + ' /' + word[field] + '/')
            if not (word.get('ukphone') or word.get('usphone')) and word.get('phone'):
                pronunciation.append('音标 /' + word['phone'] + '/')
            for entry in word.get('wfs', []):
                form = entry.get('wf', {})
                if form.get('name') and form.get('value'):
                    forms.append(form['name'] + '：' + form['value'])
            for definition in word.get('trs', []):
                if definition.get('tran'):
                    meanings.append(definition.get('pos', '') + ' ' + definition['tran'])
                for tr in definition.get('tr', []):
                    value = tr.get('l', {}).get('i', [])
                    if value:
                        meanings.append(text_list(value))
    if not meanings:
        translated = data.get('fanyi', {}).get('tran')
        if translated:
            meanings.append(translated)
    if not meanings:
        raise ValueError('No dictionary entries')
    sections = list(dict.fromkeys(pronunciation + meanings))
    if forms:
        sections.append('词形变化：\n' + '\n'.join(dict.fromkeys(forms)))
    return '\n\n'.join(sections)


def parse_response(provider, data):
    if provider == 'microsoft':
        result = data[0]['translations'][0]['text']
    elif provider == 'google_web':
        result = text_list(data[0])
    elif provider == 'tencent':
        if data.get('header', {}).get('ret_code') not in (None, 'succ', 0):
            raise ValueError('Tencent rejected request')
        result = text_list(data['auto_translation'])
    elif provider == 'caiyun':
        if data.get('rc', 0) != 0:
            raise ValueError('Caiyun rejected request')
        result = text_list(data['target'])
    elif provider == 'youdao_dict':
        result = dictionary_result(data)
    elif provider == 'youdao':
        result = data['fanyi']['tran']
    elif provider == 'deepl':
        result = data['translations'][0]['text']
    elif provider == 'google':
        result = data['data']['translations'][0]['translatedText']
    else:
        result = data['translatedText']
    if not isinstance(result, str) or not result.strip():
        raise ValueError('Empty translation')
    return result


DICTIONARY_PROVIDERS = ('microsoft', 'youdao_dict')


def model_translation_target(settings):
    target = str(settings.get('translation_target') or 'zh')
    labels = {'zh': '中文', 'zh-hans': '简体中文', 'zh-cn': '简体中文', 'zh-hant': '繁体中文',
              'en': '英语', 'ja': '日语', 'ko': '韩语', 'de': '德语', 'fr': '法语',
              'es': '西班牙语', 'it': '意大利语', 'pt': '葡萄牙语', 'ru': '俄语', 'ar': '阿拉伯语'}
    label = labels.get(target.lower())
    if not label:
        raise InvalidInput('模型翻译暂不支持此目标语言，请在设置中选择支持的语言')
    return target, label


def service_availability(settings, provider, dictionary=False):
    """Local configuration only; never probe providers or claim model health."""
    engine = ENGINES.get(provider, {})
    profile = settings.get('translation_keys', {}).get(provider, {})
    endpoint_value = settings.get('base_url', '') if provider == 'model' else (
        engine.get('url', '') if dictionary else settings.get('translation_url', '') if provider == settings.get('translation_provider') else profile.get('url') or engine.get('url', ''))
    try:
        endpoint = urlparse(str(endpoint_value))
        valid = bool(endpoint.hostname and endpoint.scheme in {'http', 'https'} and not endpoint.username and
                     not endpoint.password and not endpoint.query and not endpoint.fragment and
                     (endpoint.scheme == 'https' or endpoint.hostname in {'localhost', '127.0.0.1', '::1'}))
    except ValueError:
        valid, endpoint = False, urlparse('')
    reason = '' if valid else '服务尚未配置有效接口'
    if engine.get('dictionary') and not dictionary:
        reason = '此服务只支持查词，请使用独立查词来源'
    if not reason and provider != 'model' and not engine.get('custom_url') and endpoint_value != engine.get('url'):
        reason = '此服务需要使用固定接口地址'
    key = '' if dictionary else profile.get('key', '') if profile.get('url') == endpoint_value else (
        settings.get('translation_key', '') if provider == settings.get('translation_provider') else '')
    if not reason and engine.get('required_key') and not key:
        reason = '此服务尚未配置 API 密钥'
    if not reason and provider == 'model':
        if not str(settings.get('model', '')).strip():
            reason = '当前模型尚未配置'
        elif MODEL_SERVICES.get(settings.get('provider'), {}).get('required_key') and not settings.get('api_key'):
            reason = '当前模型服务尚未配置 API 密钥'
        else:
            try:
                model_translation_target(settings)
            except DomainError as exc:
                reason = exc.message
    if not reason and engine.get('languages') and settings.get('translation_target') not in engine['languages']:
        reason = '此服务暂不支持当前目标语言'
    return {'remote': endpoint.hostname not in {'localhost', '127.0.0.1', '::1'},
            'available': not bool(reason), 'disabled_reason': reason}


def dictionary_engines(settings):
    return {provider: {'name': LABELS[provider],
                       **service_availability(settings, provider, dictionary=True)} for provider in DICTIONARY_PROVIDERS}
