"""Translation transports and locally configured service availability.

Credentials are injected only after request approval; availability never probes a provider."""
import re
from copy import deepcopy
from html.parser import HTMLParser
from urllib.parse import parse_qs, quote, unquote_plus, urlparse


from backend.shared.errors import DomainError, InvalidInput


# Display names of every translation and model service, shown in settings and the translation history.
LABELS = {'microsoft': '微软翻译', 'youdao_dict': '有道词典', 'youdao': '有道翻译',
          'ollama': '本机 Ollama', 'compatible': '其他服务', 'deepseek': 'DeepSeek', 'openai': 'OpenAI', 'claude': 'Claude',
          'tencent': '腾讯翻译', 'baidu': '百度翻译', 'deepl': 'DeepL',
          'free_dictionary': 'Free Dictionary', 'merriam_webster': '韦氏词典', 'bing_dict': '必应词典'}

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
    # English-English dictionaries (PD-NET-003): the looked-up word goes into the URL path ('path' in the request).
    'free_dictionary': {'name': 'Free Dictionary API', 'url': 'https://api.dictionaryapi.dev/api/v2/entries/en', 'dictionary': True},
    'merriam_webster': {'name': '韦氏词典 Merriam-Webster', 'url': 'https://www.dictionaryapi.com/api/v3/references/collegiate/json',
                        'dictionary': True, 'key_label': 'API 密钥', 'required_key': True},
    # Bing Dictionary read from its web page (unofficial; `html`: the answer is a page, parsed by bing_dictionary_result).
    'bing_dict': {'name': '必应词典 Bing Dictionary', 'url': 'https://cn.bing.com/dict/search', 'dictionary': True, 'html': True},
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
# Reasoning effort (PD-NET-003 推理强度, HOF-20261122-018/019): `efforts` lists, per model, the levels the provider
# documents for it (a model not listed has no control: nothing is offered and nothing is sent); `effort` is the level
# a first pick of the service (no stored configuration) and a new install start with. `list_models` is the path of
# the provider's documented list-models endpoint, used only when the user asks to refresh the model list.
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
                 # Reasoning effort (HOF-20261122-018/019; DeepSeek Thinking Mode guide and Chat Completions reference,
                 # found 2026-11-22 through a search of api-docs.deepseek.com because the pages themselves reset the
                 # connection): deepseek-flash / deepseek-v4-pro run in thinking mode unless it is turned off;
                 # reasoning_effort "none" turns thinking off, "low" / "high" / "max" are the three real levels (default
                 # high); "minimal" maps to low, "medium" and "xhigh" to high, "ultra" to max, so only none/low/high/max
                 # are offered. A first pick of DeepSeek starts at High (product choice). The retired-announced
                 # deepseek-chat / deepseek-reasoner keep no control (their capability is not documented any more).
                 'efforts': {'deepseek-flash': ['none', 'low', 'high', 'max'], 'deepseek-v4-pro': ['none', 'low', 'high', 'max']},
                 'effort': 'high',
                 'fixed_url': True, 'required_key': True, 'text_only': True,
                 # GET <url>/models lists the account's models (api-docs.deepseek.com/api/list-models).
                 'list_models': '/models'},
    # OpenAI (HOF-20261121-012 r2): the four "Flagship models" of developers.openai.com/api/docs/models and their model
    # pages, read on 2026-11-21: each supports v1/chat/completions and text + image input, has a 1,050,000-token
    # context window with "Maximum input tokens: 922,000" and 128,000 max output tokens; the page recommends
    # gpt-6.2-astra "if you're not sure where to start". The window kept here is the documented maximum input
    # (922,000), so a question never exceeds it. Chat Completions documents max_tokens as deprecated in favour of
    # max_completion_tokens, which also counts reasoning tokens; OpenAI's reasoning guide recommends reserving at least
    # 25,000 tokens for reasoning and output, hence output_tokens. temperature and reasoning_effort are not sent (the
    # pages do not confirm temperature support).
    # Reasoning effort (HOF-20261122-018, model pages and the reasoning guide re-read 2026-11-22): Chat Completions
    # `reasoning_effort`. gpt-6.1-terra and gpt-6-luna: "reasoning.effort supports none, low, medium (default), high,
    # xhigh, and max". gpt-6.2-astra / gpt-6.2-sol: their pages only say the API rejects "none"; the "Using GPT-6.2"
    # guide says to start with medium and to use low instead of none/minimal, and names higher effort, so low / medium /
    # high are offered and xhigh / max are not (not confirmed for these two). New installs and a first pick of OpenAI
    # start at GPT-6.1 Terra · Medium (user decision, HOF-20261122-018); Medium is sent explicitly.
    'openai': {'name': 'OpenAI', 'url': 'https://api.openai.com/v1', 'model': 'gpt-6.1-terra', 'short': 'OpenAI',
               'models': ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'],
               'offered': ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'],
               'names': {'gpt-6.2-astra': 'GPT-6.2 Astra', 'gpt-6.2-sol': 'GPT-6.2 Sol', 'gpt-6.1-terra': 'GPT-6.1 Terra',
                         'gpt-6-luna': 'GPT-6 Luna'},
               'windows': {'gpt-6.2-astra': 922000, 'gpt-6.2-sol': 922000, 'gpt-6.1-terra': 922000, 'gpt-6-luna': 922000},
               'window_source': 'OpenAI 官方文档最大输入（2026-11-21 核对）',
               'efforts': {'gpt-6.1-terra': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
                           'gpt-6-luna': ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
                           'gpt-6.2-astra': ['low', 'medium', 'high'], 'gpt-6.2-sol': ['low', 'medium', 'high']},
               'effort': 'medium',
               'output_tokens': 25000, 'fixed_url': True, 'required_key': True,
               # 联网搜索 goes to v1/responses with the `web_search` tool (web_tools; Chat Completions searches only with
               # dedicated search models); which models offer it is WEB_SEARCH_MODELS['openai']. The web search guide
               # limits the web search context window to 128k even when the model supports more (`web_window`).
               'web_api': 'responses', 'web_window': 128000,
               # GET <url>/models lists the models the key can use (OpenAI API reference, Models → list).
               'list_models': '/models'},
    # Claude (HOF-20261121-012 r3): the Messages API over plain HTTP (POST <url>/messages with x-api-key and
    # anthropic-version; no temperature/top_p/top_k), per Anthropic's API reference as given on 2026-11-21: each model
    # has a 1,000,000-token context window and 128,000 max output tokens; claude-opus-5-5 is the default. Claude's
    # tokenizer differs from the DeepSeek rule of thumb and is not available offline (its count_tokens endpoint would
    # send the paper before the user sends), so the estimate gets an extra 25% (estimate_scale).
    # Reasoning effort (HOF-20261122-018/019, Anthropic's Claude API reference as bundled 2026-11-22, model migration
    # guide): `output_config: {effort}`; Opus 5.5, Sonnet 5.5 and Haiku 5.5 each support low, medium, high, xhigh and
    # max (API defaults: Opus medium, Sonnet high, Haiku medium). Thinking is adaptive and on by default for all three
    # (Opus 5.5 cannot turn it off), so no `thinking` field is sent; thinking counts toward max_tokens, and at xhigh /
    # max the guide asks for max_tokens of at least 64,000 (budget.answer_reserve). A first pick of Claude starts at
    # Claude Sonnet 5.5 · Medium (product choice, HOF-20261122-019).
    'claude': {'name': 'Claude', 'url': 'https://api.anthropic.com/v1', 'model': 'claude-sonnet-5-5', 'short': 'Claude',
               'protocol': 'anthropic',
               'models': ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
               'offered': ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
               'names': {'claude-opus-5-5': 'Claude Opus 5.5', 'claude-sonnet-5-5': 'Claude Sonnet 5.5', 'claude-haiku-5-5': 'Claude Haiku 5.5'},
               'windows': {'claude-opus-5-5': 1000000, 'claude-sonnet-5-5': 1000000, 'claude-haiku-5-5': 1000000},
               'window_source': 'Anthropic 官方文档（2026-11-21 核对）',
               'efforts': {m: ['low', 'medium', 'high', 'xhigh', 'max'] for m in ('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5')},
               'effort': 'medium',
               'estimate_scale': 1.25, 'fixed_url': True, 'required_key': True,
               # GET <url>/models lists the models available to the key (Models API).
               'list_models': '/models'},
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


