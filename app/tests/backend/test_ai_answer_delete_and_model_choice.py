"""HOF-20261121-010 r1 (delete one assistant answer) and HOF-20261121-011 r1-r3 (the AI input box's model picker),
PD-AI-001 / PD-NET-001 / PD-NET-003.

Synthetic PDFs, temporary settings files and mocked model transports only; no real key, nothing reaches a network."""
import json
import time
from unittest.mock import patch
import uuid

import httpx
import pymupdf

from test_core_api import client, connect
from test_ai_full_text_budget import DEEPSEEK, answer, ask, paper, send, settings_file  # noqa: F401 (fixtures)
from test_reader_details import clean_added_records  # noqa: F401 (autouse fixture)
from backend import app as backend

OLLAMA = 'http://127.0.0.1:11434/v1'
KEY = 'synthetic-deepseek-key'


def configure(settings_file, **overrides):
    """DeepSeek selected with a synthetic key, a local Ollama profile with an entered window, an unfilled compatible one."""
    data = {'provider': 'deepseek', 'base_url': DEEPSEEK, 'model': 'deepseek-flash', 'api_key': KEY, 'context_window': 0,
            'model_profiles': {'ollama': {'base_url': OLLAMA, 'model': 'qwen3-vl:4b', 'key': '', 'context_window': 32768},
                               'compatible': {'base_url': '', 'model': '', 'key': ''}},
            'translation_provider': 'microsoft', 'translation_url': 'https://edge.microsoft.com/translate/translatetext',
            'translation_keys': {}, 'translation_target': 'zh', 'dictionary_provider': 'microsoft', 'selection_action': 'translate',
            'settings_revision': 'rev-1'}
    data.update(overrides)
    settings_file.write_text(json.dumps(data))
    return data


def other_paper():
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 70), 'Other chat paper %s' % uuid.uuid4().hex)
    doc.set_metadata({'title': 'Other chat paper %s' % uuid.uuid4().hex})
    response = client.post('/api/import', files={'file': ('other.pdf', doc.tobytes(), 'application/pdf')})
    doc.close()
    assert response.status_code == 200, response.text
    return response.json()['paper']['id']


def picker():
    return client.get('/api/settings').json()['ai_models']


def seed_chat(pid, turns):
    """Insert (role, content) turns oldest first; returns their ids."""
    ids, now = [], time.time() - 100
    with connect() as c:
        for i, (role, content) in enumerate(turns):
            cid = uuid.uuid4().hex
            c.execute('INSERT INTO chats(id,paper_id,role,content,created) VALUES(?,?,?,?,?)', (cid, pid, role, content, now + i))
            ids.append(cid)
    return ids


def chat_ids(pid):
    return [m['id'] for m in client.get('/api/papers/%s/chats' % pid).json()]


# Model picker listing.

def test_picker_lists_only_configured_usable_models_with_short_and_full_names(settings_file):
    configure(settings_file)
    entries = picker()
    assert [(e['short'], e['provider'], e['model'], e['default']) for e in entries] == [
        ('DeepSeek Flash', 'deepseek', 'deepseek-flash', True), ('DeepSeek Pro', 'deepseek', 'deepseek-v4-pro', False),
        ('Ollama', 'ollama', 'qwen3-vl:4b', False)]
    assert all(e['available'] for e in entries), 'the unfilled compatible service is not listed'
    assert entries[0]['service'] == 'DeepSeek' and entries[0]['host'] == 'api.deepseek.com' and entries[0]['local'] is False
    assert entries[2]['service'] == '本机 Ollama' and entries[2]['local'] is True
    assert KEY not in json.dumps(client.get('/api/settings').json()), 'no key reaches the browser'


def test_a_saved_retired_deepseek_model_is_listed_with_the_current_ones_and_one_model_is_just_the_service_name(settings_file):
    configure(settings_file, model='deepseek-chat', model_profiles={})
    assert [e['short'] for e in picker()] == ['DeepSeek Chat', 'DeepSeek Flash', 'DeepSeek Pro']
    configure(settings_file, provider='ollama', base_url=OLLAMA, model='qwen3-vl:4b', api_key='', model_profiles={})
    assert [(e['short'], e['model']) for e in picker()] == [('Ollama', 'qwen3-vl:4b')]


def test_missing_key_shows_the_real_state_and_an_unusable_other_service_is_not_listed(settings_file):
    configure(settings_file, api_key='', model_profiles={})
    entries = picker()
    assert len(entries) == 1 and entries[0]['short'] == 'DeepSeek' and entries[0]['available'] is False
    assert entries[0]['reason'] == '尚未配置 API 密钥' and entries[0]['default'] is True
    # Ollama selected; DeepSeek stored without a key and a compatible service without a window are not offered.
    configure(settings_file, provider='ollama', base_url=OLLAMA, model='qwen3-vl:4b', api_key='', context_window=0,
              model_profiles={'deepseek': {'base_url': DEEPSEEK, 'model': 'deepseek-flash', 'key': ''},
                              'compatible': {'base_url': 'https://model.example/v1', 'model': 'custom', 'key': 'k'}})
    assert [e['provider'] for e in picker()] == ['ollama']


