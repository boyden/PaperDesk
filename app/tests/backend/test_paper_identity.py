"""The same stable object identity across metadata, PDF attachment and portable restore."""
import io
from pathlib import Path

import pymupdf
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.context import AppContext


def test_new_metadata_attachment_and_restore_keep_the_same_stable_ids(tmp_path):
    ctx=AppContext(Path(__file__).resolve().parents[2],tmp_path/'source')
    with TestClient(create_app(ctx)) as client:
        made=client.post('/api/metadata',json={'title':'Stable identity example'}).json()['paper']
        pid=made['id']
        assert len(pid)==32 and 'short_id' not in made
        with pymupdf.open() as pdf:
            page=pdf.new_page();page.insert_text((50,50),'Stable identity example')
            pdf.set_metadata({'title':'Stable identity example'})
            raw=pdf.tobytes()
        attached=client.post('/api/import?attach_to='+pid,files={'file':('original.pdf',raw,'application/pdf')})
        assert attached.status_code==200,attached.text
        assert attached.json()['paper']['id']==pid
        backup=client.get('/api/backup').content
        before=client.get('/api/papers/'+pid).json()
    restored=AppContext(ctx.root,tmp_path/'restored')
    with TestClient(create_app(restored)) as client:
        from api_contract_helpers import restore_backup
        response=restore_backup(client,backup,'backup.zip')
        assert response.status_code==200,response.text
        after=client.get('/api/papers/'+pid).json()
        for field in ('id','title','sha256','authors','journal','doi'):
            assert after[field]==before[field]
        assert client.get('/api/papers/'+pid+'/pdf').content==raw