def local_ollama(settings):
    """Whether a model request with these settings goes to Ollama on this computer (Ollama at a loopback address)."""
    try:
        host = urlparse(str(settings.get('base_url') or '')).hostname
    except ValueError:
        return False
    return settings.get('provider') == 'ollama' and host in {'localhost', '127.0.0.1', '::1'}


def responses_web(provider):
    """Whether a web-search question to this service goes through the OpenAI Responses API (OpenAI only)."""
    return MODEL_SERVICES.get(provider, {}).get('web_api') == 'responses'


def model_endpoint(settings, web=False):
    """The request URL of the selected service's protocol (credentials are never part of it); a web-search question
    to OpenAI goes to /responses."""
    base = str(settings.get('base_url', '')).rstrip('/')
    if web and responses_web(settings.get('provider')):
        return base + '/responses'
    return base + ('/messages' if model_protocol(settings.get('provider')) == 'anthropic' else '/chat/completions')


# Every reasoning effort level a provider names, lowest first; the name each is shown with (answer footer, PD-NET-003).
EFFORT_LEVELS = ('none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max')
EFFORT_NAMES = {'none': '不推理', 'minimal': 'Minimal', 'low': 'Low', 'medium': 'Medium', 'high': 'High',
                'xhigh': 'Extra High', 'max': 'Max'}
EFFORT_UNSUPPORTED = '此模型不支持所选推理强度，请在 设置 → AI 模型 或输入框的模型菜单中重新选择'


def model_efforts(provider, model):
    """The effort levels the provider documents for this model, lowest first; [] when it has no control."""
    return list(MODEL_SERVICES.get(provider, {}).get('efforts', {}).get(str(model or '').strip(), []))


def preset_effort(provider, model):
    """The level a first pick of this service starts with for `model`: the service's `effort` when the model
    supports it, else '' (service default, nothing sent)."""
    effort = MODEL_SERVICES.get(provider, {}).get('effort', '')
    return effort if effort in model_efforts(provider, model) else ''


def effort_fields(provider, model, effort):
    """Payload fields of one reasoning effort in the provider's own protocol; {} for '' (service default: nothing is
    sent). InvalidInput for a level the model does not support (never replaced silently).

    - OpenAI Chat Completions: {"reasoning_effort": level}.
    - Claude Messages API: {"output_config": {"effort": level}}; thinking stays adaptive (no `thinking` field).
    - DeepSeek Chat Completions: "none" → {"thinking": {"type": "disabled"}}; low/high/max →
      {"thinking": {"type": "enabled"}, "reasoning_effort": level} (the `thinking` type decides the mode)."""
    if not effort:
        return {}
    if effort not in model_efforts(provider, model):
        raise InvalidInput(EFFORT_UNSUPPORTED)
    if model_protocol(provider) == 'anthropic':
        return {'output_config': {'effort': effort}}
    if provider == 'deepseek':
        return {'thinking': {'type': 'disabled'}} if effort == 'none' else {'thinking': {'type': 'enabled'}, 'reasoning_effort': effort}
    return {'reasoning_effort': effort}


