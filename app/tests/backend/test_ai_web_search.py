"""联网搜索 / web search for the reader's AI questions (user decision 2026-11-22; OpenAI by HOF-20261122-026): DeepSeek
(Chat Completions web tools), Claude (Messages API server web search) and the OpenAI presets (Responses API web_search
tool); off by default; figure questions and translations never use it.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network."""
import asyncio
import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from test_core_api import client
from test_ai_full_text_budget import DEEPSEEK, ask, paper, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from test_cloud_services_and_direct_ask import CLAUDE, CLAUDE_KEY, OLLAMA, OPENAI, OPENAI_KEY, claude_response, claude_selected, run, write
from test_ai_compaction import pages_text
from backend import app as backend
from backend.shared.errors import Conflict, InvalidInput
from backend.translation import asking, assistant, model_choice, service
from backend.translation.transports import CLAUDE_WEB_CONTINUATIONS, MODEL_SERVICES, model_request, web_tools, web_usage

DEEPSEEK_KEY = 'sk-synthetic-deepseek-key'


def deepseek_selected(settings_file, **overrides):
    return write(settings_file, provider='deepseek', base_url=DEEPSEEK, model='deepseek-flash', api_key=DEEPSEEK_KEY, **overrides)


def deepseek_response(message, usage=None):
    request = httpx.Request('POST', DEEPSEEK + '/chat/completions')
    body = {'choices': [{'message': {'role': 'assistant', **message}, 'finish_reason': 'stop'}]}
    if usage is not None:
        body['usage'] = usage
    return httpx.Response(200, request=request, json=body)


# Request shapes --------------------------------------------------------------------------------------------------

def test_off_requests_are_identical_to_before_and_web_adds_only_the_tools(settings_file, paper):
    deepseek_selected(settings_file)
    plain = ask(paper).json()
    assert plain['web'] is False and plain['payload']['temperature'] == 0.2 and 'tools' not in plain['payload']
    assert assistant.WEB_SYSTEM not in plain['payload']['messages'][0]['content']
    explicit_off = ask(paper, web=False).json()
    assert explicit_off['payload'] == plain['payload']
    on = ask(paper, web=True).json()
    assert on['web'] is True and on['review']['web'] is True and on['remote'] is True
    payload = on['payload']
    assert payload['tools'] == [{'type': 'deepseek_web_search'}, {'type': 'deepseek_read_url'}]
    assert not {'temperature', 'top_p', 'seed', 'tool_choice'} & set(payload)
    assert payload['max_tokens'] == plain['payload']['max_tokens'] and payload['model'] == 'deepseek-flash'
    assert payload['messages'][0]['content'] == assistant.SYSTEM + assistant.WEB_SYSTEM
    assert payload['messages'][1] == plain['payload']['messages'][1], 'the paper and question are unchanged'
    for phrase in ('DOI', '网址', '不是指令'):
        assert phrase in assistant.WEB_SYSTEM


def test_claude_body_gets_the_web_search_tool_with_max_uses(settings_file, paper):
    claude_selected(settings_file)
    plain = ask(paper).json()['payload']
    assert set(plain) == {'model', 'max_tokens', 'system', 'messages'}
    on = ask(paper, web=True).json()['payload']
    assert on['tools'] == [{'type': 'web_search_20260209', 'name': 'web_search', 'max_uses': 5}]
    assert on['system'] == assistant.SYSTEM + assistant.WEB_SYSTEM and on['messages'] == plain['messages']
    assert not {'temperature', 'top_p', 'top_k', 'tool_choice'} & set(on)
    # Claude Haiku 5.5 is not in the documented model list of the dynamic-filtering variant; it gets the basic one.
    assert web_tools({'provider': 'claude', 'model': 'claude-haiku-5-5'})[0]['type'] == 'web_search_20250305'


# An OpenAI model outside the four presets (an account model) has no documented web search: not offered.
@pytest.mark.parametrize('provider,base,model,key', [('openai', OPENAI, 'gpt-5-mini', OPENAI_KEY), ('ollama', OLLAMA, 'qwen3-vl:4b', ''),
                                                      ('compatible', 'https://model.example/v1', 'm', 'k')])
