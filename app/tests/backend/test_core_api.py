from export_contract_helpers import markdown_text
from api_contract_helpers import update_paper
import hashlib
import io
import json
import os
import sys
import tempfile
import zipfile
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pymupdf
import pytest
from fastapi.testclient import TestClient

from api_contract_helpers import restore_backup, analysis, create_note, figure_items, update_settings, update_note

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
TEMP = tempfile.TemporaryDirectory()
os.environ['PAPERDESK_DATA'] = TEMP.name
from backend.app import app, ctx

# The shared client runs without the app lifespan, so the suite initializes its temporary library here.
ctx.initialize()
connect, PREVIEWS = ctx.connect, ctx.previews

client = TestClient(app)


def test_complete_reading_and_backup_workflow():
    r = client.post('/api/demo')
    assert r.status_code == 200, r.text
    p = r.json()['paper']
    pid = p['id']
    assert p['pages'] == 3
    raw = client.get(f'/api/papers/{pid}/pdf').content
    duplicate = client.post('/api/import', files={'file': ('another-name.pdf', raw, 'application/pdf')})
    assert duplicate.json()['status'] == 'existing'
    info = client.get(f'/api/papers/{pid}/page/1').json()
    assert 'Read with context' in info['text']
    assert len(info['words']) > 100
    layout = client.get(f'/api/papers/{pid}/pages').json()
    assert [p['page'] for p in layout['pages']] == [1, 2, 3]
    assert layout['pages'][0]['width'] == info['width'] and layout['pages'][0]['height'] == info['height']
    assert layout['toc'] == info['toc']
    image = client.get(f'/api/papers/{pid}/page/1/image')
    assert image.headers['content-type'] == 'image/png'
    assert image.content.startswith(b'\x89PNG')
    assert client.get(f'/api/papers/{pid}/page/99').status_code == 400
    found = client.get(f'/api/papers/{pid}/search', params={'q': 'context'}).json()
    assert found and found[0]['rects']
    assert client.get('/api/search', params={'q': 'deliberate reading loop'}).json() == [pid]
    folder = client.post('/api/folders', json={'name': 'Test research'}).json()
    child = client.post('/api/folders', json={'name': 'Methods', 'parent_id': folder['id']}).json()
    update_paper(client, f'/api/papers/{pid}', {'folder_ids': [child['id']], 'tags': ['方法'], 'importance': 4, 'status': 'reading'})
    updated = client.post(f'/api/papers/{pid}/reading-position', json={'page':2,'read_offset':0,'interaction':'navigate','pdf_sha256':client.get(f'/api/papers/{pid}').json()['sha256']})
    assert updated.json()['page'] == 2
    w = info['words'][0]
    rect = [w['x'], w['y'], w['w'], w['h']]
    note = create_note(client, {'paper_id': pid, 'page': 1, 'quote': w['text'], 'content': '**Verified** note $x^2$', 'kind': 'excerpt', 'rects': [rect]})
    assert note.status_code == 200, note.text
    nid = note.json()['id']
    assert client.get('/api/notes', params={'paper_id': pid}).json()[0]['content'].startswith('**Verified**')
    assert 'Verified' in markdown_text(client.get(f'/api/papers/{pid}/export/md'))
    # A local demo has no native citation. Export must not invent an @article.
    unavailable = client.get('/api/export/bibtex?ids='+pid)
    assert unavailable.status_code == 422 and '未取得可靠引用' in unavailable.text
    annotated = client.get(f'/api/papers/{pid}/export/pdf')
    with pymupdf.open(stream=annotated.content, filetype='pdf') as doc:
        assert list(doc[0].annots())[0].info['content'] == '**Verified** note $x^2$'
    figs = figure_items(client, pid)
    assert len(figs) == 1
    assert figs[0]['page'] == 2
    assert figs[0]['caption'].startswith('Figure 1.'), 'the demo must pass the reader’s numbered-figure filter'
    with pymupdf.open(stream=raw, filetype='pdf') as demo:
        image_rect = demo[1].get_image_rects(demo[1].get_images()[0][0])[0]
        x, y, w, h = figs[0]['rect']
        crop = pymupdf.Rect(x*595, y*842, (x+w)*595, (y+h)*842)
        assert (crop + (-.001, -.001, .001, .001)).contains(image_rect), 'the named figure crop must retain the actual illustration'
        guide = ' '.join(demo[2].get_text().split())
        assert 'including image questions' in guide and 'Adding an image only prepares a draft' in guide
        assert 'Remote page and full-document translations' in guide
        assert 'review the full request before clicking Send' not in guide
    x,y,w,h = figs[0]['rect']
    enlarged = client.get(f'/api/papers/{pid}/crop',params={'page':2,'x':x,'y':y,'w':w,'h':h,'scale':4})
    assert enlarged.status_code == 200
    pixels = pymupdf.Pixmap(enlarged.content)
    assert max(pixels.width,pixels.height) <= 2401
    assert min(pixels.width,pixels.height) > 100
    refs = analysis(client, pid, 'references')
    assert len(refs['items']) == 2
    backup = client.get('/api/backup')
    assert backup.status_code == 200
    with zipfile.ZipFile(io.BytesIO(backup.content)) as z:
        from backend.settings import portable
        saved_settings = json.loads(z.read('settings.json'))
        assert set(saved_settings) <= set(portable.FIELDS) | {'model_profiles'}
        assert {'translation_target', 'selection_action', 'ai_instructions'} <= set(saved_settings)
        assert not {'api_key', 'translation_key', 'dictionary_key', 'translation_keys', 'settings_revision'} & set(saved_settings)
        assert all('key' not in profile for profile in saved_settings.get('model_profiles', {}).values())
        assert hashlib.sha256(z.read('pdfs/' + pid + '.pdf')).hexdigest() == hashlib.sha256(raw).hexdigest()
    same_restore = restore_backup(client, backup.content, 'backup.zip')
    assert same_restore.json()['summary']['papers'] == {'new': 0, 'existing': 1, 'conflicts': 0, 'unresolved': 0}, same_restore.text
    assert client.delete(f'/api/papers/{pid}').status_code == 200
    assert client.get('/api/notes').json() == []
    restored = restore_backup(client, backup.content, 'backup.zip')
    assert restored.json()['summary']['papers']['new'] == 1, restored.text
    assert client.get('/api/notes').json()[0]['id'] == nid
    assert client.get(f'/api/papers/{pid}/pdf').content == raw


