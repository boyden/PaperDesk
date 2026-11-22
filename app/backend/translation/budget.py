"""Model context windows and the conservative token estimate (PD-AI-001 上下文, PD-NET-003/004).

A model's window comes from a trusted preset of its service (MODEL_SERVICES[...]['windows']) or, when there is
none, from the window the user entered for that model (`context_window`, tokens). There is no character budget
and no general manual limit: the stored pre-r1 `context_chars` is kept only as `legacy_context_chars`, which the
AI budget never reads; it still sizes model translation pieces while no window is known, so translation behaves
exactly as before until the user enters a window (HOF-20261121-009 item 5: translation is not changed here).

Token estimate: no official tokenizer is available offline (DeepSeek ships its tokenizer as a separate download
that needs `transformers`), so every count here is an estimate. It starts from DeepSeek's published rule of thumb
(api-docs.deepseek.com/quick_start/token_usage: 1 English character ≈ 0.3 token, 1 Chinese character ≈ 0.6
token), counts any other non-ASCII character (formula symbols, accented letters, other scripts) as one token,
and adds a 20% safety margin. It is meant to over-count; a provider may still count more for unusual text (long
digit strings, random identifiers), which is why a provider's own "too long" error is shown as is.

Local Ollama (HOF-20261121-009, user decision): with no window entered, the window is read from the local Ollama
server itself (POST <native base>/api/show {model} → model_info "<arch>.context_length"). That is the model's
maximum, not what a request gets: Ollama applies its own num_ctx (Modelfile parameter or the server default,
which /api/show cannot report) and silently drops what does not fit, and its OpenAI-compatible /v1 endpoint has no
way to set num_ctx. So an assistant question to Ollama is sent to the native /api/chat endpoint with
options.num_ctx set explicitly (assistant.py) to what that request needs, capped at this window: the window the
budget uses is then the one actually applied. The probe carries only the model name, only to a loopback address,
never follows redirects, and is cached per (native base, model) on the data directory's context."""
import math
import time
from urllib.parse import urlsplit

import httpx

from backend.shared.errors import InvalidInput
from backend.translation.transports import MODEL_SERVICES, MODEL_WINDOW_RANGE

TOKEN_METHOD = ('估算：英文等 ASCII 字符 0.3 token/字符、中日韩字符 0.6 token/字符（DeepSeek 官方经验值），'
                '其他符号 1 token/字符，再加 20% 安全余量；不是官方 tokenizer，实际计费以服务返回为准。')
# Claude's tokenizer differs and is not available offline; its estimate is multiplied by estimate_scale.
CLAUDE_TOKEN_NOTE = 'Claude 的 tokenizer 与此不同，估算另加 25% 余量，仍可能有误差。'
SAFETY = 1.2
# The answer reservation equals the max_tokens every assistant request asks for.
OUTPUT_RESERVE = 8192
# Compaction starts when a request would fill more than this share of the model's window (user decision 2026-11-22:
# "compact at about 90% full"); the rest stays as headroom on top of the estimate's own safety margin.
FILL_RATIO = 0.9


def planning_window(window):
    """The part of a model window a request may fill before it is compacted (FILL_RATIO of it)."""
    return max(2048, int(int(window) * FILL_RATIO))
WINDOW_MIN, WINDOW_MAX = MODEL_WINDOW_RANGE
# Model translation pieces while no window is known: the pre-r1 default character limit.
LEGACY_CHARS = 24000


def cjk(ch):
    o = ord(ch)
    return (0x3000 <= o <= 0x9FFF or 0xAC00 <= o <= 0xD7AF or 0xF900 <= o <= 0xFAFF or 0xFF00 <= o <= 0xFFEF
            or 0x20000 <= o <= 0x2FA1F)


def estimate_tokens(text):
    """Conservative token estimate of `text` (see the module docstring); 0 for empty text."""
    ascii_count = wide = other = 0
    for ch in str(text or ''):
        if ord(ch) < 128:
            ascii_count += 1
        elif cjk(ch):
            wide += 1
        else:
            other += 1
    return math.ceil((ascii_count * 0.3 + wide * 0.6 + other) * SAFETY)


def output_reserve(settings):
    """Answer tokens an assistant question asks for and reserves in the window: the service's own (OpenAI's documented
    reasoning reserve) or OUTPUT_RESERVE."""
    return MODEL_SERVICES.get(settings.get('provider'), {}).get('output_tokens', OUTPUT_RESERVE)


