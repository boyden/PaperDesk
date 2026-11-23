"""Streamed answers of ordinary assistant questions (PD-AI-001 回答流式显示, HOF-20261122-024; 联网时的流式回答,
HOF-20261123-001).

The final answer request of a question the web watches (a run with a run_id, asking.py) is sent with `stream: true`
when its service streams in a documented way, and the text is handed to the run as it arrives; thinking is reported
only as a state, never as answer text. Everything else keeps waiting for the whole response (service.send_unit):
compaction summaries, figure questions, translations, "其他服务" (an unknown OpenAI-compatible service may reject
`stream`) and Ollama reached through /v1.

Web-search questions (web_response): the response is rebuilt from the events into the shape of the non-streamed one,
so service.send_web_unit reads it with the same parsers (responses_answer / model_answer, web_usage: sources, search
counts, errors, truncation, refusal) and continues a Claude pause_turn the same way; a search the stream reports as
running is a state (sink.on_search), never text.
- DeepSeek Chat Completions with deepseek_web_search / deepseek_read_url (api-docs.deepseek.com guides/web_tools.md,
  read 2026-11-23: "Chat Completions API" Output / Streaming / Usage, "Streaming", "Generation Failures"): the usual
  chunks; delta.content is the answer text, delta.reasoning_content the thinking of all steps (a state only). The
  choice-level extension `server_tool_event` (at most one per chunk) reports the calls: call_started (the call with
  its action) turns the searching state on, call_completed off; step_reasoning_done closes a step's thinking (not
  shown). Every call kind counts as searching (search, deep_search, image searches, read_link, and open_page /
  find_in_page inside a deep search), as OpenAI's open_page / find_in_page calls do. The complete server_tool_calls
  and annotations arrive once, in the delta of the last chunk with finish_reason; `usage` (with server_tool_use) is
  read from whichever chunk carries it. finish_reason "content_filter" means content review refused: the non-streamed
  content is then "" and so is the rebuilt one (service.send_web_unit reports both as a refusal). A generation
  failure ends with a chunk carrying `error` and empty choices, and no [DONE] (ModelBodyError); ": keep-alive"
  comments are skipped.
- OpenAI Responses API (developers.openai.com api/reference/resources/responses/streaming-events and guides/
  tools-web-search, read 2026-11-23; the guide streams a web_search request): SSE events with a `type`;
  response.output_text.delta (output_index, content_index, delta) is the answer text; response.output_item.added /
  .done carry each output item (reasoning, web_search_call, message); response.web_search_call.in_progress /
  .searching / .completed mark a running search; response.output_text.annotation.added adds a url_citation;
  response.completed / response.incomplete / response.failed end the stream with the whole Response object
  (`response`); `error` (code, message) is an error. No [DONE] line is documented. The answer joins the texts of
  message items with a blank line, as responses_answer does, so the streamed text equals the saved one.
- Claude Messages API with the server web search tool (platform.claude.com build-with-claude/streaming, citations
  "Streaming support" and agents-and-tools/tool-use/web-search-tool "Streaming", read 2026-11-23): the usual events;
  server_tool_use blocks stream their input as input_json_delta; a web_search_tool_result block arrives whole in its
  content_block_start; citations arrive as citations_delta (delta.citation) on the current text block; a paused turn
  ends with stop_reason "pause_turn" and is sent back unchanged (the blocks rebuilt here, input parsed at
  content_block_stop, thinking and signature kept).

Protocols (plain HTTP, no SDK):
- OpenAI Chat Completions (developers.openai.com API reference, chat streaming events, read 2026-11-22) and DeepSeek
  (OpenAI-compatible; its pages reset the connection on 2026-11-22, so the DeepSeek specifics are not verified
  against its docs): SSE `data: {chat.completion.chunk}` lines ending with `data: [DONE]`; the answer is
  choices[0].delta.content, `finish_reason` "length" means the output limit was reached. DeepSeek's thinking mode
  sends delta.reasoning_content first: shown only as "thinking". SSE comment lines (": keep-alive") are skipped.
  No stream_options: the usage chunk is not needed (a chunk with empty `choices` is accepted anyway; a DeepSeek web
  answer reads `usage` from whichever chunk carries it).
- Claude Messages API (Anthropic's API reference as bundled, streaming section): SSE events message_start,
  content_block_start/delta/stop, message_delta (stop_reason), message_stop, ping, error. Only text_delta of text
  blocks is answer text; thinking blocks and thinking/signature deltas are "thinking". stop_reason "refusal" is a
  refusal, "max_tokens" a truncation, as in transports.model_answer.
- Ollama native /api/chat (docs.ollama.com api/chat, api/streaming, api/errors): NDJSON lines with message.content
  (message.thinking when thinking), the last with done: true and done_reason; an error after the stream started is a
  line with `error` (the status stays 200).

Every stream must end the documented way ([DONE] / a finish_reason, message_stop / a stop_reason, done: true);
a stream that just stops is a lost connection (httpx.RemoteProtocolError, shown by service.request_failure). An error
event becomes ModelBodyError, a chunk that is not JSON a ValueError, exactly like the non-streamed paths. Events after
the end are ignored. Bytes are decoded incrementally, so a character split across network chunks is never broken.
A service that answers a streamed request with one JSON body is read as a whole response."""
import codecs
import json

