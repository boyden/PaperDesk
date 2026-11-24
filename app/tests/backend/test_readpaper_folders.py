from api_contract_helpers import update_paper
import hashlib
import json
import uuid
import zipfile

import pymupdf
import pytest
from api_contract_helpers import restore_backup, create_note
from test_core_api import client, connect
from backend import app as module
from backend.integrations.readpaper.importer import merge_export
from backend.library.readpaper_sources import stable


def export_fixture(path, broken=False):
    doc=pymupdf.open();page=doc.new_page();page.insert_text((50,70),'Synthetic folder restore '+uuid.uuid4().hex);raw=doc.tobytes();doc.close()
    attachment={'relativePath':'pdfs/sample/paper.pdf','checksum':hashlib.sha256(raw).hexdigest(),'fileSize':len(raw)}
    if broken:attachment['checksum']='bad'
    records=[{'id':'one','sourceDocId':'one','docName':'中文 title remains unchanged','paperPdf':{'attachment':attachment},'folderRelations':[{'folderId':'parent'},{'folderId':'child'}],'note':{'original':'Keep source geometry intact'}},
             {'id':'two','sourceDocId':'two','docName':'Duplicate PDF','paperPdf':{'attachment':attachment},'folderRelations':[{'folderId':'second'},{'folderId':'0'}]}]
    data={'docFolders':[{'id':'parent','parentId':'0','name':'MIRROR','sort':2},{'id':'child','parentId':'parent','name':'Dataset','sort':1},{'id':'second','parentId':'0','name':'Spatial Omics','sort':0}], 'docs':records}
    with zipfile.ZipFile(path,'w') as z:z.writestr('data.json',json.dumps(data));z.writestr(attachment['relativePath'],raw)
    return raw


def test_restore_multifolder_dedup_idempotence_and_preserve_existing(tmp_path):
    archive=tmp_path/'source.zip';raw=export_fixture(archive)
    p=client.post('/api/import',files={'file':('existing.pdf',raw,'application/pdf')}).json()['paper']
    pid=p['id'];note=create_note(client, {'paper_id':pid,'page':1,'kind':'excerpt','content':'Keep my note','quote':'original'}).json()
    before_notes=client.get('/api/notes',params={'paper_id':pid}).json()
    try:
        with connect() as c:
            before=tuple(c.execute('SELECT * FROM papers WHERE id=?',(pid,)).fetchone())
            report=merge_export(c,archive,module.ctx.data)
            assert tuple(c.execute('SELECT * FROM papers WHERE id=?',(pid,)).fetchone())==before
        assert report['added']==0 and report['matched']==2
        result=next(x for x in client.get('/api/library').json()['papers'] if x['id']==pid)
        ids={stable('folder',x) for x in ['parent','child','second']}
        assert set(result['folder_ids'])==ids
        assert client.get('/api/notes',params={'paper_id':pid}).json()==before_notes
        assert client.get(f'/api/papers/{pid}/pdf').content==raw
        with connect() as c:
            again=merge_export(c,archive,module.ctx.data)
            assert again['already_imported']==2 and again['added']==0
        # Editing metadata does not erase other folder memberships.
        updated=update_paper(client, f'/api/papers/{pid}', {'title':'New title'}).json()
        assert set(updated['folder_ids'])==ids
        # The single-folder field is gone from the protocol (architecture 05 M1).
        assert client.patch(f'/api/papers/{pid}',json={'title':'No','folder_id':stable('folder','child')}).status_code==400
        invalid=update_paper(client, f'/api/papers/{pid}', {'title':'Must not save','folder_ids':['missing']})
        assert invalid.status_code==400
        assert next(x for x in client.get('/api/library').json()['papers'] if x['id']==pid)['title']=='New title'
        kept=[stable('folder','child'),stable('folder','second')]
        changed=update_paper(client, f'/api/papers/{pid}', {'folder_ids':kept}).json();assert changed['folder_ids']==kept
        client.delete('/api/folders/'+kept[0])
        after=next(x for x in client.get('/api/library').json()['papers'] if x['id']==pid)
        assert after['folder_ids']==[kept[1]] and 'folder_id' not in after
        # Explicit Move replaces memberships; adding details never does.
        assert client.post('/api/papers/bulk-update',json={'ids':[pid],'values':{'folder_ids':[stable('folder','parent')]}}).status_code==200
        assert client.post('/api/papers/bulk-update',json={'ids':[pid],'values':{'folder_id':stable('folder','parent')}}).status_code==400
        after=next(x for x in client.get('/api/library').json()['papers'] if x['id']==pid)
        assert after['folder_ids']==[stable('folder','parent')]
    finally:
        client.delete('/api/papers/'+pid)
        for key in ['parent','child','second']:client.delete('/api/folders/'+stable('folder',key))


