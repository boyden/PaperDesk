from backend.translation.transports import dictionary_result, youdao_audio_url


def test_real_dictionary_shape_preserves_uk_us_all_senses_and_inflections():
    result = dictionary_result({'ec': {'word': [{'ukphone': 'ˈevɪdəns', 'usphone': 'ˈevɪdəns',
        'trs': [{'tr': [{'l': {'i': ['n. 根据，证明；证据，证词']}}]}, {'tr': [{'l': {'i': ['v. 证实，证明']}}]}],
        'wfs': [{'wf': {'name': '复数', 'value': 'evidences'}}, {'wf': {'name': '过去式', 'value': 'evidenced'}}]}]}})
    assert result.split('\n\n') == ['英 /ˈevɪdəns/', '美 /ˈevɪdəns/', 'n. 根据，证明；证据，证词', 'v. 证实，证明', '词形变化：\n复数：evidences\n过去式：evidenced']


# HOF-20261122-015 r2: Youdao UK/US audio as the jsonapi names it (archive/qa/legacy/dictionary-evidence-response.json
# shape: `ukspeech: "evidence&type=1"`); the address follows the line so copies and notes can drop it.
YOUDAO_AUDIO = 'https://dict.youdao.com/dictvoice?audio='


def test_youdao_uk_us_lines_carry_their_own_dictvoice_address():
    word = {'ukphone': 'ˈevɪdəns', 'usphone': 'ˈevɪdəns', 'ukspeech': 'evidence&type=1', 'usspeech': 'evidence&type=2',
            'return-phrase': {'l': {'i': 'evidence'}}, 'trs': [{'tr': [{'l': {'i': ['n. 证据']}}]}]}
    assert dictionary_result({'ec': {'word': [word]}}).split('\n\n')[:2] == [
        '英 /ˈevɪdəns/ ' + YOUDAO_AUDIO + 'evidence&type=1', '美 /ˈevɪdəns/ ' + YOUDAO_AUDIO + 'evidence&type=2']


def test_youdao_audio_is_encoded_falls_back_to_the_headword_and_never_crosses_accents():
    assert youdao_audio_url('take off&type=2', 2) == YOUDAO_AUDIO + 'take%20off&type=2'
    assert youdao_audio_url('naïve&type=1', 1) == YOUDAO_AUDIO + 'na%C3%AFve&type=1'
    assert youdao_audio_url('a/b?c&type=1', 1) == YOUDAO_AUDIO + 'a%2Fb%3Fc&type=1'
    assert youdao_audio_url('evidence&type=1', 2) == '', 'a UK value never becomes the US audio'
    assert youdao_audio_url('', 1) == '' and youdao_audio_url(None, 2) == '' and youdao_audio_url('x' * 101, 1) == ''
    no_speech = {'ukphone': 'ˈevɪdəns', 'usphone': 'ˈevɪdəns', 'return-phrase': {'l': {'i': 'evidence'}}, 'trs': [{'pos': 'n.', 'tran': '证据'}]}
    assert dictionary_result({'ec': {'word': no_speech}}).split('\n\n')[1] == '美 /ˈevɪdəns/ ' + YOUDAO_AUDIO + 'evidence&type=2'
    bare = {'ukphone': 'ˈevɪdəns', 'return-phrase': 'evidence', 'trs': [{'pos': 'n.', 'tran': '证据'}]}
    assert dictionary_result({'ec': {'word': bare}}).split('\n\n')[0] == '英 /ˈevɪdəns/', 'no speech value or headword, no audio'


def test_generic_phone_and_missing_pronunciation_do_not_invent_information():
    assert dictionary_result({'ec': {'word': {'phone': 'test', 'trs': [{'pos': 'n.', 'tran': '测试'}]}}}) == '音标 /test/\n\nn. 测试'
    assert dictionary_result({'fanyi': {'tran': '短语译文'}}) == '短语译文'