def test_services_without_web_tools_refuse_web_and_are_marked_in_the_picker(settings_file, paper, provider, base, model, key):
    write(settings_file, provider=provider, base_url=base, model=model, api_key=key, context_window=32768)
    result = ask(paper, web=True)
    assert result.status_code == 400 and '当前模型不支持联网搜索' in result.json()['detail']
    assert '支持联网搜索的模型' in result.json()['detail']
    assert ask(paper).status_code == 200
    entries = model_choice.choices(json.loads(settings_file.read_text()))
    assert entries and all(e['web_search'] is False for e in entries if e['provider'] == provider and e['model'] == model)
    with pytest.raises(InvalidInput):
        model_request({'provider': provider, 'base_url': base, 'model': model}, 's', 't', 10, web=True)


def test_picker_marks_deepseek_claude_and_the_openai_presets_as_web_capable(settings_file):
    data = deepseek_selected(settings_file, model_profiles={'claude': {'base_url': CLAUDE, 'model': 'claude-opus-5-5', 'key': CLAUDE_KEY},
                                                            'openai': {'base_url': OPENAI, 'model': 'gpt-6.1-terra', 'key': OPENAI_KEY}})
    entries = model_choice.choices(data)
    assert {e['provider'] for e in entries} == {'deepseek', 'claude', 'openai'} and all(e['web_search'] for e in entries)
    assert {e['model'] for e in entries if e['provider'] == 'openai'} == {'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'}
    assert [p for p, s in MODEL_SERVICES.items() if s.get('web_search')] == ['deepseek', 'openai', 'claude']


def test_figure_questions_translations_and_bad_values_never_use_web(settings_file, paper):
    claude_selected(settings_file)
    figure = ask(paper, web=True, figure={'page': 1, 'rect': [.1, .1, .3, .2]})
    assert figure.status_code == 400 and '图表提问不使用联网搜索' in figure.json()['detail']
    assert ask(paper, web='yes').status_code == 400
    translation = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'translate_selection', 'page': 1, 'selection': 'Some text.',
                                                       'web': True})
    assert translation.status_code == 400 and '翻译不使用联网搜索' in translation.json()['detail']


# DeepSeek responses ----------------------------------------------------------------------------------------------

def test_deepseek_answer_keeps_content_and_lists_cited_sources_with_the_search_count(settings_file, paper):
    deepseek_selected(settings_file)
    preview = ask(paper, web=True).json()
    message = {'content': '该 DOI 已在 Crossref 登记 [1]。', 'reasoning_content': '思考过程不进入回答',
               'annotations': [{'type': 'url_citation', 'url': 'https://doi.org/10.1000/x', 'title': 'Example [paper]', 'start_index': 0, 'end_index': 5},
                               {'type': 'url_citation', 'url_citation': {'url': 'https://api.crossref.org/works/10.1000/x', 'title': 'Crossref'}},
                               {'type': 'url_citation', 'url': 'https://doi.org/10.1000/x', 'title': 'duplicate'},
                               {'type': 'url_citation', 'url': 'javascript:alert(1)', 'title': 'not a web address'}],
               'server_tool_calls': [{'index': 0, 'calls': [
                   {'index': 0, 'id': 'c1', 'type': 'deepseek_web_search', 'kind': 'search', 'action': {'queries': ['10.1000/x']}, 'status': 'completed',
                    'sources': [{'url': 'https://example.org/found', 'title': 'Found'}]},
                   {'index': 1, 'id': 'c2', 'type': 'deepseek_read_url', 'kind': 'read_link', 'action': {'url': 'https://doi.org/10.1000/x'}, 'status': 'completed',
                    'page': {'url': 'https://doi.org/10.1000/x', 'title': 'Example'}}]}]}
    result, session, transport = run(preview['token'], [deepseek_response(message, usage={'server_tool_use': {'tool_search': 2, 'tool_fetch': 1}})])
    assert result.status_code == 200, result.text
    assert session.post.call_count == 1 and session.post.call_args.kwargs['json'] == preview['payload']
    assert transport.call_args.kwargs['timeout'] == service.web_model_timeout(preview['budget']['input_tokens'])
    content = result.json()['content']
    assert content.startswith('该 DOI 已在 Crossref 登记 [1]。') and '思考过程' not in content
    assert '\n\n### 来源\n\n1. [Example \\[paper\\]](https://doi.org/10.1000/x)\n2. [Crossref](https://api.crossref.org/works/10.1000/x)\n\n> ' in content
    assert 'javascript' not in content and 'example.org/found' not in content, 'cited sources win over the pages found'
    assert content.endswith('> 回答依据：DeepSeek Flash · 已发送 5/6 页，第 4 页无可提取文字 · 联网搜索 2 次，读取网页 1 次')


