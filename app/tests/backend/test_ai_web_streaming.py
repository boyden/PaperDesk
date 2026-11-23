"""HOF-20261123-001 (PD-AI-001 联网时的流式回答): with 联网搜索 on, a watched question's answer streams from OpenAI
(Responses API events) and Claude (Messages API with the server web search tool, pause_turn continued as before);
a running search is a state, never text; the saved answer is the same as the non-streamed one (sources, counts,
notes, usage); a stop or a break keeps the text received as an unfinished answer. DeepSeek's web answers are not
streamed (its docs could not confirm it) and the run says so. Web off is unchanged.

Mocked transports only (httpx.MockTransport with chunked SSE bodies, or AsyncMock posts); synthetic keys; nothing
reaches a network."""
import asyncio
import json

import httpx

from test_core_api import client
from test_ai_full_text_budget import ask, paper, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from test_cloud_services_and_direct_ask import CLAUDE, claude_response, run
from test_ai_streaming import OPENAI, Service, _stop_scenario, chats, claude, deepseek, openai, run_with, split_bytes, sse
from test_ai_web_search import citation, message, responses_body, responses_reply, search_blocks, search_call
from backend import app as backend
from backend.translation import asking, service


def event(kind, **fields):
    """One Responses API SSE event (event name and `type` the same, as documented)."""
    return kind, {'type': kind, **fields}


def text_deltas(text, index, size=4):
    return [event('response.output_text.delta', output_index=index, content_index=0, item_id='msg_%d' % index, delta=text[i:i + size])
            for i in range(0, len(text), size)]


def block_start(index, block):
    return 'content_block_start', {'type': 'content_block_start', 'index': index, 'content_block': block}


def block_delta(index, delta):
    return 'content_block_delta', {'type': 'content_block_delta', 'index': index, 'delta': delta}


def block_stop(index):
    return 'content_block_stop', {'type': 'content_block_stop', 'index': index}


def message_end(stop='end_turn', **extra):
    return [('message_delta', {'type': 'message_delta', 'delta': {'stop_reason': stop, 'stop_sequence': None, **extra},
                               'usage': {'output_tokens': 50, 'server_tool_use': {'web_search_requests': 1}}}),
            ('message_stop', {'type': 'message_stop'})]


def watched(events, run_id, seen, gate_before=None):
    """A chunked SSE body that records the run's view after every chunk; with `gate_before` (an event type) it also
    records the view just before that event is sent, to show the text arrived before the end."""
    async def body():
        for name, data in events:
            if gate_before and data.get('type') == gate_before:
                seen.append(('before-end', asking.progress(backend.ctx, run_id, 0)))
            for piece in split_bytes(sse((name, data)), 23):
                yield piece
                view = asking.progress(backend.ctx, run_id, 0)
                if view:
                    seen.append((data.get('type'), view))
    return body()


# OpenAI Responses API --------------------------------------------------------------------------------------------------

DOI = 'https://doi.org/10.1000/x'
ANSWER = '该 DOI 已在 doi.org 登记 [第 2 页]，指向预印本。'


