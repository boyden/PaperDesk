"""F08/09/10: real local API, fake already-stored results, no providers."""
from concurrent.futures import ThreadPoolExecutor
import json
import sqlite3
import pytest
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from test_translation_history import saved, rows
from test_translation_task_notes import execute_selection, services
from api_contract_helpers import restore_backup, update_note
from export_contract_helpers import markdown_text
from backend.storage import schema


def body(paper, row, **extra):
    return {'paper_id':paper['id'],'task_token':row['batch'],'history_result_id':row['id'],
            'kind':'vocabulary' if row['mode']=='dictionary' else 'excerpt',
            'content':row['translated'],**extra}


def note(paper, nid):
    return next(n for n in client.get('/api/notes',params={'paper_id':paper['id']}).json() if n['id']==nid)


@pytest.mark.parametrize('history_first',[False,True])
def test_retry_links_only_the_existing_note_without_touching_saved_body_or_snapshot(paper,services,history_first):
    first,result=execute_selection(paper,services,finish='length')
    original={'paper_id':paper['id'],'task_token':first['token'],'page':1,'kind':'excerpt',
              'quote':'Selected evidence only.','content':result['content']}
    row=next(r for r in rows(paper) if r['batch']==first['token'])
    created=client.post('/api/notes',json=body(paper,row) if history_first else original)
    assert created.status_code==200,created.text
    nid=created.json()['id'];before=note(paper,nid)
    assert update_note(client,nid,{'content':'Keep my own edit'}).status_code==200
    retry,completed=execute_selection(paper,services)
    link={'task_tokens':[first['token'],retry['token']],'pdf_sha256':paper['sha256']}
    with ThreadPoolExecutor(max_workers=3) as pool:replies=list(pool.map(lambda _:client.patch('/api/notes/'+nid+'/translation-tasks',json=link),range(3)))
    assert all(r.status_code==200 and r.json()=={'id':nid,'reused':True} for r in replies),[r.text for r in replies]
    current=note(paper,nid)
    assert current['content']=='Keep my own edit' and current['translation_source']==before['translation_source']
    assert len(client.get('/api/notes',params={'paper_id':paper['id']}).json())==1
    assert {r['note_id'] for r in rows(paper)}=={nid}
    assert client.delete('/api/notes/'+nid).status_code==200
    assert client.patch('/api/notes/'+nid+'/translation-tasks',json=link).status_code==404
    assert client.get('/api/notes',params={'paper_id':paper['id']}).json()==[]


def test_existing_note_guard_never_creates_or_links_an_unrelated_identity(paper,services):
    preview,result=execute_selection(paper,services)
    request={'paper_id':paper['id'],'task_token':preview['token'],'page':1,'kind':'excerpt',
             'quote':'Selected evidence only.','content':result['content']}
    link={'task_tokens':[preview['token']],'pdf_sha256':paper['sha256']}
    assert client.patch('/api/notes/'+'a'*32+'/translation-tasks',json=link).status_code==404
    assert client.get('/api/notes',params={'paper_id':paper['id']}).json()==[]
    nid=client.post('/api/notes',json=request).json()['id']
    retry,_=execute_selection(paper,services)
    for extra in [{'pdf_sha256':'b'*64},{'recreate':True,'deleted_note_id':nid}]:
        assert client.patch('/api/notes/'+nid+'/translation-tasks',json={**link,'task_tokens':[preview['token'],retry['token']],**extra}).status_code in {400,409}
    assert next(r for r in rows(paper) if r['batch']==retry['token'])['note_id'] is None