import httpx

from backend.translation.transports import (ModelBodyError, ModelOutputExhausted, ModelRefused, model_answer, model_endpoint,
                                           model_headers, model_protocol, responses_web)

# Services whose final answer is streamed (besides local Ollama's native /api/chat).
STREAMED_PROVIDERS = ('openai', 'deepseek', 'claude')


def can_stream(settings, unit, web=False):
    """Whether this answer request is streamed: an ordinary answer to OpenAI, DeepSeek, Claude, or to Ollama's native
    /api/chat; a web-search answer to Claude (server web search), OpenAI (Responses API) or DeepSeek (Chat Completions
    web tools); never to another service."""
    if unit.get('kind') != 'model_single':
        return False
    provider = settings.get('provider')
    if web:
        return provider in STREAMED_PROVIDERS
    return unit.get('transport') == 'ollama' or provider in STREAMED_PROVIDERS


async def lines(response):
    """The response body as text lines (without line ends), decoded as UTF-8 across chunk boundaries."""
    decoder, buffer = codecs.getincrementaldecoder('utf-8')(errors='replace'), ''
    async for chunk in response.aiter_bytes():
        buffer += decoder.decode(chunk)
        *complete, buffer = buffer.split('\n')
        for line in complete:
            yield line.rstrip('\r')
    buffer += decoder.decode(b'', final=True)
    if buffer:
        yield buffer.rstrip('\r')


async def sse_events(response):
    """(event, data) of each server-sent event; comment lines are skipped, multi-line data joined with newlines."""
    event, data = '', []
    async for line in lines(response):
        if not line:
            if data:
                yield event, '\n'.join(data)
            event, data = '', []
            continue
        if line.startswith(':'):
            continue
        field, _, value = line.partition(':')
        value = value[1:] if value.startswith(' ') else value
        if field == 'event':
            event = value
        elif field == 'data':
            data.append(value)
    if data:
        yield event, '\n'.join(data)


def _error_text(error):
    if isinstance(error, dict):
        return str(error.get('message') or error.get('code') or error.get('type') or '')
    return str(error or '')


def _json(data):
    value = json.loads(data)
    if not isinstance(value, dict):
        raise ValueError('unexpected stream event')
    return value


class ChatCompletionsStream:
    """OpenAI / DeepSeek Chat Completions chunks."""

    def __init__(self, sink):
        self.sink, self.parts, self.finish, self.done = sink, [], None, False

    def feed(self, event, data):
        if data.strip() == '[DONE]':
            self.done = True
            return
        chunk = _json(data)
        if chunk.get('error'):
            raise ModelBodyError(_error_text(chunk['error']))
        for choice in chunk.get('choices') or []:
            if not isinstance(choice, dict) or choice.get('index', 0) != 0:
                continue
            delta = choice.get('delta') if isinstance(choice.get('delta'), dict) else {}
            if delta.get('reasoning_content'):
                self.sink.on_thinking()
            content = delta.get('content')
            if isinstance(content, str) and content:
                self.parts.append(content)
                self.sink.on_text(content)
            if choice.get('finish_reason'):
                self.finish = choice['finish_reason']

    def complete(self):
        return self.done or self.finish is not None

    def result(self):
        text = ''.join(self.parts)
        if not text.strip():
            if self.finish == 'length':
                raise ModelOutputExhausted('length')
            raise ValueError('empty model response')
        return text, self.finish == 'length'