def openai_search_events(answer=ANSWER):
    search = search_call(query='10.1000/x', sources=[{'type': 'url', 'url': 'https://found.example/'}])
    opened = search_call('open_page', url=DOI)
    done = message(answer, [citation(DOI, 'DOI record')])
    final = responses_body([{'type': 'reasoning', 'id': 'rs_1', 'summary': []}, search, opened, done])
    return [event('response.created', response={**final, 'status': 'in_progress', 'output': []}),
            event('response.output_item.added', output_index=0, item={'type': 'reasoning', 'id': 'rs_1', 'summary': []}),
            event('response.reasoning_summary_text.delta', output_index=0, summary_index=0, delta='想一想'),
            event('response.output_item.done', output_index=0, item={'type': 'reasoning', 'id': 'rs_1', 'summary': []}),
            event('response.output_item.added', output_index=1, item={'type': 'web_search_call', 'id': 'ws_search', 'status': 'in_progress'}),
            event('response.web_search_call.in_progress', output_index=1, item_id='ws_search'),
            event('response.web_search_call.searching', output_index=1, item_id='ws_search'),
            event('response.web_search_call.completed', output_index=1, item_id='ws_search'),
            event('response.output_item.done', output_index=1, item=search),
            event('response.output_item.added', output_index=2, item={'type': 'web_search_call', 'id': 'ws_open_page', 'status': 'in_progress'}),
            event('response.web_search_call.completed', output_index=2, item_id='ws_open_page'),
            event('response.output_item.done', output_index=2, item=opened),
            event('response.output_item.added', output_index=3, item={'type': 'message', 'id': 'msg_3', 'status': 'in_progress', 'role': 'assistant', 'content': []}),
            *text_deltas(answer, 3),
            event('response.output_text.annotation.added', output_index=3, content_index=0, annotation_index=0, annotation=citation(DOI, 'DOI record')),
            event('response.output_item.done', output_index=3, item=done),
            event('response.completed', response=final)], final


def test_openai_web_answer_streams_with_search_state_and_saves_exactly_the_non_streamed_answer(settings_file, paper):
    openai(settings_file)
    preview = ask(paper, web=True).json()
    events, final = openai_search_events()
    seen = []
    service_mock = Service(lambda request: (200, 'text/event-stream', watched(events, 'run-oweb-1', seen, gate_before='response.completed')))
    result = run_with(preview['token'], service_mock, 'run-oweb-1')
    assert result.status_code == 200, result.text
    assert len(service_mock.requests) == 1, 'one request, never repeated'
    sent = service_mock.requests[0]
    assert sent['url'] == OPENAI + '/responses' and sent['json'] == {**preview['payload'], 'stream': True}
    assert sent['json']['tools'] == [{'type': 'web_search'}] and sent['json']['model'] == 'gpt-6.1-terra', 'no switch of model or tools'
    # Real states only: thinking while reasoning, searching while the search runs, then the text as it arrives.
    states = {kind: view for kind, view in seen}
    assert states['response.reasoning_summary_text.delta']['thinking'] is True and states['response.reasoning_summary_text.delta']['text'] == ''
    assert states['response.web_search_call.searching']['searching'] is True
    assert states['response.web_search_call.completed']['searching'] is False
    assert all(view['streamed'] is True for _, view in seen if view)
    growing = [view['text'] for kind, view in seen if kind == 'response.output_text.delta']
    assert any(0 < len(t) < len(ANSWER) for t in growing) and growing[-1] == ANSWER
    before_end = dict(seen)['before-end']
    assert before_end['text'] == ANSWER, 'the whole text was shown before the stream ended'
    assert not any('想一想' in view['text'] for _, view in seen), 'reasoning is never answer text'
    # The saved answer is exactly what the non-streamed path saves for the same final response.
    content = result.json()['content']
    whole = ask(paper, web=True).json()
    expected, _, _ = run(whole['token'], [httpx.Response(200, request=httpx.Request('POST', OPENAI + '/responses'), json=final)])
    assert expected.status_code == 200 and content == expected.json()['content']
    assert content.startswith(ANSWER + '\n\n### 来源\n\n1. [DOI record](https://doi.org/10.1000/x)\n\n> 回答依据：GPT-6.1 Terra · Medium · ')
    assert content.endswith(' · 联网搜索 1 次，读取网页 1 次')
    assert [(r['role'], r['kind']) for r in chats(paper)] == [('user', 'ai'), ('assistant', 'ai')] * 2


