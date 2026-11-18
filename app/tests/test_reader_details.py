"""Behavioral tests use only the isolated test library, never the user's files."""
import io
import json
import sqlite3
import tempfile
import uuid
import zipfile
from pathlib import Path
from unittest.mock import AsyncMock, patch
import httpx
import pymupdf
import pytest
from test_workflows import client, connect

@pytest.fixture(autouse=True)
def clean_added_records():
    initial=client.get('/api/library').json()
    ids={p['id'] for p in initial['papers']};folders={f['id'] for f in initial['folders']}
    yield
    final=client.get('/api/library').json()
    for p in final['papers']:
        if p['id'] not in ids:client.delete('/api/papers/'+p['id'])
    for f in final['folders']:
        if f['id'] not in folders:client.delete('/api/folders/'+f['id'])

@pytest.fixture
def paper():
    doc=pymupdf.open()
    for i in range(3):
        page=doc.new_page()
        page.insert_text((50,70),f'Reader details {uuid.uuid4().hex} page {i+1}')
        page.insert_text((50,110),'Evidence [1] and [2,3]. Figure 1. Select this sentence.')
    doc.set_metadata({'title':'Reader interaction test'})
    r=client.post('/api/import',files={'file':('reader-test.pdf',doc.tobytes(),'application/pdf')})
    doc.close()
    assert r.status_code==200,r.text
    return r.json()['paper']

def notes(pid):return client.get('/api/notes',params={'paper_id':pid}).json()
def create(p,**kw):
    r=client.post('/api/notes',json={'paper_id':p['id'],'page':1,'kind':'excerpt',**kw})
    assert r.status_code==200,r.text
    return r.json()['id']

def test_multi_page_selection_persists_and_exports_to_each_source_page(paper):
    pid=paper['id']
    pieces=[{'page':1,'quote':'first','rects':[[.1,.1,.2,.03]]},{'page':3,'quote':'last','rects':[[.2,.2,.3,.04]]}]
    create(paper,segments=pieces,quote='first\nlast',color='blue',content='Evidence #methods',tags=['methods'])
    saved=notes(pid)[0]
    assert saved['segments']==pieces and saved['tags']==['methods']
    assert '[第 3 页] last' in client.get(f'/api/papers/{pid}/export/md').text
    with pymupdf.open(stream=client.get(f'/api/papers/{pid}/export/pdf').content,filetype='pdf') as doc:
        assert len(list(doc[0].annots()))==1
        assert not list(doc[1].annots())
        assert len(list(doc[2].annots()))==1
        assert abs(list(doc[0].annots())[0].colors['stroke'][2]-250/255)<.01
    assert client.patch('/api/notes/'+saved['id'],json={'page':2}).status_code==400
    assert client.post('/api/notes',json={'paper_id':pid,'segments':[{'page':9,'rects':[]}]}).status_code==400

def test_undo_redo_preserves_edits_colors_and_deletes_after_reopen(paper):
    pid=paper['id'];nid=create(paper,content='original')
    assert client.patch('/api/notes/'+nid,json={'color':'pink'}).status_code==200
    assert notes(pid)[0]['content']=='original'
    client.patch('/api/notes/'+nid,json={'content':'edited'})
    client.delete('/api/notes/'+nid)
    assert notes(pid)==[]
    client.post(f'/api/papers/{pid}/history/undo',json={})
    assert notes(pid)[0]['content']=='edited' and notes(pid)[0]['color']=='pink'
    client.post(f'/api/papers/{pid}/history/undo',json={})
    assert notes(pid)[0]['content']=='original'
    # New connection/request reads durable history.
    assert client.get(f'/api/papers/{pid}/history').json()=={'undo':2,'redo':2}
    client.post(f'/api/papers/{pid}/history/redo',json={})
    assert notes(pid)[0]['content']=='edited'
    client.patch('/api/notes/'+nid,json={'content':'new branch'})
    assert client.get(f'/api/papers/{pid}/history').json()['redo']==0
    assert client.post(f'/api/papers/{pid}/history/redo',json={}).status_code==409

def test_all_drawing_types_export_and_original_pdf_is_untouched(paper):
    pid=paper['id'];original=client.get(f'/api/papers/{pid}/pdf').content
    for shape in ('rect','ellipse','line','arrow','pen','text'):
        create(paper,kind='text' if shape=='text' else 'drawing',content='中文标注' if shape=='text' else '',geometry={'type':shape,'points':[[.1,.2],[.4,.5]]},color='purple')
    r=client.get(f'/api/papers/{pid}/export/pdf');assert r.status_code==200,r.text
    with pymupdf.open(stream=r.content,filetype='pdf') as doc:
        page_zero=doc[0]
        annotations=list(page_zero.annots())
        assert len(annotations)==6
        assert {a.type[1] for a in annotations}=={'Square','Circle','Line','Ink','FreeText'}
    assert client.get(f'/api/papers/{pid}/export/original').content==original
    assert client.get(f'/api/papers/{pid}/pdf').content==original
    assert client.post('/api/notes',json={'paper_id':pid,'kind':'drawing','geometry':{'type':'pen','points':[[-1,0],[1,1]]}}).status_code==400