class MessagesStream:
    """Claude Messages API events."""

    def __init__(self, sink):
        self.sink, self.parts, self.blocks, self.stop, self.details, self.done = sink, [], {}, None, None, False

    def feed(self, event, data):
        message = _json(data)
        kind = message.get('type') or event
        if kind == 'error':
            raise ModelBodyError(_error_text(message.get('error')))
        if kind == 'content_block_start':
            block = message.get('content_block') if isinstance(message.get('content_block'), dict) else {}
            self.blocks[message.get('index')] = block.get('type')
            if block.get('type') in {'thinking', 'redacted_thinking'}:
                self.sink.on_thinking()
        elif kind == 'content_block_delta':
            delta = message.get('delta') if isinstance(message.get('delta'), dict) else {}
            if delta.get('type') == 'text_delta' and self.blocks.get(message.get('index'), 'text') == 'text':
                text = delta.get('text')
                if isinstance(text, str) and text:
                    self.parts.append(text)
                    self.sink.on_text(text)
            elif delta.get('type') in {'thinking_delta', 'signature_delta'}:
                self.sink.on_thinking()
        elif kind == 'message_delta':
            delta = message.get('delta') if isinstance(message.get('delta'), dict) else {}
            if delta.get('stop_reason'):
                self.stop = delta['stop_reason']
                self.details = delta.get('stop_details') or message.get('stop_details')
        elif kind == 'message_stop':
            self.done = True

    def complete(self):
        return self.done or self.stop is not None

    def result(self):
        if self.stop == 'refusal':
            category = self.details.get('category') if isinstance(self.details, dict) else None
            raise ModelRefused(category if isinstance(category, str) else '')
        text = ''.join(self.parts)
        if not text.strip():
            if self.stop == 'max_tokens':
                raise ModelOutputExhausted('max_tokens')
            raise ValueError('empty model response')
        return text, self.stop == 'max_tokens'


class OllamaStream:
    """Ollama native /api/chat NDJSON lines."""

    def __init__(self, sink):
        self.sink, self.parts, self.reason, self.done = sink, [], None, False

    def feed(self, event, data):
        if not data.strip():
            return
        line = _json(data)
        if line.get('error'):
            raise ModelBodyError(_error_text(line['error']))
        message = line.get('message') if isinstance(line.get('message'), dict) else {}
        if message.get('thinking'):
            self.sink.on_thinking()
        content = message.get('content')
        if isinstance(content, str) and content:
            self.parts.append(content)
            self.sink.on_text(content)
        if line.get('done') is True:
            self.reason, self.done = line.get('done_reason'), True

    def complete(self):
        return self.done

    def result(self):
        text = ''.join(self.parts)
        if not text.strip():
            if self.reason == 'length':
                raise ModelOutputExhausted('length')
            raise ValueError('empty model response')
        return text, self.reason == 'length'


def _index(value):
    return value if isinstance(value, int) else 0