def test_import_rejects_invalid_and_encrypted_pdf():
    assert client.post('/api/import', files={'file': ('bad.pdf', b'not a pdf')}).status_code == 400
    doc = pymupdf.open()
    doc.new_page()
    raw = doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256, owner_pw='owner', user_pw='secret')
    doc.close()
    assert client.post('/api/import', files={'file': ('locked.pdf', raw)}).status_code == 400


def test_request_origin_guards():
    assert client.get('/api/library', headers={'host': 'attacker.example'}).status_code == 403
    assert client.post('/api/demo', headers={'origin': 'https://attacker.example'}).status_code == 403
    assert client.get('/api/library', headers={'sec-fetch-site': 'cross-site'}).status_code == 403


@pytest.mark.parametrize('method,path', [
    ('GET', '/'), ('HEAD', '/'), ('GET', '/feature-tree'),
    ('GET', '/papers/'+'a'*32), ('HEAD', '/papers/'+'a'*32),
    ('GET', '/papers/' + 'a' * 32 + '/'), ('HEAD', '/papers/' + 'a' * 32 + '/'),
])
def test_cross_site_document_navigation_opens_only_app_pages(method, path):
    response = client.request(method, path, headers={
        'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document',
    })
    assert response.status_code == 200
    assert response.headers['content-type'].startswith('text/html')
    assert response.headers['x-frame-options'] == 'DENY'


