"""PM acceptance boundaries use synthetic PDFs, an isolated DB and fake transports."""

from api_contract_helpers import update_paper
from copy import deepcopy
import json
from pathlib import Path
import subprocess
from unittest.mock import AsyncMock, patch
import uuid

import httpx
import pymupdf
import pytest

from api_contract_helpers import restore_backup, create_note, update_settings
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from backend import app as backend
from backend.translation.plans import SELECTION_TRANSLATION_SYSTEM
from backend.translation.transports import ENGINES


@pytest.fixture
def services():
    settings = backend.ctx.get_settings()
    # This synthetic Ollama/compatible model has no effort control. Do not inherit the new-install OpenAI
    # default's Medium when replacing its provider/model directly instead of using the settings switch API.
    settings.update(provider='ollama', base_url='http://127.0.0.1:11434/v1', model='acceptance-test',
                    api_key='', context_window=32768, reasoning_effort='', translation_provider='model',
                    translation_url='', translation_key='', translation_keys={},
                    translation_target='zh', dictionary_provider='youdao_dict', selection_action='toolbar')
    with patch.object(backend.ctx, 'get_settings', side_effect=lambda: deepcopy(settings)):
        yield settings


def model_response(finish):
    return httpx.Response(200, request=httpx.Request('POST', 'https://mock.invalid/v1/chat/completions'),
                          json={'choices': [{'message': {'content': '已返回的译文。'}, 'finish_reason': finish}]})


@pytest.mark.parametrize('remote', [False, True])
@pytest.mark.parametrize('finish,partial', [('stop', False), ('length', True)])
def test_model_selection_click_exact_scope_and_persisted_completeness(paper, services, remote, finish, partial):
    if remote:
        services.update(provider='compatible', base_url='https://model.example/v1')
    with connect() as c:
        c.execute('INSERT INTO chats(id,paper_id,role,content,created) VALUES(?,?,?,?,?)', (uuid.uuid4().hex, paper['id'], 'user', 'UNSELECTED HISTORY', 1))
    selected = 'Only this selected evidence.\nKeep its line break.'
    body = {'paper_id': paper['id'], 'mode': 'translate_selection', 'page': 1, 'selection': selected,
            'question': 'UNSELECTED QUESTION', 'segments': [{'page': 1, 'quote': selected, 'rects': [[.1, .1, .2, .03]]}]}
    preview_response = client.post('/api/translation/preview', json=body)
    assert preview_response.status_code == 200, preview_response.text
    preview = preview_response.json()
    assert preview['remote'] is remote and preview['engine'] == 'ai'
    # PD-STC-003 r9: the layout line break is sent as one space; the source keeps it.
    sent = 'Only this selected evidence. Keep its line break.'
    assert preview['payload']['messages'] == [
        {'role': 'system', 'content': SELECTION_TRANSLATION_SYSTEM},
        {'role': 'user', 'content': sent},
    ]
    assert backend.ctx.previews[preview['token']]['source_quote'] == selected
    assert backend.ctx.previews[preview['token']]['source_segments'][0]['quote'] == selected
    assert paper['title'] not in str(preview['payload']) and 'UNSELECTED' not in str(preview['payload'])
    assert [section['text'] for section in preview['review']['sections']] == [
        SELECTION_TRANSLATION_SYSTEM, sent,
    ]
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.return_value = model_response(finish)
        transport.return_value.__aenter__.return_value = session
        if remote:
            assert client.post('/api/ai/run', json={'token': preview['token']}).status_code == 403
            transport.assert_not_called()
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action': 'translate_selection'})
        assert result.status_code == 200, result.text
        assert result.json()['partial'] is partial
        assert result.json()['completed'] == (0 if partial else 1) and result.json()['total'] == 1
        assert session.post.call_count == 1
        assert session.post.call_args.kwargs['json'] == preview['payload']
        assert client.post('/api/ai/run', json={'token': preview['token'], 'action': 'translate_selection'}).status_code == 400
        assert session.post.call_count == 1
    saved = [row for row in client.get(f"/api/papers/{paper['id']}/translations").json() if row['batch'] == preview['token']]
    assert len(saved) == 1
    # History keeps both: the sent snapshot as original, the PDF selection as the source segment.
    assert saved[0]['original'] == sent and saved[0]['source_segments'][0]['quote'] == selected and bool(saved[0]['partial']) is partial
    if partial:
        assert '可能不完整' in saved[0]['translated']
    # Feed the actual API response and persisted rows into the real card helper.
    # This prevents independent Python/JS mocks from concealing a contract gap.
    adapter = Path(__file__).resolve().parents[2] / 'web/src/translation/selectionTranslation.js'
    probe = '''
      const {runSelectionRequest,selectionNote,snapshotSelection}=await import(process.argv[1]);
      const {strict:assert}=await import('node:assert');
      const input=JSON.parse(process.argv[2]);
      const source=snapshotSelection({page:1,quote:input.selected,segments:input.segments}),calls=[];
      const value=await runSelectionRequest(input.paper,{...input.preview,mode:'translate_selection',source},
        async(path,body)=>{calls.push(path);if(path==='/ai/run'){
          assert.deepEqual(body,{token:input.preview.token,action:'translate_selection'});return input.response;
        }assert.equal(path,`/papers/${input.paper}/translations`);return input.rows;});
      assert.equal(calls.length,2);
      assert.equal(value.partial,input.partial);
      const selection={page:1,quote:input.selected,rects:[]};
      if(input.partial){assert.equal(selectionNote(selection,value).content,value.content);assert.equal(value.partial,true);}
      else assert.equal(selectionNote(selection,value).quote,input.selected);
    '''
    checked = subprocess.run(['node', '--input-type=module', '-e', probe, adapter.as_uri(), json.dumps({
        'paper': paper['id'], 'preview': preview, 'response': result.json(), 'rows': saved,
        'partial': partial, 'selected': selected, 'segments': body['segments'],
    }, ensure_ascii=False)], capture_output=True, text=True, timeout=20)
    assert checked.returncode == 0, checked.stderr


