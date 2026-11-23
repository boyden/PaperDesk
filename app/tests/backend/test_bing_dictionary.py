"""Bing Dictionary read from its web page (PD-NET-003, HOF-20261122-014 r2/r3). The fixtures under tests/fixtures/bing-dict
are trimmed copies of real cn.bing.com/dict/search?…&mkt=zh-CN answers from 2026-11-22 (description meta, the entry
block and word forms only; no scripts or cookies). All transport here is mocked; no real service is called."""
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
    assert bing_dictionary_result(page('welcome'), 'welcome').split('\n\n') == [
        "英 /'welkəm/ " + AUDIO + 'george%2F25%2Fe9%2F25E9679F1BC26843707126B399EDF9F8.mp3',
        '美 /ˈwelkəm/ ' + AUDIO + 'tom%2F25%2Fe9%2F25E9679F1BC26843707126B399EDF9F8.mp3',
        'n. 欢迎；迎接；接待；接受', 'int. 欢迎', 'v. 欣然接受；迎新；（打招呼）欢迎（某人的到来）；欢迎（新来的人）',
        'adj. 令人愉快的；受欢迎的；受款待的；（表示乐于让某人做某事）可随意', '网络释义：欢迎光临；非法入境；爱的自由式',
        '词形变化：\n复数：welcomes\n现在分词：welcoming\n过去式：welcomed']


def test_audio_is_given_only_beside_a_phonetic_the_page_states():
    # The page states only the UK phonetic; its US audio link has no US phonetic to sit beside, so no 美 line is made.
    lines = bing_dictionary_result(page('neutrophil'), 'neutrophil').split('\n\n')
    assert lines[0] == "英 /'nju:trəfɪl/ " + AUDIO + 'george%2F97%2Fb4%2F97B4CDC9DDB1B5C9ABB633D45E06968C.mp3'
    assert not any(line.startswith('美') or 'tom%2F' in line for line in lines)
    assert lines[1:] == ['adj. 嗜中性的', 'n. 【医】嗜中性', '网络释义：嗜中性白血球；中性粒细胞；嗜中性球', '词形变化：\nPlural Form：neutrophils']


def test_phrase_without_phonetics_keeps_its_definitions_and_no_audio():
    assert bing_dictionary_result(page('machine-learning'), 'machine learning').split('\n\n') == [
        'un. 机器学习', '网络释义：机器学习技术；机器学习研究；学习机制']


@pytest.mark.parametrize('html', [
    page('no-result'),
    # Without mkt=zh-CN the page answered this way for "welcome" (English interface).
    '<html><head><meta name="description" content="Dictionary" /></head><body><h1>No results found for welcome.</h1></body></html>'])
def test_no_entry_says_not_found(html):
    with pytest.raises(LookupFailed) as failure:
        bing_dictionary_result(html, 'qwzxplorbt')
    assert failure.value.message == '没有找到这个词的释义。'


def test_missing_or_unexpected_audio_links_leave_the_phonetic_without_audio():
    welcome = page('welcome')
    start = welcome.index('<a id="bigaud_us"')
    no_us = welcome[:start] + welcome[welcome.index('</a>', start) + 4:]
    lines = bing_dictionary_result(no_us).split('\n\n')
    assert lines[0].startswith("英 /'welkəm/ " + AUDIO + 'george') and lines[1] == '美 /ˈwelkəm/'
    foreign = welcome.replace('/dict/mediamp3?blob=audio%2Ftom', 'https://example.com/dict/mediamp3?blob=audio%2Ftom')
    assert bing_dictionary_result(foreign).split('\n\n')[1] == '美 /ˈwelkəm/'


@pytest.mark.parametrize('path,url', [
    ('/dict/mediamp3?blob=audio%2Fgeorge%2F25%2Fe9%2F25E9679F1BC26843707126B399EDF9F8.mp3',
     AUDIO + 'george%2F25%2Fe9%2F25E9679F1BC26843707126B399EDF9F8.mp3'),
    ('/dict/mediamp3?blob=audio%2Fgeorge%2F..%2Fe9%2F25E9679F1BC26843707126B399EDF9F8.mp3', ''),
    ('/dict/mediamp3?blob=audio%2Fgeorge%2F25%2Fe9%2F25E9679F1BC26843707126B399EDF9F8.mp3&x=1', ''),
    ('//evil.example/dict/mediamp3?blob=audio%2Fgeorge%2F25%2Fe9%2F25E9679F1BC26843707126B399EDF9F8.mp3', ''),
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
    empty = '<meta name="description" content="必应词典为您提供welcome的释义，美[ˈwelkəm]，英[\'welkəm]， " />'
    with pytest.raises(LookupFailed, match='没有找到'):
        bing_dictionary_result(empty)
    decoy = ('<script>var x=\'<a id="bigaud_uk" data-mp3link="/dict/mediamp3?blob=audio%2Fx%2F00%2F00%2F'
             + '0' * 32 + '.mp3">\';</script>')
    html = page('welcome').replace('<a id="bigaud_uk"', '<a id="old_uk"').replace('<body>', '<body>' + decoy)
    assert bing_dictionary_result(html).split('\n\n')[0] == "英 /'welkəm/", 'a link inside a script is never used'


def test_request_sends_only_the_word_with_the_region_and_no_credentials():
    request = build_request('bing_dict', ' machine learning ', 'zh')
    assert request['method'] == 'GET' and 'path' not in request and 'json' not in request
    assert request['params'] == {'q': 'machine learning', 'mkt': 'zh-CN'}
    assert request['headers']['Accept-Language'].startswith('zh-CN') and request['headers']['User-Agent'].startswith('Mozilla/5.0')
    assert not {'Cookie', 'Authorization'} & set(request['headers'])
    assert with_credentials('bing_dict', request, 'SECRET') == request
    assert ENGINES['bing_dict']['url'] == 'https://cn.bing.com/dict/search' and not ENGINES['bing_dict'].get('key_label')


def test_lookup_runs_one_page_request_and_never_fetches_audio(paper, services):
    preview, result, session = lookup(paper, 'bing_dict', reply(text=page('welcome'), headers={'content-type': 'text/html; charset=utf-8'}))
    assert preview['review']['host'] == 'cn.bing.com'
    assert result.status_code == 200, result.text
    assert session.request.call_count == 1
    assert session.request.call_args.args == ('GET', 'https://cn.bing.com/dict/search')
    assert session.request.call_args.kwargs['params'] == {'q': 'intensity', 'mkt': 'zh-CN'}
    content = result.json()['content']
    assert "\n\n英 /'welkəm/ " + AUDIO in content and 'n. 欢迎；迎接；接待；接受' in content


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
