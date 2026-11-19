"""Per-paper exports shared by the reader's export menu and MCP export (PD-EXP-001/002/003, PD-MCP-007).

Each function returns a reading_exports.Export: the web route answers it as a download and MCP stores the same
bytes as an artifact, so both entries produce identical content. Exports never change the library.
"""
import base64
import html

from fastapi import HTTPException

from backend import paper_authors
from backend import reader_features as features
from backend import reading_exports
from backend.paper_records import unpack
from backend.pdf_pages import crop_png

NOTES_SQL = '''SELECT n.*,p.title paper_title,COALESCE(t.task_token,'') task_token,
    COALESCE(t.provider,'') source_provider,COALESCE(t.target,'') translation_target,
    COALESCE(t.model,'') translation_model FROM notes n JOIN papers p ON p.id=n.paper_id
    LEFT JOIN translation_task_notes t ON t.note_id=n.id AND t.paper_id=n.paper_id'''
KINDS = ('pdf', 'original', 'bib', 'md', 'html')


def paper_notes(ctx, paper_id=''):
    """Notes of one paper (or all), newest first, with translation provenance."""
    with ctx.connect() as c:
        rows = c.execute(NOTES_SQL + (' WHERE n.paper_id=?' if paper_id else '') + ' ORDER BY n.created DESC', (paper_id,) if paper_id else ()).fetchall()
    return [unpack(r) for r in rows]


def annotation_report(ctx, pid):
    """The exact simplified/not-written list of the annotated PDF export (PD-EXP-001)."""
    ctx.paper(pid)
    notes = paper_notes(ctx, pid)
    with ctx.pdf(pid) as doc:
        return features.annotation_export(doc, notes)


def paper_export(ctx, pid, kind):
    if kind not in KINDS:
        raise HTTPException(400, '不支持此导出格式')
    p = ctx.paper(pid)
    if kind == 'original':
        return reading_exports.Export('original.pdf', 'application/pdf', path=ctx.pdf_path(p), details={'complete': True})
    if kind == 'bib':
        return reading_exports.bibtex_export([p], 'reference.bib', 'text/plain')
    notes = paper_notes(ctx, pid)
    if kind == 'pdf':
        with ctx.pdf(pid) as doc:
            report = features.annotation_export(doc, notes)
            summary = 'exported=%d; simplified=%d; skipped=%d' % (report['exported'], len(report['simplified']), len(report['skipped']))
            return reading_exports.Export('annotated.pdf', 'application/pdf', doc.tobytes(), headers={'X-PaperDesk-Annotation-Report': summary},
                                          details={'notes': report['total'], 'exported': report['exported'], 'simplified': report['simplified'],
                                                   'skipped': report['skipped'], 'complete': not report['skipped']})
    byline = paper_authors.joined(paper_authors.names(p['authors'])) + ' · ' + p['year']
    text = '# ' + p['title'] + '\n\n' + byline + '\n\n'
    html_parts = ['<h1>' + html.escape(p['title']) + '</h1><p>' + html.escape(byline) + '</p>']
    if p.get('takeaway'):
        text += '## 阅读要点\n\n' + p['takeaway'] + '\n\n'
        html_parts.append('<section><h2>阅读要点</h2><p>' + html.escape(p['takeaway']).replace('\n', '<br>') + '</p></section>')
    included = 0
    for n in sorted(notes, key=lambda n: (n['page'], n['sort_order'], n['created'])):
        if not features.organized_note(n['kind'], n['content'], n['quote']):
            continue
        included += 1
        heading = {'summary': '总结', 'excerpt': '摘录', 'vocabulary': '单词与短语', 'highlight': '高亮', 'screenshot': '截图'}[n['kind']] + (' · 第 ' + str(n['page']) + ' 页' if n['page'] else ' · 未关联页码')
        text += '## ' + heading + '\n\n'
        html_parts.append('<section><h2>' + heading + '</h2>')
        if n['tags']:
            tag_line = '标签：' + '、'.join(n['tags'])
            text += tag_line + '\n\n'
            html_parts.append('<p class="note-tags">' + html.escape(tag_line) + '</p>')
        if n.get('task_token'):
            provenance = '翻译来源：' + n['source_provider'] + ' · 目标语言：' + (n['translation_target'] or '未知')
            if n.get('translation_model'):
                provenance += ' · 模型：' + n['translation_model']
            text += provenance + '\n\n'
            html_parts.append('<p class="translation-source">' + html.escape(provenance) + '</p>')
        quoted = '\n\n'.join('[第 %d 页] %s' % (seg['page'], seg['quote']) for seg in n['segments']) if n.get('segments') else n['quote']
        if quoted:
            text += '> ' + quoted.replace('\n', '\n> ') + '\n\n'
            html_parts.append('<blockquote>' + html.escape(quoted) + '</blockquote>')
        if n['kind'] == 'screenshot' and n['rects']:
            r = n['rects'][0]
            png = crop_png(ctx.pdf, pid, n['page'], *r)
            data_url = 'data:image/png;base64,' + base64.b64encode(png).decode()
            text += '![截图](' + data_url + ')\n\n'
            html_parts.append('<img alt="截图" src="' + data_url + '">')
        text += n['content'] + '\n\n'
        safe_content = reading_exports.markdown_html(n['content'])
        html_parts.append('<div class="note-text">' + safe_content + '</div></section>')
    # Highlights without a personal thought and drawings stay out of organized notes (PD-EXP-002).
    details = {'notes': included, 'excluded_unorganized': len(notes) - included, 'empty': not included, 'complete': True,
               'images': 'embedded_data_urls', 'packaging': 'single_file'}
    if kind == 'html':
        content = reading_exports.note_document(p['title'], ''.join(html_parts))
        return reading_exports.Export('reading-notes.html', 'text/html', content.encode('utf-8'), details=details)
    return reading_exports.Export('notes.md', 'text/markdown', text.encode('utf-8'), details=details)


# MCP export kinds (PD-MCP-007) mapped onto the same functions the web export menu uses.
MCP_PAPER_KINDS = {'original_pdf': 'original', 'annotated_pdf': 'pdf', 'notes_markdown': 'md', 'notes_html': 'html'}


def mcp_export(ctx, kind, paper_ids, batch=None, figure_id=None):
    from backend import figure_catalog  # route-owning module, imported at call time
    if kind == 'bibtex':
        with ctx.connect() as c:
            rows = [dict(c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone()) for pid in paper_ids]
        return reading_exports.bibtex_export(rows)
    if kind in MCP_PAPER_KINDS:
        return paper_export(ctx, paper_ids[0], MCP_PAPER_KINDS[kind])
    if kind == 'bilingual_pdf':
        return reading_exports.bilingual_export(paper_ids[0], batch)
    if kind == 'table_csv':
        return figure_catalog.table_csv_export(paper_ids[0], figure_id)
    raise HTTPException(400, 'Unsupported export kind')