def test_free_note_moves_but_anchored_note_cannot_and_reorder_is_atomic(paper):
    pid=paper['id'];a=create(paper,content='a');b=create(paper,content='b');c=create(paper,page=2,quote='anchored',rects=[[.1,.1,.2,.1]])
    r=client.post(f'/api/papers/{pid}/reorder',json={'ids':[b,a]});assert r.status_code==200
    assert [n['id'] for n in sorted(notes(pid),key=lambda n:n['sort_order'])][:2]==[b,a]
    assert client.post(f'/api/papers/{pid}/reorder',json={'ids':[c,a]}).status_code==400
    assert client.patch('/api/notes/'+c,json={'page':3}).status_code==400
    assert client.patch('/api/notes/'+a,json={'page':3}).status_code==200
    client.post(f'/api/papers/{pid}/history/undo',json={})
    assert next(n for n in notes(pid) if n['id']==a)['page']==1

def test_pure_highlights_are_not_organized_notes(paper):
    pid=paper['id'];create(paper,kind='highlight',quote='only a mark');create(paper,kind='summary',content='my thinking')
    row=next(p for p in client.get('/api/library').json()['papers'] if p['id']==pid)
    assert row['note_count']==1
    exported=client.get(f'/api/papers/{pid}/export/md').text
    assert 'my thinking' in exported and 'only a mark' not in exported

def test_folder_cycles_bulk_changes_and_searchable_remarks(paper):
    a=client.post('/api/folders',json={'name':'Parent'}).json()['id'];b=client.post('/api/folders',json={'name':'Child','parent_id':a}).json()['id']
    assert client.patch('/api/folders/'+a,json={'parent_id':b}).status_code==400
    assert client.patch('/api/folders/'+b,json={'name':'Renamed','parent_id':None}).status_code==200
    pid=paper['id'];client.patch('/api/papers/'+pid,json={'remarks':'unique-remark-research','importance':4})
    client.post('/api/papers/'+pid+'/reading-position',json={'page':1,'read_offset':.62,'interaction':'scroll'})
    assert pid in client.get('/api/search',params={'q':'unique-remark-research'}).json()
    r=client.post('/api/papers/bulk-update',json={'ids':[pid],'values':{'folder_id':b,'status':'done','add_tags':['methods']}})
    assert r.status_code==200,r.text
    row=next(p for p in client.get('/api/library').json()['papers'] if p['id']==pid)
    assert row['folder_id']==b and row['status']=='done' and row['tags']==['methods'] and row['read_offset']==.62
    # Invalid selection must not partially update valid records.
    assert client.post('/api/papers/bulk-update',json={'ids':[pid,'missing'],'values':{'status':'unread'}}).status_code==404
    assert next(p for p in client.get('/api/library').json()['papers'] if p['id']==pid)['status']=='done'

def test_translation_chunks_keep_page_identity_and_require_approval(paper):
    pid=paper['id'];client.put('/api/settings',json={'translation_provider':'microsoft'})
    selected=[{'page':1,'quote':'one','rects':[]},{'page':3,'quote':'three','rects':[]}]
    r=client.post('/api/translation/preview',json={'paper_id':pid,'mode':'translate_selection','selection':'one\nthree','segments':selected})
    assert r.status_code==200,r.text
    preview=r.json();assert preview['pages']==[1,3]
    assert client.post('/api/translation/run',json={'token':preview['token']}).status_code==403
    with patch('backend.app.httpx.AsyncClient') as mock:
        session=AsyncMock();session.request.side_effect=[httpx.Response(200,json=[{'translations':[{'text':text}]}],request=httpx.Request('POST','https://example.test')) for text in ('一','三')]
        mock.return_value.__aenter__.return_value=session
        result=client.post('/api/translation/run',json={'token':preview['token'],'action':'translate_selection'})
    assert result.status_code==200,result.text
    saved=client.get(f'/api/papers/{pid}/translations').json()
    assert [(r['page'],r['original'],r['translated']) for r in saved]==[(1,'one','一'),(3,'three','三')]