@pytest.mark.parametrize('method,path,extra', [
    ('GET', '/api/library', {}),
    ('GET', '/api/settings', {}),
    ('GET', '/api/papers/abcdef/pdf', {}),
    ('POST', '/api/demo', {}),
    ('POST', '/', {}),
    ('GET', '/', {'Sec-Fetch-Mode': 'cors'}),
    ('GET', '/', {'Sec-Fetch-Dest': 'iframe'}),
    ('GET', '/', {'Sec-Fetch-Dest': 'empty'}),
    ('GET', '/', {'Origin': 'https://attacker.example'}),
    ('GET', '/', {'Host': 'attacker.example'}),
    ('GET', '/assets/private.json', {}),
    ('GET', '/papers/not-a-paper', {}),
])
def test_document_navigation_does_not_bypass_data_origin_or_embedding_guards(method, path, extra):
    response = client.request(method, path, headers={
        'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', **extra,
    })
    assert response.status_code == 403


def test_remote_ai_question_runs_on_its_explicit_send_and_key_is_never_returned():
    pid = client.get('/api/library').json()['papers'][0]['id']
    s = update_settings(client, {'provider': 'compatible', 'base_url': 'https://example.com/v1', 'model': 'test-model', 'context_window': 32768, 'api_key': 'test-private-secret'})
    assert s.status_code == 200
    assert 'test-private-secret' not in s.text
    preview = client.post('/api/ai/preview', json={'paper_id': pid, 'question': 'Summarize the reading guide'}).json()
    assert preview['remote']
    assert preview['pages'] == [1, 2, 3]
    assert 'test-private-secret' not in json.dumps(preview)
    assert client.post('/api/ai/run', json={'token': preview['token']}).status_code == 403
    # HOF-20261121-013: an ordinary question runs on its one explicit send (action 'ask'), never on a bare token or
    # a Send approval. No real remote request: verify the gate, request body, and history.
    assert client.post('/api/ai/run', json={'token': preview['token'], 'approval': 'Send'}).status_code == 403
    response = type('FakeResponse', (), {'raise_for_status': lambda self: None, 'json': lambda self: {'choices': [{'message': {'content': 'Grounded answer [第 1 页]'}, 'finish_reason': 'stop'}]}})()
    with patch('httpx.AsyncClient') as mock:
        session = AsyncMock()
        session.post.return_value = response
        mock.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'})
        assert result.status_code == 200, result.text
        assert session.post.call_args.kwargs['json'] == preview['payload']
    assert client.post('/api/ai/run', json={'token': preview['token'], 'action': 'ask'}).status_code == 400
    assert len(client.get(f'/api/papers/{pid}/chats').json()) == 2
    update_settings(client, {'provider': 'ollama', 'base_url': 'http://127.0.0.1:11434/v1', 'model': 'qwen3:8b', 'context_window': 32768, 'clear_key': True})
    assert not client.get('/api/settings').json()['has_key']


def test_restore_refuses_path_traversal_and_corrupt_archive():
    assert restore_backup(client, b'bad', 'bad.zip').status_code == 400
    backup = client.get('/api/backup').content
    with zipfile.ZipFile(io.BytesIO(backup)) as source:
        dbbytes = source.read('library.sqlite3')
        names = source.namelist()
        allfiles = {n: source.read(n) for n in names}
    import sqlite3
    with tempfile.TemporaryDirectory() as temp:
        db = Path(temp) / 'malicious.sqlite3'
        db.write_bytes(dbbytes)
        with sqlite3.connect(db) as c:
            c.execute("UPDATE papers SET filename='../../outside.pdf'")
        allfiles['library.sqlite3'] = db.read_bytes()
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w') as z:
        for name, contents in allfiles.items():
            z.writestr(name, contents)
    assert restore_backup(client, buffer.getvalue(), 'bad.zip').status_code == 400


