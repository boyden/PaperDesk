"""HOF-20261121-014 r1 (PD-AI-001 回答信息): an answer ends with ONE footer line naming the real model and the scope it
was actually given; the conversation sent as context carries no footer (new or old form); stored chats are not rewritten.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network."""
import time
import uuid

from test_core_api import client, connect
from test_ai_full_text_budget import answer, ask, deepseek_with_key, paper, send, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from backend.translation import assistant


def test_scope_says_what_was_sent_full_text_only_when_every_page_had_text():
    assert assistant.answer_scope('full', 45, list(range(1, 46)), list(range(1, 46)), []) == '全文 45/45 页'
    assert assistant.answer_scope('full', 6, [1, 2, 3, 4, 5, 6], [1, 2, 3, 5, 6], [4]) == '已发送 5/6 页，第 4 页无可提取文字'
    assert assistant.answer_scope('pages', 45, [3, 4, 5, 9], [3, 5, 9], [4]) == '第 3–5、9 页（3/45 页，第 4 页无可提取文字）'
    assert assistant.answer_scope('chapters', 20, [2, 3], [2, 3], []) == '第 2–3 页（2/20 页）'
    assert assistant.answer_scope('selection', 20, [7], [7], []) == '选区（第 7 页）'
    assert assistant.answer_scope('figure', 20, [5], [5], []) == '第 5 页图表'
    assert assistant.page_ranges([9, 1, 2, 3, 5]) == '1–3、5、9'


def test_model_name_is_the_short_preset_name_or_the_real_model_id():
    assert assistant.answer_model_name({'provider': 'deepseek', 'model': 'deepseek-flash'}) == 'DeepSeek Flash'
    assert assistant.answer_model_name({'provider': 'claude', 'model': 'claude-opus-5-5'}) == 'Claude Opus 5.5'
    assert assistant.answer_model_name({'provider': 'ollama', 'model': 'qwen3-vl:4b'}) == 'qwen3-vl:4b'
    assert assistant.answer_model_name({'provider': 'compatible', 'model': 'my-model'}) == 'my-model'


def test_footer_stripping_handles_the_new_line_and_the_old_two_lines_only_at_the_end():
    new = '回答正文\n\n> 引用一行\n\n> 回答依据：DeepSeek Flash · 全文 45/45 页'
    assert assistant.strip_answer_footer(new) == '回答正文\n\n> 引用一行'
    old = '回答正文\n\n> 回答模型：DeepSeek · deepseek-flash\n>\n> 依据范围：已发送全文 45/45 页'
    assert assistant.strip_answer_footer(old) == '回答正文'
    assert assistant.strip_answer_footer('回答正文\n\n> 依据范围：已发送 3/45 页') == '回答正文'
    assert assistant.strip_answer_footer('回答正文\n\n> 回答模型：OpenAI · gpt-6.2-sol') == '回答正文'
    body = '正文提到 > 回答依据：不是页脚\n\n继续'
    assert assistant.strip_answer_footer(body) == body


def test_a_new_answer_has_one_footer_line_and_the_next_question_sends_history_without_footers(settings_file, paper):
    deepseek_with_key()
    with connect() as c:
        c.execute("UPDATE page_text SET text='Recovered text' WHERE paper_id=? AND page=4", (paper['id'],))
        now = time.time() - 50
        c.executemany('INSERT INTO chats(id,paper_id,role,content,created) VALUES(?,?,?,?,?)', [
            (uuid.uuid4().hex, paper['id'], 'user', '旧问题', now),
            (uuid.uuid4().hex, paper['id'], 'assistant', '旧回答\n\n> 回答模型：DeepSeek · deepseek-flash\n>\n> 依据范围：已发送全文 6/6 页', now + 1)])
    preview = ask(paper).json()
    result, _ = send(preview['token'], [answer('新回答 [第 1 页]')])
    assert result.status_code == 200, result.text
    content = result.json()['content']
    assert content == '新回答 [第 1 页]\n\n> 回答依据：DeepSeek Flash · 全文 6/6 页'
    assert content.count('\n> ') == 1 and '回答模型' not in content and '依据范围' not in content
    saved = client.get('/api/papers/%s/chats' % paper['id']).json()
    assert saved[1]['content'].endswith('依据范围：已发送全文 6/6 页'), 'old answers are not rewritten'
    assert saved[-1]['content'] == content
    follow = ask(paper, question='继续说明').json()
    texts = [h['text'] for h in follow['history']]
    assert texts == ['旧问题', '旧回答', 'What is the main result?', '新回答 [第 1 页]']
    sent = follow['payload']['messages'][-1]['content']
    assert '回答依据' not in sent and '回答模型' not in sent and '依据范围' not in sent
