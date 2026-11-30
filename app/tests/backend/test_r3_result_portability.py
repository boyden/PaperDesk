"""ENG024 integration: authoritative AI result -> note -> chat deletion -> portable restore -> resource ZIP.

Synthetic files and local contexts only. This checks the combined protocol rather than borrowing a unit PASS.
"""
import io
import hashlib
import json
import zipfile
from pathlib import Path
import pymupdf

from backend.context import AppContext
from backend.notes import ai_results, exports
from backend.settings import restore, service as settings
from backend.translation import assistant, chat_records
from test_ai_answer_provenance import finish, prepare

PAPER = 'a' * 32


def backup_bytes(context):
    path, cleanup = settings.backup(context)
    try:
        return path.read_bytes()
    finally:
        cleanup()


def test_saved_figure_and_note_link_survive_chat_deletion_and_repeated_restore(tmp_path):
    ctx = AppContext(Path(__file__).resolve().parents[2], tmp_path / 'source')
    ctx.initialize()
    doc = pymupdf.open()
    for index in range(3):
        page = doc.new_page()
        page.insert_text((50, 70), 'Synthetic provenance page %d' % (index + 1))
        page.draw_rect(pymupdf.Rect(50, 100, 200, 200), fill=(.2, .4, .7))
    raw = doc.tobytes()
    doc.close()
    filename = PAPER + '.pdf'
    (ctx.files / filename).write_bytes(raw)
    with ctx.connect() as c:
        c.execute('INSERT INTO papers(id,title,filename,sha256,pages) VALUES(?,?,?,?,?)',
                  (PAPER, 'Synthetic provenance paper', filename, hashlib.sha256(raw).hexdigest(), 3))
        c.executemany('INSERT INTO page_text VALUES(?,?,?)', [(PAPER, p, 'Evidence page %d' % p) for p in range(1, 4)])
    item = prepare(ctx, pid=PAPER, figure={'page': 2, 'rect': [.05, .04, .35, .12], 'label': 'Figure 1'})
    answer_id = finish(ctx, item, 'Answer for the original frozen figure')
    saved = ai_results.save_answer(ctx, answer_id, {})
    with ctx.connect() as c:
        original = dict(c.execute('SELECT * FROM ai_note_sources WHERE note_id=?', (saved['id'],)).fetchone())
    assistant.delete_message(ctx, PAPER, answer_id)
    archive = backup_bytes(ctx)
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        manifest = json.loads(z.read('manifest.json'))
        assert manifest['format_version'] == 3
    target = AppContext(Path(__file__).resolve().parents[2], tmp_path / 'restored')
    target.initialize()
    for attempt in range(2):
        preview = restore.preview(target, io.BytesIO(archive), 'current-results.zip')
        restore.apply(target, preview['id'])
        assert ai_results.note_state(target, answer_id)['note_id'] == saved['id']
        assert ai_results.save_answer(target, answer_id, {})['id'] == saved['id']
        with target.connect() as c:
            copied = dict(c.execute('SELECT * FROM ai_note_sources WHERE note_id=?', (saved['id'],)).fetchone())
            assert copied == original
            assert c.execute('SELECT COUNT(*) FROM notes WHERE id=?', (saved['id'],)).fetchone()[0] == 1
        shown = chat_records.chats(target, PAPER)
        assert not any(row['id'] == answer_id for row in shown)
        question = next(row for row in shown if row['role'] == 'user')
        assert question['provenance']['figures'][0]['image'] == json.loads(original['source_json'])['figures'][0]['image']
    resource_export = exports.notes_document(target, target.paper(PAPER), 'md')
    with zipfile.ZipFile(io.BytesIO(resource_export.content)) as bundle:
        text = bundle.read('notes.md').decode('utf-8')
        images = [name for name in bundle.namelist() if name.startswith('images/')]
        assert len(images) == 1 and 'images/' in text and 'data:image' not in text
        assert 'Why this finding?' in text and 'Answer for the original frozen figure' in text
        assert item['pdf_sha256'] in text and 'Figure 1' in text
        assert bundle.read(images[0]).startswith(b'\x89PNG\r\n\x1a\n')