def test_metadata_only_record_can_attach_pdf():
    meta = client.post('/api/metadata', json={'title': 'New PDF import', 'doi': '10.0000/demo'}).json()['paper']
    doc = pymupdf.open()
    pg = doc.new_page()
    pg.insert_text((30, 60), 'A unique imported document.')
    raw = doc.tobytes()
    doc.close()
    r = client.post('/api/import?attach_to=' + meta['id'], files={'file': ('unique.pdf', raw)})
    assert r.status_code == 200
    assert r.json()['paper']['id'] == meta['id']
    assert r.json()['paper']['title'] == 'New PDF import'


def test_figure_request_and_screenshot_exports():
    demo_paper = next(p for p in client.get('/api/library').json()['papers'] if p['demo'])
    pid = demo_paper['id']
    figure = figure_items(client, pid)[0]
    preview = client.post('/api/ai/preview', json={'paper_id': pid, 'question': 'Explain this figure', 'figure': figure})
    assert preview.status_code == 200, preview.text
    data = preview.json()
    assert data['has_image'] and data['pages'] == [2]
    # Local Ollama: native /api/chat with the image in `images` and an explicit num_ctx (HOF-20261121-009).
    assert data['endpoint'].endswith('/api/chat') and data['payload']['options']['num_ctx'] <= data['budget']['window']
    assert data['payload']['messages'][-1]['images'][0] and data['review']['sections'][-1]['images'][0]['src'].startswith('data:image/png;base64,')
    response = create_note(client, {'paper_id': pid, 'page': 2, 'kind': 'screenshot', 'rects': [figure['rect']], 'content': 'Image note', 'tags': ['figure']})
    assert response.status_code == 200
    assert 'data:image/png;base64,' in client.get(f'/api/papers/{pid}/export/html').text
    assert '](images/' in markdown_text(client.get(f'/api/papers/{pid}/export/md'))
    note_id = response.json()['id']
    update_note(client, note_id, {'content': 'Updated', 'tags': ['new-tag']})
    assert next(n for n in client.get('/api/notes').json() if n['id'] == note_id)['tags'] == ['new-tag']


def test_api_static_assets_and_csp():
    result = client.get('/')
    assert result.status_code == 200
    assert 'PaperDesk' in result.text
    assert "connect-src 'self'" in result.headers['content-security-policy']
    # Merriam-Webster pronunciation audio is the only remote media the page may play (PD-STC-006, on click only).
    assert "media-src 'self' https://media.merriam-webster.com https://dict.youdao.com https://cn.bing.com/dict/mediamp3;" in result.headers['content-security-policy']
    assert client.get('/api/health').json()['app'] == 'PaperDesk'


