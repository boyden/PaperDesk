from backend.translation.transports import dictionary_result


def test_real_dictionary_shape_preserves_uk_us_all_senses_and_inflections():
    result = dictionary_result({'ec': {'word': [{'ukphone': 'ˈevɪdəns', 'usphone': 'ˈevɪdəns',
        'trs': [{'tr': [{'l': {'i': ['n. 根据，证明；证据，证词']}}]}, {'tr': [{'l': {'i': ['v. 证实，证明']}}]}],
        'wfs': [{'wf': {'name': '复数', 'value': 'evidences'}}, {'wf': {'name': '过去式', 'value': 'evidenced'}}]}]}})
    assert result.split('\n\n') == ['英 /ˈevɪdəns/', '美 /ˈevɪdəns/', 'n. 根据，证明；证据，证词', 'v. 证实，证明', '词形变化：\n复数：evidences\n过去式：evidenced']


def test_generic_phone_and_missing_pronunciation_do_not_invent_information():
    assert dictionary_result({'ec': {'word': {'phone': 'test', 'trs': [{'pos': 'n.', 'tran': '测试'}]}}}) == '音标 /test/\n\nn. 测试'
    assert dictionary_result({'fanyi': {'tran': '短语译文'}}) == '短语译文'
