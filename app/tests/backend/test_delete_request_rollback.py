"""QA-20261126-001/A12: rejected deletes preserve reviewed work; successful deletes cannot revive it."""
import asyncio
import copy
import json
import sqlite3
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote
from unittest.mock import patch

import httpx
import pytest
from backend.context import AppContext
from backend.library import metadata_repair, records
from backend.settings import edit_drafts
from backend.shared.errors import InvalidInput


@pytest.fixture
def context(tmp_path):
    ctx=AppContext(Path(__file__).resolve().parents[2],tmp_path/'isolated-library')
    ctx.initialize()
    yield ctx
    ctx.analysis.close()


def paper(ctx,label):
    return records.create_from_metadata(ctx,{'title':label,'doi':'10.9900/'+label.replace(' ','-'),
                                             'authors':['Local Author','Other Author']})['paper']


def provider(rows,calls,release=None):
    by_doi={row['doi']:row for row in rows}
    class Controlled:
        def __init__(self,**_):pass
        async def __aenter__(self):return self
        async def __aexit__(self,*_):pass
        async def get(self,url,**_):
            calls.append(str(url))
            if release is not None:
                assert await asyncio.to_thread(release.wait,3),'controlled provider was not released'
            row=by_doi[unquote(str(url).split('/works/',1)[1])]
            return httpx.Response(200,request=httpx.Request('GET',url),json={'message':{
                'DOI':row['doi'],'title':[row['title']],'container-title':['Controlled Journal'],
                'published':{'date-parts':[[2026]]},'author':[{'name':'Public Author'},{'name':'Second Author'}]}})
    return Controlled


def query(ctx,rows,calls):
    with patch.object(metadata_repair.httpx,'AsyncClient',provider(rows,calls)):
        return asyncio.run(metadata_repair.query(ctx,{'ids':[row['id'] for row in rows]}))


