"""Streamed answers of ordinary assistant questions (PD-AI-001 回答流式显示, HOF-20261122-024).

The final answer request of a question the web watches (a run with a run_id, asking.py) is sent with `stream: true`
when its service streams in a documented way, and the text is handed to the run as it arrives; thinking is reported
only as a state, never as answer text. Everything else keeps waiting for the whole response (service.send_unit):
compaction summaries, figure questions, translations, web-search questions (their server tool blocks, citations and
pause_turn continuations are read from the complete response), "其他服务" (an unknown OpenAI-compatible service may
reject `stream`) and Ollama reached through /v1.

Protocols (plain HTTP, no SDK):
- OpenAI Chat Completions (developers.openai.com API reference, chat streaming events, read 2026-11-22) and DeepSeek
  (OpenAI-compatible; its pages reset the connection on 2026-11-22, so the DeepSeek specifics are not verified
  against its docs): SSE `data: {chat.completion.chunk}` lines ending with `data: [DONE]`; the answer is
  choices[0].delta.content, `finish_reason` "length" means the output limit was reached. DeepSeek's thinking mode
  sends delta.reasoning_content first: shown only as "thinking". SSE comment lines (": keep-alive") are skipped.
  No stream_options: the usage chunk is not needed (a chunk with empty `choices` is accepted anyway).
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
                                           model_headers, model_protocol)

# Services whose final answer is streamed (besides local Ollama's native /api/chat).
STREAMED_PROVIDERS = ('openai', 'deepseek', 'claude')


def can_stream(settings, unit, web=False):
    """Whether this answer request is streamed: an ordinary answer (no web tools) to OpenAI, DeepSeek, Claude, or to
    Ollama's native /api/chat; never to another service."""
    if web or unit.get('kind') != 'model_single':
        return False
    return unit.get('transport') == 'ollama' or settings.get('provider') in STREAMED_PROVIDERS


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


async def send(client, settings, unit, sink):
    """Send one reviewed answer request as a stream; (text, truncated). `sink` gets on_text(delta) and on_thinking().
    The payload is the reviewed one plus `stream: true`; credentials are added only here."""
    native = unit.get('transport') == 'ollama'
    url = unit['endpoint'] if native else model_endpoint(settings)
    async with client.stream('POST', url, headers=model_headers(settings), json={**unit['request'], 'stream': True}) as response:
        if response.status_code >= 400:
            # Read the error body first, so the provider's own message is shown (service.upstream_detail).
            await response.aread()
            response.raise_for_status()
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
