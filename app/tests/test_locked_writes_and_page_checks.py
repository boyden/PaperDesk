"""Manual-add DOI check is atomic, attachment/reading-time writes take ctx.lock, translation pages are validated.

Bugs recorded as found-but-not-fixed in ENG-20261120-016 stages A–C; responses of non-concurrent requests are unchanged."""
import threading
import uuid
from copy import deepcopy
from unittest.mock import patch

from test_workflows import client
from test_reader_details import paper, clean_added_records
from backend import app as backend
from backend.library import records


class RecordingLock:
    """ctx.lock stand-in that counts acquisitions and tells whether it is held right now."""

    def __init__(self):
        self.inner, self.entered, self.depth = threading.RLock(), 0, 0

    def __enter__(self):
        self.inner.acquire()
        self.entered += 1
        self.depth += 1
        return self

    def __exit__(self, *exc):
        self.depth -= 1
        self.inner.release()
        return False


def test_concurrent_manual_add_of_one_doi_creates_one_paper(monkeypatch):
    doi = '10.9999/race-' + uuid.uuid4().hex
    barrier = threading.Barrier(2)
    original = records.new_paper_row

    def interleaved(*args, **kwargs):
        # Without the lock both threads pass the DOI check and meet here; with it the second waits outside.
        try:
            barrier.wait(timeout=1)
        except threading.BrokenBarrierError:
            pass
        return original(*args, **kwargs)

    monkeypatch.setattr(records, 'new_paper_row', interleaved)
    results, errors = [], []

    def add(title):
        try:
            results.append(records.create_from_metadata(backend.ctx, {'title': title, 'doi': doi}))
        except Exception as error:  # pragma: no cover - surfaced by the assertion below
            errors.append(error)

    threads = [threading.Thread(target=add, args=('Race ' + n,)) for n in 'AB']
    for t in threads:
        t.start()
    for t in threads:
        t.join(10)
    assert not errors and len(results) == 2
    assert sorted(r['duplicate'] for r in results) == [False, True]
    assert results[0]['paper']['id'] == results[1]['paper']['id']
    with backend.ctx.connect() as c:
        assert c.execute('SELECT COUNT(*) FROM papers WHERE doi=?', (doi,)).fetchone()[0] == 1


def test_manual_add_responses_unchanged_and_locked(monkeypatch):
    lock = RecordingLock()
    monkeypatch.setattr(backend.ctx, 'lock', lock)
    doi = '10.9999/same-' + uuid.uuid4().hex
    assert client.post('/api/metadata', json={'title': ''}).json()['detail'] == '标题不能为空'
    made = client.post('/api/metadata', json={'title': 'First', 'doi': doi})
    assert made.status_code == 200 and made.json()['duplicate'] is False and lock.entered == 1
    # The existing DOI answers before authors are validated, as before.
    again = client.post('/api/metadata', json={'title': 'Again', 'authors': [' '], 'doi': doi.upper()})
    assert again.status_code == 200 and again.json() == {'paper': again.json()['paper'], 'duplicate': True}
    assert again.json()['paper']['id'] == made.json()['paper']['id']
    bad = client.post('/api/metadata', json={'title': 'Bad', 'authors': [' ']})
    assert (bad.status_code, bad.json()['detail']) == (400, '作者姓名不能为空；原资料未修改')
    assert lock.depth == 0


def test_attachment_and_reading_time_writes_take_the_lock(paper, monkeypatch):
    lock = RecordingLock()
    monkeypatch.setattr(backend.ctx, 'lock', lock)
    pid = paper['id']
    added = client.post(f'/api/papers/{pid}/attachments', files={'file': ('a.txt', b'abc', 'text/plain')})
    assert added.status_code == 200 and lock.entered == 1
    aid = added.json()['id']
    assert client.get(f'/api/attachments/{aid}').content == b'abc'
    assert client.delete(f'/api/attachments/{aid}').json() == {'ok': True} and lock.entered == 2
    assert client.get(f'/api/attachments/{aid}').status_code == 404
    # Deleting a missing attachment still answers ok (an open PM question, not changed here).
    assert client.delete(f'/api/attachments/{aid}').json() == {'ok': True}
    assert client.post(f'/api/papers/{pid}/activity', json={'seconds': 20}).json() == {'ok': True}
    assert lock.entered == 4 and lock.depth == 0
    assert client.post(f'/api/papers/{pid}/activity', json={'seconds': 3000}).status_code == 400
    assert lock.entered == 4


def engine_settings():
    settings = backend.ctx.get_settings()
    settings.update(translation_provider='microsoft', translation_url='https://edge.microsoft.com/translate/translatetext', translation_key='')
    return settings


def test_engine_page_translation_rejects_invalid_pages_like_the_model_path(paper):
    pid = paper['id']
    model = client.post('/api/translation/preview', json={'paper_id': pid, 'page': 'abc', 'mode': 'translate_page', 'translation_provider': 'model'})
    assert model.status_code == 400
    detail = model.json()['detail']
    settings = engine_settings()
    with patch.object(backend.ctx, 'get_settings', side_effect=lambda: deepcopy(settings)):
        for mode in ('translate_page', 'translate_full'):
            for page in ('abc', 0, 4, None, 1.0):
                bad = client.post('/api/translation/preview', json={'paper_id': pid, 'page': page, 'mode': mode})
                assert (bad.status_code, bad.json()['detail']) == (400, detail), (mode, page)
        good = client.post('/api/translation/preview', json={'paper_id': pid, 'page': 2, 'mode': 'translate_page'})
        assert good.status_code == 200, good.text
        assert good.json()['pages'] == [2] and all(r['page'] == 2 for r in good.json()['payload']['requests'])
        full = client.post('/api/translation/preview', json={'paper_id': pid, 'mode': 'translate_full'})
        assert full.status_code == 200 and full.json()['pages'] == [1, 2, 3]
    assert detail == '翻译页码无效'


def test_assistant_selection_without_segments_checks_its_page(paper):
    pid = paper['id']
    body = {'paper_id': pid, 'question': 'What?', 'mode': 'chat', 'selection': 'Evidence'}
    for page in ('abc', 0, 4):
        bad = client.post('/api/ai/preview', json=body | {'page': page})
        assert (bad.status_code, bad.json()['detail']) == (400, '选区来源页码无效'), page
    good = client.post('/api/ai/preview', json=body | {'page': 2})
    assert good.status_code == 200 and good.json()['pages'] == [2]