def test_openai_web_answer_without_a_search_still_streams_and_reads_items_when_the_end_has_no_output(settings_file, paper):
    openai(settings_file)
    preview = ask(paper, web=True).json()
    first, second = '先说结论 [第 1 页]。', '再补充一句。'
    events = [event('response.output_item.added', output_index=0, item={'type': 'message', 'id': 'msg_0', 'role': 'assistant', 'content': []}),
              *text_deltas(first, 0),
              event('response.output_item.added', output_index=1, item={'type': 'message', 'id': 'msg_1', 'role': 'assistant', 'content': []}),
              *text_deltas(second, 1),
              # A terminal event whose response carries no output: the streamed items are read instead.
              event('response.completed', response=responses_body([]))]
    seen = []
    result = run_with(preview['token'], Service(lambda r: (200, 'text/event-stream', watched(events, 'run-oweb-2', seen))), 'run-oweb-2')
    assert result.status_code == 200, result.text
    joined = first + '\n\n' + second
    assert seen[-1][1]['text'] == joined, 'the live text joins two message items like the saved answer'
    assert all(view['searching'] is False for _, view in seen)
    content = result.json()['content']
    assert content.startswith(joined + '\n\n> 回答依据：') and '### 来源' not in content and content.endswith(' · 联网搜索 0 次')


def test_openai_failed_search_call_is_reported_like_the_non_streamed_answer(settings_file, paper):
    openai(settings_file)
    preview = ask(paper, web=True).json()
    failed = search_call(status='failed')
    final = responses_body([failed, message('搜索失败，仅依据论文回答 [第 1 页]。')])
    events = [event('response.output_item.added', output_index=0, item={'type': 'web_search_call', 'id': 'ws_search', 'status': 'in_progress'}),
              event('response.web_search_call.searching', output_index=0, item_id='ws_search'),
              event('response.output_item.done', output_index=0, item=failed),
              *text_deltas('搜索失败，仅依据论文回答 [第 1 页]。', 1),
              event('response.completed', response=final)]
    seen = []
    result = run_with(preview['token'], Service(lambda r: (200, 'text/event-stream', watched(events, 'run-oweb-3', seen))), 'run-oweb-3')
    assert result.status_code == 200, result.text
    assert [v['searching'] for k, v in seen if k == 'response.output_item.done'][-1] is False, 'a failed call ends the search state'
    whole = ask(paper, web=True).json()
    expected, _, _ = run(whole['token'], [responses_reply([failed, message('搜索失败，仅依据论文回答 [第 1 页]。')])])
    assert result.json()['content'] == expected.json()['content']
    assert '- 搜索出错：failed' in result.json()['content'] and result.json()['content'].endswith(' · 联网搜索 1 次')


def test_openai_error_event_mid_stream_keeps_the_text_unfinished_and_response_failed_saves_nothing(settings_file, paper):
    openai(settings_file)
    events = [*text_deltas('已经写到 [第 2 页]', 0), event('error', code='server_error', message='The server had an error', param=None)]
    result = run_with(ask(paper, web=True).json()['token'], Service(lambda r: (200, 'text/event-stream', [sse(*events)])), 'run-oweb-4')
    assert result.status_code == 502 and '模型服务在生成回答时返回错误：The server had an error' in result.json()['detail']
    rows = chats(paper)
    assert [(r['role'], r['kind']) for r in rows] == [('user', 'ai_unfinished'), ('assistant', 'ai_unfinished')]
    assert rows[1]['content'].startswith('已经写到 [第 2 页]\n\n> 回答未完成：模型服务在生成回答时返回错误')
    assert '### 来源' not in rows[1]['content'] and '\n\n> 回答依据：GPT-6.1 Terra · Medium · ' in rows[1]['content']
    # response.failed before any text: the provider's error, nothing saved.
    failed = event('response.failed', response=responses_body([], status='failed', error={'code': 'server_error', 'message': 'search failed'}))
    result = run_with(ask(paper, web=True).json()['token'], Service(lambda r: (200, 'text/event-stream', [sse(failed)])), 'run-oweb-5')
    assert result.status_code == 502 and '生成回答时返回错误：search failed' in result.json()['detail'] and len(chats(paper)) == 2
    # A stream that just stops is a lost connection, as without web search.
    result = run_with(ask(paper, web=True).json()['token'], Service(lambda r: (200, 'text/event-stream', [sse(*text_deltas('半句', 0))])), 'run-oweb-6')
    assert result.status_code == 502 and '在回答完成前断开了连接' in result.json()['detail']
    assert chats(paper)[-1]['content'].startswith('半句\n\n> 回答未完成：')


