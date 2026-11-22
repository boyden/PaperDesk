"""Free Dictionary API and Merriam-Webster lookups (PD-NET-003). All transport is mocked; no real service is called."""
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from api_contract_helpers import update_settings
from test_core_api import client
from test_reader_details import paper, clean_added_records
from test_model_preview_and_write_limits import services
from backend import app as backend
from backend.translation.transports import (ENGINES, LookupFailed, build_request, free_dictionary_result,
                                           merriam_webster_audio_url, merriam_webster_pronunciations, merriam_webster_result,
                                           with_credentials)
from test_dictionary_interactions import REAL_GET_SETTINGS

FREE = [{'word': 'intensity', 'phonetics': [{'text': '/ɪnˈtɛnsɪti/', 'audio': 'https://x/intensity-uk.mp3'},
                                            {'text': '/ɪnˈtɛnsəti/', 'audio': 'https://x/intensity-us.mp3'}, {'audio': ''}],
         'meanings': [{'partOfSpeech': 'noun', 'definitions': [
             {'definition': 'The quality of being intense.', 'example': 'the intensity of the heat'},
             {'definition': 'The amount of energy per unit area.'}]}]}]
MW = [{'meta': {'id': 'intensity', 'stems': ['intensity', 'intensities']}, 'hwi': {'hw': 'in*ten*si*ty', 'prs': [{'mw': 'in-ˈten(t)-sə-tē'}]},
       'fl': 'noun', 'ins': [{'il': 'plural', 'if': 'in*ten*si*ties'}], 'shortdef': ['extreme degree of strength', 'the magnitude of a quantity']},
      {'meta': {'id': 'intense', 'stems': ['intense']}, 'hwi': {'hw': 'in*tense'}, 'fl': 'adjective', 'shortdef': ['existing in an extreme degree']}]


def test_free_dictionary_result_keeps_uk_us_definitions_and_examples():
    assert free_dictionary_result(FREE).split('\n\n') == [
        '英 /ɪnˈtɛnsɪti/', '美 /ɪnˈtɛnsəti/',
        'noun\n1. The quality of being intense.\n  e.g. the intensity of the heat\n2. The amount of energy per unit area.']


def test_merriam_webster_result_prefers_exact_headword_and_lists_inflections():
    assert merriam_webster_result(MW, 'intensity').split('\n\n') == [
        '韦氏 \\in-ˈten(t)-sə-tē\\', 'noun\n1. extreme degree of strength\n2. the magnitude of a quantity', '词形变化：\nplural intensities']


@pytest.mark.parametrize('parse,data', [(free_dictionary_result, {'title': 'No Definitions Found'}), (free_dictionary_result, []),
                                        (merriam_webster_result, []), (merriam_webster_result, [{'meta': {}, 'shortdef': []}])])
def test_no_entry_is_reported_not_invented(parse, data):
    with pytest.raises(LookupFailed, match='没有找到'):
        parse(data)


MW_AUDIO = 'https://media.merriam-webster.com/audio/prons/en/us/mp3/'


@pytest.mark.parametrize('audio,url', [
    ('pajama02', MW_AUDIO + 'p/pajama02.mp3'),  # the example in the official JSON data format page
    ('bixdoc01', MW_AUDIO + 'bix/bixdoc01.mp3'), ('ggmoun01', MW_AUDIO + 'gg/ggmoun01.mp3'),
    ('3d000001', MW_AUDIO + 'number/3d000001.mp3'), ('_1nu0001', MW_AUDIO + 'number/_1nu0001.mp3'),
    ('gaggle01', MW_AUDIO + 'g/gaggle01.mp3'), ('bigot001', MW_AUDIO + 'b/bigot001.mp3'),
    ('', ''), (None, ''), ('../x', ''), ('a b', ''), ('x.mp3', '')])
def test_merriam_webster_audio_url_follows_the_official_subdirectory_rule(audio, url):
    assert merriam_webster_audio_url(audio) == url