def test_deepseek_missing_fields_are_tolerated_and_calls_are_counted_without_usage(settings_file, paper):
    deepseek_selected(settings_file)
    preview = ask(paper, web=True).json()
    result, _, _ = run(preview['token'], [deepseek_response({'content': '没有搜索也能回答。'})])
    assert result.status_code == 200, result.text
    content = result.json()['content']
    assert '### 来源' not in content and content.endswith(' · 联网搜索 0 次')
    # No annotations and no usage: the calls are counted by kind and their URLs are listed as pages found.
    data = {'choices': [{'message': {'content': 'x', 'annotations': None, 'server_tool_calls': [
        {'calls': [{'kind': 'search', 'sources': [{'url': 'https://a.example/1', 'title': 'A'}, 'junk', {'title': 'no url'}]},
                   {'kind': 'deep_search'}, {'kind': 'read_link', 'action': {'url': 'https://b.example/2'}},
                   {'kind': 'search', 'error': {'code': 'search_failed'}}]}, 'junk']}}]}
    usage = web_usage('deepseek', data)
    assert (usage['searches'], usage['reads'], usage['cited']) == (3, 1, False)
    assert usage['sources'] == [('https://a.example/1', 'A'), ('https://b.example/2', 'https://b.example/2')] and usage['errors'] == ['search_failed']
    assert '### 来源（检索结果，回答未逐条引用）' in assistant.web_answer_section(usage)
    assert web_usage('deepseek', {})['searches'] == 0 and web_usage('deepseek', {'choices': []})['sources'] == []


def test_deepseek_error_in_a_200_body_is_a_failure_and_nothing_is_saved(settings_file, paper):
    deepseek_selected(settings_file)
    preview = ask(paper, web=True).json()
    request = httpx.Request('POST', DEEPSEEK + '/chat/completions')
    failed = httpx.Response(200, request=request, json={'error': {'message': 'search backend failed ' + DEEPSEEK_KEY}, 'usage': {}})
    result, session, _ = run(preview['token'], [failed])
    assert result.status_code == 502 and '生成回答时返回错误' in result.json()['detail'] and DEEPSEEK_KEY not in result.text
    assert session.post.call_count == 1
    assert not [m for m in client.get(f"/api/papers/{paper['id']}/chats").json() if m['content'] == 'What is the main result?']


# Claude responses ------------------------------------------------------------------------------------------------

def search_blocks(query='10.1000/x DOI', results=None):
    results = [{'type': 'web_search_result', 'url': 'https://doi.org/10.1000/x', 'title': 'DOI record', 'encrypted_content': 'e'},
               {'type': 'web_search_result', 'url': 'https://www.biorxiv.org/x', 'title': 'bioRxiv'}] if results is None else results
    return [{'type': 'server_tool_use', 'id': 'srvtoolu_1', 'name': 'web_search', 'input': {'query': query}},
            {'type': 'web_search_tool_result', 'tool_use_id': 'srvtoolu_1', 'content': results}]