def test_openai_incomplete_at_the_output_limit_is_a_saved_truncated_answer(settings_file, paper):
    openai(settings_file)
    preview = ask(paper, web=True).json()
    events = [event('response.output_item.added', output_index=0, item={'type': 'web_search_call', 'id': 'ws_search', 'status': 'in_progress'}),
              event('response.output_item.done', output_index=0, item=search_call()),
              *text_deltas('写到一半', 1),
              event('response.output_text.annotation.added', output_index=1, content_index=0, annotation_index=0, annotation=citation(DOI, 'DOI')),
              event('response.incomplete', response=responses_body([], status='incomplete', incomplete_details={'reason': 'max_output_tokens'}))]
    result = run_with(preview['token'], Service(lambda r: (200, 'text/event-stream', [sse(*events)])), 'run-oweb-7')
    assert result.status_code == 200, result.text
    body = result.json()
    assert body['partial'] is True and body['content'].startswith('写到一半' + service.TRUNCATED_NOTE + '\n\n### 来源\n\n1. [DOI](https://doi.org/10.1000/x)')
    assert body['content'].endswith(' · 联网搜索 1 次')
    # Another incomplete reason is the same error as the non-streamed answer; the text so far is kept unfinished.
    other = [*text_deltas('部分', 0), event('response.incomplete', response=responses_body([], status='incomplete', incomplete_details={'reason': 'content_filter'}))]
    result = run_with(ask(paper, web=True).json()['token'], Service(lambda r: (200, 'text/event-stream', [sse(*other)])), 'run-oweb-8')
    assert result.status_code == 502 and '回答未完成（content_filter）' in result.json()['detail']
    assert chats(paper)[-1]['content'].startswith('部分\n\n> 回答未完成：')


def test_openai_web_stop_keeps_the_shown_text_as_unfinished(settings_file, paper):
    openai(settings_file)
    preview = ask(paper, web=True).json()
    item = backend.ctx.previews.pop(preview['token'])
    message_text, service_mock = asyncio.run(_stop_scenario(item, preview['token'], 'run-oweb-stop', [sse(*text_deltas('停止前的内容', 0))],
                                                            lambda view: view['text'] == '停止前的内容'))
    assert '已停止：已显示的部分已保存并标为未完成' in message_text and len(service_mock.requests) == 1
    assert service_mock.requests[0]['json']['stream'] is True and service_mock.requests[0]['url'] == OPENAI + '/responses'
    rows = chats(paper)
    assert [r['kind'] for r in rows] == ['ai_unfinished', 'ai_unfinished']
    assert rows[1]['content'].startswith('停止前的内容\n\n> 回答未完成：已停止生成，未自动重发。')
    # Stopped while only searching: nothing to keep, nothing saved, the honest "may still be billed" message.
    preview = ask(paper, web=True).json()
    item = backend.ctx.previews.pop(preview['token'])
    message_text, _ = asyncio.run(_stop_scenario(item, preview['token'], 'run-oweb-stop-2',
                                                 [sse(event('response.web_search_call.searching', output_index=0, item_id='ws'))],
                                                 lambda view: view['searching']))
    assert '已取消等待：问题已发给模型' in message_text and len(chats(paper)) == 2


# Claude Messages API with the server web search tool -----------------------------------------------------------------

def claude_search_events(query='10.1000/x DOI', start=0, results=None):
    """A server_tool_use block with its input streamed in pieces, then its result block, whole."""
    blocks = search_blocks(query, results)
    use = {k: v for k, v in blocks[0].items() if k != 'input'}
    raw = json.dumps(blocks[0]['input'], ensure_ascii=False)
    return [block_start(start, {**use, 'input': {}}), block_delta(start, {'type': 'input_json_delta', 'partial_json': ''}),
            block_delta(start, {'type': 'input_json_delta', 'partial_json': raw[:5]}), block_delta(start, {'type': 'input_json_delta', 'partial_json': raw[5:]}),
            block_stop(start), block_start(start + 1, blocks[1]), block_stop(start + 1)], blocks


