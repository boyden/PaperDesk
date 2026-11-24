"""Dirty-field writes are compared atomically with the user's reviewed values."""
from concurrent.futures import ThreadPoolExecutor
import pytest

from test_core_api import client, connect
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
    assert client.patch('/api/papers/'+paper['id'],json={'importance':4,'expected_fields':{'importance':initial['importance']}}).status_code==200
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
    assert client.patch('/api/papers/'+paper['id'],json={'remarks':'intervening edit','expected_fields':{'remarks':baseline['remarks']}}).status_code==200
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
    baseline=current(paper)
    assert client.patch('/api/papers/'+paper['id'],json={'folder_ids':[a,b],'tags':['Topic','方法'],'importance':3,
        'expected_fields':{field:baseline[field] for field in ['folder_ids','tags','importance']}}).status_code==200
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


@pytest.mark.parametrize('body',[
    {'remarks':'Unconditional overwrite'},
    {'title':'Unconditional','remarks':'Second field','expected_fields':{'title':'anything'}},
    {'expected_fields':{}},
    {'unknown_field':'No','expected_fields':{}},
    {'remarks':'No','unknown_field':True,'expected_fields':{'remarks':''}},
])
def test_web_patch_requires_a_complete_nonempty_baseline_and_no_unknown_fields(paper,body):
    before=current(paper)
    response=client.patch('/api/papers/'+paper['id'],json=body)
    assert response.status_code==400,response.text
    assert current(paper)==before


@pytest.mark.parametrize('field,value',[
    ('remarks',{}),('remarks',[]),('remarks',False),('authors','Name'),
    ('authors',[1]),('keywords',{}),('folder_ids','folder'),('tags',[True]),
    ('importance',True),('importance',{}),('importance','nan'),
])
def test_malformed_expected_value_types_are_rejected_without_any_write(paper,field,value):
    before=current(paper)
    response=client.patch('/api/papers/'+paper['id'],json={field:before[field],'expected_fields':{field:value}})
    assert response.status_code==400,response.text
    assert current(paper)==before


def test_author_and_term_baselines_use_normalization_and_the_transaction_has_no_bypass(paper):
    from backend.library import records
    from backend.shared.errors import InvalidInput
    before=current(paper)
    first=client.patch('/api/papers/'+paper['id'],json={
        'authors':['A. Person','B. Person'],'keywords':['Cell','Tissue'],
        'expected_fields':{'authors':before['authors'],'keywords':before['keywords']}})
    assert first.status_code==200,first.text
    saved=client.patch('/api/papers/'+paper['id'],json={
        'authors':['C. Person'],'keywords':['New'],
        'expected_fields':{'authors':[' A. Person ',' B. Person '],'keywords':[' Cell ','Tissue','Cell','']}})
    assert saved.status_code==200,saved.text
    assert saved.json()['authors']==['C. Person'] and saved.json()['keywords']==['New']
    with connect() as c:
        with pytest.raises(InvalidInput,match='expected_fields'):
            records.update_paper_transaction(c,paper['id'],{'remarks':'internal unguarded overwrite'})
    assert current(paper)['remarks']==before['remarks']


@pytest.mark.parametrize('value',[{},[],True])
def test_invalid_scalar_patch_type_is_a_validation_error_and_does_not_commit_other_fields(paper,value):
    before=current(paper)
    response=client.patch('/api/papers/'+paper['id'],json={
        'remarks':value,'title':'Must not save',
        'expected_fields':{'remarks':before['remarks'],'title':before['title']}})
    assert response.status_code==400,response.text
    assert current(paper)==before