# Per-question model choice.

def test_a_picked_model_is_used_for_that_question_only_with_its_own_budget_address_and_zero_requests(settings_file, paper):
    configure(settings_file)
    before = settings_file.read_text()
    with patch.object(httpx, 'AsyncClient') as transport:
        default = ask(paper).json()
        local = ask(paper, model_choice={'provider': 'ollama', 'model': 'qwen3-vl:4b'}).json()
        pro = ask(paper, model_choice={'provider': 'deepseek', 'model': 'deepseek-v4-pro'}).json()
        transport.assert_not_called()
    assert default['payload']['model'] == 'deepseek-flash' and default['model_choice'] == {'provider': 'deepseek', 'model': 'deepseek-flash', 'effort': ''}
    assert local['remote'] is False and local['endpoint'] == 'http://127.0.0.1:11434/api/chat' and local['payload']['model'] == 'qwen3-vl:4b'
    assert local['budget']['window'] == 32768 and local['review']['provider_name'] == '本机 Ollama'
    assert pro['payload']['model'] == 'deepseek-v4-pro' and pro['review']['model'] == 'deepseek-v4-pro' and pro['review']['host'] == 'api.deepseek.com'
    assert pro['budget']['window'] == 1048576 and pro['review']['provider_name'] == 'DeepSeek'
    assert settings_file.read_text() == before, 'the saved (global) model is unchanged'
    assert client.get('/api/settings').json()['model'] == 'deepseek-flash'


def test_only_configured_profiles_are_accepted_and_the_client_cannot_name_an_address(settings_file, paper):
    configure(settings_file)
    for bad in ({'provider': 'compatible', 'model': 'custom'}, {'provider': 'deepseek', 'model': 'deepseek-chat'},
                {'provider': 'deepseek', 'model': 'deepseek-flash', 'base_url': 'https://evil.example/v1'},
                {'provider': 'openai', 'model': 'gpt'}, {'provider': 'ollama'}, 'ollama', {'provider': 1, 'model': 2}):
        with patch.object(httpx, 'AsyncClient') as transport:
            refused = ask(paper, model_choice=bad)
            transport.assert_not_called()
        assert refused.status_code == 400, bad
    configure(settings_file, api_key='')
    refused = ask(paper, model_choice={'provider': 'deepseek', 'model': 'deepseek-flash'})
    assert refused.status_code == 400 and '密钥' in refused.json()['detail']


def test_the_run_goes_to_the_picked_model_and_the_answer_keeps_its_model(settings_file, paper):
    configure(settings_file)
    preview = ask(paper, model_choice={'provider': 'deepseek', 'model': 'deepseek-v4-pro'}).json()
    result, session = send(preview['token'], [answer('模拟回答 [第 1 页]')])
    assert result.status_code == 200, result.text
    assert session.post.call_args.args[0] == DEEPSEEK + '/chat/completions'
    assert session.post.call_args.kwargs['json']['model'] == 'deepseek-v4-pro'
    assert '> 回答依据：DeepSeek Pro · ' in result.json()['content']
    saved = client.get('/api/papers/%s/chats' % paper['id']).json()[-1]
    assert saved['role'] == 'assistant' and '> 回答依据：DeepSeek Pro · ' in saved['content']


def test_settings_change_still_invalidates_a_preview_made_with_a_picked_model(settings_file, paper):
    configure(settings_file)
    preview = ask(paper, model_choice={'provider': 'ollama', 'model': 'qwen3-vl:4b'}).json()
    data = json.loads(settings_file.read_text())
    data['model_profiles']['ollama']['context_window'] = 65536
    settings_file.write_text(json.dumps(data))
    with patch.object(httpx, 'AsyncClient') as transport:
        stale = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'})
        transport.assert_not_called()
    assert stale.status_code == 403 and '重新发送问题' in stale.json()['detail']


def test_translation_ignores_the_picker_and_keeps_its_destination(settings_file, paper):
    configure(settings_file, translation_provider='model')
    body = {'paper_id': paper['id'], 'page': 1, 'selection': 'Budget evidence.',
            'segments': [{'page': 1, 'quote': 'Budget evidence.', 'rects': [[.1, .1, .2, .03]]}]}
    refused = client.post('/api/ai/preview', json={**body, 'mode': 'translate_selection', 'model_choice': {'provider': 'ollama', 'model': 'qwen3-vl:4b'}})
    assert refused.status_code == 400
    page = client.post('/api/ai/preview', json={'paper_id': paper['id'], 'mode': 'translate_page', 'page': 1,
                                               'model_choice': {'provider': 'ollama', 'model': 'qwen3-vl:4b'}})
    assert page.status_code == 400
    kept = client.post('/api/translation/preview', json={**body, 'mode': 'translate_selection'}).json()
    assert kept['endpoint'] == DEEPSEEK + '/chat/completions' and kept['payload']['model'] == 'deepseek-flash'


# Deleting one assistant answer.