def claude_text_events(index, text, citations=()):
    events = [block_start(index, {'type': 'text', 'text': ''})]
    events += [block_delta(index, {'type': 'text_delta', 'text': text[i:i + 3]}) for i in range(0, len(text), 3)]
    events += [block_delta(index, {'type': 'citations_delta', 'citation': c}) for c in citations]
    return events + [block_stop(index)]


def test_claude_web_answer_streams_citations_and_saves_exactly_the_non_streamed_answer(settings_file, paper):
    claude(settings_file)
    preview = ask(paper, web=True).json()
    cite = {'type': 'web_search_result_location', 'url': 'https://www.biorxiv.org/x', 'title': 'bioRxiv', 'cited_text': '...', 'encrypted_index': 'i'}
    search, blocks = claude_search_events()
    events = [('message_start', {'type': 'message_start', 'message': {'id': 'msg_1', 'type': 'message', 'role': 'assistant', 'content': [], 'usage': {'input_tokens': 9}}}),
              *claude_text_events(0, '我先查一下。'), *[(n, {**d, 'index': d['index'] + 1}) for n, d in search],
              ('ping', {'type': 'ping'}),
              *claude_text_events(3, '该 DOI 指向 bioRxiv 预印本，'), *claude_text_events(4, '尚未见正式发表记录。', [cite]), *message_end()]
    seen = []
    service_mock = Service(lambda request: (200, 'text/event-stream', watched(events, 'run-cweb-1', seen, gate_before='message_delta')))
    result = run_with(preview['token'], service_mock, 'run-cweb-1')
    assert result.status_code == 200, result.text
    assert len(service_mock.requests) == 1 and service_mock.requests[0]['json'] == {**preview['payload'], 'stream': True}
    assert service_mock.requests[0]['url'] == CLAUDE + '/messages'
    searching = [view['searching'] for kind, view in seen if kind == 'content_block_start']
    assert True in searching and searching[-1] is False, 'searching only while the search block is open'
    answer = '我先查一下。该 DOI 指向 bioRxiv 预印本，尚未见正式发表记录。'
    assert dict(seen)['before-end']['text'] == answer
    content = result.json()['content']
    whole = ask(paper, web=True).json()
    final = [{'type': 'text', 'text': '我先查一下。'}, *blocks, {'type': 'text', 'text': '该 DOI 指向 bioRxiv 预印本，'},
             {'type': 'text', 'text': '尚未见正式发表记录。', 'citations': [cite]}]
    expected, _, _ = run(whole['token'], [claude_response(final)])
    assert content == expected.json()['content']
    assert content.startswith(answer + '\n\n### 来源\n\n1. [bioRxiv](https://www.biorxiv.org/x)\n\n> ') and content.endswith(' · 联网搜索 1 次')