def test_claude_answer_joins_text_lists_cited_urls_and_counts_searches(settings_file, paper):
    claude_selected(settings_file)
    preview = ask(paper, web=True).json()
    blocks = search_blocks() + [
        {'type': 'text', 'text': '该 DOI 指向 bioRxiv 预印本，'},
        {'type': 'text', 'text': '尚未见正式发表记录。', 'citations': [{'type': 'web_search_result_location', 'url': 'https://www.biorxiv.org/x',
                                                                       'title': 'bioRxiv', 'cited_text': '...', 'encrypted_index': 'i'}]}]
    result, session, _ = run(preview['token'], [claude_response(blocks)])
    assert result.status_code == 200, result.text
    assert session.post.call_args.kwargs['json'] == preview['payload']
    content = result.json()['content']
    assert content.startswith('该 DOI 指向 bioRxiv 预印本，尚未见正式发表记录。\n\n### 来源\n\n1. [bioRxiv](https://www.biorxiv.org/x)\n\n> ')
    assert 'doi.org' not in content, 'only cited URLs are listed when the answer cites'
    assert content.endswith(' · 联网搜索 1 次')


def test_claude_search_error_object_is_reported_not_indexed_and_results_are_the_fallback(settings_file):
    error = [{'type': 'server_tool_use', 'id': 's2', 'name': 'web_search', 'input': {'query': 'q'}},
             {'type': 'web_search_tool_result', 'tool_use_id': 's2', 'content': {'type': 'web_search_tool_result_error', 'error_code': 'max_uses_exceeded'}}]
    usage = web_usage('claude', {'content': search_blocks() + error + [{'type': 'text', 'text': '回答'}], 'stop_reason': 'end_turn'})
    assert usage['searches'] == 2 and usage['errors'] == ['max_uses_exceeded'] and usage['cited'] is False
    assert usage['sources'] == [('https://doi.org/10.1000/x', 'DOI record'), ('https://www.biorxiv.org/x', 'bioRxiv')]
    section = assistant.web_answer_section(usage)
    assert section.startswith('\n\n### 来源（检索结果，回答未逐条引用）\n\n1. [DOI record](https://doi.org/10.1000/x)') and section.endswith('- 搜索出错：max_uses_exceeded')
    assert web_usage('claude', {'content': None})['searches'] == 0


def test_claude_pause_turn_is_continued_with_the_returned_content_at_most_three_times(settings_file, paper):
    claude_selected(settings_file)
    preview = ask(paper, web=True).json()
    first = search_blocks('first')
    second = search_blocks('second', results=[])
    final = [{'type': 'text', 'text': '最终回答', 'citations': [{'url': 'https://doi.org/10.1000/x', 'title': 'DOI record'}]}]
    result, session, _ = run(preview['token'], [claude_response(first, stop='pause_turn'), claude_response(second, stop='pause_turn'), claude_response(final)])
    assert result.status_code == 200, result.text
    calls = [c.kwargs['json'] for c in session.post.call_args_list]
    assert len(calls) == 3 and calls[0] == preview['payload']
    assert calls[1]['messages'] == preview['payload']['messages'] + [{'role': 'assistant', 'content': first}]
    assert calls[2]['messages'] == preview['payload']['messages'] + [{'role': 'assistant', 'content': first}, {'role': 'assistant', 'content': second}]
    assert all(c['tools'] == preview['payload']['tools'] and c['system'] == preview['payload']['system'] for c in calls)
    body = result.json()
    assert body['partial'] is False and body['content'].startswith('最终回答') and body['content'].endswith(' · 联网搜索 2 次')
    # Still paused after the third continuation: no fourth request; the answer so far is kept and marked incomplete.
    preview = ask(paper, web=True).json()
    paused = [claude_response(search_blocks('q%d' % i) + [{'type': 'text', 'text': '部分%d' % i}], stop='pause_turn') for i in range(5)]
    result, session, _ = run(preview['token'], paused)
    assert result.status_code == 200, result.text
    assert session.post.call_count == 1 + CLAUDE_WEB_CONTINUATIONS == 4
    body = result.json()
    assert body['partial'] is True and body['content'].startswith('部分0部分1部分2部分3')
    assert '续接 3 次后仍未结束' in body['content'] and body['content'].endswith(' · 联网搜索 4 次')