@pytest.mark.parametrize('provider,url,result', [
    ('libretranslate', 'https://translation.example/translate', {'translatedText': '中文示例'}),
    ('deepl', 'https://api-free.deepl.com/v2/translate', {'translations': [{'text': '中文示例'}]}),
    ('google', 'https://translation.googleapis.com/language/translate/v2', {'data': {'translations': [{'translatedText': '中文示例'}]}}),
    ('microsoft', 'https://edge.microsoft.com/translate/translatetext', [{'translations': [{'text': '中文示例', 'to': 'zh-Hans'}]}]),
    ('youdao_dict', 'https://dict.youdao.com/jsonapi', {'ec': {'word': [{'usphone': 'test', 'trs': [{'tr': [{'l': {'i': ['中文示例']}}]}]}]}}),
    ('youdao', 'https://dict.youdao.com/jsonapi_s', {'fanyi': {'tran': '中文示例', 'type': 'en2zh'}}),
    ('tencent', 'https://transmart.qq.com/api/imt', {'header': {'ret_code': 'succ'}, 'auto_translation': ['中文示例']}),
    ('google_web', 'https://translate-pa.googleapis.com/v1/translateHtml', [['中文示例'], ['en']]),
    ('caiyun', 'https://api.interpreter.caiyunai.com/v1/translator', {'rc': 0, 'target': ['中文示例']}),
])
def test_translation_api_adapters_require_approval(provider, url, result):
    pid = next(p['id'] for p in client.get('/api/library').json()['papers'] if p['demo'])
    settings_body={'translation_provider':provider, 'translation_url':url, 'translation_key':'secret-translation-key'} if provider!='youdao_dict' else {'translation_provider':'microsoft','dictionary_provider':'youdao_dict'}
    saved = update_settings(client, settings_body)
    assert saved.status_code == 200
    assert 'secret-translation-key' not in saved.text
    preview = client.post('/api/translation/preview', json={'paper_id':pid,'page':1,'mode':'dictionary' if provider=='youdao_dict' else 'translate_selection','selection':'Read with context.'}).json()
    assert 'secret-translation-key' not in json.dumps(preview)
    assert preview['engine'] == 'translation'
    assert client.post('/api/translation/run',json={'token':preview['token']}).status_code == 403
    response = type('FakeTranslation', (), {'raise_for_status':lambda self:None, 'json':lambda self:result})()
    with patch('httpx.AsyncClient') as mock:
        session = AsyncMock()
        session.request.return_value = response
        mock.return_value.__aenter__.return_value = session
        output = client.post('/api/translation/run',json={'token':preview['token'],'action':'lookup' if provider=='youdao_dict' else 'translate_selection'})
        assert output.status_code == 200, output.text
        assert '中文示例' in output.json()['content']
        assert 'Read with context.' in output.json()['content']
        assert output.json()['completed'] == 1
        call = session.request.call_args
        assert call.args == ('GET' if provider.startswith('youdao') else 'POST', url)
        sent = call.kwargs
        if provider == 'microsoft':
            assert sent['json'] == ['Read with context.'] and sent['params'] == {'to': 'zh-Hans'}
        elif provider.startswith('youdao'):
            assert sent['params']['q'] == 'Read with context.' and 'json' not in sent
        elif provider == 'tencent':
            assert sent['json']['header']['client_key'] == 'secret-translation-key'
            assert sent['json']['source']['text_list'] == ['Read with context.']
        elif provider == 'google_web':
            assert sent['headers']['x-goog-api-key'] == 'secret-translation-key'
            assert sent['json'] == [[['Read with context.'], 'auto', 'zh-CN'], 'wt_lib']
        elif provider == 'caiyun':
            assert sent['headers']['x-authorization'] == 'token secret-translation-key'
            assert sent['json']['trans_type'] == 'auto2zh' and sent['json']['detect']
    assert client.post('/api/translation/run',json={'token':preview['token'],'approval':'Send'}).status_code == 400
    update_settings(client, {'translation_provider':'model','clear_translation_key':True})


def test_translation_keys_are_isolated_and_not_moved_to_new_endpoints():
    for provider in ('tencent', 'google_web', 'caiyun'):
        assert update_settings(client, {'translation_provider':provider, 'translation_key':'private-' + provider}).status_code == 200
    result = update_settings(client, {'translation_provider':'tencent'}).json()
    assert result['has_translation_key']
    assert all(result['translation_profiles'][p]['has_key'] for p in ('tencent', 'google_web', 'caiyun'))
    assert 'private-' not in json.dumps(result)
    assert update_settings(client, {'translation_url':'https://elsewhere.example/steal'}).status_code == 400
    update_settings(client, {'translation_provider':'deepl', 'translation_key':'private-deepl'})
    result = update_settings(client, {'translation_url':'https://api.deepl.com/v2/translate'}).json()
    assert not result['has_translation_key']
    # Ordinary model-settings saves do not clear other engines' credentials.
    update_settings(client, {'model':'qwen3-vl:4b'})
    assert client.get('/api/settings').json()['translation_profiles']['caiyun']['has_key']