def test_claude_web_pause_turn_is_continued_with_the_rebuilt_content_as_before(settings_file, paper):
    claude(settings_file)
    preview = ask(paper, web=True).json()
    first_events, first_blocks = claude_search_events('first')
    second_events, second_blocks = claude_search_events('second', results=[])
    thinking = [block_start(0, {'type': 'thinking', 'thinking': ''}), block_delta(0, {'type': 'thinking_delta', 'thinking': '想'}),
                block_delta(0, {'type': 'signature_delta', 'signature': 'sig'}), block_stop(0)]
    shifted = [(n, {**d, 'index': d['index'] + 1}) for n, d in first_events]
    replies = [[*thinking, *shifted, *message_end('pause_turn')],
               [*second_events, *message_end('pause_turn')],
               [*claude_text_events(0, '最终回答', [{'url': DOI, 'title': 'DOI record'}]), *message_end()]]
    service_mock = Service(lambda request: (200, 'text/event-stream', [sse(*replies[len(service_mock.requests) - 1])]))
    result = run_with(preview['token'], service_mock, 'run-cweb-2')
    assert result.status_code == 200, result.text
    calls = [r['json'] for r in service_mock.requests]
    assert len(calls) == 3 and calls[0] == {**preview['payload'], 'stream': True} and all(c['stream'] is True for c in calls)
    first = [{'type': 'thinking', 'thinking': '想', 'signature': 'sig'}, *first_blocks]
    assert calls[1]['messages'] == preview['payload']['messages'] + [{'role': 'assistant', 'content': first}], 'sent back exactly as received'
    assert calls[2]['messages'] == preview['payload']['messages'] + [{'role': 'assistant', 'content': first}, {'role': 'assistant', 'content': second_blocks}]
    assert all(c['tools'] == preview['payload']['tools'] and c['system'] == preview['payload']['system'] for c in calls)
    body = result.json()
    assert body['partial'] is False and body['content'].startswith('最终回答\n\n### 来源\n\n1. [DOI record]') and body['content'].endswith(' · 联网搜索 2 次')


def test_claude_web_error_event_keeps_the_text_unfinished(settings_file, paper):
    claude(settings_file)
    search, _ = claude_search_events()
    events = [*claude_text_events(0, '已经说到 [第 2 页]'), *[(n, {**d, 'index': d['index'] + 1}) for n, d in search],
              ('error', {'type': 'error', 'error': {'type': 'overloaded_error', 'message': 'Overloaded'}})]
    service_mock = Service(lambda r: (200, 'text/event-stream', [sse(*events)]))
    result = run_with(ask(paper, web=True).json()['token'], service_mock, 'run-cweb-3')
    assert result.status_code == 502 and '模型服务在生成回答时返回错误：Overloaded' in result.json()['detail'] and len(service_mock.requests) == 1
    rows = chats(paper)
    assert [(r['role'], r['kind']) for r in rows] == [('user', 'ai_unfinished'), ('assistant', 'ai_unfinished')]
    assert rows[1]['content'].startswith('已经说到 [第 2 页]\n\n> 回答未完成：模型服务在生成回答时返回错误：Overloaded')


def test_claude_web_off_streams_exactly_as_before(settings_file, paper):
    claude(settings_file)
    preview = ask(paper).json()
    service_mock = Service(lambda r: (200, 'text/event-stream', [sse(*claude_text_events(0, '离线回答'), *message_end())]))
    result = run_with(preview['token'], service_mock, 'run-cweb-off')
    assert result.status_code == 200 and service_mock.requests[0]['json'] == {**preview['payload'], 'stream': True}
    assert 'tools' not in service_mock.requests[0]['json'] and '联网搜索' not in result.json()['content'] and '### 来源' not in result.json()['content']


# DeepSeek ---------------------------------------------------------------------------------------------------------------

def test_deepseek_web_answer_is_read_whole_and_the_run_says_it_is_not_streamed(settings_file, paper):
    deepseek(settings_file)
    preview = ask(paper, web=True).json()
    views = []
    body = json.dumps({'choices': [{'message': {'role': 'assistant', 'content': '整段回答'}, 'finish_reason': 'stop'}],
                       'usage': {'server_tool_use': {'tool_search': 1}}}).encode()

    def reply(request):
        async def whole():
            views.append(asking.progress(backend.ctx, 'run-dweb-1', 0))
            yield body
        return 200, 'application/json', whole()
    service_mock = Service(reply)
    result = run_with(preview['token'], service_mock, 'run-dweb-1')
    assert result.status_code == 200, result.text
    assert 'stream' not in service_mock.requests[0]['json'] and service_mock.requests[0]['json'] == preview['payload']
    assert views and views[0]['streamed'] is False and views[0]['final_sent'] is True
    assert result.json()['content'].startswith('整段回答') and result.json()['content'].endswith(' · 联网搜索 1 次')
