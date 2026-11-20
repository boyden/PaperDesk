"""Dirty-field writes are compared atomically with the user's reviewed values."""
from concurrent.futures import ThreadPoolExecutor
import pytest

from test_workflows import client, connect
from test_reader_details import paper, clean_added_records


def current(paper):
    response=client.get('/api/papers/'+paper['id'])
    assert response.status_code==200,response.text
    result=response.json()
    result.pop('opening_position',None)  # Derived per-request server clock is not stored metadata.
    return result


def test_same_field_race_allows_one_save_and_preserves_losing_draft(paper):
    baseline=current(paper)
    def save(value):
        return client.patch('/api/papers/'+paper['id'],json={'remarks':value,'expected_fields':{'remarks':baseline['remarks']}})
    with ThreadPoolExecutor(max_workers=2) as executor:
        responses=list(executor.map(save,['first editor','second editor']))
    assert sorted(r.status_code for r in responses)==[200,409]
    winner=next(r.json()['remarks'] for r in responses if r.status_code==200)
    assert current(paper)['remarks']==winner


def test_unrelated_importance_and_reading_updates_are_preserved(paper):
    initial=current(paper)
    assert client.patch('/api/papers/'+paper['id'],json={'importance':4}).status_code==200
    assert client.post('/api/papers/'+paper['id']+'/reading-position',json={'page':2,'read_offset':.4,'interaction':'navigate','pdf_sha256':initial['sha256']}).status_code==200
    recent=current(paper)
    response=client.patch('/api/papers/'+paper['id'],json={'remarks':'only this dirty field',
        'expected_fields':{'remarks':initial['remarks']}})
    assert response.status_code==200,response.text
    latest=current(paper)
    assert latest['remarks']=='only this dirty field'
    for field in ['importance','page','read_offset','last_read_at','reading_progress']:
        assert latest[field]==recent[field]


def test_conflict_rejects_every_field_and_folder_membership(paper):
    folder=client.post('/api/folders',json={'name':'CAS folder'}).json()['id']
    baseline=current(paper)
    assert client.patch('/api/papers/'+paper['id'],json={'remarks':'intervening edit'}).status_code==200
    before=current(paper)
    response=client.patch('/api/papers/'+paper['id'],json={'title':'must not overwrite','remarks':'stale draft','folder_ids':[folder],
        'expected_fields':{'title':baseline['title'],'remarks':baseline['remarks'],'folder_ids':baseline['folder_ids']}})
    assert response.status_code==409 and 'remarks' in response.json()['detail']
    assert current(paper)==before
    with connect() as c:
        assert not c.execute('SELECT 1 FROM paper_folders WHERE paper_id=? AND folder_id=?',(paper['id'],folder)).fetchone()


def test_normalized_sets_nullable_text_and_numeric_importance_match(paper):
    a=client.post('/api/folders',json={'name':'CAS A'}).json()['id']
    b=client.post('/api/folders',json={'name':'CAS B'}).json()['id']
    assert client.patch('/api/papers/'+paper['id'],json={'folder_ids':[a,b],'tags':['Topic','方法'],'importance':3}).status_code==200
    with connect() as c:
        c.execute('UPDATE papers SET remarks=NULL WHERE id=?',(paper['id'],))
    response=client.patch('/api/papers/'+paper['id'],json={'folder_ids':[b],'tags':['New'],'remarks':'updated','importance':4,
        'expected_fields':{'folder_ids':[b,a,a],'tags':[' 方法 ','Topic','Topic'],'remarks':'','importance':'3'}})
    assert response.status_code==200,response.text
    result=current(paper)
    assert result['folder_ids']==[b] and result['tags']==['New'] and result['importance']==4
    assert result['remarks']=='updated'


@pytest.mark.parametrize('expected',[None,[],{'title':'unused'},{'remarks':'','title':'unused'}])
def test_partial_extra_or_malformed_expectations_are_not_a_guard(paper,expected):
    before=current(paper)
    response=client.patch('/api/papers/'+paper['id'],json={'remarks':'must not persist','expected_fields':expected})
    assert response.status_code==400,response.text
    assert current(paper)==before


def test_no_legacy_folder_alias_inside_conditional_contract(paper):
    response=client.patch('/api/papers/'+paper['id'],json={'folder_id':'','expected_fields':{'folder_id':''}})
    assert response.status_code==400
