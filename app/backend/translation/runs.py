"""Run one reviewed translation snapshot: send its provider requests exactly as reviewed and record the results.

The web Send/run endpoints and the MCP translation tasks share these units, provider calls and history writes;
each caller keeps its own approval checks and transaction boundaries (every write opens ctx.connect() as before)."""
import html
import time
import uuid

import httpx

from backend.shared.errors import UpstreamFailed, UpstreamTimeout
from backend.translation import history as translation_history
from backend.translation.transports import ENGINES, parse_response, with_credentials


ENGINE_TIMEOUT, MODEL_TIMEOUT = 90, 180
TRUNCATED_NOTE = '\n\n> 模型输出达到长度限制，以上内容可能不完整。请缩小范围后继续。'


def plan_units(item):
    """The provider requests of one reviewed snapshot, in order; each is one unit of a run (web Send or MCP task)."""
    if item['engine'] == 'translation':
        return [{'kind': 'engine', 'page': c['page'], 'original': c['original'], 'request': c['request']} for c in item['chunks']]
    if 'requests' in item:
        return [{'kind': 'model_request', 'page': r['page'], 'original': r['original'], 'request': r['json']} for r in item['requests']]
    return [{'kind': 'model_single', 'page': item['pages'][0] if len(item['pages']) == 1 else 0, 'original': item.get('context', ''), 'request': item['payload']}]


def provider_client(kind, transport=None):
    """HTTP client of one run; never takes proxy settings from the environment."""
    return httpx.AsyncClient(timeout=ENGINE_TIMEOUT if kind == 'engine' else MODEL_TIMEOUT, trust_env=False, **({'transport': transport} if transport else {}))


async def send_unit(client, settings, unit):
    """Send one unit exactly as reviewed and return (text, truncated). Credentials are added only here."""
    if unit['kind'] == 'engine':
        provider = settings['translation_provider']
        request = with_credentials(provider, unit['request'], settings['translation_key'])
        method = request.pop('method')
        response = await client.request(method, settings['translation_url'], **request)
        response.raise_for_status()
        return html.unescape(parse_response(provider, response.json())), False
    headers = {'Authorization': 'Bearer ' + settings['api_key']} if settings['api_key'] else {}
    response = await client.post(settings['base_url'].rstrip('/') + '/chat/completions', headers=headers, json=unit['request'])
    response.raise_for_status()
    choice = response.json()['choices'][0]
    content = choice['message']['content']
    if not isinstance(content, str) or not content.strip():
        raise ValueError('empty model response')
    return content, choice.get('finish_reason') == 'length'


def save_result(c, item, settings, batch, unit, translated, truncated=False, result_id=None):
    """Save one unit's result into the paper's translation history with the snapshot's task provenance, inside c."""
    common = dict(mode=item.get('mode', ''), source_segments=item.get('source_segments', []), source_pages=item['pages'],
                  skipped_pages=item.get('skipped_pages', []), result_id=result_id)
    if unit['kind'] == 'engine':
        provider = settings['translation_provider']
        automatic = ENGINES[provider].get('automatic_target') or ENGINES[provider].get('dictionary')
        translation_history.save_translation(c, item['pid'], unit['page'], unit['original'], translated, provider, batch, partial=True,
                                  target='auto' if automatic else settings['translation_target'],
                                  source_quote=item.get('source_quote', ''), source_page=item.get('source_page', 0), **common)
    elif unit['kind'] == 'model_request':
        translation_history.save_translation(c, item['pid'], unit['page'], unit['original'], translated, settings['model'], batch, partial=True,
                                  target=settings['translation_target'], source_provider=settings['provider'], model=settings['model'], **common)
    else:
        translation_history.save_translation(c, item['pid'], unit['page'], unit['original'], translated, settings['model'], batch, partial=truncated,
                                  target=settings['translation_target'], source_provider=settings['provider'], model=settings['model'],
                                  source_quote=item.get('source_quote', ''), source_page=item.get('source_page', 0), **common)


def result_section(item, unit, translated):
    return '### 第 %d 页\n\n**原文**\n\n%s\n\n**%s**\n\n%s' % (unit['page'], unit['original'], '释义' if item.get('mode') == 'dictionary' else '译文', translated)


def run_summary(sections, total, error):
    content = '\n\n---\n\n'.join(sections)
    if error:
        content += '\n\n> 已完成 %d / %d 段。%s 未完成部分没有被标记为成功。' % (len(sections), total, error)
    return content


def chat_question(item, settings):
    return item['question'] if item['engine'] == 'ai' else '使用 ' + ENGINES[settings['translation_provider']]['name'] + ' 查询所选内容'


def record_coverage(c, pid, batch, completed, total):
    c.execute('UPDATE translation_batches SET partial=?,completed=?,total=? WHERE batch=? AND paper_id=?',
              (int(completed < total), completed, total, batch, pid))


def chats(ctx, pid):
    """The paper's AI reading conversation, oldest first."""
    with ctx.connect() as c:
        return [dict(r) for r in c.execute('SELECT * FROM chats WHERE paper_id=? ORDER BY created', (pid,))]


def translations(ctx, pid):
    """The paper's translation history, oldest task first (history.history)."""
    p = ctx.paper(pid)
    with ctx.connect() as c:
        return translation_history.history(c, p['id'], p['pages'])


