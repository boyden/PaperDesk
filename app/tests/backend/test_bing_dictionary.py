"""Bing Dictionary parser and transport (PD-NET-003, HOF-20261122-014 r2/r3).

The four HTML fixtures are independently authored synthetic examples, with invented entries, definitions and
audio IDs. Only the field names and markers required by the parser's input format are retained. All transport is
mocked: these tests never query a real dictionary or fetch the synthetic audio URLs. See ENG-20261124-020.
"""
from pathlib import Path
from unittest.mock import patch

import pytest

from api_contract_helpers import update_settings
from test_core_api import client
from test_reader_details import paper, clean_added_records
from test_model_preview_and_write_limits import services
from test_english_dictionaries import lookup, reply
from test_dictionary_interactions import REAL_GET_SETTINGS
from backend import app as backend
from backend.translation.transports import (BING_UNREADABLE, ENGINES, LookupFailed, bing_audio_url, bing_dictionary_result,
                                           build_request, with_credentials)

FIXTURES = Path(__file__).resolve().parents[1] / 'fixtures' / 'bing-dict'
AUDIO = 'https://cn.bing.com/dict/mediamp3?blob=audio%2F'


def page(name):
    return (FIXTURES / (name + '.html')).read_text(encoding='utf-8')


def test_word_page_gives_uk_us_phonetics_with_their_own_audio_definitions_and_forms():
    assert bing_dictionary_result(page('two-accents'), 'lumivo').split('\n\n') == [
        "英 /'lu:mɪvəʊ/ " + AUDIO + 'testuk%2F00%2F00%2F00000000000000000000000000000000.mp3',
        '美 /ˈluːmɪvoʊ/ ' + AUDIO + 'testus%2F11%2F11%2F11111111111111111111111111111111.mp3',
        'n. 用于测试的虚构物件；演示用的小装置', 'int. 表示演示开始的虚构口令',
        'v. 执行一次演示动作；保留第二个短义项', 'adj. 仅供测试场景使用的', '网络释义：演示释义甲；演示释义乙',
        '词形变化：\n复数：lumivos\n现在分词：lumivoing\n过去式：lumivoed']


def test_audio_is_given_only_beside_a_phonetic_the_page_states():
    # The page states only the UK phonetic; its US audio link has no US phonetic to sit beside, so no 美 line is made.
    lines = bing_dictionary_result(page('uk-only'), 'zorvex').split('\n\n')
    assert lines[0] == "英 /'zɔ:veks/ " + AUDIO + 'testuk%2F22%2F22%2F22222222222222222222222222222222.mp3'
    assert not any(line.startswith('美') or 'testus%2F' in line for line in lines)
    assert lines[1:] == ['adj. 用于单音标场景的虚构形容词', 'n. 单音标测试中的虚构对象',
                         '网络释义：合成解释一；合成解释二', '词形变化：\nPlural Form：zorvexes']


def test_phrase_without_phonetics_keeps_its_definitions_and_no_audio():
    assert bing_dictionary_result(page('phrase'), 'lumivo relay').split('\n\n') == [
        'un. 用于无音标场景的虚构短语', '网络释义：短语演示甲；短语演示乙']


@pytest.mark.parametrize('html', [
    page('no-result'),
    # Independently authored example of the English no-result marker.
    '<html><head><meta name="description" content="Synthetic empty search" /></head><body><h1>No results found for lumivo-missing.</h1></body></html>'])
def test_no_entry_says_not_found(html):
    with pytest.raises(LookupFailed) as failure:
        bing_dictionary_result(html, 'lumivo-missing')
    assert failure.value.message == '没有找到这个词的释义。'


def test_missing_or_unexpected_audio_links_leave_the_phonetic_without_audio():
    synthetic = page('two-accents')
    start = synthetic.index('<a id="bigaud_us"')
    no_us = synthetic[:start] + synthetic[synthetic.index('</a>', start) + 4:]
    lines = bing_dictionary_result(no_us).split('\n\n')
    assert lines[0].startswith("英 /'lu:mɪvəʊ/ " + AUDIO + 'testuk') and lines[1] == '美 /ˈluːmɪvoʊ/'
    foreign = synthetic.replace('/dict/mediamp3?blob=audio%2Ftestus', 'https://example.com/dict/mediamp3?blob=audio%2Ftestus')
    assert bing_dictionary_result(foreign).split('\n\n')[1] == '美 /ˈluːmɪvoʊ/'


@pytest.mark.parametrize('path,url', [
    ('/dict/mediamp3?blob=audio%2Ftestuk%2F00%2F00%2F00000000000000000000000000000000.mp3',
     AUDIO + 'testuk%2F00%2F00%2F00000000000000000000000000000000.mp3'),
    ('/dict/mediamp3?blob=audio%2Ftestuk%2F..%2F00%2F00000000000000000000000000000000.mp3', ''),
    ('/dict/mediamp3?blob=audio%2Ftestuk%2F00%2F00%2F00000000000000000000000000000000.mp3&x=1', ''),
    ('//evil.example/dict/mediamp3?blob=audio%2Ftestuk%2F00%2F00%2F00000000000000000000000000000000.mp3', ''),
    ('javascript:void(0)', ''), ('', ''), (None, '')])