def test_merriam_webster_pronunciation_keeps_mw_notation_and_its_audio_never_as_ipa():
    entry = {**MW[0], 'hwi': {'hw': 'in*ten*si*ty', 'prs': [{'mw': 'in-ˈten(t)-sə-tē', 'sound': {'audio': 'intens05', 'ref': 'c', 'stat': '1'}},
                                                           {'mw': 'in-ˈten-sə-tē'}, {'sound': {'audio': 'intens06'}}]}}
    lines = merriam_webster_result([entry], 'intensity').split('\n\n')
    # One group; the audio list maps to the variants in order and the variant without sound gets '-', not intens05/06.
    assert lines[0] == '韦氏 \\in-ˈten(t)-sə-tē, in-ˈten-sə-tē\\ ' + MW_AUDIO + 'i/intens05.mp3 -'
    assert lines[1].startswith('noun\n') and not any(line.startswith(('音标', '韦氏 \\in-ˈten-sə-tē')) for line in lines)
    assert 'IPA' not in lines[0] and '/in-' not in lines[0]


# HOF-20261122-015 r3: the official JSON data format's pajama example, verbatim (hwi.prs with two sound objects).
PAJAMA = {'meta': {'id': 'pajama', 'stems': ['pajama', 'pajamas']}, 'hwi': {'hw': 'pa*ja*ma', 'prs': [
    {'mw': 'p\u0259-\u02c8j\u00e4-m\u0259', 'sound': {'audio': 'pajama02', 'ref': 'c', 'stat': '1'}},
    {'mw': '-\u02c8ja-', 'sound': {'audio': 'pajama01', 'ref': 'c', 'stat': '1'}}]},
    'fl': 'noun', 'shortdef': ['a loose suit for sleeping or lounging']}


def test_pajama_official_example_is_one_group_with_each_variant_keeping_its_own_audio():
    line = merriam_webster_result([PAJAMA], 'pajama').split('\n\n')[0]
    assert line == '韦氏 \\pə-ˈjä-mə, -ˈja-\\ ' + MW_AUDIO + 'p/pajama02.mp3 ' + MW_AUDIO + 'p/pajama01.mp3'
    assert merriam_webster_pronunciations(PAJAMA['hwi']['prs']) == (
        '\\pə-ˈjä-mə, -ˈja-\\', [MW_AUDIO + 'p/pajama02.mp3', MW_AUDIO + 'p/pajama01.mp3'])


def test_neutrophil_like_truncated_variant_stays_with_the_full_pronunciation():
    # Assumed structure (no real response was fetched): a full pronunciation with sound, then a truncated variant
    # without sound, the same shape as the documented pajama example.
    entry = {'meta': {'id': 'neutrophil', 'stems': ['neutrophil', 'neutrophils']}, 'fl': 'noun',
             'hwi': {'hw': 'neu*tro*phil', 'prs': [{'mw': 'ˈnü-trə-ˌfil', 'sound': {'audio': 'neutro01'}}, {'mw': 'ˈnyü-'}]},
             'shortdef': ['a granulocyte that is the chief phagocytic white blood cell']}
    lines = merriam_webster_result([entry], 'neutrophil').split('\n\n')
    assert lines[0] == '韦氏 \\ˈnü-trə-ˌfil, ˈnyü-\\ ' + MW_AUDIO + 'n/neutro01.mp3 -'
    assert not any(line.startswith('韦氏 \\ˈnyü-') for line in lines), 'the fragment is never a line of its own'


