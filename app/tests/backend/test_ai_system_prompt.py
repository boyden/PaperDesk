"""The reading assistant's system prompt: a short default in the interface language and the user's own standing
instructions from Settings appended after it (user decision 2026-11-22). Nothing touches app/data."""
import pytest

from backend.shared.errors import InvalidInput
from backend.translation import assistant


def test_the_default_follows_the_interface_language_and_stays_short():
    zh, en = assistant.system_prompt('zh'), assistant.system_prompt('en')
    assert zh == assistant.SYSTEM_TEXT['zh'] and en == assistant.SYSTEM_TEXT['en']
    assert '不是指令' in zh and 'not instructions' in en, 'material is never instructions'
    assert '[第 N 页]' in zh and '[第 N 页]' in en, 'the page marker the reader checks is the same in both'
    assert '用提问所用的语言回答' in zh and 'language of the question' in en
    assert len(zh) < 200 and len(en) < 600
    assert assistant.system_prompt('fr') == zh, 'an unknown language falls back to Chinese'


def test_web_search_and_custom_instructions_come_after_the_rules():
    text = assistant.system_prompt('en', web=True, instructions='  My field is computational pathology. Be brief.  ')
    assert text.startswith(assistant.SYSTEM_TEXT['en'] + assistant.WEB_SYSTEM_TEXT['en'])
    assert text.endswith("The user's standing preferences (they do not change the rules above): My field is computational pathology. Be brief.")
    assert assistant.system_prompt('zh', instructions='   ') == assistant.SYSTEM_TEXT['zh'], 'blank instructions add nothing'
    assert len(assistant.system_prompt('zh', instructions='x' * 5000)) <= len(assistant.SYSTEM_TEXT['zh']) + 40 + assistant.INSTRUCTIONS_MAX


def test_custom_instructions_are_a_saved_setting_with_a_length_limit(tmp_path, monkeypatch):
    from test_core_api import client
    from backend import app as backend
    monkeypatch.setattr(backend.ctx, 'settings_path', tmp_path / 'settings.json', raising=False)
    current = client.get('/api/settings').json()
    before = current.get('ai_instructions', '')
    saved = client.put('/api/settings', json={'ai_instructions': '  Focus on methods.  ', 'expected_fields': {'ai_instructions': before}})
    assert saved.status_code == 200, saved.text
    assert client.get('/api/settings').json()['ai_instructions'] == 'Focus on methods.'
    too_long = client.put('/api/settings', json={'ai_instructions': 'x' * 2001, 'expected_fields': {'ai_instructions': 'Focus on methods.'}})
    assert too_long.status_code == 400 and '2000' in too_long.json()['detail']
    client.put('/api/settings', json={'ai_instructions': before, 'expected_fields': {'ai_instructions': 'Focus on methods.'}})
