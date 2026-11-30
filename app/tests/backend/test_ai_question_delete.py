"""Message-ID deletion preserves independent answers and note provenance; isolated synthetic data only."""
import json
from fastapi.testclient import TestClient
from backend.app import create_app
from backend.notes import ai_results
from backend.shared.errors import Conflict
from backend.translation import assistant, chat_records
from test_ai_answer_provenance import ctx, prepare, finish, PAPER_A, PAPER_B  # noqa: F401
import pytest


def question_id(ctx,answer):
    with ctx.connect() as c:return c.execute('SELECT question_id FROM ai_turns WHERE answer_id=?',(answer,)).fetchone()[0]


def test_one_of_two_identical_questions_is_deleted_by_id_without_rebuilding_it_or_losing_sources(ctx):
    first=prepare(ctx);a1=finish(ctx,first)
    second=prepare(ctx);a2=finish(ctx,second)
    q1,q2=question_id(ctx,a1),question_id(ctx,a2)
    saved=ai_results.save_answer(ctx,a1,{})
    with ctx.connect() as c:
        source=dict(c.execute('SELECT * FROM ai_note_sources WHERE note_id=?',(saved['id'],)).fetchone())
        original_turn=dict(c.execute('SELECT * FROM ai_turns WHERE answer_id=?',(a1,)).fetchone())
    ctx.previews['contains-first']={'history_ids':[q1]};ctx.previews['contains-second']={'history_ids':[q2]}
    with TestClient(create_app(ctx)) as client:
        result=client.delete(f'/api/papers/{PAPER_A}/chats/{q1}')
        assert result.status_code==200 and result.json()=={'ok':True,'id':q1}
        assert client.delete(f'/api/papers/{PAPER_A}/chats/{q1}').status_code==404
        ids=[r['id'] for r in client.get(f'/api/papers/{PAPER_A}/chats').json()]
        assert q1 not in ids and q2 in ids and a1 in ids and a2 in ids
    assert 'contains-first' not in ctx.previews and 'contains-second' in ctx.previews
    with ctx.connect() as c:
        assert dict(c.execute('SELECT * FROM ai_note_sources WHERE note_id=?',(saved['id'],)).fetchone())==source
        assert dict(c.execute('SELECT * FROM ai_turns WHERE answer_id=?',(a1,)).fetchone())==original_turn
        assert c.execute('SELECT content FROM notes WHERE id=?',(saved['id'],)).fetchone()[0]=='Evidence-based answer'
    candidates,_=assistant.history_turns(ctx,PAPER_A,{})
    assert q1 not in [r['id'] for r in candidates] and q2 in [r['id'] for r in candidates]
    # Reopened data are read from chats, never synthesized from retained answer provenance.
    assert q1 not in [r['id'] for r in chat_records.chats(ctx,PAPER_A)]
    with pytest.raises(Conflict):assistant.require_history_current(ctx,{'pid':PAPER_A,'history_ids':[q1]})


def test_failed_delete_rolls_back_and_retry_removes_only_the_selected_question(ctx,monkeypatch):
    item=prepare(ctx);answer=finish(ctx,item);question=question_id(ctx,answer);saved=ai_results.save_answer(ctx,answer,{})
    original=assistant.context_memory.invalidate
    def failure(*_):raise OSError('controlled local failure')
    monkeypatch.setattr(assistant.context_memory,'invalidate',failure)
    with TestClient(create_app(ctx),raise_server_exceptions=False) as client:
        assert client.delete(f'/api/papers/{PAPER_A}/chats/{question}').status_code==500
        assert question in [r['id'] for r in client.get(f'/api/papers/{PAPER_A}/chats').json()]
        monkeypatch.setattr(assistant.context_memory,'invalidate',original)
        assert client.delete(f'/api/papers/{PAPER_A}/chats/{question}').status_code==200
    assert ai_results.note_state(ctx,answer)['note_id']==saved['id']
    assert [r['id'] for r in chat_records.chats(ctx,PAPER_A)]==[answer]


def test_question_delete_checks_its_paper_and_never_removes_other_roles(ctx):
    item=prepare(ctx);answer=finish(ctx,item);question=question_id(ctx,answer)
    with ctx.connect() as c:c.execute("INSERT INTO chats(id,paper_id,role,content,created) VALUES('system-only',?,'system','not a user message',1)",(PAPER_A,))
    with TestClient(create_app(ctx)) as client:
        assert client.delete(f'/api/papers/{PAPER_B}/chats/{question}').status_code==404
        assert client.delete(f'/api/papers/{PAPER_A}/chats/system-only').status_code==400
    assert question in [r['id'] for r in chat_records.chats(ctx,PAPER_A)]


def test_question_stays_deleted_after_portable_restore_while_saved_note_keeps_its_question_source(ctx,tmp_path):
    import io
    from pathlib import Path
    from backend.context import AppContext
    from backend.settings import service as settings, restore
    from backend.notes import service as notes
    item=prepare(ctx);answer=finish(ctx,item);question=question_id(ctx,answer);saved=ai_results.save_answer(ctx,answer,{})
    source=notes.paper_notes(ctx,PAPER_A)[0]['ai_source']
    assistant.delete_message(ctx,PAPER_A,question)
    path,cleanup=settings.backup(ctx)
    try:raw=path.read_bytes()
    finally:cleanup()
    target=AppContext(Path(__file__).resolve().parents[2],tmp_path/'restored-question-deletion');target.initialize()
    for _ in range(2):
        preview=restore.preview(target,io.BytesIO(raw),'question-and-note.zip');restore.apply(target,preview['id'])
        assert question not in [r['id'] for r in chat_records.chats(target,PAPER_A)]
        assert answer in [r['id'] for r in chat_records.chats(target,PAPER_A)]
        note=next(n for n in notes.paper_notes(target,PAPER_A) if n['id']==saved['id'])
        assert note['ai_source']==source and note['content']=='Evidence-based answer'