@pytest.mark.parametrize('provider,endpoint', [('model', '/api/ai/run'), ('microsoft', '/api/translation/run')])
def test_settings_change_revokes_remote_preview_before_any_transport(paper, services, provider, endpoint):
    services.update(provider='compatible', base_url='https://model.example/v1', translation_provider=provider,
                    translation_url=ENGINES['microsoft']['url'] if provider == 'microsoft' else '')
    response = client.post('/api/translation/preview', json={
        'paper_id': paper['id'], 'mode': 'translate_selection', 'page': 1,
        'selection': 'Reviewed text only.', 'question': 'Translate this text.',
    })
    assert response.status_code == 200, response.text
    token = response.json()['token']
    services['translation_target'] = 'en'
    with patch.object(httpx, 'AsyncClient') as transport:
        result = client.post(endpoint, json={'token': token, 'approval': 'Send'})
        assert result.status_code == 403
        assert '设置已变化' in result.json()['detail']
        transport.assert_not_called()
        services['translation_target'] = 'zh'
        assert client.post(endpoint, json={'token': token, 'approval': 'Send'}).status_code in {400, 403}
        transport.assert_not_called()


def test_saved_settings_changed_back_still_revoke_an_unattempted_preview(paper, tmp_path):
    with patch.object(backend.ctx, 'settings_path', tmp_path / 'settings.json'):
        initial = update_settings(client, {'translation_provider': 'microsoft', 'translation_target': 'zh'})
        assert initial.status_code == 200, initial.text
        preview = client.post('/api/translation/preview', json={
            'paper_id': paper['id'], 'mode': 'translate_selection', 'page': 1,
            'selection': 'Previously reviewed selected text.', 'question': 'Translate.',
        })
        assert preview.status_code == 200, preview.text
        token = preview.json()['token']
        assert update_settings(client, {'translation_target': 'en'}).status_code == 200
        assert update_settings(client, {'translation_target': 'zh'}).status_code == 200
        with patch.object(httpx, 'AsyncClient') as transport:
            rejected = client.post('/api/translation/run', json={'token': token, 'approval': 'Send'})
            assert rejected.status_code == 403, rejected.text
            transport.assert_not_called()


def test_truncated_translation_history_stays_partial_after_backup_restore(paper, services):
    preview = client.post('/api/translation/preview', json={
        'paper_id': paper['id'], 'mode': 'translate_selection', 'page': 1,
        'selection': 'Evidence to translate.', 'question': 'Translate.',
    }).json()
    with patch.object(httpx, 'AsyncClient') as transport:
        session = AsyncMock()
        session.post.return_value = model_response('length')
        transport.return_value.__aenter__.return_value = session
        result = client.post('/api/ai/run', json={'token': preview['token'], 'action':'translate_selection'})
        assert result.status_code == 200 and result.json()['partial'] is True
    archive = client.get('/api/backup')
    assert archive.status_code == 200
    assert client.delete('/api/papers/' + paper['id']).status_code == 200
    restored = restore_backup(client, archive.content, 'partial-history.zip')
    assert restored.status_code == 200, restored.text
    rows = client.get(f"/api/papers/{paper['id']}/translations").json()
    assert len(rows) == 1 and bool(rows[0]['partial']) is True
    assert rows[0]['batch'] == preview['token']


