"""ENG027 / S01–S05: isolated synthetic PDFs, no app singleton or external provider."""
import asyncio
import hashlib
import json
import uuid
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pymupdf
import pytest

from backend.context import AppContext
from backend.notes import ai_results, service as notes
from backend.shared.errors import Conflict, InvalidInput
from backend.translation import assistant, asking, chat_kinds, chat_records, service


PAPER_A, PAPER_B = 'a' * 32, 'b' * 32


@pytest.fixture
def ctx(tmp_path):
    value = AppContext(Path(__file__).resolve().parents[2], tmp_path / 'isolated')
    value.initialize()
    with value.connect() as c:
        chat_records.migrate(c)
        ai_results.migrate(c)
    for pid in (PAPER_A, PAPER_B):
        pdf = pymupdf.open()
        for page in range(1, 4):
            sheet = pdf.new_page()
            sheet.insert_text((50, 70), '%s page %d left figure' % (pid, page))
            sheet.draw_rect(pymupdf.Rect(300, 80, 450, 160), color=(page / 3, 0, 0), fill=(0, page / 3, .5))
        content = pdf.tobytes()
        pdf.close()
        filename = pid + '.pdf'
        (value.files / filename).write_bytes(content)
        with value.connect() as c:
            c.execute('INSERT INTO papers(id,title,filename,sha256,pages) VALUES(?,?,?,?,?)',
                      (pid, 'Synthetic ' + pid, filename, hashlib.sha256(content).hexdigest(), 3))
            c.executemany('INSERT INTO page_text VALUES(?,?,?)', [(pid, p, '%s page %d original text' % (pid, p)) for p in range(1, 4)])
    return value


def prepare(ctx, pid=PAPER_A, **body):
    settings = {**ctx.get_settings(), 'provider': 'openai', 'base_url': 'https://api.openai.com/v1',
                'model': 'gpt-4o', 'api_key': 'synthetic-only', 'context_window': 32768, 'reasoning_effort': ''}
    with patch('backend.translation.budget.require_window', return_value=(32768, 'synthetic')):
        item, preview = assistant.question_preview(ctx, {'paper_id': pid, 'question': 'Why this finding?', 'mode': 'chat', 'history_ids': [], **body}, settings)
    assert item is not None
    return item


def finish(ctx, item, content='Evidence-based answer', kind=chat_kinds.AI, partial=False):
    chat_records.begin_turn(ctx, item)
    with ctx.connect() as c:
        return chat_records.record_chat(c, item['pid'], item['question'], content, kind, item['ai_turn_id'], partial=partial)


def row(ctx, nid):
    with ctx.connect() as c:
        return dict(c.execute('SELECT * FROM notes WHERE id=?', (nid,)).fetchone())


def test_s01_save_after_page_change_and_reopen_is_same_original_source(ctx):
    item = prepare(ctx, selection='page one quote', segments=[{'page': 1, 'quote': 'page one quote', 'rects': [[.1, .1, .2, .1]]}])
    aid = finish(ctx, item)
    with ctx.connect() as c:
        c.execute('UPDATE papers SET page=3 WHERE id=?', (PAPER_A,))
    saved = ai_results.save_answer(ctx, aid, {})
    assert row(ctx, saved['id'])['page'] == 1
    assert row(ctx, saved['id'])['quote'] == 'page one quote'
    assert ai_results.note_state(ctx, aid)['note_id'] == saved['id']
    assert ai_results.save_answer(ctx, aid, {})['id'] == saved['id']
    reopened = chat_records.chats(ctx, PAPER_A)
    assert reopened[-1]['answer_id'] == aid and reopened[-1]['provenance']['pages'] == [1]
    assert reopened[0]['provenance']['question'] == 'Why this finding?'