def snapshot(ctx):
    with ctx.connect() as c:
        tables=[r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        return {table:[tuple(row) for row in c.execute('SELECT * FROM "'+table+'" ORDER BY rowid')] for table in tables}


def assert_original_candidate_applies(ctx,result,target,calls):
    count=len(calls)
    applied=metadata_repair.apply(ctx,{'token':result['token'],'ids':[target['id']]})
    assert applied['updated_ids']==[target['id']]
    assert ctx.paper(target['id'])['journal']=='Controlled Journal'
    assert len(calls)==count,'applying the original candidate must not query again'


@pytest.mark.parametrize('failure',['delete-denied','commit-rejected'])
def test_rejected_delete_keeps_all_tables_original_token_previews_and_persisted_input(context,monkeypatch,failure):
    ctx=context;target,other=paper(ctx,'target rollback'),paper(ctx,'other rollback');calls=[]
    result=query(ctx,[target,other],calls);token=result['token'];batch=ctx.repair_batches[token]
    ctx.previews['target-preview']={'paper_id':target['id'],'payload':{'title':target['title']}}
    ctx.previews['other-preview']={'paper_id':other['id'],'payload':{'title':other['title']}}
    draft=edit_drafts.write(ctx,'paper:'+target['id'],{'expected_revision':None,'value':{'draft':{'title':'Unsaved local input'}}})
    draft_path=next((ctx.data/'edit-drafts').glob('*.json'));draft_bytes=draft_path.read_bytes()
    if failure=='commit-rejected':
        with ctx.connect() as c:
            c.execute('CREATE TABLE test_commit_guard(id INTEGER PRIMARY KEY,paper_id TEXT REFERENCES papers(id) DEFERRABLE INITIALLY DEFERRED)')
            c.execute('INSERT INTO test_commit_guard VALUES(1,?)',(target['id'],))
    before=snapshot(ctx);batches=copy.deepcopy(ctx.repair_batches);previews=copy.deepcopy(ctx.previews)
    original=ctx.connect
    if failure=='delete-denied':
        def refusing():
            c=original()
            c.set_authorizer(lambda action,table,*_:sqlite3.SQLITE_DENY if action==sqlite3.SQLITE_DELETE and table=='papers' else sqlite3.SQLITE_OK)
            return c
        monkeypatch.setattr(ctx,'connect',refusing)
    with pytest.raises(sqlite3.DatabaseError):records.delete_paper(ctx,target['id'])
    monkeypatch.setattr(ctx,'connect',original)
    assert snapshot(ctx)==before
    assert ctx.repair_batches==batches and ctx.repair_batches[token] is batch
    assert ctx.previews==previews
    assert draft_path.read_bytes()==draft_bytes
    assert edit_drafts.read(ctx,'paper:'+target['id'])==draft
    assert_original_candidate_applies(ctx,result,target,calls)
    assert_original_candidate_applies(ctx,result,other,calls)


def test_success_prunes_only_committed_target_and_keeps_mixed_candidate_identity_expiry_and_inputs(context):
    ctx=context;target,other=paper(ctx,'same title'),paper(ctx,'second source')
    # Equal titles still have distinct ownership; no text-based cleanup.
    with ctx.connect() as c:c.execute('UPDATE papers SET title=? WHERE id=?',(target['title'],other['id']))
    other=ctx.paper(other['id']);calls=[];result=query(ctx,[target,other],calls);token=result['token'];batch=ctx.repair_batches[token]
    metadata_repair.apply(ctx,{'token':token,'ids':[target['id']]})
    expiry=batch['expires']
    ctx.previews.update({'target':{'paper_id':target['id']},'other':{'paper_id':other['id']}})
    edit_drafts.write(ctx,'paper:'+target['id'],{'expected_revision':None,'value':{'draft':{'title':'Target edit'}}})
    other_draft=edit_drafts.write(ctx,'paper:'+other['id'],{'expected_revision':None,'value':{'draft':{'title':'Other edit'}}})
    assert records.delete_paper(ctx,target['id'])=={'ok':True}
    assert ctx.repair_batches[token] is batch and batch['expires']==expiry
    assert [row['id'] for row in batch['rows']]==[other['id']]
    assert [row['id'] for row in batch['results']]==[other['id']]
    assert target['id'] not in json.dumps(batch) and target['doi'] not in json.dumps(batch)
    assert 'target' not in ctx.previews and ctx.previews['other']['paper_id']==other['id']
    assert edit_drafts.read(ctx,'paper:'+other['id'])==other_draft
    assert not any(json.loads(path.read_text()).get('paper_id')==target['id'] for path in (ctx.data/'edit-drafts').glob('*.json'))
    assert_original_candidate_applies(ctx,result,other,calls)
    assert records.delete_paper(ctx,other['id'])=={'ok':True}
    assert token not in ctx.repair_batches and ctx.previews=={}


@pytest.mark.parametrize('mixed',[False,True])
def test_delete_and_prepare_registration_serialize_so_late_provider_cannot_publish_deleted_target(context,monkeypatch,mixed):
    ctx=context;target=paper(ctx,'registration race target');rows=[target]+([paper(ctx,'registration race survivor')] if mixed else [])
    captured=threading.Event();resume_preparation=threading.Event();release_provider=threading.Event();calls=[]
    original=metadata_repair._standard_gap
    def paused_after_read(row):
        if not captured.is_set():
            captured.set();assert resume_preparation.wait(3),'preparation was not released'
        return original(row)
    monkeypatch.setattr(metadata_repair,'_standard_gap',paused_after_read)
    with patch.object(metadata_repair.httpx,'AsyncClient',provider(rows,calls,release_provider)),ThreadPoolExecutor(2) as executor:
        querying=executor.submit(asyncio.run,metadata_repair.query(ctx,{'ids':[row['id'] for row in rows]}))
        try:
            assert captured.wait(3),'query did not capture its original rows'
            # Arrange a deterministic ordering: without a shared prepare lock the
            # delete can commit now; with serialization it follows registration.
            can_delete_now=ctx.lock.acquire(blocking=False)
            if can_delete_now:ctx.lock.release()
            deleting=executor.submit(records.delete_paper,ctx,target['id'])
            if can_delete_now:
                assert deleting.result(timeout=3)=={'ok':True}
                resume_preparation.set()
            else:
                resume_preparation.set()
                assert deleting.result(timeout=3)=={'ok':True}
            release_provider.set()
            if mixed:
                result=querying.result(timeout=4);token=result['token'];batch=ctx.repair_batches[token]
                assert [row['id'] for row in batch['rows']]==[rows[1]['id']]
                assert [row['id'] for row in result['results']]==[rows[1]['id']]
                assert target['id'] not in json.dumps(ctx.repair_batches)
                assert_original_candidate_applies(ctx,result,rows[1],calls)
            else:
                with pytest.raises(InvalidInput):querying.result(timeout=4)
                assert not ctx.repair_batches
        finally:
            resume_preparation.set();release_provider.set()
