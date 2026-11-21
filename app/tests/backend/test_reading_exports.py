"""Export checks run against the isolated test library."""
import time
import uuid
import json

import pymupdf as fitz
import pytest
from api_contract_helpers import create_note
from test_core_api import client, connect
from test_reader_details import paper, clean_added_records
from backend.notes.exports import markdown_html


def test_offline_html_has_formatting_math_and_safe_images(paper):
    content = '''## Research notes

**Bold** and $x^2 + y^2 = 1$.

- first
- second

| Method | Score |
| --- | --- |
| Local | 3 |

```python
print("$literal$")
```

<script>alert(1)</script>

![external](https://example.org/tracking.png)

[danger](javascript:alert(1))
'''
    create_note(client, {'paper_id':paper['id'], 'kind':'summary', 'content':content})
    r = client.get('/api/papers/'+paper['id']+'/export/html')
    assert r.status_code == 200
    for tag in ['<h2>Research notes', '<strong>Bold</strong>', '<ul>', '<table>', '<math', '<pre><code']:
        assert tag in r.text, tag
    assert '<script>' not in r.text
    assert '<img' not in r.text
    assert 'href="javascript:' not in r.text
    assert 'Content-Security-Policy' in r.text
    assert '$literal$' in r.text


def test_bilingual_pdf_reflows_long_chinese_and_keeps_source(paper):
    pid = paper['id']; batch = uuid.uuid4().hex
    long = '\n\n'.join('中文研究结果第%d段：方法与数据应根据原文核查，不能将推测作为事实。' % i * 6 for i in range(30)) + '\n\n最后校验文本。'
    with connect() as c:
        c.execute('INSERT INTO translations(id,paper_id,page,original,translated,provider,batch,created) VALUES(?,?,?,?,?,?,?,?)', (uuid.uuid4().hex,pid,1,'Original',long,'local-test',batch,time.time()))
        c.execute('''INSERT INTO translation_batches(batch,paper_id,mode,source_pages,partial,completed,total,completeness_known,classification_basis)
            VALUES(?,?,?,?,?,?,?,?,?)''', (batch,pid,'translate_full',json.dumps(list(range(1,paper['pages']+1))),1,1,paper['pages'],1,'task_snapshot'))
    r = client.get('/api/papers/'+pid+'/bilingual',params={'batch':batch})
    assert r.status_code == 200, r.text[:500]
    with fitz.open(stream=r.content,filetype='pdf') as doc:
        assert len(doc) > paper['pages']
        text = ''.join(page.get_text() for page in doc)
        assert '最后校验文本' in text
        assert '本页尚无此批次译文' in text
        assert 'Reader details' in text
        assert len(doc.get_toc()) == paper['pages']
        for page in doc:
            for block in page.get_text('blocks'):
                assert block[1] >= 0 and block[3] <= page.rect.height + 1
    assert client.get('/api/papers/'+pid+'/bilingual',params={'batch':'missing'}).status_code==404


def test_legacy_translation_has_no_false_page_assignment(paper):
    pid = paper['id']; batch = uuid.uuid4().hex
    with connect() as c:
        c.execute('INSERT INTO translations(id,paper_id,page,original,translated,provider,batch,created) VALUES(?,?,?,?,?,?,?,?)', (uuid.uuid4().hex,pid,0,'Several pages','旧多页译文','local-test',batch,time.time()))
    response = client.get('/api/papers/'+pid+'/bilingual',params={'batch':batch})
    assert response.status_code == 200
    assert response.headers['content-type'].startswith('text/plain')
    assert '未关联页码' in response.text and '旧多页译文' in response.text
    assert response.headers['content-disposition'].endswith('.txt"')


@pytest.mark.parametrize('kind', ['math', 'inline_code', 'fenced_code', 'text_url', 'link'])
def test_pdf_wraps_long_tokens_without_losing_tail_or_overrunning_column(kind):
    # A very long formula, identifier or URL previously continued beyond the
    # page boundary without triggering Story's continuation-page mechanism.
    token = 'x' * (35 * 40) + 'TAILMARKER'
    if kind == 'math':
        content = '$' + token + '$'
    elif kind == 'inline_code':
        content = '`' + token + '`'
    elif kind == 'fenced_code':
        content = '```text\n' + token + '\n```'
    elif kind == 'text_url':
        content = 'https://example.org/' + token
    else:
        content = '[' + token + '](https://example.org/' + token + ')'
    markup = markdown_html(content, for_pdf=True)
    assert '\u200b' in markup
    if kind == 'link':
        assert 'href="https://example.org/' + token + '"' in markup
    # The downloadable HTML remains exact and does not get PDF-specific breaks.
    assert '\u200b' not in markdown_html(content)
    box = fitz.Rect(0, 0, 1190, 842)
    column = fitz.Rect(621, 66, 1158, 789)
    css = 'body{font-family:serif;font-size:11pt;line-height:1.55}code,pre{font-family:monospace;font-size:9pt;white-space:pre-wrap}'
    story = fitz.Story(markup, user_css=css)
    with story.write_with_links(lambda n, filled: (box, column, None)) as doc:
        text = ''.join(p.get_text() for p in doc).replace('\u200b', '').replace('\n', '').replace(' ', '')
        assert 'TAILMARKER' in text
        assert text.count('x') >= 35 * 40
        for page in doc:
            for block in page.get_text('blocks'):
                assert block[0] >= column.x0 and block[2] <= column.x1
                assert block[1] >= column.y0 and block[3] <= column.y1


def test_pdf_token_wrapping_does_not_split_html_entities_or_change_code_syntax():
    value = '`' + '<&>' * 40 + '`'
    output = markdown_html(value, for_pdf=True)
    assert '<code>' in output and '&lt;' in output and '&amp;' in output
    assert '&\u200blt;' not in output and '&am\u200bp;' not in output
    assert '<&>' not in output