class ResponsesStream:
    """OpenAI Responses API events of a web-search question; result() is the Response object."""
    TERMINAL = {'response.completed': 'completed', 'response.incomplete': 'incomplete', 'response.failed': 'failed'}

    def __init__(self, sink):
        self.sink, self.items, self.texts, self.notes, self.searching = sink, {}, {}, {}, set()
        # Output indexes of the message items that produced text, in order (a blank line between two of them).
        self.texted, self.response, self.done = [], None, False

    def feed(self, event, data):
        message = _json(data)
        kind = message.get('type') or event
        if kind == 'error':
            raise ModelBodyError(_error_text(message.get('error') if isinstance(message.get('error'), dict) else message))
        index = _index(message.get('output_index'))
        if kind in {'response.output_item.added', 'response.output_item.done'}:
            item = message.get('item')
            if isinstance(item, dict):
                self.items[index] = item
                if item.get('type') == 'reasoning':
                    self.sink.on_thinking()
                elif item.get('type') == 'web_search_call':
                    self._search(index, kind == 'response.output_item.added' and item.get('status') not in {'completed', 'failed'})
        elif kind in {'response.web_search_call.in_progress', 'response.web_search_call.searching'}:
            self._search(index, True)
        elif kind == 'response.web_search_call.completed':
            self._search(index, False)
        elif kind.startswith('response.reasoning'):
            self.sink.on_thinking()
        elif kind == 'response.output_text.delta':
            delta = message.get('delta')
            if isinstance(delta, str) and delta:
                if index not in self.texted:
                    if self.texted:
                        self.sink.on_text('\n\n')
                    self.texted.append(index)
                key = (index, _index(message.get('content_index')))
                self.texts[key] = self.texts.get(key, '') + delta
                self.sink.on_text(delta)
        elif kind == 'response.output_text.annotation.added':
            if isinstance(message.get('annotation'), dict):
                self.notes.setdefault((index, _index(message.get('content_index'))), []).append(message['annotation'])
        elif kind in self.TERMINAL:
            response = message.get('response')
            self.response = {'status': self.TERMINAL[kind], **(response if isinstance(response, dict) else {})}
            self.done = True

    def _search(self, index, running):
        (self.searching.add if running else self.searching.discard)(index)
        self.sink.on_search(bool(self.searching))

    def complete(self):
        return self.done

    def result(self):
        """The final Response; when it carries no output, the output items as streamed (a message item without its
        done event gets the text and citations that arrived for it)."""
        response = dict(self.response or {})
        if not isinstance(response.get('output'), list) or not response['output']:
            output = []
            for index in sorted(set(self.items) | {key[0] for key in self.texts}):
                item = dict(self.items.get(index) or {'type': 'message', 'role': 'assistant', 'content': []})
                parts = item.get('content') if isinstance(item.get('content'), list) else []
                streamed = sorted(key for key in self.texts if key[0] == index)
                if item.get('type') == 'message' and streamed and not any(isinstance(p, dict) and p.get('text') for p in parts):
                    item['content'] = [{'type': 'output_text', 'text': self.texts[key], 'annotations': self.notes.get(key, [])} for key in streamed]
                output.append(item)
            response['output'] = output
        return response


class WebMessagesStream:
    """Claude Messages API events of a web-search question; result() is the Message object with its content blocks."""

    def __init__(self, sink):
        self.sink, self.message, self.blocks, self.inputs = sink, {}, {}, {}
        self.stop, self.details, self.done = None, None, False

    def feed(self, event, data):
        message = _json(data)
        kind = message.get('type') or event
        if kind == 'error':
            raise ModelBodyError(_error_text(message.get('error')))
        index = message.get('index')
        if kind == 'message_start':
            self.message = dict(message['message']) if isinstance(message.get('message'), dict) else {}
        elif kind == 'content_block_start':
            block = dict(message['content_block']) if isinstance(message.get('content_block'), dict) else {}
            self.blocks[index] = block
            if block.get('type') in {'thinking', 'redacted_thinking'}:
                self.sink.on_thinking()
            elif block.get('type') == 'server_tool_use' and block.get('name') == 'web_search':
                self.sink.on_search(True)
            elif block.get('type') == 'web_search_tool_result':
                self.sink.on_search(False)
            elif block.get('type') == 'text' and isinstance(block.get('text'), str) and block['text']:
                self.sink.on_text(block['text'])
        elif kind == 'content_block_delta':
            delta = message.get('delta') if isinstance(message.get('delta'), dict) else {}
            block = self.blocks.setdefault(index, {'type': 'text', 'text': ''})
            if delta.get('type') == 'text_delta' and isinstance(delta.get('text'), str):
                block['text'] = (block.get('text') or '') + delta['text']
                if block.get('type') == 'text' and delta['text']:
                    self.sink.on_text(delta['text'])
            elif delta.get('type') == 'citations_delta' and isinstance(delta.get('citation'), dict):
                block['citations'] = list(block.get('citations') or []) + [delta['citation']]
            elif delta.get('type') == 'input_json_delta' and isinstance(delta.get('partial_json'), str):
                self.inputs[index] = self.inputs.get(index, '') + delta['partial_json']
            elif delta.get('type') == 'thinking_delta':
                block['thinking'] = (block.get('thinking') or '') + str(delta.get('thinking') or '')
                self.sink.on_thinking()
            elif delta.get('type') == 'signature_delta':
                block['signature'] = delta.get('signature')
                self.sink.on_thinking()
        elif kind == 'content_block_stop':
            partial, block = self.inputs.pop(index, ''), self.blocks.get(index)
            if block is not None and str(block.get('type', '')).endswith('tool_use'):
                # The whole input of a tool block (sent back unchanged when the turn paused).
                block['input'] = json.loads(partial) if partial.strip() else block.get('input') or {}
        elif kind == 'message_delta':
            delta = message.get('delta') if isinstance(message.get('delta'), dict) else {}
            if delta.get('stop_reason'):
                self.stop = delta['stop_reason']
                self.details = delta.get('stop_details') or message.get('stop_details')
            if isinstance(message.get('usage'), dict):
                self.message['usage'] = {**(self.message.get('usage') or {}), **message['usage']}
        elif kind == 'message_stop':
            self.done = True

    def complete(self):
        return self.done or self.stop is not None

    def result(self):
        blocks = [self.blocks[i] for i in sorted(self.blocks, key=_index)]
        return {**self.message, 'content': blocks, 'stop_reason': self.stop, 'stop_details': self.details}