def model_request(settings, system, text, max_tokens, image_b64='', extra=None, web=False, effort=''):
    """(payload, endpoint) of one model request in the selected service's own protocol, without credentials.

    - Claude: {model, max_tokens, system, messages:[one user message]}; an image block comes before the text block;
      no temperature/top_p/top_k and no assistant prefill.
    - OpenAI: Chat Completions with max_completion_tokens (max_tokens is deprecated there) and no temperature.
    - Ollama /v1 and other services: Chat Completions as before (temperature 0.2, max_tokens, plus `extra`).
    - `web` (an assistant question with 联网搜索 on, only for a model web_search_supported confirms): the provider's own
      web tools are added (web_tools); DeepSeek then gets no temperature and no `extra` sampling fields. OpenAI instead
      uses the Responses API: {model, instructions: system, input: [one user message], max_output_tokens, tools, reasoning:
      {effort}} at /responses (max_output_tokens also counts reasoning, like max_completion_tokens). Without `web`
      every payload is exactly as before.
    - `effort` (assistant questions and their compaction summaries only; translation never passes one): the reasoning
      effort fields of effort_fields, added last; '' adds nothing."""
    provider = settings.get('provider')
    reasoning = effort_fields(provider, settings.get('model'), effort)
    if web and not web_search_supported(provider, settings.get('model')):
        raise InvalidInput(web_search_reason(provider, settings.get('model')))
    if web and responses_web(provider):
        content = ([{'type': 'input_text', 'text': text}, {'type': 'input_image', 'image_url': 'data:image/png;base64,' + image_b64}]
                   if image_b64 else text)
        payload = {'model': settings['model'], 'instructions': system, 'input': [{'role': 'user', 'content': content}],
                   'max_output_tokens': max_tokens, 'tools': web_tools(settings)}
        if effort:
            payload['reasoning'] = {'effort': effort}
        return payload, model_endpoint(settings, web=True)
    if model_protocol(provider) == 'anthropic':
        content = ([{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': image_b64}},
                    {'type': 'text', 'text': text}] if image_b64 else text)
        payload = {'model': settings['model'], 'max_tokens': max_tokens, 'system': system,
                   'messages': [{'role': 'user', 'content': content}]}
        if web:
            payload['tools'] = web_tools(settings)
        return {**payload, **reasoning}, model_endpoint(settings)
    content = ([{'type': 'text', 'text': text}, {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,' + image_b64}}]
               if image_b64 else text)
    payload = {'model': settings['model'], 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': content}]}
    if provider == 'openai':
        payload['max_completion_tokens'] = max_tokens
    elif web:
        payload.update({'max_tokens': max_tokens, 'tools': web_tools(settings)})
    else:
        payload.update({'temperature': 0.2, 'max_tokens': max_tokens, **(extra or {})})
    return {**payload, **reasoning}, model_endpoint(settings)


# 联网搜索 / web search for assistant questions (user decision 2026-11-22; OpenAI added by HOF-20261122-026; every model
# that really supports it by HOF-20261123-002). Figure questions and translations never use it.
#
# Capability table (PD-AI-001 所有支持联网的模型): per service, interface and model, from the official sources named here.
# A model is offered web search only when it is listed as supported; a model listed as not supported says so, and an
# account model in neither list (capability unknown) is not claimed: the reader says it is not confirmed and the user
# can pick a supported model. Nothing is probed with the user's key; the table is updated when the docs change.
#
# - DeepSeek, Chat Completions with the `deepseek_web_search` / `deepseek_read_url` server tools (web_tools): every
#   DeepSeek model. api-docs.deepseek.com/guides/web_tools.md (read 2026-11-23) says "Use the deepseek-flash model";
#   the user stated on 2026-11-23 that this line is wrong and asked to keep web search for all DeepSeek models
#   including Pro, so this entry rests on the user's statement, not on the page. DeepSeek's separate Responses API
#   `web_search` tool (guides/responses_api) is a different protocol and is not used or inferred from.
# - OpenAI, Responses API `web_search` tool (developers.openai.com/api/docs/guides/tools-web-search.md and each model
#   page's "Supported tools ... when using the Responses API" list, api/docs/models/<id>.md, read 2026-11-23): every
#   current text model of the catalog (api/docs/models/all) lists web_search with v1/responses supported, and so do the
#   still-served deprecated ones. Each model's exact ids are its page's snapshots and aliases (dated snapshots only
#   where the page lists them; `gpt-5.6` is the alias the GPT-5.6 Sol page names). Not supported: gpt-4.1-nano (its
#   page lists no web_search; shut down), o4-mini (shut down 2026-10-23, the guide says to migrate), gpt-5.1-codex
#   (shut down). Notes from the pages: gpt-5.5-pro, gpt-5.4-pro, gpt-5.2-pro, gpt-5-pro, o3-pro, gpt-5.6-cyber,
#   gpt-5.3-codex and gpt-oss-* support only v1/responses, so their web questions work but ordinary questions (Chat
#   Completions) get the service's real error; gpt-6-cyber / gpt-5.6-cyber need Daybreak Red access; gpt-5 searches only
#   above `minimal` effort (no level is ever sent for it: account models have no level control).
# - Claude, Messages API server web search tool (platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool.md,
#   its supportedModels list, read 2026-11-23; Claude API aliases of pre-4.6 models resolve to the dated id, per
#   about-claude/models/model-ids-and-versions.md). The tool version is chosen per model in web_tools.
# - Ollama and 其他服务: no web tools.
WEB_SEARCH_MODELS = {
    'openai': {
        'supported': frozenset({
            'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna',  # flagship
            'gpt-6-astra', 'gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-sol', 'gpt-5.6', 'gpt-5.6-terra', 'gpt-5.6-luna',
            'gpt-5.5', 'gpt-5.5-2026-04-23', 'gpt-5.5-pro', 'gpt-5.5-pro-2026-04-23',
            'gpt-5.4', 'gpt-5.4-2026-03-05', 'gpt-5.4-pro', 'gpt-5.4-pro-2026-03-05', 'gpt-5.4-mini', 'gpt-5.4-mini-2026-03-17',
            'gpt-5.2', 'gpt-5.2-2025-12-11', 'gpt-5.2-pro', 'gpt-5.2-pro-2025-12-11', 'chat-latest',
            'gpt-6-cyber', 'gpt-5.6-cyber', 'gpt-oss-120b', 'gpt-oss-20b',
            # Deprecated, still served.
            'gpt-5.4-nano', 'gpt-5.4-nano-2026-03-17', 'gpt-5.3-codex', 'gpt-5.1', 'gpt-5.1-2025-11-13',
            'gpt-5', 'gpt-5-2025-08-07', 'gpt-5-mini', 'gpt-5-mini-2025-08-07', 'gpt-5-nano', 'gpt-5-nano-2025-08-07',
            'gpt-5-pro', 'gpt-5-pro-2025-10-06', 'o3-pro', 'o3-pro-2025-06-10', 'o3', 'o3-2025-04-16',
            'gpt-4.1', 'gpt-4.1-2025-04-14', 'gpt-4.1-mini', 'gpt-4.1-mini-2025-04-14', 'gpt-4o-mini', 'gpt-4o-mini-2024-07-18',
            'gpt-4o', 'gpt-4o-2024-11-20', 'gpt-4o-2024-08-06'}),
        'unsupported': frozenset({'gpt-4.1-nano', 'gpt-4.1-nano-2025-04-14', 'o4-mini', 'o4-mini-2025-04-16', 'gpt-5.1-codex',
                                  'gpt-4o-2024-05-13'}),
    },
    'claude': {
        'supported': frozenset({
            'claude-fable-5-2', 'claude-mythos-5-2', 'claude-fable-5-1', 'claude-mythos-5-1', 'claude-fable-5', 'claude-mythos-5',
            'claude-mythos-preview', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-sonnet-5', 'claude-haiku-5-5',
            'claude-haiku-4-5-20251001', 'claude-haiku-4-5', 'claude-opus-4-8', 'claude-opus-4-7', 'claude-opus-4-6',
            'claude-sonnet-4-6', 'claude-opus-4-5-20251101', 'claude-opus-4-5', 'claude-sonnet-4-5-20250929', 'claude-sonnet-4-5'}),
        'unsupported': frozenset(),
    },
}
# Claude models given web_search_20260209 (dynamic filtering): the web search page says dynamic filtering is available
# with "Claude 4.6 and later models and Claude Mythos Preview", and models that do not support programmatic tool calling
# get a 400 without allowed_callers ["direct"] (programmatic-tool-calling.md lists the models that do). Every other
# supported Claude model gets the basic web_search_20250305, which every model accepts: the 4.5 models (pre-4.6) and
# Claude Haiku 5.5, which keeps the basic tool it was given on 2026-11-22 (it is now listed for programmatic tool
# calling, so dynamic filtering could be enabled for it later after a check).
CLAUDE_WEB_DYNAMIC = frozenset({
    'claude-fable-5-2', 'claude-mythos-5-2', 'claude-fable-5-1', 'claude-mythos-5-1', 'claude-fable-5', 'claude-mythos-5',
    'claude-mythos-preview', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-sonnet-5', 'claude-opus-4-8',
    'claude-opus-4-7', 'claude-opus-4-6', 'claude-sonnet-4-6'})
# Services whose every model has web tools (see the DeepSeek note above).
WEB_SEARCH_ALL_MODELS = frozenset({'deepseek'})
WEB_UNSUPPORTED = '当前模型不支持联网搜索'
WEB_UNKNOWN = '未确认此模型支持联网搜索'
# Claude: at most this many searches per request (`max_uses`); DeepSeek documents no per-request limit and no option
# for one (its web tools guide, read 2026-11-22: deep thinking search makes up to about 20 tool calls).
CLAUDE_WEB_MAX_USES = 5
# A Claude answer that pauses its server-side search loop (stop_reason "pause_turn") is continued at most this often.
CLAUDE_WEB_CONTINUATIONS = 3
# The sources list under an answer shows at most this many links.
WEB_SOURCES_MAX = 10


def web_search_capability(provider, model=None):
    """'supported', 'unsupported' or 'unknown': whether `model` of this service offers 联网搜索 (WEB_SEARCH_MODELS).
    A service without web tools is 'unsupported'; a model of a web service in neither list is 'unknown'."""
    if provider in WEB_SEARCH_ALL_MODELS:
        return 'supported'
    table = WEB_SEARCH_MODELS.get(provider)
    if table is None:
        return 'unsupported'
    model = str(model or '').strip()
    if model in table['supported']:
        return 'supported'
    return 'unsupported' if model in table['unsupported'] else 'unknown'


def web_search_supported(provider, model=None):
    """Whether `model` of this service offers 联网搜索 (confirmed in the capability table)."""
    return web_search_capability(provider, model) == 'supported'


def web_search_reason(provider, model=None):
    """'' when 联网搜索 is offered for this model, else why not: not supported, or not confirmed (unknown)."""
    return {'supported': '', 'unknown': WEB_UNKNOWN}.get(web_search_capability(provider, model), WEB_UNSUPPORTED)


def web_tools(settings):
    """The provider's web tool declarations.

    - DeepSeek Chat Completions (api-docs.deepseek.com create-chat-completion and guides/web_tools, read 2026-11-22):
      two plain tool objects, no options (allowed/blocked domains are rejected); tool_choice stays unset (auto).
    - Claude Messages API: the server web search tool with max_uses: web_search_20260209 (dynamic filtering) for the
      models of CLAUDE_WEB_DYNAMIC, else the basic web_search_20250305, which every model accepts.
    - OpenAI Responses API (developers.openai.com guides/tools-web-search and the Responses reference, read
      2026-11-22): {"type": "web_search"}, the current tool (web_search_preview is legacy). No options: the default
      search_context_size (medium), no user_location (the user's location is never sent), no domain filters; the
      documented default tool_choice "auto" lets the model decide whether to search."""
    provider = settings.get('provider')
    if model_protocol(provider) == 'anthropic':
        kind = 'web_search_20260209' if str(settings.get('model') or '').strip() in CLAUDE_WEB_DYNAMIC else 'web_search_20250305'
        return [{'type': kind, 'name': 'web_search', 'max_uses': CLAUDE_WEB_MAX_USES}]
    if responses_web(provider):
        return [{'type': 'web_search'}]
    return [{'type': 'deepseek_web_search'}, {'type': 'deepseek_read_url'}]


class ModelBodyError(Exception):
    """A 200 response whose body carries an `error` (DeepSeek: an error after generation started)."""


def _http_url(value):
    url = str(value or '').strip()
    return url if url.startswith(('https://', 'http://')) and not any(c.isspace() for c in url) else ''


def _add_source(sources, url, title):
    url = _http_url(url)
    if url and url not in sources:
        sources[url] = ' '.join(str(title or '').split()) or url


def web_usage(provider, data):
    """{'searches', 'reads', 'sources': [(url, title)], 'cited': bool, 'errors': [code]} of one web-enabled response
    (a dict, or for Claude a list of responses: the pause_turn continuations). Missing fields count as nothing.

    - Claude: searches = server_tool_use blocks named web_search; sources = the unique URLs cited by text blocks
      (`citations` items with url/title), else the web_search_result items of web_search_tool_result blocks whose
      content is a list; a content object is an error (`error_code`) and is reported, never indexed.
    - DeepSeek: content stays the answer; sources = message.annotations (url_citation items, flat or nested under
      `url_citation`), else the URLs carried by server_tool_calls (each step's `calls`: `sources`, `page` or
      `action.url`); searches/reads = usage.server_tool_use tool_search + tool_image_search / tool_fetch when present,
      else the calls counted by `kind` (search, deep_search, image_search, deep_image_search / read_link).
    - OpenAI Responses: `output` items. searches = web_search_call items whose action is a search (the billed
      calls); reads = their open_page actions (find_in_page searches inside a page already opened and counts as
      neither); a call with status "failed" is reported. sources = the url_citation annotations of the message's
      output_text parts, else the URLs of the calls (action.sources when returned, open_page urls)."""
    cited, found, errors, searches, reads = {}, {}, [], 0, 0
    if responses_web(provider):
        output = data.get('output') if isinstance(data, dict) else None
        for item in output if isinstance(output, list) else []:
            if not isinstance(item, dict):
                continue
            if item.get('type') == 'web_search_call':
                action = item.get('action') if isinstance(item.get('action'), dict) else {}
                kind = action.get('type') or 'search'
                if kind == 'search':
                    searches += 1
                    for source in action.get('sources') if isinstance(action.get('sources'), list) else []:
                        if isinstance(source, dict):
                            _add_source(found, source.get('url'), source.get('title'))
                elif kind == 'open_page':
                    reads += 1
                    _add_source(found, action.get('url'), '')
                if item.get('status') == 'failed':
                    errors.append('failed')
            elif item.get('type') == 'message':
                for part in item.get('content') if isinstance(item.get('content'), list) else []:
                    if isinstance(part, dict) and part.get('type') == 'output_text':
                        for note in part.get('annotations') or []:
                            if isinstance(note, dict) and note.get('type') == 'url_citation':
                                _add_source(cited, note.get('url'), note.get('title'))
    elif model_protocol(provider) == 'anthropic':
        responses = data if isinstance(data, list) else [data]
        for response in responses:
            blocks = response.get('content') if isinstance(response, dict) else None
            for block in blocks if isinstance(blocks, list) else []:
                if not isinstance(block, dict):
                    continue
                kind = block.get('type')
                if kind == 'server_tool_use' and block.get('name') == 'web_search':
                    searches += 1
                elif kind == 'web_search_tool_result':
                    content = block.get('content')
                    if isinstance(content, list):
                        for result in content:
                            if isinstance(result, dict):
                                _add_source(found, result.get('url'), result.get('title'))
                    elif isinstance(content, dict):
                        errors.append(str(content.get('error_code') or 'unknown'))
                elif kind == 'text':
                    for citation in block.get('citations') or []:
                        if isinstance(citation, dict):
                            _add_source(cited, citation.get('url'), citation.get('title'))
    else:
        choices = data.get('choices') if isinstance(data, dict) else None
        message = (choices[0] or {}).get('message') if isinstance(choices, list) and choices and isinstance(choices[0], dict) else None
        message = message if isinstance(message, dict) else {}
        for note in message.get('annotations') or []:
            if isinstance(note, dict):
                inner = note.get('url_citation') if isinstance(note.get('url_citation'), dict) else note
                _add_source(cited, inner.get('url'), inner.get('title'))
        counted_searches = counted_reads = 0
        for step in message.get('server_tool_calls') or []:
            if not isinstance(step, dict):
                continue
            for call in step.get('calls') if isinstance(step.get('calls'), list) else [step]:
                if not isinstance(call, dict):
                    continue
                kind = str(call.get('kind') or '')
                if 'search' in kind:
                    counted_searches += 1
                elif kind == 'read_link':
                    counted_reads += 1
                if isinstance(call.get('error'), (dict, str)):
                    error = call['error']
                    errors.append(str(error.get('code') or error.get('type') or 'unknown') if isinstance(error, dict) else error)
                for source in call.get('sources') if isinstance(call.get('sources'), list) else []:
                    if isinstance(source, dict):
                        _add_source(found, source.get('url'), source.get('title'))
                page = call.get('page')
                if isinstance(page, dict):
                    _add_source(found, page.get('url'), page.get('title'))
                action = call.get('action')
                if kind == 'read_link' and isinstance(action, dict):
                    _add_source(found, action.get('url'), '')
        usage = (data.get('usage') or {}).get('server_tool_use') if isinstance(data, dict) and isinstance(data.get('usage'), dict) else None
        if isinstance(usage, dict):
            number = lambda key: usage.get(key) if type(usage.get(key)) is int and usage.get(key) >= 0 else 0
            searches, reads = number('tool_search') + number('tool_image_search'), number('tool_fetch')
        else:
            searches, reads = counted_searches, counted_reads
    sources = cited or found
    return {'searches': searches, 'reads': reads, 'sources': list(sources.items())[:WEB_SOURCES_MAX], 'cited': bool(cited),
            'errors': list(dict.fromkeys(errors))}


def web_body_error(data):
    """Raise ModelBodyError when a 200 body carries `error` (DeepSeek documents this for errors after generation)."""
    error = data.get('error') if isinstance(data, dict) else None
    if isinstance(error, dict):
        raise ModelBodyError(str(error.get('message') or error.get('code') or error.get('type') or ''))
    if isinstance(error, str) and error:
        raise ModelBodyError(error)


def model_headers(settings):
    """Request headers with the service's credentials; added only when a reviewed request is sent."""
    key = settings.get('api_key') or ''
    if model_protocol(settings.get('provider')) == 'anthropic':
        return {'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json'}
    return {'Authorization': 'Bearer ' + key} if key else {}


class ModelRefused(Exception):
    """The model declined the request (Claude stop_reason "refusal"); shown as such and never retried."""


class ModelOutputExhausted(ValueError):
    """The output limit ran out before any answer text (reasoning counts toward it); reported as such, never retried."""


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
            if data.get('stop_reason') == 'max_tokens':
                raise ModelOutputExhausted('max_tokens')
            raise ValueError('empty model response')
        return content, data.get('stop_reason') == 'max_tokens'
    choice = data['choices'][0]
    content = choice['message']['content']
    if not isinstance(content, str) or not content.strip():
        if choice.get('finish_reason') == 'length':
            raise ModelOutputExhausted('length')
        raise ValueError('empty model response')
    return content, choice.get('finish_reason') == 'length'


def responses_answer(data):
    """(text, truncated) of an OpenAI Responses API response (Responses reference, read 2026-11-22): the text of the
    `output_text` parts of its `message` output items (the wire format has no output_text field: that is an SDK
    helper). status "incomplete" with incomplete_details.reason "max_output_tokens" is a truncation (or
    ModelOutputExhausted before any text); another incomplete reason, "failed" or "cancelled" is a ModelBodyError;
    a `refusal` part without text is ModelRefused; ValueError/KeyError on an empty or unknown shape."""
    output = data['output']
    if not isinstance(output, list):
        raise ValueError('unexpected output')
    texts, refused = [], False
    for item in output:
        if isinstance(item, dict) and item.get('type') == 'message' and isinstance(item.get('content'), list):
            parts = [p for p in item['content'] if isinstance(p, dict)]
            text = ''.join(p.get('text') or '' for p in parts if p.get('type') == 'output_text')
            refused = refused or any(p.get('type') == 'refusal' for p in parts)
            if text:
                texts.append(text)
    content = '\n\n'.join(texts)
    status = data.get('status')
    details = data.get('incomplete_details')
    reason = str(details.get('reason') or '') if isinstance(details, dict) else ''
    if status in {'failed', 'cancelled'}:
        raise ModelBodyError('status ' + status)
    if status == 'incomplete' and reason != 'max_output_tokens':
        raise ModelBodyError('回答未完成（%s）' % (reason or 'incomplete'))
    if not content.strip():
        if refused:
            raise ModelRefused('')
        if status == 'incomplete':
            raise ModelOutputExhausted('max_output_tokens')
        raise ValueError('empty model response')
    return content, status == 'incomplete'


# Range of a model window (tokens) a user may enter for a model without a trusted preset (PD-NET-004).
MODEL_WINDOW_RANGE = (2048, 10_000_000)

# Model service settings when no AI service was ever saved (a new data directory): OpenAI GPT-6.1 Terra with reasoning
# effort Medium, sent explicitly (PD-NET-003 推理强度与默认, HOF-20261122-018; replaces the r1 DeepSeek default). An
# existing settings file never gets these: a file without `reasoning_effort` keeps the service default (nothing sent).
NEW_INSTALL_MODEL = {'provider': 'openai', 'base_url': MODEL_SERVICES['openai']['url'], 'model': MODEL_SERVICES['openai']['model'],
                     'reasoning_effort': MODEL_SERVICES['openai']['effort']}
# The values every existing settings file was read with before r1; a file that lacks a model field keeps them, so an
# existing user's effective AI service, and a translation that follows it, never changes on upgrade.
LEGACY_MODEL = {'provider': 'ollama', 'base_url': MODEL_SERVICES['ollama']['url'], 'model': MODEL_SERVICES['ollama']['model']}


def build_request(provider, text, target):
    """No credentials here: this exact text-bearing request is shown for review."""
    request = {'method': 'POST', 'params': {}, 'headers': {'Content-Type': 'application/json'}}
    if provider == 'microsoft':
        request.update(params={'to': 'zh-Hans' if target == 'zh' else target}, json=[text])
    elif provider in {'free_dictionary', 'merriam_webster'}:
        request.update(method='GET', path=quote(text.strip(), safe=''), headers={'Accept': 'application/json'})
    elif provider in {'youdao', 'youdao_dict'}:
        request.update(method='GET', params={'q': text, 'doctype': 'json', 'jsonversion': '4' if provider == 'youdao' else '2'})
        request['headers'] = {'Accept': 'application/json'}
    elif provider == 'bing_dict':
        request.update(method='GET', params={'q': text.strip(), 'mkt': 'zh-CN'}, headers=dict(BING_HEADERS))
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
    elif provider in {'google', 'merriam_webster'}:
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


# Youdao UK (type=1) / US (type=2) pronunciation audio. The user chose this unofficial address (HOF-20261122-015 r2);
# the browser fetches it only when the reader clicks play.
YOUDAO_AUDIO_BASE = 'https://dict.youdao.com/dictvoice'


def youdao_audio_url(value, kind):
    """The dictvoice URL for one jsonapi `ukspeech` / `usspeech` value (`evidence&type=1`): the word before the first
    `&`, URL-encoded, with this accent's type. '' when there is no word or the value names the other accent."""
    word, _, rest = str(value or '').partition('&')
    word = unquote_plus(word).strip()
    if not word or len(word) > 100 or parse_qs(rest).get('type', [str(kind)]) != [str(kind)]:
        return ''
    return YOUDAO_AUDIO_BASE + '?audio=' + quote(word, safe='') + '&type=' + str(kind)


def dictionary_result(data):
    meanings, pronunciation, forms = [], [], []
    for language in ('ec', 'ce'):
        words = data.get(language, {}).get('word', [])
        if isinstance(words, dict):
            words = [words]
        for word in words:
            phrase = word.get('return-phrase') if isinstance(word.get('return-phrase'), dict) else {}
            phrase = phrase.get('l') if isinstance(phrase.get('l'), dict) else {}
            phrase = phrase.get('i') if isinstance(phrase.get('i'), str) else ''
            for field, speech, label, kind in (('ukphone', 'ukspeech', '英', 1), ('usphone', 'usspeech', '美', 2)):
                if word.get(field):
                    # The speech value is the headword plus its type; without one, the headword gives the same address.
                    url = youdao_audio_url(word.get(speech) or phrase, kind) if language == 'ec' else ''
                    pronunciation.append(label + ' /' + word[field] + '/' + (' ' + url if url else ''))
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


class LookupFailed(ValueError):
    """A dictionary answered without a usable entry; `message` is shown to the reader as is."""

    def __init__(self, message):
        super().__init__(message)
        self.message = message


NOT_FOUND = '没有找到这个词的释义。'


def free_dictionary_result(data):
    """dictionaryapi.dev entries: phonetics (UK/US from the audio file name), then each part of speech's definitions."""
    if not isinstance(data, list) or not any(isinstance(e, dict) for e in data):
        raise LookupFailed(NOT_FOUND)
    pronunciation, meanings = [], []
    for entry in (e for e in data if isinstance(e, dict)):
        phonetics = entry.get('phonetics') or []
        for item in phonetics:
            text = str(item.get('text') or '').strip().strip('/')
            if text:
                audio = str(item.get('audio') or '')
                label = '英' if audio.endswith('-uk.mp3') else '美' if audio.endswith('-us.mp3') else '音标'
                pronunciation.append(label + ' /' + text + '/')
        if not phonetics and entry.get('phonetic'):
            pronunciation.append('音标 /' + str(entry['phonetic']).strip().strip('/') + '/')
        for meaning in entry.get('meanings') or []:
            pos = str(meaning.get('partOfSpeech') or '').strip()
            lines = []
            for definition in (meaning.get('definitions') or [])[:5]:
                text = str(definition.get('definition') or '').strip()
                if text:
                    example = str(definition.get('example') or '').strip()
                    lines.append(text + ('\n  e.g. ' + example if example else ''))
            if lines:
                meanings.append((pos + '\n' if pos else '') + '\n'.join('%d. %s' % (i + 1, line) for i, line in enumerate(lines)))
    if not meanings:
        raise LookupFailed(NOT_FOUND)
    return '\n\n'.join(list(dict.fromkeys(pronunciation)) + list(dict.fromkeys(meanings)))


# Merriam-Webster pronunciation audio (dictionaryapi.com JSON data format, "prs" → "sound" → "audio"): every reference
# except Spanish-English uses language "en" and country "us"; PaperDesk asks for mp3. The browser plays it on click only.
MW_AUDIO_BASE = 'https://media.merriam-webster.com/audio/prons/en/us/mp3/'


def merriam_webster_audio_url(audio):
    """The official playback URL of one `sound.audio` base filename, or '' when there is none or it is not a plain
    file name. Subdirectory: "bix" or "gg" for names starting so, "number" for a digit or punctuation, else the
    first letter."""
    name = str(audio or '').strip()
    if not re.fullmatch(r'[A-Za-z0-9_\-]+', name):
        return ''
    folder = 'bix' if name.startswith('bix') else 'gg' if name.startswith('gg') else name[0] if name[0].isalpha() else 'number'
    return MW_AUDIO_BASE + folder + '/' + name + '.mp3'


def merriam_webster_pronunciations(prs):
    """One `prs` array (one headword's pronunciation group) as Merriam-Webster prints it: every pronunciation inside a
    single pair of backslashes, objects separated by the `pun` punctuation plus a space (a comma when there is none),
    labels `l` / `l2` before / after their pronunciation. A truncated variant such as pajama's `-ˈja-` therefore stays
    with the full one, never shown as a complete pronunciation on its own. Never labelled IPA.

    Returns (notation, audio): `audio` has one entry per pronunciation in order, its official URL or '-' when that
    pronunciation has no sound, so a variant never gets another variant's audio; empty when none has sound."""
    parts, audio, previous_pun = [], [], ''
    for pr in prs or []:
        if not isinstance(pr, dict):
            continue
        notation = str(pr.get('mw') or '').replace('\\', '').strip()
        if not notation:
            continue
        labels = [str(pr.get(key) or '').replace('\\', '').strip() for key in ('l', 'l2')]
        text = ' '.join(value for value in (labels[0], notation, labels[1]) if value)
        pun = str(pr.get('pun') or '').strip()
        if parts:
            parts.append((previous_pun or pun or ',') + ' ')
        parts.append(text)
        previous_pun = pun
        sound = pr.get('sound') if isinstance(pr.get('sound'), dict) else {}
        audio.append(merriam_webster_audio_url(sound.get('audio')) or '-')
    if not parts:
        return '', []
    return '\\' + ''.join(parts) + '\\', audio if any(url != '-' for url in audio) else []


def merriam_webster_pronunciation_lines(groups):
    """Result lines `韦氏 [part of speech] \\notation\\ [audio …]`, one per distinct headword pronunciation group.
    The entry's part of speech is named only when several groups are shown, so each stays with its entry."""
    merged = {}
    for pos, notation, audio in groups:
        if not notation:
            continue
        body = notation + ''.join(' ' + url for url in audio)
        names = merged.setdefault(body, [])
        if pos and pos not in names:
            names.append(pos)
    return ['韦氏 ' + (', '.join(names) + ' ' if len(merged) > 1 and names else '') + body for body, names in merged.items()]


def merriam_webster_result(data, word=''):
    """Collegiate API entries; a list of plain strings means "not found, did you mean …"."""
    if not isinstance(data, list) or not data:
        raise LookupFailed(NOT_FOUND)
    entries = [e for e in data if isinstance(e, dict)]
    if not entries:
        hints = [str(s) for s in data if isinstance(s, str)][:5]
        raise LookupFailed(NOT_FOUND + ('可能想查：' + '、'.join(hints) if hints else ''))
    key = word.strip().lower()
    head = lambda e: str(e.get('hwi', {}).get('hw') or '').replace('*', '').lower()
    exact = [e for e in entries if key and (head(e) == key or key in [str(x).lower() for x in e.get('meta', {}).get('stems', [])])]
    groups, meanings, forms = [], [], []
    for entry in (exact or entries)[:4]:
        pos = str(entry.get('fl') or '').replace('\\', '').strip()
        groups.append((pos, *merriam_webster_pronunciations((entry.get('hwi') or {}).get('prs'))))
        definitions = [str(d).strip() for d in entry.get('shortdef') or [] if str(d).strip()]
        if definitions:
            meanings.append((pos + '\n' if pos else '') + '\n'.join('%d. %s' % (i + 1, d) for i, d in enumerate(definitions)))
        for form in entry.get('ins') or []:
            value = str(form.get('if') or '').replace('*', '')
            if value:
                forms.append((str(form.get('il') or '').strip() + ' ' + value).strip())
    if not meanings:
        raise LookupFailed(NOT_FOUND)
    sections = merriam_webster_pronunciation_lines(groups) + list(dict.fromkeys(meanings))
    if forms:
        sections.append('词形变化：\n' + '\n'.join(dict.fromkeys(forms)))
    return '\n\n'.join(sections)


# Bing Dictionary from its public result page (PD-NET-003, HOF-20261122-014 r2/r3): the user authorised this unofficial
# route; there is no API or licence and the page may change at any time. `mkt=zh-CN` is required (without it the page
# says "No results found" outside China). Only the word is sent; the run's client starts without cookies. The legacy
# dict.bing.com.cn JSON API no longer answers (TLS name mismatch; plain HTTP redirects to the dictionary home page).
BING_ORIGIN = 'https://cn.bing.com'
BING_HEADERS = {'Accept': 'text/html', 'Accept-Language': 'zh-CN,zh;q=0.9',
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) '
                              'Chrome/130.0.0.0 Safari/537.36'}
# `#bigaud_uk` / `#bigaud_us` data-mp3link: a site path whose blob names a voice folder and a hashed mp3. The browser
# fetches it only when the reader clicks play (CSP media-src allows exactly this path).
BING_AUDIO_PATH = re.compile(r'/dict/mediamp3\?blob=audio%2F[a-z]+%2F[0-9a-f]{2}%2F[0-9a-f]{2}%2F[0-9A-Fa-f]{32}\.mp3')
BING_SUMMARY = re.compile(r'必应词典为您提供(.+?)的释义，(.*)', re.S)
BING_PHONETIC = re.compile(r'([^\s\[\]，；]{1,4})\[([^\]\n]*)\]，\s*')
BING_UNREADABLE = '无法识别必应词典网页的内容，网页可能已改版；请稍后重试或改用其他词典。'


class BingDictionaryPage(HTMLParser):
    """The parts of a cn.bing.com/dict result page PaperDesk reads: the description meta (phonetics and Chinese
    definitions), the two audio links, the word forms in `div.hd_if`, and whether the page has an entry (`div.qdef`) or
    says it found nothing. Script and style text is never parsed as markup."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.description, self.audio, self.forms = None, {}, []
        self.entry = self.no_results = self.forms_read = False
        self.forms_depth, self.label = 0, False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = str(attrs.get('class') or '').split()
        if tag == 'meta' and attrs.get('name') == 'description' and self.description is None:
            self.description = str(attrs.get('content') or '')
        if attrs.get('id') in {'bigaud_uk', 'bigaud_us'}:
            self.audio.setdefault(attrs['id'][-2:], str(attrs.get('data-mp3link') or ''))
        if tag == 'div' and 'qdef' in classes:
            self.entry = True
        if self.forms_depth:
            self.forms_depth += tag == 'div'
            if tag == 'span' and 'b_primtxt' in classes:
                self.label = True
                self.forms.append(['', ''])
        elif tag == 'div' and 'hd_if' in classes and not self.forms_read:
            self.forms_depth, self.forms_read = 1, True

    def handle_endtag(self, tag):
        if self.forms_depth and tag == 'div':
            self.forms_depth -= 1
        if tag == 'span':
            self.label = False

    def handle_data(self, data):
        if self.forms_depth and self.forms:
            self.forms[-1][0 if self.label else 1] += data
        if 'No results found for' in data or '没有找到与' in data:
            self.no_results = True


def bing_audio_url(path):
    """The absolute https URL of one data-mp3link site path, or '' when it is not the expected mediamp3 path."""
    path = str(path or '').strip()
    return BING_ORIGIN + path if BING_AUDIO_PATH.fullmatch(path) else ''


def bing_dictionary_result(page, word=''):
    """`英 /…/ <audio>` and `美 /…/ <audio>` lines (only for a phonetic the page states; each with the page's own audio
    for that accent), the definitions as the page states them per part of speech, then 网络释义 and word forms.
    Nothing is guessed: a page this parser does not recognise is an error, not an empty or invented result."""
    parser = BingDictionaryPage()
    try:
        parser.feed(page if isinstance(page, str) else '')
        parser.close()
    except (ValueError, AssertionError):
        raise LookupFailed(BING_UNREADABLE)
    summary = BING_SUMMARY.match((parser.description or '').strip())
    if not summary:
        raise LookupFailed(NOT_FOUND if parser.no_results and not parser.entry else BING_UNREADABLE)
    rest, phonetics, extra = summary.group(2).strip(), {}, []
    while match := BING_PHONETIC.match(rest):
        label, notation = match.group(1), match.group(2).strip()
        if label in {'英', '美'}:
            if notation:
                phonetics.setdefault(label, notation)
        elif notation:
            extra.append(label + ' [' + notation + ']')
        rest = rest[match.end():]
    meanings = []
    for part in re.split(r'；\s+', rest):
        part = part.strip().rstrip('；').strip()
        web = re.fullmatch(r'网络释义：\s*(.+)', part, re.S)
        if part:
            meanings.append('网络释义：' + web.group(1).strip() if web else part)
    if not meanings:
        raise LookupFailed(NOT_FOUND)
    lines = []
    for label, accent in (('英', 'uk'), ('美', 'us')):
        if phonetics.get(label):
            url = bing_audio_url(parser.audio.get(accent))
            lines.append(label + ' /' + phonetics[label] + '/' + (' ' + url if url else ''))
    forms = [' '.join(label.split()).rstrip('：:') + '：' + ' '.join(value.split())
             for label, value in parser.forms if label.strip().rstrip('：:') and value.strip()]
    sections = list(dict.fromkeys(lines + extra + meanings))
    if forms:
        sections.append('词形变化：\n' + '\n'.join(dict.fromkeys(forms)))
    return '\n\n'.join(sections)


def parse_response(provider, data, word=''):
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
    elif provider == 'free_dictionary':
        result = free_dictionary_result(data)
    elif provider == 'merriam_webster':
        result = merriam_webster_result(data, word)
    elif provider == 'bing_dict':
        result = bing_dictionary_result(data, word)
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


DICTIONARY_PROVIDERS = ('microsoft', 'youdao_dict', 'free_dictionary', 'merriam_webster', 'bing_dict')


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
    key = (profile.get('key', '') if engine.get('key_label') else '') if dictionary else profile.get('key', '') if profile.get('url') == endpoint_value else (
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