def test_s02_cross_paper_multi_segment_and_replaced_file_keep_versions(ctx):
    parts = [{'page': 1, 'quote': 'first excerpt', 'rects': []}, {'page': 3, 'quote': 'third excerpt', 'rects': []}]
    first = prepare(ctx, selection='first excerpt\nthird excerpt', segments=parts)
    second = prepare(ctx, PAPER_B, selection='other paper', page=2)
    a, b = finish(ctx, first), finish(ctx, second)
    original_sha = first['pdf_sha256']
    with ctx.connect() as c:
        c.execute('UPDATE papers SET sha256=?,pages=1 WHERE id=?', ('f' * 64, PAPER_A))
    na, nb = ai_results.save_answer(ctx, a, {}), ai_results.save_answer(ctx, b, {})
    assert row(ctx, na['id'])['anchor_sha'] == original_sha
    assert json.loads(row(ctx, na['id'])['segments']) == parts
    assert row(ctx, nb['id'])['paper_id'] == PAPER_B and row(ctx, nb['id'])['page'] == 2
    shown = next(n for n in notes.paper_notes(ctx, PAPER_A) if n['id'] == na['id'])
    assert shown['ai_source']['source']['pdf_sha256'] == original_sha and shown['old_file_anchor']
    assert row(ctx, na['id'])['content'] == 'Evidence-based answer'


def test_s03_two_figures_same_page_keep_exact_distinct_images_and_question(ctx):
    left = prepare(ctx, figure={'page': 2, 'rect': [.05, .04, .35, .12], 'label': 'Figure 1'})
    right = prepare(ctx, figure={'page': 2, 'rect': [.48, .08, .3, .16], 'label': 'Figure 2'})
    a, b = finish(ctx, left), finish(ctx, right)
    turns = [r for r in chat_records.chats(ctx, PAPER_A) if r['role'] == 'assistant']
    images = [r['provenance']['figures'][0]['image'] for r in turns]
    assert images[0] != images[1] and all(v.startswith('data:image/png;base64,') for v in images)
    for answer, expected in zip((a, b), images):
        saved = ai_results.save_answer(ctx, answer, {})
        note = row(ctx, saved['id'])
        assert note['content'] == 'Evidence-based answer'
        shown = next(n for n in notes.paper_notes(ctx, PAPER_A) if n['id'] == saved['id'])
        assert shown['ai_source']['source']['figures'][0]['image'] == expected
        assert shown['ai_source']['question'] == 'Why this finding?'
        assistant.delete_message(ctx, PAPER_A, answer)
        assert row(ctx, saved['id'])['content'] == note['content']
        assert ai_results.save_answer(ctx, answer, {})['id'] == saved['id']


def test_s04_legacy_unknown_never_pairs_nearby_question_or_current_page(ctx):
    with ctx.connect() as c:
        c.executemany('INSERT INTO chats VALUES(?,?,?,?,?,?)', [('old-q', PAPER_A, 'user', 'Wrong neighbour', 1, None), ('old-a', PAPER_A, 'assistant', 'Old answer', 2, None)])
        c.execute('UPDATE papers SET page=3 WHERE id=?', (PAPER_A,))
    saved = ai_results.save_answer(ctx, 'old-a', {})
    note = row(ctx, saved['id'])
    assert note['page'] == 0 and note['quote'] == '' and json.loads(note['segments']) == []
    assert note['content'] == 'Old answer'
    shown = notes.paper_notes(ctx, PAPER_A)[0]
    assert shown['ai_source']['question'] == '' and shown['ai_source']['source']['status'] == 'unknown'
    assert 'Wrong neighbour' not in json.dumps(shown, ensure_ascii=False)


def test_s04_partial_and_stopped_turn_have_truthful_integrity(ctx):
    first = prepare(ctx, selection='original source', page=1)
    aid = finish(ctx, first, 'Partial model answer', chat_kinds.UNFINISHED, True)
    saved = ai_results.save_answer(ctx, aid, {})
    assert row(ctx, saved['id'])['content'] == 'Partial model answer'
    assert notes.paper_notes(ctx, PAPER_A)[0]['ai_source']['source']['state'] == 'unfinished'
    retry = prepare(ctx, selection='new source', page=2)
    next_aid = finish(ctx, retry)
    assert next_aid != aid
    assert chat_records.chats(ctx, PAPER_A)[-1]['provenance']['pages'] == [2]