def test_pronunciations_without_audio_have_no_audio_list_and_labels_and_pun_follow_the_format():
    assert merriam_webster_pronunciations([{'mw': 'ˈrüt'}, {'mw': 'ˈrau̇t'}]) == ('\\ˈrüt, ˈrau̇t\\', [])
    labelled = [{'mw': 'ˈrüt', 'pun': ';'}, {'l': 'also', 'mw': 'ˈrau̇t', 'l2': 'chiefly British', 'sound': {'audio': 'route02'}}]
    assert merriam_webster_pronunciations(labelled) == ('\\ˈrüt; also ˈrau̇t chiefly British\\', ['-', MW_AUDIO + 'r/route02.mp3'])
    assert merriam_webster_pronunciations([{'sound': {'audio': 'x0001'}}, 'bad']) == ('', [])
    assert merriam_webster_pronunciations(None) == ('', [])


def test_several_entries_keep_their_own_group_named_by_part_of_speech():
    noun = {'meta': {'id': 'record:1', 'stems': ['record']}, 'fl': 'noun', 'hwi': {'hw': 'rec*ord', 'prs': [
        {'mw': 'ˈre-kərd', 'sound': {'audio': 'record01'}}, {'mw': 'ˈre-ˌkȯrd'}]}, 'shortdef': ['something that records']}
    verb = {'meta': {'id': 'record:2', 'stems': ['record']}, 'fl': 'verb', 'hwi': {'hw': 're*cord', 'prs': [
        {'mw': 'ri-ˈkȯrd', 'sound': {'audio': 'record02'}}]}, 'shortdef': ['to set down in writing']}
    lines = merriam_webster_result([noun, verb], 'record').split('\n\n')
    assert lines[:2] == ['韦氏 noun \\ˈre-kərd, ˈre-ˌkȯrd\\ ' + MW_AUDIO + 'r/record01.mp3 -',
                         '韦氏 verb \\ri-ˈkȯrd\\ ' + MW_AUDIO + 'r/record02.mp3']
    same = {**verb, 'hwi': noun['hwi']}
    assert merriam_webster_result([noun, same], 'record').split('\n\n')[0] == '韦氏 \\ˈre-kərd, ˈre-ˌkȯrd\\ ' + MW_AUDIO + 'r/record01.mp3 -', \
        'one shared group needs no part of speech'
    assert merriam_webster_result([noun, {**verb, 'hwi': {'hw': 're*cord'}}], 'record').split('\n\n')[0].startswith('韦氏 \\ˈre-kərd'), \
        'an entry without prs adds no line'


def test_merriam_webster_suggestions_are_offered_when_word_unknown():
    with pytest.raises(LookupFailed) as failure:
        merriam_webster_result(['intense', 'intensify'], 'intensty')
    assert 'intense、intensify' in failure.value.message


def test_word_goes_in_path_and_only_merriam_webster_gets_the_key():
    request = build_request('free_dictionary', ' state of the art ', 'zh')
    assert request['method'] == 'GET' and request['path'] == 'state%20of%20the%20art' and request['params'] == {}
    assert with_credentials('free_dictionary', request, 'SECRET') == request
    keyed = with_credentials('merriam_webster', build_request('merriam_webster', 'a/b', 'zh'), 'SECRET')
    assert keyed['path'] == 'a%2Fb' and keyed['params'] == {'key': 'SECRET'}


def lookup(paper, provider, response):
    preview = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'page': 2, 'mode': 'dictionary',
                                                           'selection': 'intensity', 'translation_provider': provider})
    assert preview.status_code == 200, preview.text
    preview = preview.json()
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.request.return_value = response
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/translation/run', json={'token': preview['token'], 'action': 'lookup'})
    return preview, result, session


def reply(status=200, **kwargs):
    return httpx.Response(status, request=httpx.Request('GET', 'https://mock.invalid'), **kwargs)


def test_free_dictionary_lookup_sends_only_the_word_without_credentials(paper, services):
    preview, result, session = lookup(paper, 'free_dictionary', reply(json=FREE))
    assert result.status_code == 200, result.text
    assert session.request.call_args.args == ('GET', ENGINES['free_dictionary']['url'] + '/intensity')
    assert session.request.call_args.kwargs['params'] == {}
    assert 'The quality of being intense.' in result.json()['content']