def test_retry_link_refuses_separately_saved_results_and_explicit_recreation_links_new_tokens(paper,services):
    first,result=execute_selection(paper,services,finish='length')
    original={'paper_id':paper['id'],'task_token':first['token'],'page':1,'kind':'excerpt',
              'quote':'Selected evidence only.','content':result['content']}
    nid=client.post('/api/notes',json=original).json()['id']
    retry,_=execute_selection(paper,services)
    row=next(r for r in rows(paper) if r['batch']==retry['token'])
    other=client.post('/api/notes',json=body(paper,row)).json()['id']
    tokens=[first['token'],retry['token']]
    assert client.patch('/api/notes/'+nid+'/translation-tasks',json={'task_tokens':tokens,'pdf_sha256':paper['sha256']}).status_code==409
    assert client.post('/api/notes',json={**original,'task_tokens':tokens}).status_code==409
    assert {r['note_id'] for r in rows(paper)}=={nid,other}
    assert client.delete('/api/notes/'+nid).status_code==200
    another,_=execute_selection(paper,services)
    tokens=[first['token'],another['token']]
    new=client.post('/api/notes',json={**original,'task_tokens':tokens,'recreate':True,'deleted_note_id':nid})
    assert new.status_code==200,new.text
    linked=[r['note_id'] for r in rows(paper) if r['batch'] in tokens]
    assert linked==[new.json()['id']]*2


@pytest.mark.parametrize('mode',['dictionary','translate_selection','translate_page','translate_full'])
def test_partial_keeps_kind_source_and_save_time_state_after_task_completes(paper, mode):
    row=saved(paper,mode,partial=True)
    response=client.post('/api/notes',json=body(paper,row));assert response.status_code==200,response.text
    nid=response.json()['id'];original=note(paper,nid)
    assert original['content']==row['translated'] and original['quote']==row['original']
    assert original['translation_source']['partial'] is True
    assert original['translation_source']['result_ids']==[row['id']]
    with connect() as c:c.execute('UPDATE translation_batches SET partial=0,completed=total WHERE batch=?',(row['batch'],))
    assert update_note(client,nid,{'content':'My retained edit'}).status_code==200
    again=client.post('/api/notes',json=body(paper,row,content='Later complete result'))
    assert again.json()=={'id':nid,'reused':True}
    assert note(paper,nid)['content']=='My retained edit'
    assert note(paper,nid)['translation_source']==original['translation_source']
    assert '未完成（保存时）' in markdown_text(client.get('/api/papers/'+paper['id']+'/export/md'))


def test_recreate_is_explicit_atomic_and_old_requests_cannot_resurrect(paper):
    row=saved(paper,'translate_page',partial=True);original=body(paper,row)
    first=client.post('/api/notes',json=original).json()['id']
    assert client.delete('/api/notes/'+first).status_code==200
    state=next(r for r in rows(paper) if r['id']==row['id'])
    assert state['note_deleted'] and state['deleted_note_id']==first and state['note_id'] is None
    assert client.post('/api/notes',json=original).status_code==409
    assert client.post('/api/notes',json={**original,'recreate':True,'deleted_note_id':'another'}).status_code==409
    recreate={**original,'recreate':True,'deleted_note_id':first}
    with ThreadPoolExecutor(max_workers=4) as pool:responses=list(pool.map(lambda _:client.post('/api/notes',json=recreate),range(4)))
    assert all(r.status_code==200 for r in responses),[r.text for r in responses]
    newids={r.json()['id'] for r in responses};assert len(newids)==1
    second=newids.pop();assert second!=first and len(client.get('/api/notes',params={'paper_id':paper['id']}).json())==1
    assert note(paper,second)['quote']==row['original']
    assert client.post('/api/notes',json=original).json()=={'id':second,'reused':True}
    assert client.delete('/api/notes/'+second).status_code==200
    assert client.post('/api/notes',json=recreate).status_code==409
    third=client.post('/api/notes',json={**original,'recreate':True,'deleted_note_id':second})
    assert third.status_code==200 and third.json()['id'] not in {first,second}