class WebChatStream:
    """DeepSeek Chat Completions chunks of a web-search question; result() is the chat.completion object, its message
    with the server_tool_calls and annotations of the last chunk, as the non-streamed response."""

    def __init__(self, sink):
        self.sink, self.parts, self.head, self.extra, self.running = sink, [], {}, {}, set()
        # Thinking streamed since the last step_reasoning_done (message.reasoning_content: the last step's), and
        # whether any was sent (with thinking enabled the field is always a string).
        self.reasoning, self.thought = [], False
        self.usage, self.finish, self.done = None, None, False

    def feed(self, event, data):
        if data.strip() == '[DONE]':
            self.done = True
            return
        chunk = _json(data)
        if chunk.get('error'):
            raise ModelBodyError(_error_text(chunk['error']))
        for key in ('id', 'created', 'model', 'system_fingerprint'):
            if key in chunk:
                self.head.setdefault(key, chunk[key])
        if isinstance(chunk.get('usage'), dict):
            self.usage = chunk['usage']
        for choice in chunk.get('choices') or []:
            if not isinstance(choice, dict) or choice.get('index', 0) != 0:
                continue
            delta = choice.get('delta') if isinstance(choice.get('delta'), dict) else {}
            if isinstance(delta.get('reasoning_content'), str):
                self.thought = True
                if delta['reasoning_content']:
                    self.reasoning.append(str(delta['reasoning_content']))
                    self.sink.on_thinking()
            content = delta.get('content')
            if isinstance(content, str) and content:
                self.parts.append(content)
                self.sink.on_text(content)
            if isinstance(choice.get('server_tool_event'), dict):
                self._tool_event(choice['server_tool_event'])
            for key in ('server_tool_calls', 'annotations'):
                if key in delta:
                    self.extra[key] = delta[key]
            if choice.get('finish_reason'):
                self.finish = choice['finish_reason']
                if self.running:
                    # A call without a result when the response ends is failed (its status says so).
                    self.running.clear()
                    self.sink.on_search(False)

    def _tool_event(self, note):
        kind = note.get('type')
        if kind == 'step_reasoning_done':
            self.reasoning = []
            return
        if kind not in {'call_started', 'call_completed'}:
            return
        call = note.get('call')
        ident = call.get('id', call.get('index')) if isinstance(call, dict) else call
        key = (json.dumps(note.get('step')), json.dumps(ident))
        (self.running.add if kind == 'call_started' else self.running.discard)(key)
        self.sink.on_search(bool(self.running))

    def complete(self):
        return self.done or self.finish is not None

    def result(self):
        message = {'role': 'assistant', 'content': '' if self.finish == 'content_filter' else ''.join(self.parts)}
        if self.thought:
            message['reasoning_content'] = ''.join(self.reasoning)
        message.update(self.extra)
        data = {**self.head, 'object': 'chat.completion', 'choices': [{'index': 0, 'message': message, 'finish_reason': self.finish}]}
        if self.usage is not None:
            data['usage'] = self.usage
        return data