def record_chat(c, pid, question, content):
    now = time.time()
    c.executemany('INSERT INTO chats VALUES(?,?,?,?,?)', [(uuid.uuid4().hex, pid, 'user', question, now), (uuid.uuid4().hex, pid, 'assistant', content, now + .001)])


async def run_model_single(ctx, item, token):
    """Send one reviewed model request (assistant answer or selection translation) and record it."""
    s = item['settings']
    unit = plan_units(item)[0]
    try:
        async with provider_client(unit['kind']) as client:
            content, truncated = await send_unit(client, s, unit)
            if truncated:
                content += TRUNCATED_NOTE
    except httpx.ConnectError:
        raise UpstreamFailed('无法连接模型。请先启动 Ollama 并下载所选模型，或在设置中填写可用的兼容服务。')
    except httpx.TimeoutException:
        raise UpstreamTimeout('模型响应超时；可缩小上下文或更换模型')
    except httpx.HTTPStatusError as e:
        raise UpstreamFailed('模型服务返回 HTTP ' + str(e.response.status_code) + '，请检查模型名称、密钥或服务额度')
    except (ValueError, KeyError, IndexError, TypeError):
        raise UpstreamFailed('模型返回格式不兼容 OpenAI Chat Completions')
    with ctx.connect() as c:
        record_chat(c, item['pid'], item['question'], content)
    if item.get('mode', '').startswith('translate'):
        with ctx.connect() as c:
            save_result(c, item, s, token, unit, content, truncated)
    return {'content': content, 'partial': truncated, 'completed': 0 if truncated else 1, 'total': 1,
            'mode': item.get('mode'), 'batch': token, 'paper_id': item['pid'], 'source_pages': item['pages']}


async def run_model_requests(ctx, item, token):
    """Send exactly the reviewed requests in order; keep completed pieces when a later one fails (PD-AI-004/006)."""
    s = item['settings']
    units = plan_units(item)
    total, results, error, status = len(units), [], '', 502
    async with provider_client('model_request') as client:
        for index, unit in enumerate(units):
            where = '第 %d 页（请求 %d / %d）' % (unit['page'], index + 1, total)
            try:
                content, truncated = await send_unit(client, s, unit)
            except httpx.TimeoutException:
                status, error = 504, where + '模型响应超时；可缩小范围或更换模型。'
            except httpx.ConnectError:
                error = where + '无法连接模型。请先启动 Ollama 并下载所选模型，或在设置中填写可用的兼容服务。'
            except httpx.HTTPStatusError as e:
                error = where + '模型服务返回 HTTP ' + str(e.response.status_code) + '，请检查模型名称、密钥或服务额度。'
            except httpx.RequestError:
                error = where + '模型请求中断，请稍后重试。'
            except (ValueError, KeyError, IndexError, TypeError):
                error = where + '模型返回为空或格式不兼容 OpenAI Chat Completions。'
            else:
                if truncated:
                    error = where + '模型输出达到长度限制，本段未计为完成；可缩小范围或换用输出更长的模型。'
                else:
                    with ctx.connect() as c:
                        save_result(c, item, s, token, unit, content)
                    results.append(result_section(item, unit, content))
                    continue
            break
    if not results:
        raise (UpstreamTimeout if status == 504 else UpstreamFailed)(error)
    content = run_summary(results, total, error)
    with ctx.connect() as c:
        record_coverage(c, item['pid'], token, len(results), total)
        record_chat(c, item['pid'], item['question'], content)
    return {'content': content, 'partial': bool(error), 'completed': len(results), 'total': total,
            'mode': item['mode'], 'batch': token, 'paper_id': item['pid'], 'source_pages': item['pages']}


async def run_engine_requests(ctx, item, token):
    """Send every reviewed engine/dictionary chunk in order; keep completed chunks when a later one fails."""
    s = item['settings']
    units = plan_units(item)
    results, error = [], ''
    async with provider_client('engine') as client:
        for unit in units:
            try:
                translated, _ = await send_unit(client, s, unit)
            except httpx.HTTPStatusError as e:
                error = '词典暂时无法连接，请稍后重试。' if item['mode']=='dictionary' else '翻译 API 返回 HTTP %d，请检查接口地址、密钥、额度和目标语言。' % e.response.status_code
                break
            except (httpx.RequestError, KeyError, IndexError, ValueError, TypeError, AttributeError):
                error = '暂时没有查到释义，请稍后重试。' if item['mode']=='dictionary' else '翻译服务暂不可用或响应不兼容，请检查接口设置。'
                break
            with ctx.connect() as c:
                save_result(c, item, s, token, unit, translated)
            results.append(result_section(item, unit, translated))
    if not results:
        raise UpstreamFailed(error or '翻译服务未返回内容')
    content = run_summary(results, len(units), error)
    with ctx.connect() as c:
        record_coverage(c, item['pid'], token, len(results), len(units))
        record_chat(c, item['pid'], chat_question(item, s), content)
    return {'content': content, 'partial': bool(error), 'completed': len(results), 'total': len(units),
            'mode': item['mode'], 'batch': token, 'paper_id': item['pid'], 'source_pages': item['pages']}