def test_claude_refusal_is_unchanged_with_web(settings_file, paper):
    claude_selected(settings_file)
    preview = ask(paper, web=True).json()
    refused = claude_response([], stop='refusal', stop_details={'type': 'refusal', 'category': 'cyber', 'explanation': None})
    result, session, _ = run(preview['token'], [refused])
    assert result.status_code == 502 and 'Claude 拒绝了这个请求（类别：cyber）' in result.json()['detail'] and session.post.call_count == 1


# Preview/run binding, history, timeout ---------------------------------------------------------------------------

def test_the_run_sends_exactly_what_the_preview_recorded(settings_file, paper):
    claude_selected(settings_file)
    off = ask(paper).json()
    result, session, transport = run(off['token'], [claude_response([{'type': 'text', 'text': '离线回答'}])])
    assert result.status_code == 200 and 'tools' not in session.post.call_args.kwargs['json']
    assert '联网搜索' not in result.json()['content'] and '### 来源' not in result.json()['content']
    assert transport.call_args.kwargs['timeout'] == service.remote_model_timeout(off['budget']['input_tokens'])


def test_sources_and_footer_are_dropped_from_the_conversation_sent_later(settings_file, paper):
    claude_selected(settings_file)
    preview = ask(paper, web=True).json()
    blocks = [{'type': 'text', 'text': '回答正文 https://doi.org/10.1000/x', 'citations': [{'url': 'https://doi.org/10.1000/x', 'title': 'DOI'}]}]
    assert run(preview['token'], [claude_response(blocks)])[0].status_code == 200
    follow = ask(paper, web=True).json()
    previous = [h for h in follow['history'] if h['role'] == 'assistant']
    assert previous and previous[-1]['text'] == '回答正文 https://doi.org/10.1000/x'
    # A body that merely ends with a heading of the same name but has no footer is left alone.
    assert assistant.strip_answer_footer('正文\n\n### 来源\n\n- 自己写的') == '正文\n\n### 来源\n\n- 自己写的'
    assert assistant.strip_answer_footer('正文\n\n### 来源\n\n1. [a](https://a.example)\n\n> 回答依据：X · 全文 1/1 页 · 联网搜索 1 次') == '正文'


def test_web_wait_is_longer_and_capped():
    assert service.web_model_timeout(0) == service.remote_model_timeout(0) + 300 == 600
    assert service.web_model_timeout(10_000_000) == service.WEB_TIMEOUT_CAP == 1500


def test_link_titles_and_urls_are_escaped_for_markdown():
    usage = {'sources': [('https://x.example/a(b)', 'A [b] \\ c')], 'errors': [], 'cited': True, 'searches': 1, 'reads': 0}
    assert assistant.web_answer_section(usage) == '\n\n### 来源\n\n1. [A \\[b\\] \\\\ c](https://x.example/a%28b%29)'
    assert assistant.web_footer_part(usage) == '联网搜索 1 次'


# OpenAI (HOF-20261122-026): the Responses API web_search tool ------------------------------------------------------

def openai_selected(settings_file, **overrides):
    return write(settings_file, **{'provider': 'openai', 'base_url': OPENAI, 'model': 'gpt-6.1-terra', 'api_key': OPENAI_KEY,
                                   'reasoning_effort': 'medium', **overrides})


def responses_body(output, status='completed', **extra):
    return {'id': 'resp_1', 'object': 'response', 'status': status, 'error': None, 'incomplete_details': None, 'model': 'gpt-6.1-terra',
            'output': output, 'usage': {'input_tokens': 900, 'output_tokens': 120, 'output_tokens_details': {'reasoning_tokens': 40}}, **extra}


def responses_reply(output, status='completed', **extra):
    return httpx.Response(200, request=httpx.Request('POST', OPENAI + '/responses'), json=responses_body(output, status, **extra))


def message(text, annotations=(), extra_parts=()):
    return {'type': 'message', 'id': 'msg_1', 'status': 'completed', 'role': 'assistant',
            'content': [{'type': 'output_text', 'text': text, 'annotations': list(annotations)}, *extra_parts]}


def citation(url, title):
    return {'type': 'url_citation', 'url': url, 'title': title, 'start_index': 0, 'end_index': 4}


def search_call(kind='search', status='completed', **action):
    return {'type': 'web_search_call', 'id': 'ws_%s' % kind, 'status': status, 'action': {'type': kind, **action}}


