"""Stable public addresses, legacy migration, collision handling and backup merge."""
import re
import sqlite3
from unittest.mock import patch

import pytest
from api_contract_helpers import create_note
from test_workflows import client
from test_reader_details import paper, clean_added_records
from backend import app as backend
from backend.library import records as library_records


def old_database():
    connection = sqlite3.connect(':memory:')
    connection.row_factory = sqlite3.Row
    connection.execute('CREATE TABLE papers(id TEXT PRIMARY KEY,title TEXT,updated REAL)')
    return connection


def test_existing_database_migration_is_stable_and_preserves_original_fields():
    with old_database() as connection:
        connection.executemany('INSERT INTO papers VALUES(?,?,?)', [('a'*32,'First',1),('b'*32,'Second',2)])
        before = list(connection.execute('SELECT id,title,updated FROM papers'))
        library_records.migrate_short_ids(connection)
        codes = [row[0] for row in connection.execute('SELECT short_id FROM papers')]
        assert len(set(codes)) == 2 and all(re.fullmatch('[a-z]{6}', code) for code in codes)
        assert list(connection.execute('SELECT id,title,updated FROM papers')) == before
        library_records.migrate_short_ids(connection)
        assert [row[0] for row in connection.execute('SELECT short_id FROM papers')] == codes


def test_collisions_retry_and_deleted_addresses_are_not_reassigned():
    with old_database() as connection:
        connection.execute('INSERT INTO papers VALUES(?,?,?)', ('a'*32,'First',1))
        with patch.object(library_records,'short_id_candidate',return_value='abcdef'):
            library_records.migrate_short_ids(connection)
        connection.execute('DELETE FROM papers')
        connection.execute('INSERT INTO papers(id,title) VALUES(?,?)', ('b'*32,'Second'))
        with patch.object(library_records,'short_id_candidate',side_effect=['abcdef','ghijkl']) as generate:
            assert library_records.assign_short_id(connection,'b'*32) == 'ghijkl'
            assert generate.call_count == 2
        connection.execute('INSERT INTO papers(id,title) VALUES(?,?)', ('a'*32,'Restored first'))
        assert library_records.assign_short_id(connection,'a'*32) == 'abcdef'
        with pytest.raises(sqlite3.IntegrityError):
            connection.execute('UPDATE papers SET short_id=? WHERE id=?',('abcdef','b'*32))


def test_import_metadata_and_attachment_keep_fixed_six_letter_ids(paper):
    assert re.fullmatch('[a-z]{6}',paper['short_id'])
    metadata = client.post('/api/metadata',json={'title':'Short address metadata'}).json()['paper']
    assert re.fullmatch('[a-z]{6}',metadata['short_id'])
    assert metadata['short_id'] != paper['short_id']
    # Alter PDF metadata to make a new file instead of duplicate detection.
    import pymupdf
    raw=client.get('/api/papers/'+paper['id']+'/pdf').content
    with pymupdf.open(stream=raw,filetype='pdf') as document:
        document.set_metadata({'title':'Attached version'})
        raw=document.tobytes()
    attached=client.post('/api/import?attach_to='+metadata['id'],files={'file':('attached.pdf',raw,'application/pdf')}).json()['paper']
    assert attached['id'] == metadata['id'] and attached['short_id'] == metadata['short_id']


@pytest.mark.parametrize('conflict',[False,True])
def test_backup_restore_preserves_addresses_and_never_overwrites_a_local_collision(paper,tmp_path,conflict):
    backup=client.get('/api/backup').content
    note=create_note(client, {'paper_id':paper['id'],'page':1,'content':'Keep original document identity'}).json()
    backup=client.get('/api/backup').content
    with patch.object(backend.ctx, 'db',tmp_path/'restored.sqlite3'):
        backend.ctx.initialize()
        if conflict:
            with patch.object(library_records,'short_id_candidate',return_value=paper['short_id']):
                local=client.post('/api/metadata',json={'title':'Already owns this short address'}).json()['paper']
        response=client.post('/api/restore',files={'file':('backup.zip',backup)})
        assert response.status_code == 200,response.text
        papers={p['id']:p for p in client.get('/api/library').json()['papers']}
        restored=papers[paper['id']]
        assert re.fullmatch('[a-z]{6}',restored['short_id'])
        if conflict:
            assert papers[local['id']]['short_id'] == local['short_id']
            assert restored['short_id'] != local['short_id']
        else:
            assert restored['short_id'] == paper['short_id']
        notes=client.get('/api/notes?paper_id='+paper['id']).json()
        assert any(n['id']==note['id'] and n['paper_id']==paper['id'] for n in notes)
        same=client.post('/api/restore',files={'file':('backup.zip',backup)})
        assert same.status_code == 200 and same.json()['imported']==0
        assert next(p for p in client.get('/api/library').json()['papers'] if p['id']==paper['id'])['short_id']==restored['short_id']
