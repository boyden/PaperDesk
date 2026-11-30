"""Unknown-source note edits preserve identity and never invent PDF anchors."""
import time
import uuid

import pytest

from api_contract_helpers import create_note, update_note
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from backend.translation import service as translation_service


def unlocated(paper, original):
    batch, rid = uuid.uuid4().hex, uuid.uuid4().hex
    with connect() as c:
        c.execute('INSERT INTO translations(id,paper_id,page,original,translated,provider,batch,created) VALUES(?,?,?,?,?,?,?,?)',
                  (rid, paper['id'], 0, original, 'Legacy saved result', 'unknown-service', batch, time.time()))
    result = client.post('/api/notes', json={'paper_id':paper['id'], 'task_token':batch,
        'history_result_id':rid, 'kind':'summary', 'content':'initial thought'})
    assert result.status_code == 200, result.text
    return result.json()['id'], batch, rid


def note(paper, nid):
    return next(n for n in client.get('/api/notes', params={'paper_id':paper['id']}).json() if n['id']==nid)


@pytest.mark.parametrize('original', ['', 'Source text without a reliable page'])
@pytest.mark.parametrize('include_page', [False, True])
def test_unlocated_history_note_edits_with_or_without_current_page(paper, original, include_page):
    nid, batch, rid = unlocated(paper, original)
    before = note(paper, nid)
    body = {'content':'updated thought #evidence', 'color':'blue', 'tags':['review']}
    if include_page:
        body['page']=0  # Exact editor payload when no source quote exists.
    result = update_note(client, nid, body)
    assert result.status_code == 200, result.text
    actual = note(paper, nid)
    assert actual['content']=='updated thought #evidence' and actual['color']=='blue'
    assert actual['tags']==['review']
    for key in ['page','quote','rects','segments','geometry','task_token','source_provider','translation_target','translation_model']:
        assert actual[key]==before[key]
    assert actual['page']==0 and actual['quote']==original
    # Undo/redo and the historical save identity continue to reference this note.
    assert client.post(f"/api/papers/{paper['id']}/history/undo", json={}).status_code==200
    assert note(paper,nid)['content']==before['content']
    assert client.post(f"/api/papers/{paper['id']}/history/redo", json={}).status_code==200
    assert note(paper,nid)['content']==actual['content']
    repeated=client.post('/api/notes', json={'paper_id':paper['id'], 'task_token':batch,
        'history_result_id':rid, 'kind':'summary', 'content':'response-loss retry'})
    assert repeated.status_code==200 and repeated.json()=={'id':nid,'reused':True}
    assert note(paper,nid)['content']==actual['content']


@pytest.mark.parametrize('original', ['', 'Unlocated original'])
@pytest.mark.parametrize('requested', [1,3,-1,999,False,True,0.0,'0',None])
def test_unlocated_source_cannot_be_assigned_or_retyped_as_a_page(paper, original, requested):
    nid, _, _ = unlocated(paper,original)
    before=note(paper,nid)
    undo=client.get(f"/api/papers/{paper['id']}/history").json()['undo']
    result=update_note(client, nid, {'page':requested,'content':'must not persist','tags':['must-not-persist']})
    assert result.status_code==400, result.text
    assert note(paper,nid)==before
    assert client.get(f"/api/papers/{paper['id']}/history").json()['undo']==undo


@pytest.mark.parametrize('anchored', [False,True])
def test_existing_page_echo_is_edit_not_move_and_real_move_rules_remain(paper,anchored):
    body={'paper_id':paper['id'],'kind':'summary','page':1,'content':'before'}
    if anchored:
        body.update(quote='Anchored source',rects=[[.1,.1,.2,.03]],segments=[{'page':1,'quote':'Anchored source','rects':[[.1,.1,.2,.03]]}])
    created=create_note(client, body)
    assert created.status_code==200
    nid=created.json()['id']
    assert update_note(client, nid, {'page':1,'content':'same page edit'}).status_code==200
    assert note(paper,nid)['content']=='same page edit'
    moved=update_note(client, nid, {'page':2,'content':'moved thought'})
    assert moved.status_code==(400 if anchored else 200)
    assert note(paper,nid)['page']==(1 if anchored else 2)
    before=note(paper,nid)
    assert update_note(client, nid, {'page':0,'content':'must not erase source'}).status_code==400
    assert note(paper,nid)==before