def test_stable_identity_survives_receipt_cleanup_deleted_requires_explicit_recreation(ctx):
    aid = finish(ctx, prepare(ctx, selection='source', page=1))
    first = ai_results.save_answer(ctx, aid, {})
    with ctx.connect() as c:
        c.execute('DELETE FROM note_creation_receipts')
    assert ai_results.save_answer(ctx, aid, {})['id'] == first['id']
    notes.delete_note(ctx, first['id'])
    assert ai_results.note_state(ctx, aid)['status'] == 'deleted'
    with pytest.raises(Conflict):
        ai_results.save_answer(ctx, aid, {})
    again = ai_results.save_answer(ctx, aid, {'recreate': True, 'deleted_note_id': first['id']})
    assert again['id'] != first['id']
    assert ai_results.save_answer(ctx, aid, {'recreate': True, 'deleted_note_id': first['id']})['id'] == again['id']
    notes.delete_note(ctx, again['id'])
    with pytest.raises(Conflict):
        ai_results.save_answer(ctx, aid, {'recreate': True, 'deleted_note_id': first['id']})


@pytest.mark.parametrize('body', [{'page': 3}, {'content': 'forged'}, {'paper_id': PAPER_B}, {'recreate': 1}])
def test_client_cannot_override_authoritative_answer_source(ctx, body):
    aid = finish(ctx, prepare(ctx, selection='source', page=1))
    with pytest.raises(InvalidInput):
        ai_results.save_answer(ctx, aid, body)


def test_pending_turn_not_saved_and_repeated_completion_cannot_overwrite(ctx):
    item = prepare(ctx, selection='source', page=1)
    chat_records.begin_turn(ctx, item)
    with pytest.raises(Conflict):
        ai_results.save_answer(ctx, item['answer_id'], {})
    aid = finish(ctx, item, 'original answer')
    assert finish(ctx, item, 'original answer') == aid
    with pytest.raises(Conflict):
        finish(ctx, item, 'different answer')


def test_actual_run_persists_before_provider_and_sends_once(ctx):
    item = prepare(ctx, selection='source', page=1)
    observed = []
    async def send(*args, **kwargs):
        with ctx.connect() as c:
            turn = c.execute('SELECT * FROM ai_turns WHERE id=?', (item['ai_turn_id'],)).fetchone()
        observed.append((turn['state'], json.loads(turn['source_json'])['pages']))
        return ('One answer', False, None, False)
    with patch.object(service, 'send_answer', side_effect=send) as transport:
        result = asyncio.run(asking.run_question(ctx, item, 'synthetic-token'))
    assert transport.call_count == 1 and observed == [('sending', [1])]
    assert result['answer_id'] == item['answer_id']
    assert chat_records.chats(ctx, PAPER_A)[-1]['provenance']['state'] == 'complete'


def test_watched_broken_stream_keeps_partial_source_and_never_resends(ctx):
    from backend.shared.errors import UpstreamTimeout
    item = prepare(ctx, selection='page one original', page=1)
    async def broken(*args, **kwargs):
        kwargs['sink'].on_text('received partial evidence')
        raise UpstreamTimeout('synthetic disconnected stream')
    with patch.object(service, 'send_answer', side_effect=broken) as transport:
        with pytest.raises(UpstreamTimeout):
            asyncio.run(asking.run_question(ctx, item, 'synthetic-token', 'run-synthetic-stream'))
    assert transport.call_count == 1
    answer = chat_records.chats(ctx, PAPER_A)[-1]
    assert answer['provenance']['state'] == 'unfinished' and answer['provenance']['pages'] == [1]
    assert 'received partial evidence' in answer['content']
    assert ai_results.save_answer(ctx, answer['answer_id'], {})['status'] == 'saved'


def test_no_text_failure_is_durable_but_not_a_fabricated_chat(ctx):
    from backend.shared.errors import UpstreamTimeout
    item = prepare(ctx, selection='page two original', page=2)
    with patch.object(service, 'send_answer', side_effect=UpstreamTimeout('synthetic timeout')) as transport:
        with pytest.raises(UpstreamTimeout):
            asyncio.run(asking.run_question(ctx, item, 'synthetic-token', 'run-synthetic-failure'))
    assert transport.call_count == 1 and chat_records.chats(ctx, PAPER_A) == []
    with ctx.connect() as c:
        assert c.execute('SELECT state FROM ai_turns WHERE answer_id=?', (item['answer_id'],)).fetchone()[0] == 'failed'


def test_simultaneous_saves_resolve_one_persistent_note(ctx):
    from concurrent.futures import ThreadPoolExecutor
    aid = finish(ctx, prepare(ctx, selection='source', page=1))
    with ThreadPoolExecutor(max_workers=4) as pool:
        saved = list(pool.map(lambda _: ai_results.save_answer(ctx, aid, {})['id'], range(12)))
    assert len(set(saved)) == 1
    with ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM notes').fetchone()[0] == 1