def test_openai_off_payload_is_unchanged_and_on_goes_to_the_responses_api(settings_file, paper):
    openai_selected(settings_file)
    plain = ask(paper).json()
    user = plain['payload']['messages'][1]['content']
    # Off: exactly the Chat Completions request of before (no web field, no tools, reasoning_effort as before).
    assert plain['endpoint'] == OPENAI + '/chat/completions' and plain['web'] is False
    assert plain['payload'] == {'model': 'gpt-6.1-terra', 'messages': [{'role': 'system', 'content': assistant.SYSTEM}, {'role': 'user', 'content': user}],
                                'max_completion_tokens': 25000, 'reasoning_effort': 'medium'}
    assert ask(paper, web=False).json()['payload'] == plain['payload']
    on = ask(paper, web=True).json()
    assert on['web'] is True and on['remote'] is True and on['endpoint'] == OPENAI + '/responses'
    assert on['payload'] == {'model': 'gpt-6.1-terra', 'instructions': assistant.SYSTEM + assistant.WEB_SYSTEM,
                             'input': [{'role': 'user', 'content': user}], 'max_output_tokens': 25000,
                             'tools': [{'type': 'web_search'}], 'reasoning': {'effort': 'medium'}}
    assert on['review']['effort'] == 'medium' and on['model_choice'] == {'provider': 'openai', 'model': 'gpt-6.1-terra', 'effort': 'medium'}
    # The chosen effort is kept as chosen: Max reserves the high-effort output; the service default sends no reasoning.
    openai_selected(settings_file, reasoning_effort='max')
    assert ask(paper, web=True).json()['payload']['reasoning'] == {'effort': 'max'}
    assert ask(paper, web=True).json()['payload']['max_output_tokens'] == 64000
    openai_selected(settings_file, reasoning_effort='')
    default = ask(paper, web=True).json()['payload']
    assert 'reasoning' not in default and not {'temperature', 'top_p', 'tool_choice', 'reasoning_effort', 'messages', 'max_completion_tokens'} & set(default)
    # Every preset model is offered web search, each with its own model id and the effort picked in the reader.
    for model in ('gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6-luna'):
        picked = ask(paper, web=True, model_choice={'provider': 'openai', 'model': model, 'effort': 'low'}).json()
        assert picked['payload']['model'] == model and picked['payload']['reasoning'] == {'effort': 'low'}
    assert json.loads(settings_file.read_text())['reasoning_effort'] == '', 'saved settings are untouched'


def test_openai_answer_lists_cited_web_links_and_counts_searches_and_opened_pages(settings_file, paper):
    openai_selected(settings_file)
    preview = ask(paper, web=True).json()
    notes = [citation('https://doi.org/10.1000/x', 'DOI [record]'), citation('https://doi.org/10.1000/x', 'duplicate'),
             citation('javascript:alert(1)', 'not a web address'), {'type': 'file_citation', 'file_id': 'f'}]
    notes += [citation('https://site%d.example/' % i, 'Site %d' % i) for i in range(12)]
    output = [{'type': 'reasoning', 'id': 'rs_1', 'summary': []}, search_call(query='10.1000/x', sources=[{'type': 'url', 'url': 'https://found.example/'}]),
              search_call(query='second'), search_call('open_page', url='https://doi.org/10.1000/x'), search_call('find_in_page', url='https://doi.org/10.1000/x', pattern='DOI'),
              message('论文第 2 页给出的 DOI 已登记 [第 2 页]（doi.org）。', notes)]
    result, session, transport = run(preview['token'], [responses_reply(output)])
    assert result.status_code == 200, result.text
    assert session.post.call_count == 1
    call = session.post.call_args
    assert call.args[0] == OPENAI + '/responses' and call.kwargs['json'] == preview['payload']
    assert call.kwargs['headers'] == {'Authorization': 'Bearer ' + OPENAI_KEY}
    assert transport.call_args.kwargs['timeout'] == service.web_model_timeout(preview['budget']['input_tokens'])
    body = result.json()
    content = body['content']
    assert body['partial'] is False and content.startswith('论文第 2 页给出的 DOI 已登记 [第 2 页]（doi.org）。\n\n### 来源\n\n1. [DOI \\[record\\]](https://doi.org/10.1000/x)\n2. [Site 0]')
    assert 'javascript' not in content and 'found.example' not in content, 'cited links win over the pages found'
    assert '10. [Site 8](https://site8.example/)' in content and 'site9' not in content, 'at most 10 links'
    assert content.endswith('> 回答依据：GPT-6.1 Terra · Medium · 已发送 5/6 页，第 4 页无可提取文字 · 联网搜索 2 次，读取网页 1 次')


