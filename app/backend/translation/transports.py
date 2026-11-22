"""Translation transports and locally configured service availability.

Credentials are injected only after request approval; availability never probes a provider."""
from copy import deepcopy
from urllib.parse import urlparse


from backend.shared.errors import DomainError, InvalidInput


# Display names of every translation and model service, shown in settings and the translation history.
LABELS = {'microsoft': '微软翻译', 'youdao_dict': '有道词典', 'youdao': '有道翻译',
          'ollama': '本机 Ollama', 'compatible': '兼容模型 API', 'deepseek': 'DeepSeek', 'openai': 'OpenAI API',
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

# AI model services (PD-NET-003): the AI assistant and the "current AI service" translation use the selected one.
# Each is an OpenAI-compatible /chat/completions endpoint. A fixed_url service always uses its official address;
# text_only marks a service whose image input is not verified, so figure questions are refused rather than assumed.
# `short` is the name the AI input box's model picker shows (HOF-20261121-011); `offered` lists the models of a
# service with a saved key that the picker offers besides the saved one, and `short_names` tells them apart.
MODEL_SERVICES = {
    'ollama': {'name': 'Ollama · 本地模型', 'url': 'http://127.0.0.1:11434/v1', 'model': 'qwen3-vl:4b', 'short': 'Ollama'},
    'compatible': {'name': 'OpenAI 兼容服务', 'url': '', 'model': '', 'short': '兼容 API'},
    'deepseek': {'name': 'DeepSeek', 'url': 'https://api.deepseek.com', 'model': 'deepseek-flash', 'short': 'DeepSeek',
                 'models': ['deepseek-flash', 'deepseek-chat', 'deepseek-reasoner', 'deepseek-v4-pro'],
                 # The two current models of the docs read on 2026-11-21; deepseek-chat / deepseek-reasoner were
                 # announced for retirement, so the picker offers them only when one is the saved model.
                 'offered': ['deepseek-flash', 'deepseek-v4-pro'],
                 'short_names': {'deepseek-flash': 'Flash', 'deepseek-v4-pro': 'Pro', 'deepseek-chat': 'Chat', 'deepseek-reasoner': 'Reasoner'},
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
}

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