def test_s05_export_and_another_isolated_library_restore_keep_sources_and_identity(ctx, tmp_path):
    import io
    import os
    import zipfile
    from backend.notes import exports
    from backend.settings import service as settings_service
    aid = finish(ctx, prepare(ctx, figure={'page': 2, 'rect': [.48, .08, .3, .16], 'label': 'Figure 2'}))
    saved = ai_results.save_answer(ctx, aid, {})
    original_source = notes.paper_notes(ctx, PAPER_A)[0]['ai_source']
    assistant.delete_message(ctx, PAPER_A, aid)
    markdown = exports.notes_document(ctx, ctx.paper(PAPER_A), 'md')
    html = exports.notes_document(ctx, ctx.paper(PAPER_A), 'html')
    with zipfile.ZipFile(io.BytesIO(markdown.content)) as bundle:
        text = bundle.read('notes.md').decode()
        images = [name for name in bundle.namelist() if name.endswith('.png')]
        assert len(images) == 1 and images[0] in text
        assert bundle.read(images[0]).startswith(b'\x89PNG')
        assert 'Why this finding?' in text and 'Figure 2' in text and aid in text
    assert b'data:image/png;base64,' in html.content and b'Why this finding?' in html.content
    backup, cleanup = settings_service.backup(ctx)
    try:
        archive = backup.read_bytes()
        target = AppContext(ctx.root, tmp_path / 'other-library')
        target.initialize()
        preview = settings_service.restore_preview(target, io.BytesIO(archive), 'synthetic-current.zip')
        settings_service.restore_apply(target, preview['id'])
        assert ai_results.note_state(target, aid)['note_id'] == saved['id']
        assert ai_results.save_answer(target, aid, {})['id'] == saved['id']
        restored = row(target, saved['id'])
        assert restored['content'] == 'Evidence-based answer'
        shown_note = notes.paper_notes(target, PAPER_A)[0]
        assert shown_note['ai_source'] == original_source
        assert shown_note['ai_source']['question'] == 'Why this finding?'
        assert shown_note['ai_source']['source']['figures'][0]['image'].startswith('data:image/png;base64,')
        assert restored['anchor_sha'] == ctx.paper(PAPER_A)['sha256']
        # Deleted answer is not resurrected by the portable package; its surviving question keeps its source.
        assert len(chat_records.chats(target, PAPER_A)) == 1
        assert chat_records.chats(target, PAPER_A)[0]['provenance']['figures'][0]['label'] == 'Figure 2'
        if os.environ.get('PAPERDESK_TEST_ARTIFACTS'):
            destination = Path(os.environ['PAPERDESK_TEST_ARTIFACTS'])
            destination.mkdir(parents=True, exist_ok=True)
            (destination / 's05-notes.zip').write_bytes(markdown.content)
            (destination / 's05-notes.html').write_bytes(html.content)
            (destination / 's05-portable-backup.zip').write_bytes(archive)
    finally:
        cleanup()


def test_portable_ai_source_rejects_remote_images(ctx):
    source = {'status': 'known', 'figures': [{'page': 1, 'rect': [0, 0, .1, .1], 'image': 'https://example.invalid/tracker.png'}]}
    with pytest.raises(InvalidInput):
        chat_records.validate_source_json(json.dumps(source))


def test_optional_edit_keeps_authoritative_original_question_and_source(ctx):
    aid = finish(ctx, prepare(ctx, selection='original quote', page=1), 'original AI response')
    saved = ai_results.save_answer(ctx, aid, {'edited_content': 'My edited interpretation'})
    note = row(ctx, saved['id'])
    assert note['content'] == 'My edited interpretation'
    assert note['page'] == 1 and note['quote'] == 'original quote'
    assert notes.paper_notes(ctx, PAPER_A)[0]['ai_source']['question'] == 'Why this finding?'
    with ctx.connect() as c:
        assert c.execute('SELECT answer FROM ai_note_sources WHERE note_id=?', (saved['id'],)).fetchone()[0] == 'original AI response'
    assert ai_results.save_answer(ctx, aid, {'edited_content': 'a late edit must not overwrite'})['id'] == saved['id']
    assert row(ctx, saved['id'])['content'] == note['content']