def test_dictionary_shortcut_and_sentence_chunks():
    pid = next(p['id'] for p in client.get('/api/library').json()['papers'] if p['demo'])
    update_settings(client, {'translation_provider':'microsoft', 'dictionary_provider':'youdao_dict'})
    preview = client.post('/api/translation/preview', json={'paper_id':pid, 'mode':'dictionary', 'selection':'context'}).json()
    assert preview['endpoint'] == 'https://dict.youdao.com/jsonapi'
    assert preview['payload']['requests'][0]['params']['q'] == 'context'
    assert client.get('/api/settings').json()['translation_provider'] == 'microsoft'
    assert client.post('/api/translation/preview', json={'paper_id':pid, 'mode':'dictionary'}).status_code == 400
    assert client.post('/api/translation/preview', json={'paper_id':pid, 'mode':'dictionary', 'selection':'long text ' * 100}).status_code == 400
    update_settings(client, {'translation_provider':'youdao'})
    original = ('Some text & symbols < > 中文.\n' * 80)
    preview = client.post('/api/translation/preview', json={'paper_id':pid, 'mode':'translate_selection', 'selection':original}).json()
    segments = [r['params']['q'] for r in preview['payload']['requests']]
    assert ''.join(segments) == ' '.join(['Some text & symbols < > 中文.'] * 80) and all(len(s) <= 500 for s in segments)


def test_translation_preview_snapshot_partial_failure_and_no_fallback():
    import httpx
    pid = next(p['id'] for p in client.get('/api/library').json()['papers'] if p['demo'])
    update_settings(client, {'translation_provider':'tencent', 'translation_key':'snapshot-secret'})
    preview = client.post('/api/translation/preview', json={'paper_id':pid, 'mode':'translate_selection', 'selection':'abc ' * 1100}).json()
    update_settings(client, {'translation_provider':'microsoft'})
    with patch('httpx.AsyncClient') as mock:
        revoked = client.post('/api/translation/run', json={'token':preview['token'], 'approval':'Send'})
        assert revoked.status_code == 403
        mock.assert_not_called()
    # A settings change requires a fresh preview and approval. The renewed task
    # still keeps its exact provider/chunks, with no fallback after a 429.
    update_settings(client, {'translation_provider':'tencent'})
    preview = client.post('/api/translation/preview', json={'paper_id':pid, 'mode':'translate_selection', 'selection':'abc ' * 1100}).json()
    with patch('httpx.AsyncClient') as mock:
        session = AsyncMock()
        session.request.side_effect = [httpx.Response(200, json={'auto_translation':['第一段']}, request=httpx.Request('POST', 'https://transmart.qq.com/api/imt')),
                                       httpx.Response(429, request=httpx.Request('POST', 'https://transmart.qq.com/api/imt'))]
        mock.return_value.__aenter__.return_value = session
        result = client.post('/api/translation/run', json={'token':preview['token'], 'action':'translate_selection'})
        assert result.status_code == 200 and result.json()['partial']
        assert result.json()['completed'] == 1 and result.json()['total'] == 2
        assert '429' in result.json()['content'] and session.request.call_count == 2
        assert all(c.args[1] == preview['endpoint'] for c in session.request.call_args_list)
        assert session.request.call_args_list[0].kwargs['json']['header']['client_key'] == 'snapshot-secret'


@pytest.mark.parametrize('provider,bad', [('microsoft', []), ('google_web', {'error':'bad'}), ('youdao', {}),
    ('youdao_dict', {'ec':{}}), ('tencent', {'header':{'ret_code':'fail'}, 'auto_translation':['error']}),
    ('caiyun', {'rc':1, 'target':'error'})])
def test_web_translation_errors_are_not_success(provider, bad):
    from backend.translation.transports import parse_response
    with pytest.raises((ValueError, KeyError, IndexError, TypeError)):
        parse_response(provider, bad)