def _whole_text(data, provider):
    """The answer text of a whole (non-streamed) web response, shown at once; '' when it has none."""
    if not isinstance(data, dict):
        return ''
    if model_protocol(provider) != 'anthropic' and not responses_web(provider):
        choices = data.get('choices') if isinstance(data.get('choices'), list) else []
        message = choices[0].get('message') if choices and isinstance(choices[0], dict) else None
        content = message.get('content') if isinstance(message, dict) else None
        return content if isinstance(content, str) else ''
    if responses_web(provider):
        items = data.get('output') if isinstance(data.get('output'), list) else []
        texts = [''.join(p.get('text') or '' for p in item['content'] if isinstance(p, dict) and p.get('type') == 'output_text')
                 for item in items if isinstance(item, dict) and item.get('type') == 'message' and isinstance(item.get('content'), list)]
        return '\n\n'.join(t for t in texts if t)
    blocks = data.get('content') if isinstance(data.get('content'), list) else []
    return ''.join(b.get('text') or '' for b in blocks if isinstance(b, dict) and b.get('type') == 'text')


async def _checked(response):
    """Raise an HTTP error status after reading its body, so the provider's own message is shown (service.upstream_detail)."""
    if response.status_code >= 400:
        await response.aread()
        response.raise_for_status()


async def web_response(client, settings, url, request, sink):
    """Send one web-search request (the reviewed one, or a Claude pause_turn continuation) with `stream: true`; its
    answer text goes to `sink` as it arrives. Returns the whole response object rebuilt from the events, in the shape
    of the non-streamed response, for service.send_web_unit's parsers. A stream that ends before its documented end
    is a lost connection; an error event a ModelBodyError."""
    provider = settings.get('provider')
    async with client.stream('POST', url, headers=model_headers(settings), json={**request, 'stream': True}) as response:
        await _checked(response)
        if response.headers.get('content-type', '').split(';')[0].strip().lower() == 'application/json':
            data = json.loads(await response.aread())
            text = _whole_text(data, provider)
            if text:
                sink.on_text(text)
            return data
        parser = (ResponsesStream if responses_web(provider) else WebMessagesStream if model_protocol(provider) == 'anthropic'
                  else WebChatStream)(sink)
        async for event, data in sse_events(response):
            parser.feed(event, data)
            if parser.done:
                break
        if not parser.complete():
            raise httpx.RemoteProtocolError('the stream ended before the answer was complete', request=response.request)
        return parser.result()


async def send(client, settings, unit, sink):
    """Send one reviewed answer request as a stream; (text, truncated). `sink` gets on_text(delta) and on_thinking().
    The payload is the reviewed one plus `stream: true`; credentials are added only here."""
    native = unit.get('transport') == 'ollama'
    url = unit['endpoint'] if native else model_endpoint(settings)
    async with client.stream('POST', url, headers=model_headers(settings), json={**unit['request'], 'stream': True}) as response:
        await _checked(response)
        kind = response.headers.get('content-type', '').split(';')[0].strip().lower()
        if kind == 'application/json':
            # The service answered with one whole response: read it the non-streamed way, show it at once.
            data = json.loads(await response.aread())
            if native:
                content = data['message']['content']
                if not isinstance(content, str) or not content.strip():
                    raise ValueError('empty model response')
                text, truncated = content, data.get('done_reason') == 'length'
            else:
                text, truncated = model_answer(settings['provider'], data)
            sink.on_text(text)
            return text, truncated
        if native:
            parser = OllamaStream(sink)
            async for line in lines(response):
                parser.feed('', line)
                if parser.complete():
                    break
        else:
            parser = (MessagesStream if model_protocol(settings.get('provider')) == 'anthropic' else ChatCompletionsStream)(sink)
            async for event, data in sse_events(response):
                parser.feed(event, data)
                if parser.done:
                    break
        if not parser.complete():
            raise httpx.RemoteProtocolError('the stream ended before the answer was complete', request=response.request)
        return parser.result()