def test_reading_projection_is_shared_by_paper_and_library_without_writing_or_guessing(ctx):
    aid = finish(ctx, prepare(ctx, selection='original quote', page=1), 'Original answer')
    saved = ai_results.save_answer(ctx, aid, {'edited_content': 'My interpretation'})
    with ctx.connect() as c:
        c.execute('INSERT INTO notes(id,paper_id,page,kind,content,quote) VALUES(?,?,?,?,?,?)',
                  ('free-note', PAPER_A, 0, 'summary', '## AI 回答\n\nNot an AI association', ''))
        before = c.iterdump()
        before = '\n'.join(before)
    paper = notes.paper_notes(ctx, PAPER_A)
    whole = notes.paper_notes(ctx)
    shown = next(n for n in paper if n['id'] == saved['id'])
    assert shown == next(n for n in whole if n['id'] == saved['id'])
    assert shown['content'] == shown['personal_content'] == 'My interpretation'
    assert shown['ai_source']['question'] == 'Why this finding?'
    assert shown['ai_source']['answer'] == 'Original answer'
    free = next(n for n in paper if n['id'] == 'free-note')
    assert 'ai_source' not in free and 'personal_content' not in free
    with ctx.connect() as c:
        assert '\n'.join(c.iterdump()) == before


def test_note_http_json_reads_preserve_source_and_same_id_after_explicit_body_edit(ctx):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from backend.notes import routes
    aid = finish(ctx, prepare(ctx, figure={'page': 2, 'rect': [.05, .04, .35, .12], 'label': 'Figure 1'}), 'Original answer')
    app = FastAPI()
    app.include_router(routes.router(ctx))
    with TestClient(app) as client:
        response = client.post('/api/ai/answers/' + aid + '/note', json={})
        assert response.status_code == 200
        nid = response.json()['id']
        shown = client.get('/api/notes', params={'paper_id': PAPER_A}).json()[0]
        assert shown['id'] == nid and shown['personal_content'] == shown['content'] == 'Original answer'
        assert shown['ai_source']['answer_id'] == aid and shown['ai_source']['question'] == 'Why this finding?'
        assert shown['ai_source']['source']['figures'][0]['image'].startswith('data:image/png;base64,')
        assert next(note for note in client.get('/api/notes').json() if note['id'] == nid) == shown
        edited = client.patch('/api/notes/' + nid, json={'content': 'My new conclusion', 'expected_fields': {'content': shown['content']}})
        assert edited.status_code == 200
        reopened = client.get('/api/notes', params={'paper_id': PAPER_A}).json()[0]
        assert reopened['id'] == nid and reopened['personal_content'] == 'My new conclusion'
        assert reopened['ai_source'] == shown['ai_source']
        again = client.post('/api/ai/answers/' + aid + '/note', json={}).json()
        assert again['id'] == nid and again['reused']


@pytest.mark.parametrize('edited', [None, 'My previous edited answer\n\n## 来源\n\nThis heading is my own prose'])
def test_legacy_generated_document_is_only_a_read_projection_and_edit_uses_original_cas(ctx, edited):
    aid = finish(ctx, prepare(ctx, selection='quote', page=1), 'Original answer')
    saved = ai_results.save_answer(ctx, aid, {})
    with ctx.connect() as c:
        source = dict(c.execute('SELECT * FROM ai_note_sources WHERE note_id=?', (saved['id'],)).fetchone())
        result = {'answer_id': aid, 'paper_id': PAPER_A, 'question': source['question'],
                  'content': source['answer'], 'source': json.loads(source['source_json'])}
        legacy = ai_results.source_content(result, edited)
        c.execute('UPDATE notes SET content=? WHERE id=?', (legacy, saved['id']))
    old = row(ctx, saved['id'])
    shown = notes.paper_notes(ctx, PAPER_A)[0]
    assert shown['content'] == legacy
    assert shown['personal_content'] == (result['content'] if edited is None else edited)
    assert row(ctx, saved['id']) == old  # Merely opening/listing must not autosave or normalize.
    with pytest.raises(Conflict):
        notes.update_note(ctx, saved['id'], {'content': 'Changed', 'expected_fields': {'content': shown['personal_content']}})
    notes.update_note(ctx, saved['id'], {'content': 'Changed', 'expected_fields': {'content': legacy}})
    reopened = notes.paper_notes(ctx, PAPER_A)[0]
    assert reopened['id'] == saved['id'] and reopened['personal_content'] == 'Changed'
    assert reopened['ai_source'] == shown['ai_source']
    assert ai_results.save_answer(ctx, aid, {})['id'] == saved['id']