# Reasoning effort and the answer reservation of an assistant question (PD-NET-003 推理强度, HOF-20261122-018): every
# provider here counts reasoning toward the output limit (OpenAI max_completion_tokens "including ... reasoning tokens";
# Claude "thinking counts toward max_tokens", with max_tokens of at least 64,000 asked for at xhigh / max; DeepSeek's
# thinking mode defaults to a 64K output cap, 128K at max), so a question reserves room for reasoning and its answer.
HIGH_EFFORT_RESERVE = 64000
CLAUDE_RESERVE = 32000
DEEPSEEK_THINKING_RESERVE, DEEPSEEK_MAX_RESERVE = 32768, 65536


def answer_reserve(settings):
    """max_tokens of an assistant question (and the room it reserves in the window) for the request's own model and
    reasoning effort (settings['reasoning_effort'], '' = service default). Translation keeps output_reserve."""
    provider, effort = settings.get('provider'), settings.get('reasoning_effort') or ''
    model = str(settings.get('model', '')).strip()
    if provider == 'claude':
        return HIGH_EFFORT_RESERVE if effort in {'xhigh', 'max'} else CLAUDE_RESERVE
    if provider == 'openai':
        return HIGH_EFFORT_RESERVE if effort in {'xhigh', 'max'} else output_reserve(settings)
    if provider == 'deepseek' and model in MODEL_SERVICES['deepseek'].get('efforts', {}) and effort != 'none':
        # Thinking is on unless turned off (also with no effort sent: the service default is thinking at High).
        return DEEPSEEK_MAX_RESERVE if effort == 'max' else DEEPSEEK_THINKING_RESERVE
    return output_reserve(settings)


def estimate_scale(settings):
    """Extra factor on the conservative estimate for a provider whose tokenizer may count more (Claude); 1 otherwise."""
    return MODEL_SERVICES.get(settings.get('provider'), {}).get('estimate_scale', 1.0)


def scaled(tokens, scale):
    return tokens if scale == 1.0 else math.ceil(tokens * scale)


def model_window(settings):
    """(window tokens, source) of the selected model, or (None, '') when it has no trusted preset and no entered window."""
    service = MODEL_SERVICES.get(settings.get('provider'), {})
    preset = service.get('windows', {}).get(str(settings.get('model', '')).strip())
    if preset:
        return preset, service.get('window_source', '')
    entered = settings.get('context_window')
    if type(entered) is int and WINDOW_MIN <= entered <= WINDOW_MAX:
        return entered, 'settings'
    return None, ''


OLLAMA_SOURCE = '本机 Ollama 报告（/api/show）'
OLLAMA_CACHE_SECONDS = 600
OLLAMA_PROBE_TIMEOUT = 3


def ollama_native_base(base_url, local_only=False):
    """The native Ollama API root of an OpenAI-compatible Ollama address (`…/v1` removed), or None when it is not
    a plain http(s) address (or, with local_only, not a loopback one)."""
    try:
        u = urlsplit(str(base_url or ''))
        port = u.port
    except ValueError:
        return None
    if u.scheme not in {'http', 'https'} or not u.hostname or u.username or u.password or u.query or u.fragment:
        return None
    if local_only and u.hostname not in {'localhost', '127.0.0.1', '::1'}:
        return None
    host = '[%s]' % u.hostname if ':' in u.hostname else u.hostname
    path = u.path.rstrip('/')
    if path.endswith('/v1'):
        path = path[:-3]
    return '%s://%s%s%s' % (u.scheme, host, ':%d' % port if port else '', path)


def shown_context_length(data):
    """The model's context length from an /api/show answer, or None."""
    info = data.get('model_info') if isinstance(data, dict) else None
    if not isinstance(info, dict):
        return None
    arch = info.get('general.architecture')
    value = info.get('%s.context_length' % arch) if isinstance(arch, str) else None
    if value is None:
        value = next((v for k, v in info.items() if isinstance(k, str) and k.endswith('.context_length')), None)
    return value if type(value) is int and WINDOW_MIN <= value <= WINDOW_MAX else None