def test_backup_restore_includes_attachments_translations_and_new_columns(paper):
    pid=paper['id'];client.patch('/api/papers/'+pid,json={'remarks':'restore this','importance':5})
    create(paper,segments=[{'page':3,'quote':'saved','rects':[[.1,.2,.3,.04]]}])
    aid=client.post(f'/api/papers/{pid}/attachments',files={'file':('材料.txt','local supplemental text'.encode(),'text/plain')}).json()['id']
    with connect() as c:c.execute('INSERT INTO translations VALUES(?,?,?,?,?,?,?,?)',(uuid.uuid4().hex,pid,3,'source','译文','test','batch',1))
    backup=client.get('/api/backup').content
    client.delete('/api/papers/'+pid)
    r=client.post('/api/restore',files={'file':('backup.zip',backup,'application/zip')});assert r.status_code==200,r.text
    assert notes(pid)[0]['segments'][0]['page']==3
    assert client.get('/api/attachments/'+aid).content==b'local supplemental text'
    assert 'attachment;' in client.get('/api/attachments/'+aid).headers['content-disposition']
    assert client.get(f'/api/papers/{pid}/translations').json()[0]['translated']=='译文'
    assert next(p for p in client.get('/api/library').json()['papers'] if p['id']==pid)['remarks']=='restore this'

def test_older_backups_restore_with_schema_defaults(paper):
    pid=paper['id'];raw=client.get('/api/backup').content
    with tempfile.TemporaryDirectory() as temp:
        with zipfile.ZipFile(io.BytesIO(raw)) as source:
            path=Path(temp)/'old.sqlite3';path.write_bytes(source.read('library.sqlite3'))
            with sqlite3.connect(path) as c:
                for table,fields in {'papers':['remarks','importance','impact_factor','quartile','metric_year','read_offset','version_group'],'notes':['segments','geometry','sort_order']}.items():
                    for field in fields:c.execute(f'ALTER TABLE {table} DROP COLUMN {field}')
                for table in ('translations','attachments','reading_activity','note_history'):c.execute('DROP TABLE '+table)
            out=io.BytesIO()
            with zipfile.ZipFile(out,'w') as z:
                for item in source.infolist():z.writestr(item.filename,path.read_bytes() if item.filename=='library.sqlite3' else source.read(item.filename))
        client.delete('/api/papers/'+pid)
        r=client.post('/api/restore',files={'file':('old.zip',out.getvalue(),'application/zip')})
    assert r.status_code==200,r.text
    assert next(p for p in client.get('/api/library').json()['papers'] if p['id']==pid)['read_offset']==0

def test_versions_keep_separate_annotations_and_activity_is_real(paper):
    first=paper;doc=pymupdf.open();doc.new_page().insert_text((40,40),'Another version '+uuid.uuid4().hex)
    other=client.post('/api/import',files={'file':('v2.pdf',doc.tobytes(),'application/pdf')}).json()['paper'];doc.close()
    nid=create(first,content='only in first')
    r=client.post(f"/api/papers/{first['id']}/versions",json={'other_id':other['id']});assert r.status_code==200
    assert {v['id'] for v in r.json()}=={first['id'],other['id']}
    assert notes(other['id'])==[] and notes(first['id'])[0]['id']==nid
    before=client.get('/api/statistics').json()['seconds']
    assert client.post(f"/api/papers/{first['id']}/activity",json={'seconds':20}).status_code==200
    assert client.post(f"/api/papers/{first['id']}/activity",json={'seconds':3000}).status_code==400
    assert client.get('/api/statistics').json()['seconds']==before+20

def test_local_model_preview_keeps_page_provenance_without_adding_unselected_text(paper):
    client.put('/api/settings',json={'provider':'ollama','base_url':'http://127.0.0.1:11434/v1','model':'qwen3-vl:4b','translation_provider':'model'})
    r=client.post('/api/translation/preview',json={'paper_id':paper['id'],'mode':'translate_selection','question':'Translate','selection':'one three','segments':[{'page':1,'quote':'one','rects':[]},{'page':3,'quote':'three','rects':[]}]})
    assert r.status_code==200,r.text
    preview=r.json();assert not preview['remote'] and preview['pages']==[1,3]
    text=preview['payload']['messages'][-1]['content']
    assert text == 'one three'
    assert preview['review']['sections'][-1]['text'] == text
    assert paper['title'] not in text

def test_local_images_export_and_oversized_notes_are_not_silently_truncated(paper):
    image='data:image/png;base64,iVBORw0KGgo='
    create(paper,content='Local image\n\n![example]('+image+')')
    export=client.get(f"/api/papers/{paper['id']}/export/html").text
    assert '<img alt="example" src="'+image+'">' in export
    rejected=client.post('/api/notes',json={'paper_id':paper['id'],'content':'x'*2200001})
    assert rejected.status_code==413
    assert len(notes(paper['id']))==1