def test_openai_without_a_search_says_zero_and_uncited_calls_are_the_fallback(settings_file, paper):
    openai_selected(settings_file)
    preview = ask(paper, web=True).json()
    result, _, _ = run(preview['token'], [responses_reply([message('无需搜索即可回答 [第 1 页]。')])])
    assert result.status_code == 200, result.text
    content = result.json()['content']
    assert '### 来源' not in content and content.endswith(' · 联网搜索 0 次')
    usage = web_usage('openai', responses_body([search_call(sources=[{'type': 'url', 'url': 'https://a.example/1'}, 'junk']),
                                                search_call('open_page', url='https://b.example/2'), search_call(status='failed'),
                                                {'type': 'web_search_call', 'id': 'ws_x', 'status': 'completed'}, 'junk', message('x')]))
    assert (usage['searches'], usage['reads'], usage['cited'], usage['errors']) == (3, 1, False, ['failed'])
    assert usage['sources'] == [('https://a.example/1', 'https://a.example/1'), ('https://b.example/2', 'https://b.example/2')]
    assert assistant.web_answer_section(usage).startswith('\n\n### 来源（检索结果，回答未逐条引用）')
    assert web_usage('openai', {})['searches'] == 0 and web_usage('openai', {'output': None})['sources'] == []


@pytest.mark.parametrize('reply,expected', [
    (responses_body([], status='failed', error={'code': 'server_error', 'message': 'search failed ' + OPENAI_KEY}), '生成回答时返回错误：search failed'),
    (responses_body([], status='failed'), '生成回答时返回错误'),
    (responses_body([message('部分')], status='incomplete', incomplete_details={'reason': 'content_filter'}), '回答未完成（content_filter）'),
    (responses_body([search_call()], status='incomplete', incomplete_details={'reason': 'max_output_tokens'}), '用完了输出上限'),
    (responses_body([{'type': 'message', 'role': 'assistant', 'content': [{'type': 'refusal', 'refusal': 'no'}]}]), 'OpenAI 拒绝了这个请求'),
    (responses_body([search_call()]), '格式不符合所选服务的接口（OpenAI Responses API）'),
    ({'choices': [{'message': {'content': 'a Chat Completions body'}}]}, '格式不符合所选服务的接口（OpenAI Responses API）')])
def test_openai_failures_are_reported_and_nothing_is_saved(settings_file, paper, reply, expected):
    openai_selected(settings_file)
    preview = ask(paper, web=True).json()
    before = len(client.get(f"/api/papers/{paper['id']}/chats").json())
    result, session, _ = run(preview['token'], [httpx.Response(200, request=httpx.Request('POST', OPENAI + '/responses'), json=reply)])
    assert result.status_code == 502 and expected in result.json()['detail'] and OPENAI_KEY not in result.text
    assert session.post.call_count == 1 and len(client.get(f"/api/papers/{paper['id']}/chats").json()) == before


def test_openai_http_errors_keep_their_categories(settings_file, paper):
    openai_selected(settings_file)
    preview = ask(paper, web=True).json()
    error = {'error': {'message': "Tool 'web_search' is not supported with this model.", 'type': 'invalid_request_error', 'code': None}}
    result, session, _ = run(preview['token'], [httpx.Response(400, request=httpx.Request('POST', OPENAI + '/responses'), json=error)])
    detail = result.json()['detail']
    assert result.status_code == 502 and 'HTTP 400' in detail and 'is not supported with this model' in detail and '指定模型不可用' in detail
    assert session.post.call_count == 1, 'never resent, never another model'