def detected_ollama_window(ctx, settings):
    """The context length the local Ollama server reports for the selected model, or None (not Ollama, not local,
    unreachable, or nothing reported). Successful answers are cached per (native base, model)."""
    base = ollama_native_base(settings.get('base_url'), local_only=True)
    model = str(settings.get('model', '')).strip()
    if settings.get('provider') != 'ollama' or not base or not model:
        return None
    cache = getattr(ctx, 'model_windows', None)
    key, now = (base, model), time.time()
    if cache is not None and key in cache and cache[key][1] > now:
        return cache[key][0]
    try:
        with httpx.Client(timeout=OLLAMA_PROBE_TIMEOUT, trust_env=False, follow_redirects=False) as client:
            response = client.post(base + '/api/show', json={'model': model})
            response.raise_for_status()
            tokens = shown_context_length(response.json())
    except (httpx.HTTPError, ValueError, TypeError, AttributeError):
        return None
    if tokens and cache is not None:
        cache[key] = (tokens, now + OLLAMA_CACHE_SECONDS)
    return tokens


def resolve_window(ctx, settings):
    """(window, source) for an assistant question: a trusted preset, else the window the user entered (it overrides
    any detection), else what local Ollama reports, else (None, '')."""
    window, source = model_window(settings)
    if window is None:
        detected = detected_ollama_window(ctx, settings)
        if detected:
            return detected, OLLAMA_SOURCE
    return window, source


def window_status(ctx):
    """The settings page's view of the saved model's window: {tokens, source} (source 'preset', 'settings' or
    'ollama', with its label), tokens None when it must be entered."""
    settings = ctx.get_settings()
    window, source = resolve_window(ctx, settings)
    kind = 'settings' if source == 'settings' else 'ollama' if source == OLLAMA_SOURCE else 'preset' if window else ''
    return {'provider': settings.get('provider'), 'model': settings.get('model'), 'base_url': settings.get('base_url'),
            'tokens': window, 'source': kind, 'label': '' if kind == 'settings' else source}


def require_window(ctx, settings):
    window, source = resolve_window(ctx, settings)
    if window is None:
        raise InvalidInput('此模型没有可信的窗口预设，请先在 设置 → AI 模型 中填写模型窗口（token）')
    return window, source


def ollama_num_ctx(window, needed):
    """num_ctx sent with one Ollama question: what it needs (input estimate + answer reservation) rounded up to a
    multiple of 4096 so repeated questions rarely reload the model, never above the window."""
    return min(window, max(4096, math.ceil(needed / 4096) * 4096))


def require_model_ready(settings):
    """Refuse before any request when the selected service needs a key it does not have (PD-NET-003)."""
    service = MODEL_SERVICES.get(settings.get('provider'), {})
    if not str(settings.get('model', '')).strip():
        raise InvalidInput('尚未填写模型名称，请在 设置 → AI 模型 中选择模型')
    if service.get('required_key') and not settings.get('api_key'):
        raise InvalidInput('尚未配置 ' + service.get('name', '模型服务') + ' API 密钥，请先在 设置 → AI 模型 中填写')


def translation_char_limit(settings):
    """Character size used to plan model translation pieces: from the known window (one character counted as one
    token, which over-counts every script the estimate knows), else the stored pre-r1 limit, else its old default."""
    window, _ = model_window(settings)
    if window:
        return max(4000, min(200000, window - OUTPUT_RESERVE))
    legacy = settings.get('legacy_context_chars')
    if type(legacy) is int and legacy > 0:
        return max(4000, min(200000, legacy))
    return LEGACY_CHARS


def chapters(toc, total_pages):
    """Chapters of a PDF outline for narrowing a question: the top outline level (the next one when the top has a
    single entry), each from its start page to the page before the next chapter. [] without a usable outline."""
    entries = [(level, str(title).strip(), page) for level, title, page, *_ in toc or []
               if type(page) is int and 1 <= page <= total_pages and str(title).strip()]
    if not entries:
        return []
    top = min(level for level, _, _ in entries)
    chosen = [e for e in entries if e[0] == top]
    if len(chosen) < 2:
        chosen = [e for e in entries if e[0] <= top + 1]
    chosen.sort(key=lambda e: e[2])
    result = []
    for i, (_, title, start) in enumerate(chosen):
        following = [e[2] for e in chosen[i + 1:] if e[2] > start]
        end = (following[0] - 1) if following else total_pages
        result.append({'index': i, 'title': title[:200], 'start': start, 'end': max(start, end)})
    return result
