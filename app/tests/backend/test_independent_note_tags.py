from export_contract_helpers import markdown_text
"""Confirmed tag sets are independent from personal Markdown content."""
import pytest

from api_contract_helpers import create_note, update_note
from test_core_api import client
from test_reader_details import paper, clean_added_records
from test_unlocated_note_edit import unlocated, note


@pytest.mark.parametrize('tags,expected', [
    ([' 方法 ','方法','Topic','topic','TOPIC','#Renamed','renamed','',' ## '],['方法','Topic','Renamed']),
    ([],[]),
])
def test_only_confirmed_create_tags_are_normalized_and_exported(paper,tags,expected):
    body='Unconfirmed #方法 and #Topic.\n\n`#code` https://example.org/#url\n\n```\n#fenced\n```'
    created=create_note(client, {'paper_id':paper['id'],'kind':'summary','content':body,'tags':tags})
    assert created.status_code==200,created.text
    value=note(paper,created.json()['id'])
    assert value['tags']==expected and value['content']==body
    md=markdown_text(client.get(f"/api/papers/{paper['id']}/export/md"))
    html=client.get(f"/api/papers/{paper['id']}/export/html").text
    if expected:
        line='标签：'+'、'.join(expected)
        assert line in md and '<p class="note-tags">'+line+'</p>' in html
    else:
        assert '标签：' not in md and 'class="note-tags"' not in html


def test_body_hash_tags_are_not_implicitly_confirmed_on_creation(paper):
    result=create_note(client, {'paper_id':paper['id'],'kind':'summary','content':'#方法 #Topic'})
    assert result.status_code==200
    assert note(paper,result.json()['id'])['tags']==[]


@pytest.mark.parametrize('unlocated_source',[False,True])
def test_removed_tags_never_resurrect_on_body_edit_reopen_or_undo_redo(paper,unlocated_source):
    original='My thought #方法 and #Topic remain in the user text.'
    if unlocated_source:
        nid,_,_=unlocated(paper,'unknown original')
        assert update_note(client, nid, {'content':original,'tags':['方法','Topic']}).status_code==200
    else:
        created=create_note(client, {'paper_id':paper['id'],'kind':'summary','content':original,'tags':['方法','Topic']})
        assert created.status_code==200
        nid=created.json()['id']
    replaced=original+' More detail.'
    assert update_note(client, nid, {'content':replaced,'tags':['Renamed','renamed']}).status_code==200
    assert note(paper,nid)['tags']==['Renamed']
    final=replaced+' #method and #方法 again.'
    assert update_note(client, nid, {'content':final}).status_code==200
    assert note(paper,nid)['tags']==['Renamed'] and note(paper,nid)['content']==final
    assert note(paper,nid)['page']==(0 if unlocated_source else 1)
    # Both global and per-paper reads expose the same authoritative record.
    global_note=next(n for n in client.get('/api/notes').json() if n['id']==nid)
    assert global_note==note(paper,nid)
    for action,expected_tags,expected_content in [('undo',['Renamed'],replaced),('undo',['方法','Topic'],original),
                                                ('redo',['Renamed'],replaced),('redo',['Renamed'],final)]:
        assert client.post(f"/api/papers/{paper['id']}/history/{action}",json={}).status_code==200
        saved=note(paper,nid)
        assert saved['tags']==expected_tags and saved['content']==expected_content
    md=markdown_text(client.get(f"/api/papers/{paper['id']}/export/md"))
    assert '标签：Renamed' in md and '标签：方法' not in md and final in md
    assert update_note(client, nid, {'tags':[]}).status_code==200
    assert update_note(client, nid, {'content':final+' Still #Renamed.'}).status_code==200
    assert note(paper,nid)['tags']==[]


@pytest.mark.parametrize('invalid',[None,'tag',{},['okay',42]])
def test_invalid_explicit_tags_reject_entire_content_edit(paper,invalid):
    created=create_note(client, {'paper_id':paper['id'],'kind':'summary','content':'original','tags':['Kept']})
    nid=created.json()['id'];before=note(paper,nid)
    assert update_note(client, nid, {'tags':invalid,'content':'must not persist'}).status_code==400
    assert note(paper,nid)==before