@pytest.mark.parametrize('raw_page', [0,None,999])
@pytest.mark.parametrize('known', [False,True])
def test_known_dictionary_without_reliable_page_can_save_marked_summary(paper,raw_page,known):
    batch=uuid.uuid4().hex
    with connect() as c:
        translation_service.save_translation(c,paper['id'],raw_page,'intensity','强度','microsoft',batch,target='zh',
            source_quote='intensity',source_page=0,mode='dictionary',source_pages=[])
    with connect() as c:
        c.execute('UPDATE translation_batches SET completeness_known=? WHERE batch=?',(int(known),batch))
        rid=c.execute('SELECT id FROM translations WHERE batch=?',(batch,)).fetchone()[0]
    body={'paper_id':paper['id'],'task_token':batch,'history_result_id':rid,'content':'my definition'}
    for kind in ['vocabulary','excerpt']:
        assert client.post('/api/notes',json={**body,'kind':kind}).status_code in {400,409}
    for forged in [{'page':1},{'rects':[[.1,.1,.2,.03]]},{'segments':[{'page':1,'quote':'intensity','rects':[]}]}]:
        assert client.post('/api/notes',json={**body,'kind':'summary',**forged}).status_code==400
    result=client.post('/api/notes',json={**body,'kind':'summary'})
    assert result.status_code==200,result.text
    actual=note(paper,result.json()['id'])
    assert actual['kind']=='summary' and actual['page']==0
    assert actual['quote']=='intensity' and actual['rects']==[] and actual['segments']==[]
    assert actual['content']=='my definition'
    assert actual['translation_source']['completeness_known'] is known
    assert actual['source_provider']=='microsoft' and actual['translation_target']=='zh'
    row=next(r for r in client.get(f"/api/papers/{paper['id']}/translations").json() if r['id']==rid)
    assert row['mode']=='dictionary' and row['page'] is None and row['raw_page']==raw_page
    assert row['completeness_known']==known and row['note_id']==actual['id']
    exported=client.get(f"/api/papers/{paper['id']}/bilingual",params={'batch':batch})
    assert exported.status_code==200 and exported.headers['content-type'].startswith('text/plain')
    assert 'intensity' in exported.text and '强度' in exported.text and '未关联页码' in exported.text
    assert update_note(client, actual['id'], {'content':'edited','page':0}).status_code==200


@pytest.mark.parametrize('result_page', [0,2])
def test_dictionary_with_reliable_task_source_still_requires_vocabulary(paper,result_page):
    batch=uuid.uuid4().hex
    with connect() as c:
        translation_service.save_translation(c,paper['id'],result_page,'intensity','强度','microsoft',batch,target='zh',
            source_quote='intensity',source_page=2,mode='dictionary',source_pages=[2])
    with connect() as c:
        rid=c.execute('SELECT id FROM translations WHERE batch=?',(batch,)).fetchone()[0]
    body={'paper_id':paper['id'],'task_token':batch,'history_result_id':rid,'content':'definition'}
    assert client.post('/api/notes',json={**body,'kind':'summary'}).status_code==400
    assert client.post('/api/notes',json={**body,'kind':'excerpt'}).status_code==400
    result=client.post('/api/notes',json={**body,'kind':'vocabulary'})
    assert result.status_code==200,result.text
    actual=note(paper,result.json()['id'])
    assert actual['kind']=='vocabulary' and actual['page']==2
    assert actual['segments']==[{'page':2,'quote':'intensity','rects':[]}]
    assert '来源页码未知' not in actual['content']