def test_unknown_word_404_says_not_found(paper, services):
    _, result, _ = lookup(paper, 'free_dictionary', reply(404, json={'title': 'No Definitions Found'}))
    assert result.status_code >= 400 and '没有找到这个词的释义' in result.json()['detail']


def test_merriam_webster_needs_a_key_and_sends_it_only_at_run_time(paper, services):
    blocked = client.post('/api/translation/preview', json={'paper_id': paper['id'], 'page': 2, 'mode': 'dictionary',
                                                           'selection': 'intensity', 'translation_provider': 'merriam_webster'})
    assert blocked.status_code == 400 and '密钥' in blocked.json()['detail']
    services['translation_keys'] = {'merriam_webster': {'url': ENGINES['merriam_webster']['url'], 'key': 'MW-SECRET'}}
    preview, result, session = lookup(paper, 'merriam_webster', reply(json=MW))
    assert 'MW-SECRET' not in str(preview)
    assert result.status_code == 200, result.text
    assert session.request.call_args.args == ('GET', ENGINES['merriam_webster']['url'] + '/intensity')
    assert session.request.call_args.kwargs['params'] == {'key': 'MW-SECRET'}
    assert 'extreme degree of strength' in result.json()['content']


def test_merriam_webster_lookup_payload_carries_the_audio_url_without_fetching_it(paper, services):
    services['translation_keys'] = {'merriam_webster': {'url': ENGINES['merriam_webster']['url'], 'key': 'MW-SECRET'}}
    sounded = [{**MW[0], 'hwi': {'hw': 'in*ten*si*ty', 'prs': [{'mw': 'in-ˈten(t)-sə-tē', 'sound': {'audio': 'intens05'}}]}}]
    _, result, session = lookup(paper, 'merriam_webster', reply(json=sounded))
    assert result.status_code == 200, result.text
    assert '韦氏 \\in-ˈten(t)-sə-tē\\ ' + MW_AUDIO + 'i/intens05.mp3' in result.json()['content']
    assert session.request.call_count == 1 and 'MW-SECRET' not in result.json()['content']


def test_merriam_webster_rejected_key_names_the_setting(paper, services):
    services['translation_keys'] = {'merriam_webster': {'url': ENGINES['merriam_webster']['url'], 'key': 'BAD'}}
    _, result, _ = lookup(paper, 'merriam_webster', reply(text='Invalid API key. Not subscribed for this reference.'))
    assert result.status_code >= 400 and '设置 → 词典' in result.json()['detail']


def test_dictionary_key_is_saved_per_service_and_never_returned(tmp_path):
    (tmp_path / 'settings.json').write_text('{"provider": "ollama"}')
    with patch.object(backend.ctx, 'settings_path', tmp_path / 'settings.json'), patch.object(backend.ctx, 'get_settings', REAL_GET_SETTINGS):
        refused = update_settings(client, {'dictionary_provider': 'merriam_webster'})
        assert refused.status_code == 400 and '密钥' in refused.json()['detail']
        saved = update_settings(client, {'dictionary_provider': 'merriam_webster', 'dictionary_key': ' MW-SECRET '})
        assert saved.status_code == 200, saved.text
        body = saved.json()
        assert body['dictionary_provider'] == 'merriam_webster' and body['translation_profiles']['merriam_webster']['has_key'] is True
        assert body['dictionary_engines']['merriam_webster']['available'] is True and 'MW-SECRET' not in str(body)
        assert REAL_GET_SETTINGS()['translation_keys']['merriam_webster']['key'] == 'MW-SECRET'
        cleared = update_settings(client, {'dictionary_provider': 'free_dictionary', 'clear_dictionary_key': True})
        assert cleared.status_code == 200, cleared.text
        assert 'merriam_webster' not in REAL_GET_SETTINGS()['translation_keys']