def test_user_modified_legacy_source_is_preserved_verbatim_not_removed_by_headings(ctx):
    aid = finish(ctx, prepare(ctx, selection='quote', page=1), 'Original answer')
    saved = ai_results.save_answer(ctx, aid, {})
    with ctx.connect() as c:
        source = dict(c.execute('SELECT * FROM ai_note_sources WHERE note_id=?', (saved['id'],)).fetchone())
        generated = ai_results.source_content({'answer_id': aid, 'paper_id': PAPER_A, 'question': source['question'],
                                              'content': source['answer'], 'source': json.loads(source['source_json'])})
        changed = generated.replace('PDF SHA-256:', 'My deliberately changed PDF source:')
        c.execute('UPDATE notes SET content=? WHERE id=?', (changed, saved['id']))
    shown = notes.paper_notes(ctx, PAPER_A)[0]
    assert shown['content'] == shown['personal_content'] == changed
    exported = ai_results.export_content(shown)
    assert changed in exported and source['answer_id'] in exported
    assert row(ctx, saved['id'])['content'] == changed


def test_ai_source_without_quote_is_not_misclassified_as_a_free_movable_note(ctx):
    aid = finish(ctx, prepare(ctx), 'Whole paper answer')
    saved = ai_results.save_answer(ctx, aid, {})
    original = row(ctx, saved['id'])
    assert original['page'] == 1 and not original['quote'] and json.loads(original['segments']) == []
    with pytest.raises(InvalidInput, match='不能移动'):
        notes.update_note(ctx, saved['id'], {'page': 2, 'expected_fields': {'page': 1}})
    with pytest.raises(InvalidInput, match='不能跨页移动'):
        notes.reorder(ctx, PAPER_A, {'ids': [saved['id']], 'target_page': 2, 'moving_id': saved['id']})
    assert row(ctx, saved['id']) == original


def test_restart_marks_inflight_identity_interrupted_without_resend(ctx):
    item = prepare(ctx, selection='source', page=1)
    chat_records.begin_turn(ctx, item)
    with ctx.connect() as c:
        chat_records.migrate(c)
        turn = c.execute('SELECT state,source_json FROM ai_turns WHERE id=?', (item['ai_turn_id'],)).fetchone()
    assert turn['state'] == 'interrupted' and json.loads(turn['source_json'])['pages'] == [1]
    assert chat_records.chats(ctx, PAPER_A) == []


def test_whole_paper_deletion_cascades_ai_private_snapshots(ctx):
    aid = finish(ctx, prepare(ctx, selection='source', page=1))
    ai_results.save_answer(ctx, aid, {})
    with ctx.connect() as c:
        c.execute('DELETE FROM papers WHERE id=?', (PAPER_A,))
        assert c.execute('SELECT COUNT(*) FROM ai_turns').fetchone()[0] == 0
        assert c.execute('SELECT COUNT(*) FROM ai_note_sources').fetchone()[0] == 0
        assert c.execute('SELECT COUNT(*) FROM ai_answer_notes').fetchone()[0] == 0


def test_late_completion_stays_after_context_boundary_while_sent_source_time_is_fixed(ctx):
    slow = prepare(ctx, selection='slow source', page=1)
    fast = prepare(ctx, selection='fast source', page=2)
    with patch.object(chat_records.time, 'time', return_value=10):
        chat_records.begin_turn(ctx, slow)
    with patch.object(chat_records.time, 'time', return_value=20):
        fast_id = finish(ctx, fast)
    with patch.object(chat_records.time, 'time', return_value=30):
        slow_id = finish(ctx, slow)
    answers = [r for r in chat_records.chats(ctx, PAPER_A) if r['role'] == 'assistant']
    assert [r['id'] for r in answers] == [fast_id, slow_id]
    assert answers[-1]['created'] > answers[0]['created']
    assert answers[-1]['provenance']['sent_at'] == 10


