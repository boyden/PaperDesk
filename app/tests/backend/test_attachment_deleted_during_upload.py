"""A17: a multipart read cannot insert into a paper deleted while it awaited bytes."""
import asyncio
import hashlib
import sqlite3
import time
import uuid
from pathlib import Path

import httpx
import pymupdf
import pytest
from starlette.datastructures import UploadFile

from backend.app import create_app
from backend.context import AppContext
from backend.notes import service as notes
from backend.shared.errors import NotFound


def pdf_bytes(label):
    document = pymupdf.open()
    page = document.new_page()
    page.insert_text((50, 70), 'A17 isolated attachment ' + label)
    content = document.tobytes()
    document.close()
    return content


def owned_rows(ctx, pid):
    with ctx.connect() as connection:
        result = {}
        tables = connection.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall()
        for (table,) in tables:
            columns = [row[1] for row in connection.execute('PRAGMA table_info("' + table + '")')]
            if table == 'papers':
                query = 'SELECT * FROM papers WHERE id=?'
            elif 'paper_id' in columns:
                query = 'SELECT * FROM "' + table + '" WHERE paper_id=?'
            else:
                continue
            result[table] = [tuple(row) for row in connection.execute(query, (pid,))]
        return result


def test_late_upload_and_retry_explain_deleted_target_without_touching_other_paper(tmp_path, monkeypatch):
    async def scenario():
        ctx = AppContext(Path(__file__).resolve().parents[2], tmp_path / 'library')
        ctx.initialize()
        app = create_app(ctx)
        transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
        async with httpx.AsyncClient(transport=transport, base_url='http://testserver') as client:
            papers, originals = [], {}
            for label in ('A', 'B'):
                content = pdf_bytes(label)
                original = tmp_path / (label + '-original.pdf')
                original.write_bytes(content)
                originals[original] = hashlib.sha256(content).hexdigest()
                response = await client.post('/api/import', files={'file': (label + '.pdf', content, 'application/pdf')},
                    data={'request_id': 'r1.' + str(int(time.time() * 1000)) + '.' + uuid.uuid4().hex})
                assert response.status_code == 200, response.text
                paper = response.json()['paper']
                papers.append(paper)
                response = await client.post('/api/papers/' + paper['id'] + '/attachments',
                    files={'file': ('same.bin', b'shared attachment bytes')})
                assert response.status_code == 200, response.text
            a, b = papers
            b_before = owned_rows(ctx, b['id'])
            b_pdf = (ctx.files / b['filename']).read_bytes()
            entered, release = asyncio.Event(), asyncio.Event()
            seen = []
            original_read = UploadFile.read

            async def delayed_read(upload, *args, **kwargs):
                if upload.filename == 'late.bin':
                    seen.append(upload)
                    assert ctx.paper(a['id'])['id'] == a['id']
                    entered.set()
                    await release.wait()
                return await original_read(upload, *args, **kwargs)

            monkeypatch.setattr(UploadFile, 'read', delayed_read)
            pending = asyncio.create_task(client.post('/api/papers/' + a['id'] + '/attachments',
                files={'file': ('late.bin', b'late bytes awaiting target deletion')}))
            try:
                await asyncio.wait_for(entered.wait(), 5)
                deleted = await client.delete('/api/papers/' + a['id'])
                assert deleted.status_code == 200 and deleted.json()['ok'], deleted.text
            finally:
                release.set()
            late = await asyncio.wait_for(pending, 5)
            assert late.status_code == 404, late.text
            assert late.json() == {'detail': '文献不存在'}
            retry = await client.post('/api/papers/' + a['id'] + '/attachments', files={'file': ('retry.bin', b'retry')})
            assert retry.status_code == 404 and retry.json() == late.json()
            assert all(upload.file.closed for upload in seen)
            with ctx.connect() as connection:
                assert connection.execute('SELECT 1 FROM papers WHERE id=?', (a['id'],)).fetchone() is None
                assert connection.execute('SELECT count(*) FROM attachments WHERE paper_id=?', (a['id'],)).fetchone()[0] == 0
                assert not connection.execute('PRAGMA foreign_key_check').fetchall()
            assert owned_rows(ctx, b['id']) == b_before
            assert (ctx.files / b['filename']).read_bytes() == b_pdf
            assert {path: hashlib.sha256(path.read_bytes()).hexdigest() for path in originals} == originals
            assert not (ctx.files / a['filename']).exists()
    asyncio.run(scenario())


def test_attachment_service_rejects_missing_target_before_insert(tmp_path):
    ctx = AppContext(Path(__file__).resolve().parents[2], tmp_path / 'library')
    ctx.initialize()
    with pytest.raises(NotFound, match='文献不存在'):
        notes.add_attachment(ctx, uuid.uuid4().hex, 'missing.bin', b'bytes')
    with ctx.connect() as connection:
        assert connection.execute('SELECT count(*) FROM attachments').fetchone()[0] == 0
        assert not connection.execute('PRAGMA foreign_key_check').fetchall()


def test_attachment_insert_error_is_not_misreported_as_missing_target(tmp_path):
    ctx = AppContext(Path(__file__).resolve().parents[2], tmp_path / 'library')
    ctx.initialize()
    pid = uuid.uuid4().hex
    with ctx.connect() as connection:
        connection.execute('INSERT INTO papers(id,title,created,updated) VALUES(?,?,?,?)', (pid, 'Existing target', time.time(), time.time()))
        connection.execute("CREATE TRIGGER reject_attachment BEFORE INSERT ON attachments BEGIN SELECT RAISE(ABORT, 'controlled attachment write failure'); END")
    with pytest.raises(sqlite3.IntegrityError, match='controlled attachment write failure'):
        notes.add_attachment(ctx, pid, 'protected.bin', b'bytes')
    with ctx.connect() as connection:
        assert connection.execute('SELECT 1 FROM papers WHERE id=?', (pid,)).fetchone()
        assert connection.execute('SELECT count(*) FROM attachments').fetchone()[0] == 0