def test_delete_removes_exactly_one_answer_and_keeps_questions_other_answers_other_papers_and_notes(settings_file, paper):
    q1, a1, q2, a2 = seed_chat(paper['id'], [('user', 'Q1'), ('assistant', 'A1'), ('user', 'Q2'), ('assistant', 'A2')])
    other_id = other_paper()
    (oa,) = seed_chat(other_id, [('assistant', 'Other answer')])
    with connect() as c:
        notes_before = c.execute('SELECT COUNT(*) FROM notes').fetchone()[0]
        translations_before = c.execute('SELECT COUNT(*) FROM translations').fetchone()[0]
    deleted = client.delete('/api/papers/%s/chats/%s' % (paper['id'], a1))
    assert deleted.status_code == 200 and deleted.json() == {'ok': True, 'id': a1}
    assert chat_ids(paper['id']) == [q1, q2, a2], 'the question stays; reading again (refresh/reopen) no longer has it'
    assert chat_ids(other_id) == [oa]
    with connect() as c:
        assert c.execute('SELECT COUNT(*) FROM notes').fetchone()[0] == notes_before
        assert c.execute('SELECT COUNT(*) FROM translations').fetchone()[0] == translations_before
    assert client.delete('/api/papers/%s/chats/%s' % (paper['id'], a1)).status_code == 404
    assert client.delete('/api/papers/%s/chats/%s' % (paper['id'], q1)).status_code == 200, 'the selected user question can also be deleted'
    assert client.delete('/api/papers/missing-paper/chats/%s' % a2).status_code == 404
    assert client.delete('/api/papers/%s/chats/%s' % (other_id, a2)).status_code == 404, 'only this paper\'s answer'
    assert chat_ids(paper['id']) == [q2, a2]


def test_later_history_excludes_the_deleted_answer_and_a_prepared_preview_with_it_is_invalid(settings_file, paper):
    configure(settings_file)
    q1, a1 = seed_chat(paper['id'], [('user', 'Earlier question'), ('assistant', 'Answer to delete')])
    preview = ask(paper).json()
    assert [h['id'] for h in preview['history']] == [q1, a1] and preview['token']
    assert client.delete('/api/papers/%s/chats/%s' % (paper['id'], a1)).status_code == 200
    with patch.object(httpx, 'AsyncClient') as transport:
        stale = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'})
        transport.assert_not_called()
    assert stale.status_code == 400 and '重新' in stale.json()['detail']
    again = ask(paper).json()
    assert [h['id'] for h in again['history']] == [q1]
    assert 'Answer to delete' not in json.dumps(again['payload'], ensure_ascii=False)
    # A preview that did not tick the answer stays valid.
    q2, a2 = seed_chat(paper['id'], [('user', 'Q2'), ('assistant', 'A2')])
    unticked = ask(paper, history_ids=[q1]).json()
    assert client.delete('/api/papers/%s/chats/%s' % (paper['id'], a2)).status_code == 200
    result, _ = send(unticked['token'], [answer()])
    assert result.status_code == 200, result.text


def test_a_run_whose_ticked_history_lost_a_turn_is_refused_before_any_request(settings_file, paper):
    configure(settings_file)
    q1, a1 = seed_chat(paper['id'], [('user', 'Q'), ('assistant', 'A')])
    preview = ask(paper).json()
    with connect() as c:  # removed outside the delete endpoint, so the prepared token is still remembered
        c.execute('DELETE FROM chats WHERE id=?', (a1,))
    with patch.object(httpx, 'AsyncClient') as transport:
        stale = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'})
        transport.assert_not_called()
    assert stale.status_code == 409 and '重新发送问题' in stale.json()['detail']


# Layout-padded page text (coordinator follow-up): only the assistant payload is normalized.

def test_layout_padding_is_collapsed_in_what_is_budgeted_shown_and_sent_and_the_stored_text_is_unchanged(settings_file, paper):
    configure(settings_file)
    padded = 'Left column text' + ' ' * 60 + 'Right column text   \t  \n\n\n\n\nNext   paragraph\t\tafter gap   \r\nlast line   '
    with connect() as c:
        c.execute('UPDATE page_text SET text=? WHERE paper_id=? AND page=1', (padded, paper['id']))
    preview = ask(paper).json()
    user = preview['payload']['messages'][1]['content']
    expected = '[第 1 页]\nLeft column text Right column text\n\nNext paragraph after gap\nlast line'
    assert expected in user and '  ' not in user and '\t' not in user and '\n\n\n' not in user
    shown = next(s for s in preview['review']['sections'] if s.get('page') == 1 and s.get('group') == 'page')
    assert shown['text'] == expected, 'the preview shows exactly what is sent'
    from backend.translation import budget as token_budget
    assert preview['page_tokens'][0]['tokens'] == token_budget.estimate_tokens(expected)
    assert preview['budget']['context_tokens'] == sum(token_budget.estimate_tokens(s['text']) for s in preview['review']['sections'] if s.get('group') == 'page')
    with connect() as c:
        assert c.execute('SELECT text FROM page_text WHERE paper_id=? AND page=1', (paper['id'],)).fetchone()[0] == padded