def test_history_can_recreate_live_selection_binding_without_duplicate_aliases(paper,services):
    preview,result=execute_selection(paper,services)
    live={'paper_id':paper['id'],'task_token':preview['token'],'page':1,'kind':'excerpt','quote':'Selected evidence only.','content':result['content']}
    first=client.post('/api/notes',json=live).json()['id'];assert client.delete('/api/notes/'+first).status_code==200
    row=next(r for r in rows(paper) if r['batch']==preview['token'])
    recreated=client.post('/api/notes',json=body(paper,row,recreate=True,deleted_note_id=first))
    assert recreated.status_code==200,recreated.text
    second=recreated.json()['id'];assert second!=first
    assert client.post('/api/notes',json=live).json()=={'id':second,'reused':True}
    assert next(r for r in rows(paper) if r['id']==row['id'])['note_id']==second


def test_saved_partial_source_survives_real_backup_restore_and_empty_results_do_not_save(paper):
    row=saved(paper,'translate_full',partial=True)
    created=client.post('/api/notes',json=body(paper,row));assert created.status_code==200
    nid=created.json()['id'];source=note(paper,nid)['translation_source']
    backup=client.get('/api/backup');assert backup.status_code==200,backup.text
    assert client.delete('/api/papers/'+paper['id']).status_code==200
    result=restore_backup(client,backup.content,'f08-real-backup.zip');assert result.status_code==200,result.text
    assert note(paper,nid)['translation_source']==source
    assert client.post('/api/notes',json=body(paper,row)).json()=={'id':nid,'reused':True}
    empty=saved(paper,'translate_page',text='  ')
    assert client.post('/api/notes',json=body(paper,empty,content='cannot fake a result')).status_code==400


def test_upgrade_adds_unknown_snapshot_after_legacy_result_id_conversion_without_losing_rows():
    with sqlite3.connect(':memory:') as c:
        c.execute('CREATE TABLE papers(id TEXT PRIMARY KEY)');c.execute("INSERT INTO papers VALUES('p')")
        c.execute('CREATE TABLE notes(id TEXT PRIMARY KEY)');c.execute("INSERT INTO notes VALUES('n')")
        c.execute('CREATE TABLE translation_task_notes(task_token TEXT PRIMARY KEY,paper_id TEXT,note_id TEXT UNIQUE,provider TEXT,target TEXT,model TEXT,created REAL)')
        c.execute("INSERT INTO translation_task_notes VALUES('t','p','n','provider','de','model',123)")
        schema.migrate(c);schema.migrate(c)
        actual=c.execute('SELECT * FROM translation_task_notes').fetchone()
        assert actual==('t','p','n','provider','de','model',123.0,'','{}')


def test_history_first_then_selection_reuses_same_logical_result(paper,services):
    preview,result=execute_selection(paper,services)
    row=next(r for r in rows(paper) if r['batch']==preview['token'])
    saved_note=client.post('/api/notes',json=body(paper,row))
    assert saved_note.status_code==200,saved_note.text
    live={'paper_id':paper['id'],'task_token':preview['token'],'page':1,'kind':'excerpt','quote':'Selected evidence only.','content':'A later draft'}
    assert client.post('/api/notes',json=live).json()=={'id':saved_note.json()['id'],'reused':True}
    assert len(client.get('/api/notes',params={'paper_id':paper['id']}).json())==1


@pytest.mark.parametrize('invalid',['not-json','[]','{"partial":"true"}','{"source_pages":[0]}','{"task_tokens":[null]}'])
def test_restore_rejects_malformed_saved_source_instead_of_labeling_it_complete(invalid):
    from backend.notes import service
    from backend.shared.errors import InvalidInput
    with sqlite3.connect(':memory:') as c:
        c.execute('CREATE TABLE translation_task_notes(source_json TEXT)')
        with pytest.raises(InvalidInput):service.merge_backup_rows(c,'translation_task_notes',['source_json'],[{'source_json':invalid}])
        assert c.execute('SELECT COUNT(*) FROM translation_task_notes').fetchone()[0]==0