@pytest.mark.parametrize('folder_kind', ['unknown', 'deleted'])
def test_invalid_folder_rejects_new_pdf_without_rows_or_file_residue(folder_kind):
    folder = uuid.uuid4().hex
    if folder_kind == 'deleted':
        folder = client.post('/api/folders', json={'name': 'Deleted import destination'}).json()['id']
        assert client.delete('/api/folders/' + folder).status_code == 200
    with pymupdf.open() as doc:
        page = doc.new_page()
        page.insert_text((60, 80), 'Unique invalid destination ' + uuid.uuid4().hex)
        raw = doc.tobytes()
    before = client.get('/api/library').json()
    files_before = {p.name: p.stat().st_size for p in backend.ctx.files.glob('*.pdf')}
    result = client.post('/api/import', params={'folder': folder}, files={'file': ('new.pdf', raw, 'application/pdf')})
    assert result.status_code == 400, result.text
    assert client.get('/api/library').json() == before
    assert {p.name: p.stat().st_size for p in backend.ctx.files.glob('*.pdf')} == files_before


def test_takeaway_unicode_limit_preserves_full_multiline_value_on_rejection(paper):
    # Emoji count as one Unicode code point, despite occupying two UTF-16 units.
    accepted = '🧬' * 998 + '\n结'
    assert len(accepted) == 1000
    result = update_paper(client, '/api/papers/' + paper['id'], {'takeaway': accepted})
    assert result.status_code == 200 and result.json()['takeaway'] == accepted
    before = client.get('/api/papers/' + paper['id']).json()
    before_metadata = {key:value for key,value in before.items() if key!='opening_position'}
    for invalid in ['🧬' * 1001, None, ['invalid']]:
        rejected = update_paper(client, '/api/papers/' + paper['id'], {'takeaway': invalid, 'title': 'Must not partially save'})
        assert rejected.status_code == 400
        after = client.get('/api/papers/' + paper['id']).json()
        assert {key:value for key,value in after.items() if key!='opening_position'} == before_metadata
        assert {key:value for key,value in after['opening_position'].items() if key!='server_now'} == {key:value for key,value in before['opening_position'].items() if key!='server_now'}
        assert after['opening_position']['server_now'] >= before['opening_position']['server_now']
    cleared = update_paper(client, '/api/papers/' + paper['id'], {'takeaway': ''})
    assert cleared.status_code == 200 and cleared.json()['takeaway'] == ''


def test_single_paper_metadata_matches_library_without_fulltext(paper):
    folder = client.post('/api/folders', json={'name': 'Metadata membership'}).json()
    updated = update_paper(client, '/api/papers/' + paper['id'], {'folder_ids': [folder['id']], 'takeaway': 'My reading reason'}).json()
    create_note(client, {'paper_id': paper['id'], 'kind': 'highlight', 'quote': 'Pure highlight'})
    create_note(client, {'paper_id': paper['id'], 'kind': 'highlight', 'quote': 'Annotated highlight', 'content': 'A thought'})
    create_note(client, {'paper_id': paper['id'], 'kind': 'summary', 'content': 'A summary'})
    expected = next(row for row in client.get('/api/library').json()['papers'] if row['id'] == paper['id'])
    for identifier in [paper['id'], updated['id']]:
        response = client.get('/api/papers/' + identifier)
        assert response.status_code == 200, response.text
        metadata=response.json()
        opening=metadata.pop('opening_position')
        source=metadata.pop('source')  # detail-only: the current PDF's one source, None when unknown (PD-RDR-002)
        assert metadata == expected
        assert source is None or source in ({'kind':'local'},) or set(source)=={'kind','url'} and source['kind']=='web'
        assert opening['initial_page']==1 and opening['initial_offset']==0
        assert opening['reason']=='unknown_position' and not opening['position_known']
        assert opening['server_now']>0
        assert 'fulltext' not in response.json()
        assert response.json()['folder_ids'] == [folder['id']]
        assert response.json()['note_count'] == 2
    assert client.get('/api/papers/' + uuid.uuid4().hex).status_code == 404
