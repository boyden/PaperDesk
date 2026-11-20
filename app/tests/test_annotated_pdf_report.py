"""PD-EXP-001: the annotated PDF lists every simplified or unwritten note instead of dropping it silently."""
import hashlib
import json
from unittest.mock import patch

import pymupdf

from api_contract_helpers import create_note
from test_workflows import client, connect
from test_reader_details import paper, clean_added_records
from test_unlocated_note_edit import unlocated
from backend import reader_features as features
from backend.notes import exports as reading_exports


def made(paper, **values):
    response = create_note(client, {'paper_id': paper['id'], 'page': 1, 'kind': 'summary', **values})
    assert response.status_code == 200, response.text
    return response.json()['id']


def test_body_simplifications_are_detected_from_markdown_tokens():
    assert reading_exports.pdf_comment_simplifications('Plain thought\nsecond line\n\nnext paragraph') == []
    assert reading_exports.pdf_comment_simplifications('**bold** and a [link](https://example.invalid)') == ['markdown']
    assert reading_exports.pdf_comment_simplifications('Energy $E=mc^2$') == ['formula']
    assert reading_exports.pdf_comment_simplifications('![plot](data:image/png;base64,AAAA)') == ['image']
    assert reading_exports.pdf_comment_simplifications('| a | b |\n|---|---|\n| 1 | 2 |\n\n$$x$$') == ['markdown', 'formula']


def test_report_lists_skipped_and_simplified_notes_and_matches_the_download(paper):
    pid = paper['id']
    plain = made(paper, content='Plain free note')
    rich = made(paper, page=2, content='**Key** result $x^2$ ![fig](data:image/png;base64,AAAA)')
    highlight = made(paper, kind='highlight', quote='Reader details', rects=[[.08, .07, .3, .03]])
    spread = made(paper, kind='excerpt', content='Across pages', quote='first\n\nlast',
                  segments=[{'page': 1, 'quote': 'first', 'rects': [[.1, .1, .2, .03]]},
                            {'page': 3, 'quote': 'last', 'rects': [[.2, .2, .2, .03]]}])
    lost, _, _ = unlocated(paper, 'History result without a reliable page')
    with connect() as c:  # A legacy segment whose page no longer exists in the PDF.
        segments = json.loads(c.execute('SELECT segments FROM notes WHERE id=?', (spread,)).fetchone()[0])
        segments[1]['page'] = 9
        c.execute('UPDATE notes SET segments=? WHERE id=?', (json.dumps(segments), spread))
    original = client.get(f'/api/papers/{pid}/export/original').content
    before = client.get('/api/notes', params={'paper_id': pid}).json()

    report = client.get(f'/api/papers/{pid}/export/pdf/report')
    assert report.status_code == 200, report.text
    report = report.json()
    assert report['total'] == 5 and report['exported'] == 2
    simplified = {item['id']: item for item in report['simplified']}
    skipped = {item['id']: item for item in report['skipped']}
    assert set(simplified) == {rich, spread} and set(skipped) == {lost}
    assert [r['code'] for r in simplified[rich]['reasons']] == ['markdown', 'formula', 'image']
    assert [r['code'] for r in simplified[spread]['reasons']] == ['partial_segments']
    assert skipped[lost]['page'] == 0 and [r['code'] for r in skipped[lost]['reasons']] == ['unknown_page']
    lost_body = next(n for n in before if n['id'] == lost)['content']
    assert skipped[lost]['excerpt'] == ' '.join(lost_body.split())[:80] and skipped[lost]['in_notes_export'] is True
    assert all(r['label'] for item in report['simplified'] + report['skipped'] for r in item['reasons'])
    assert plain not in simplified and highlight not in skipped

    exported = client.get(f'/api/papers/{pid}/export/pdf')
    assert exported.status_code == 200
    assert exported.headers['x-paperdesk-annotation-report'] == 'exported=2; simplified=2; skipped=1'
    with pymupdf.open(stream=exported.content, filetype='pdf') as doc:
        contents = [a.info['content'] for page in doc for a in page.annots()]
        # The rich body is written unchanged; nothing is placed for the unlocated note.
        assert '**Key** result $x^2$ ![fig](data:image/png;base64,AAAA)' in contents
        assert not any('initial thought' in value for value in contents)
        assert [len(list(page.annots())) for page in doc] == [3, 1, 0]
    # Reporting and exporting never change the library or the original file.
    assert client.get('/api/notes', params={'paper_id': pid}).json() == before
    assert hashlib.sha256(client.get(f'/api/papers/{pid}/export/original').content).digest() == hashlib.sha256(original).digest()


def test_a_note_failing_mid_write_is_listed_and_leaves_no_partial_annotation(paper):
    note = {'id': 'n1', 'kind': 'highlight', 'page': 1, 'color': 'yellow', 'content': 'thought', 'quote': 'q',
            'rects': [[.1, .1, .2, .03], [.1, .2, .2, .03]], 'segments': [], 'geometry': {}}
    with pymupdf.open() as doc:
        doc.new_page()
        with patch.object(pymupdf.Annot, 'set_info', side_effect=RuntimeError('broken')):
            report = features.annotation_export(doc, [note])
        assert not list(doc[0].annots())
    assert report['exported'] == 0 and report['simplified'] == []
    assert [r['code'] for r in report['skipped'][0]['reasons']] == ['failed']


def test_clean_export_reports_nothing_to_list(paper):
    made(paper, content='Only plain text')
    report = client.get(f"/api/papers/{paper['id']}/export/pdf/report").json()
    assert report == {'total': 1, 'exported': 1, 'simplified': [], 'skipped': []}