def test_bad_source_checksum_rolls_back_folders_and_files(tmp_path):
    archive=tmp_path/'bad.zip';export_fixture(archive,broken=True)
    before=client.get('/api/library').json()
    with connect() as c:
        with pytest.raises(ValueError,match='checksum'):
            merge_export(c,archive,module.ctx.data)
    assert client.get('/api/library').json()==before


def test_reimported_pdf_keeps_existing_folders_and_adds_selected_folder(tmp_path):
    raw=export_fixture(tmp_path/'source.zip')
    folder=client.post('/api/folders',json={'name':'Second directory'}).json()
    original=client.post('/api/import',files={'file':('paper.pdf',raw,'application/pdf')}).json()['paper']
    try:
        result=client.post('/api/import',params={'folder':folder['id']},files={'file':('same.pdf',raw,'application/pdf')}).json()
        assert result['status']=='existing' and result['paper']['id']==original['id']
        assert result['paper']['folder_ids']==[folder['id']]
        assert result['paper']['sha256']==original['sha256']
    finally:
        client.delete('/api/papers/'+original['id'])
        client.delete('/api/folders/'+folder['id'])


def test_new_folder_memberships_and_source_archive_survive_backup_restore(tmp_path):
    archive=tmp_path/'source.zip';raw=export_fixture(archive)
    try:
        with connect() as c:
            report=merge_export(c,archive,module.ctx.data)
            pid=c.execute('SELECT paper_id FROM readpaper_sources WHERE source_id=?',('one',)).fetchone()[0]
            source_rows=[tuple(r) for r in c.execute('SELECT * FROM readpaper_sources WHERE paper_id=? ORDER BY source_id',(pid,))]
            reading=c.execute('SELECT read_position_known,read_position_evidence,last_read_at,page,read_offset FROM papers WHERE id=?',(pid,)).fetchone()
            assert tuple(reading)==(0,'source_progress_missing',0,1,0)
        assert report['added']==1 and report['matched']==1
        backup=client.get('/api/backup');assert backup.status_code==200
        assert client.delete('/api/papers/'+pid).status_code==200
        for key in ['child','parent','second']:client.delete('/api/folders/'+stable('folder',key))
        restored=restore_backup(client, backup.content, 'backup.zip')
        assert restored.status_code==200,restored.text
        paper=next(p for p in client.get('/api/library').json()['papers'] if p['id']==pid)
        assert set(paper['folder_ids'])=={stable('folder',x) for x in ['parent','child','second']}
        assert client.get(f'/api/papers/{pid}/pdf').content==raw
        with connect() as c:
            assert [tuple(r) for r in c.execute('SELECT * FROM readpaper_sources WHERE paper_id=? ORDER BY source_id',(pid,))]==source_rows
            assert c.execute('SELECT sort_order FROM folder_order WHERE folder_id=?',(stable('folder','parent'),)).fetchone()[0]==2
    finally:
        client.delete('/api/papers/'+stable('paper','one'))
        for key in ['child','parent','second']:client.delete('/api/folders/'+stable('folder',key))