def test_audio_url_accepts_only_the_mediamp3_site_path(path, url):
    assert bing_audio_url(path) == url


@pytest.mark.parametrize('html', [
    '', None, b'<html></html>', '<html><head><title>Bing</title></head><body><div class="qdef"></div></body></html>',
    # An unexpected page (for example a challenge page) is an error, never "not found" or an empty entry.
    '<html><head><meta name="description" content="Verify you are human" /></head><body>Verify</body></html>'])
def test_unrecognised_page_is_a_clear_error_not_an_invented_result(html):
    with pytest.raises(LookupFailed) as failure:
        bing_dictionary_result(html)
    assert failure.value.message == BING_UNREADABLE


def test_summary_without_definitions_invents_nothing_and_script_text_is_not_markup():
    empty = '<meta name="description" content="必应词典为您提供lumivo的释义，美[ˈluːmɪvoʊ]，英[\'lu:mɪvəʊ]， " />'
    with pytest.raises(LookupFailed, match='没有找到'):
        bing_dictionary_result(empty)
    decoy = ('<script>var x=\'<a id="bigaud_uk" data-mp3link="/dict/mediamp3?blob=audio%2Fx%2F00%2F00%2F'
             + '0' * 32 + '.mp3">\';</script>')
    html = page('two-accents').replace('<a id="bigaud_uk"', '<a id="old_uk"').replace('<body>', '<body>' + decoy)
    assert bing_dictionary_result(html).split('\n\n')[0] == "英 /'lu:mɪvəʊ/", 'a link inside a script is never used'


def test_request_sends_only_the_word_with_the_region_and_no_credentials():
    request = build_request('bing_dict', ' lumivo relay ', 'zh')
    assert request['method'] == 'GET' and 'path' not in request and 'json' not in request
    assert request['params'] == {'q': 'lumivo relay', 'mkt': 'zh-CN'}
    assert request['headers']['Accept-Language'].startswith('zh-CN') and request['headers']['User-Agent'].startswith('Mozilla/5.0')
    assert not {'Cookie', 'Authorization'} & set(request['headers'])
    assert with_credentials('bing_dict', request, 'SECRET') == request
    assert ENGINES['bing_dict']['url'] == 'https://cn.bing.com/dict/search' and not ENGINES['bing_dict'].get('key_label')


def test_lookup_runs_one_page_request_and_never_fetches_audio(paper, services):
    preview, result, session = lookup(paper, 'bing_dict', reply(text=page('two-accents'), headers={'content-type': 'text/html; charset=utf-8'}))
    assert preview['review']['host'] == 'cn.bing.com'
    assert result.status_code == 200, result.text
    assert session.request.call_count == 1
    assert session.request.call_args.args == ('GET', 'https://cn.bing.com/dict/search')
    assert session.request.call_args.kwargs['params'] == {'q': 'intensity', 'mkt': 'zh-CN'}
    content = result.json()['content']
    assert "\n\n英 /'lu:mɪvəʊ/ " + AUDIO in content and 'n. 用于测试的虚构物件；演示用的小装置' in content


@pytest.mark.parametrize('response,message', [
    (lambda: reply(text=page('no-result')), '没有找到这个词的释义'),
    (lambda: reply(text='<html><body>changed</body></html>'), '无法识别必应词典网页'),
    (lambda: reply(503, text='busy'), '词典暂时无法连接'),
    (lambda: reply(302, text='', headers={'location': 'https://www.bing.com/challenge'}), '词典暂时无法连接')])
def test_lookup_failures_are_reported_as_they_are(paper, services, response, message):
    _, result, _ = lookup(paper, 'bing_dict', response())
    assert result.status_code >= 400 and message in result.json()['detail']


def test_bing_dictionary_needs_no_key_to_be_the_default(tmp_path):
    (tmp_path / 'settings.json').write_text('{"provider": "ollama"}')
    with patch.object(backend.ctx, 'settings_path', tmp_path / 'settings.json'), patch.object(backend.ctx, 'get_settings', REAL_GET_SETTINGS):
        assert client.get('/api/settings').json()['dictionary_provider'] == 'youdao_dict', 'the default is unchanged'
        saved = update_settings(client, {'dictionary_provider': 'bing_dict'})
        assert saved.status_code == 200, saved.text
        body = saved.json()
        assert body['dictionary_provider'] == 'bing_dict' and body['dictionary_engines']['bing_dict']['available'] is True
        assert body['dictionary_engines']['bing_dict']['name'] == '必应词典'