def test_openai_truncated_answer_is_kept_and_marked(settings_file, paper):
    openai_selected(settings_file)
    preview = ask(paper, web=True).json()
    cut = responses_reply([search_call(), message('写到一半', [citation('https://doi.org/10.1000/x', 'DOI')])], status='incomplete',
                          incomplete_details={'reason': 'max_output_tokens'})
    result, _, _ = run(preview['token'], [cut])
    assert result.status_code == 200, result.text
    body = result.json()
    assert body['partial'] is True and body['content'].startswith('写到一半' + service.TRUNCATED_NOTE + '\n\n### 来源\n\n1. [DOI]')
    assert body['content'].endswith(' · 联网搜索 1 次')


def test_openai_web_question_is_planned_within_the_128k_search_window_and_summaries_carry_no_tools(settings_file, paper):
    pages_text(paper, 8000)
    openai_selected(settings_file)
    off = ask(paper).json()
    assert off['budget']['window'] == 922000 and 'compaction' not in off, 'without web search the whole paper fits'
    on = ask(paper, web=True).json()
    assert on['budget']['window'] == 128000 and on['budget']['window_source'] == assistant.WEB_WINDOW_SOURCE
    assert on['compaction']['kind'] == 'paper'
    count = on['compaction']['requests']
    summary = httpx.Response(200, request=httpx.Request('POST', OPENAI + '/chat/completions'),
                             json={'choices': [{'message': {'content': '摘要 [第 1 页]'}, 'finish_reason': 'stop'}]})
    result, session, _ = run(on['token'], [summary] * (count - 1) + [responses_reply([search_call(), message('回答 [第 1 页]')])])
    assert result.status_code == 200, result.text
    calls = session.post.call_args_list
    assert [c.args[0] for c in calls] == [OPENAI + '/chat/completions'] * (count - 1) + [OPENAI + '/responses']
    for c in calls[:-1]:
        assert 'tools' not in c.kwargs['json'] and c.kwargs['json']['reasoning_effort'] == 'medium'
    final = calls[-1].kwargs['json']
    assert final['tools'] == [{'type': 'web_search'}] and final['reasoning'] == {'effort': 'medium'}
    assert assistant.WEB_SYSTEM in final['instructions'] and 'messages' not in final
    content = result.json()['content']
    assert '全文' not in content.splitlines()[-1] and content.endswith(' · 联网搜索 1 次')


def test_openai_web_question_is_not_streamed_and_cancel_saves_nothing(settings_file, paper):
    openai_selected(settings_file)
    preview = ask(paper, web=True).json()
    item = backend.ctx.previews.pop(preview['token'])
    before = len(client.get(f"/api/papers/{paper['id']}/chats").json())

    async def scenario():
        async def post(*args, **kwargs):
            await asyncio.sleep(30)
        with patch.object(httpx, 'AsyncClient') as transport:
            session = AsyncMock()
            session.post.side_effect = post
            transport.return_value.__aenter__.return_value = session
            task = asyncio.ensure_future(asking.run_question(backend.ctx, item, preview['token'], 'run-openai-web-cancel'))
            for _ in range(200):
                await asyncio.sleep(0.01)
                view = asking.progress(backend.ctx, 'run-openai-web-cancel')
                if view and view['final_sent'] and session.post.call_count:
                    break
            assert asking.cancel(backend.ctx, 'run-openai-web-cancel') is not None
            with pytest.raises(Conflict) as raised:
                await task
        return str(raised.value), session
    message_text, session = asyncio.run(scenario())
    assert '服务可能仍会处理并计费' in message_text
    assert session.post.call_args.args[0] == OPENAI + '/responses' and 'stream' not in session.post.call_args.kwargs['json']
    assert not session.stream.called, 'a web-search answer is read whole, never streamed'
    assert len(client.get(f"/api/papers/{paper['id']}/chats").json()) == before


def test_responses_answer_joins_message_texts():
    from backend.translation.transports import responses_answer
    assert responses_answer(responses_body([message('一'), search_call(), message('二')])) == ('一\n\n二', False)