@pytest.mark.parametrize('attached', ['selection', 'figure'])
def test_active_run_reopen_reads_immutable_actual_attachments_without_replaying_request(ctx, attached):
    parts = [{'page': 1, 'quote': 'First original selection', 'rects': [[.1, .2, .3, .1]]},
             {'page': 3, 'quote': 'Last original selection', 'rects': []}]
    item = (prepare(ctx, selection='First original selection\nLast original selection', segments=parts)
            if attached == 'selection' else prepare(ctx, figure={'page': 2, 'rect': [.05, .04, .35, .12], 'label': 'Figure 1'}))
    expected = json.loads(json.dumps(item['source_snapshot']))
    question = item['question']

    async def scenario():
        entered, release = asyncio.Event(), asyncio.Event()

        async def controlled_answer(*args, **kwargs):
            entered.set()
            await release.wait()
            return {'content': 'Synthetic complete answer'}

        with patch.object(asking, 'watched_answer', side_effect=controlled_answer) as execute:
            task = asyncio.create_task(asking.run_question(ctx, item, 'synthetic-token', 'run-reopen-attachments'))
            await entered.wait()
            try:
                item['question'] = 'Later draft, not this question'
                item['source_snapshot']['pages'] = [2]
                item['source_snapshot']['segments'] = []
                item['source_snapshot']['figures'] = []
                item['context'] = 'FULL_INTERNAL_PDF_CONTEXT_NOT_FOR_REOPEN'
                item['payload'] = {'secret': 'PRIVATE_API_PAYLOAD'}
                with ctx.connect() as c:
                    c.execute('UPDATE papers SET page=2,sha256=? WHERE id=?', ('f' * 64, PAPER_A))
                shown = asking.paper_runs(ctx, PAPER_A)
                assert len(shown) == 1 and shown[0]['run_id'] == 'run-reopen-attachments'
                assert shown[0]['question'] == question
                for key, value in expected.items():
                    assert shown[0]['provenance'][key] == value
                assert shown[0]['provenance']['state'] == 'sending'
                assert shown[0]['provenance']['answer_id'] == item['answer_id']
                from fastapi import FastAPI
                from fastapi.testclient import TestClient
                from backend.translation import routes
                app = FastAPI()
                app.include_router(routes.router(ctx))
                with TestClient(app) as client:
                    response = client.get('/api/papers/' + PAPER_A + '/ai-runs')
                    assert response.status_code == 200
                    assert response.json() == shown
                    assert client.get('/api/papers/' + PAPER_B + '/ai-runs').json() == []
                assert asking.paper_runs(ctx, PAPER_B) == []
                serialized = json.dumps(shown, ensure_ascii=False)
                assert 'FULL_INTERNAL_PDF_CONTEXT_NOT_FOR_REOPEN' not in serialized
                assert 'PRIVATE_API_PAYLOAD' not in serialized and 'synthetic-only' not in serialized
                assert execute.call_count == 1
                shown[0]['provenance']['pages'].append(999)
                assert asking.paper_runs(ctx, PAPER_A)[0]['provenance']['pages'] == expected['pages']
            finally:
                release.set()
                await task
            assert asking.paper_runs(ctx, PAPER_A) == []
    asyncio.run(scenario())


def test_untracked_or_cross_paper_run_never_invents_a_source_and_finished_tasks_are_excluded(ctx):
    from types import SimpleNamespace
    foreign = prepare(ctx, PAPER_B, selection='Other paper source', page=2)
    foreign_id = chat_records.begin_turn(ctx, foreign)
    active = asking.Run(PAPER_A, None, 'Known in-memory question', turn_id=foreign_id)
    active.task = SimpleNamespace(done=lambda: False)
    untracked = asking.Run(PAPER_A, None, 'No source metadata')
    untracked.task = SimpleNamespace(done=lambda: False)
    finished = asking.Run(PAPER_A, None, 'Already stopped')
    finished.task = SimpleNamespace(done=lambda: True)
    ctx.ai_runs.update({'foreign-turn': active, 'no-turn': untracked, 'finished': finished})
    try:
        shown = asking.paper_runs(ctx, PAPER_A)
        assert [item['run_id'] for item in shown] == ['foreign-turn', 'no-turn']
        assert all(item['provenance'] == {'status': 'unknown', 'state': 'unknown'} for item in shown)
        assert [item['question'] for item in shown] == ['Known in-memory question', 'No source metadata']
        assert all('Other paper source' not in json.dumps(item) for item in shown)
    finally:
        ctx.ai_runs.clear()
