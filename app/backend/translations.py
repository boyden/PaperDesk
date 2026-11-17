"""Translation transports. Credentials are injected only after request approval."""
from copy import deepcopy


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
