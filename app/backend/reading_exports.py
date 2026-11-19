"""Offline note formatting and page-aware, reflowing bilingual PDF export."""
import html
import re

import pymupdf as fitz
from fastapi import HTTPException
from fastapi.responses import Response
from markdown_it import MarkdownIt
from latex2mathml.converter import convert as mathml
from backend import paper_authors
from backend import translation_history

C = {}


def markdown_html(value, for_pdf=False):
    parser = MarkdownIt('commonmark', {'html': False, 'breaks': True}).enable('table').enable('strikethrough')

    if for_pdf:
        def wrap_pdf_tokens(state):
            # MuPDF Story ignores word-break/overflow-wrap and <wbr>. Break long
            # visible tokens before HTML escaping, leaving markup and link URLs
            # intact. Zero-width spaces preserve the printed TeX/code characters.
            def visit(tokens):
                for token in tokens:
                    if token.type in {'text', 'code_inline', 'code_block', 'fence', 'paper_math'}:
                        token.content = re.sub(r'\S{36,}', lambda m: '\u200b'.join(m[0][i:i+35] for i in range(0, len(m[0]), 35)), token.content)
                    if token.children:
                        visit(token.children)
            visit(state.tokens)
        parser.core.ruler.after('inline', 'pdf_line_breaks', wrap_pdf_tokens)

    def math_rule(state, silent):
        start = state.pos
        if state.src[start:start+1] != '$':
            return False
        marker = '$$' if state.src[start:start+2] == '$$' else '$'
        end = state.src.find(marker, start+len(marker))
        if end < 0 or end == start+len(marker):
            return False
        value = state.src[start+len(marker):end]
        if marker == '$' and '\n' in value:
            return False
        if not silent:
            token = state.push('paper_math', '', 0)
            token.content = value
            token.meta = {'display': marker == '$$'}
        state.pos = end+len(marker)
        return True

    def render_math(tokens, idx, options, env):
        token = tokens[idx]
        if for_pdf:
            # Story does not support MathML. Keep the exact TeX, rather than losing symbols.
            return '<code>' + html.escape(token.content) + '</code>'
        try:
            return mathml(token.content, display='block' if token.meta['display'] else 'inline')
        except Exception:
            return '<code>' + html.escape(token.content) + '</code>'

    def render_image(tokens, idx, options, env):
        token = tokens[idx]
        src = token.attrGet('src') or ''
        alt = html.escape(token.content)
        if not for_pdf and re.fullmatch(r'data:image/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+', src):
            return '<img alt="' + alt + '" src="' + src + '">'
        return '<span class="image-placeholder">[图片：' + alt + ']</span>'

    parser.inline.ruler.before('text', 'paper_math', math_rule)
    parser.renderer.rules['paper_math'] = render_math
    parser.renderer.rules['image'] = render_image
    return parser.render(str(value))


PLAIN_COMMENT_TOKENS = {'paragraph_open', 'paragraph_close', 'inline', 'text', 'text_special', 'softbreak', 'hardbreak'}


def pdf_comment_simplifications(value):
    """What a plain-text PDF comment cannot keep from a note body (PD-EXP-001).

    Returns the ordered subset of 'markdown', 'formula' and 'image'. The note body is
    written unchanged; this only states which parts a PDF reader shows as source text."""
    text = str(value or '')
    found = set()
    if re.search(r'\$\$[\s\S]+?\$\$|\$[^$\n]+\$', text):
        found.add('formula')

    def visit(tokens):
        for token in tokens:
            if token.type == 'image':
                found.add('image')
            elif token.type not in PLAIN_COMMENT_TOKENS:
                found.add('markdown')
            if token.children:
                visit(token.children)
    visit(MarkdownIt('commonmark', {'html': False, 'breaks': True}).enable('table').enable('strikethrough').parse(text))
    return [code for code in ('markdown', 'formula', 'image') if code in found]


def note_document(title, body):
    return '''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>''' + html.escape(title) + '''</title><style>
body{max-width:820px;margin:48px auto;font:16px/1.8 system-ui,sans-serif;padding:24px;color:#253047;background:#fff}
section{border-top:1px solid #dce1e9;padding:24px 0}h1{font-size:28px}h2{font-size:20px}h3{font-size:18px}
img{display:block;max-width:100%;height:auto;margin:16px 0}blockquote{white-space:pre-wrap;border-left:3px solid #718bb6;padding-left:16px;color:#596579;margin-left:0}
table{width:100%;border-collapse:collapse;overflow-wrap:anywhere}th,td{border:1px solid #dce1e9;padding:7px 10px;text-align:left}th{background:#f1f4f9}
pre{white-space:pre-wrap;background:#f1f4f9;padding:14px;border-radius:6px;overflow-wrap:anywhere}code{font-family:ui-monospace,monospace;font-size:.92em}
a{color:#365d9b}math{max-width:100%;overflow:auto}.image-placeholder{color:#687489}
@media print{body{margin:0;padding:12px}section,img,table{break-inside:avoid}}
</style></head><body>''' + body + '</body></html>'


def bilingual_pdf(pid, batch):
    p = C['paper'](pid)
    with C['connect']() as c:
        rows, meta = translation_history.task(c, p['id'], batch, p['pages'])
        units = [dict(r) for r in c.execute('SELECT page,status FROM translation_job_units WHERE job_id=? AND paper_id=?', (batch,p['id']))]
    mode, source_pages = meta['mode'], meta['source_pages']
    status = '部分结果' if meta['partial'] else '完整性未确认' if not meta['completeness_known'] else '任务已完成'
    label = {'dictionary': '仅此词，非整页译文', 'translate_selection': '仅此选区，非整页译文',
             'translate_page': '本页翻译', 'translate_full': '全文任务原始请求范围', 'unknown': '任务类型未确认，仅导出已保存内容'}[mode]
    identity = '%s | %s | %s | %s | %s | %s' % (mode, batch, meta['provider_label'], meta['model'], meta['target'], status)
    short = re.sub(r'[^A-Za-z0-9_-]', '', str(p.get('short_id') or p['id']))[:16]
    batch_name = re.sub(r'[^A-Za-z0-9_-]', '', batch)[:12]
    stem = 'paperdesk-%s-%s-%s%s' % (short, mode, batch_name, '-partial' if meta['partial'] else '')
    if not source_pages:
        content = '%s\n%s\n%s\n未关联页码\n\n' % (p['title'], identity, label)
        content += '\n\n'.join('结果 %s\n原文\n%s\n\n结果\n%s' % (r['id'], r['original'], r['translated']) for r in rows)
        return Response(content.encode('utf-8'), media_type='text/plain; charset=utf-8',
                        headers={'Content-Disposition': 'attachment; filename="' + stem + '.txt"'})
    snippets = mode in {'dictionary', 'translate_selection'}
    # Selection and dictionary tasks never embed an entire source PDF page.
    groups = [(None, rows)] if snippets else [(n, [r for r in rows if r['page'] == n]) for n in source_pages]
    width, height = 1190, 842
    box = fitz.Rect(0, 0, width, height)
    text_box = fitz.Rect(621, 66, 1158, 789)
    source_box = fitz.Rect(30, 66, 571, 789)
    output = fitz.open()
    toc = []
    with C['pdf'](pid) as original:
        for group_index, (number, matching) in enumerate(groups):
            translated = '\n\n'.join(r['translated'] for r in matching)
            if snippets:
                body = '\n\n'.join('**原文**\n\n%s\n\n**%s**\n\n%s' % (r['original'], '释义' if mode == 'dictionary' else '译文', r['translated']) for r in matching)
                content = markdown_html(body, for_pdf=True)
            elif matching:
                content = markdown_html(translated, for_pdf=True)
                page_units = [u for u in units if u['page'] == number]
                if meta['partial'] and (not page_units or any(u['status'] != 'completed' for u in page_units)):
                    content += '<p>本页可能仍有未完成片段；以上仅为已保存结果，缺失部分未标记为成功。</p>'
            else:
                aggregated = [r for r in rows if not r['page'] or r['page'] not in source_pages]
                page_units = [u for u in units if u['page'] == number]
                if aggregated:
                    notice = '本批结果为跨页合并文本，逐页对应未确认。'
                    content = '<p>' + notice + '</p>' + (markdown_html('\n\n'.join(r['translated'] for r in aggregated), for_pdf=True) if group_index == 0 else '<p>合并结果见本导出第一个来源页的译文栏。</p>')
                elif number in meta['skipped_pages']:
                    content = '<p>本页无可提取文字，未产生译文；未标记为翻译成功。</p>'
                elif page_units and all(u['status'] == 'completed' for u in page_units):
                    content = '<p>本页结果缺失，不能视为完整译文。</p>'
                else:
                    content = '<p>本页尚无此批次译文；待处理、失败或跳过，未标记为成功。</p>'
            notice = '%s · %s · 来源页 %s。%s' % (label, status, ','.join(map(str, source_pages)), identity)
            if number is not None:
                page_units = [u for u in units if u['page'] == number]
                if page_units:
                    notice += ' 本页已完成 %d / %d 段。' % (sum(u['status'] == 'completed' for u in page_units), len(page_units))
            content = '<body><p class="notice">' + html.escape(notice) + ' 请对照原文核查，公式保留 TeX 文本。</p>' + content + '</body>'
            css = 'body{font-family:serif;font-size:11pt;line-height:1.55;color:#263248}p{margin:0 0 12pt}h1,h2,h3{font-size:15pt}table{border-collapse:collapse;width:100%;font-size:9pt}td,th{border:0.5pt solid #aab4c3;padding:4pt}pre{white-space:pre-wrap;font-size:9pt}code{font-family:monospace;font-size:9pt}.notice{font-size:9pt;color:#68758b;margin-bottom:18pt}'
            story = fitz.Story(content, user_css=css)
            target_box = fitz.Rect(48, 66, 1142, 789) if snippets else text_box
            def rectfn(n, filled):
                if n > 300:
                    raise HTTPException(422, '译文版式过长或存在无法换行的内容，请拆分后导出')
                return box, target_box, None
            with story.write_with_links(rectfn) as laid_out:
                toc.append([1, label if snippets else '原文第 %d 页' % number, len(output)+1])
                for part in range(len(laid_out)):
                    output.insert_pdf(laid_out, from_page=part, to_page=part)
                    page = output[-1]
                    if not snippets:
                        if original[number-1].get_contents():
                            page.show_pdf_page(source_box, original, number-1)
                        page.draw_line((596, 58), (596, 797), color=(.82,.85,.9), width=.7)
                    suffix = ' / 续页 %d' % (part+1) if part else ''
                    page.insert_text((30, 37), (label + ' · ' + status if snippets else '原文 · 第 %d 页' % number) + suffix, fontname='china-s', fontsize=13, color=(.2,.27,.38))
                    if not snippets:
                        page.insert_text((621, 37), '已保存结果 · ' + status, fontname='china-s', fontsize=13, color=(.2,.27,.38))
                    footer_font = 'PaperDeskFooter' + str(len(output))
                    page.insert_font(fontname=footer_font, fontbuffer=fitz.Font('helv').buffer)
                    page.insert_text((30, 819), 'PaperDesk | %s | %s | Source %s | Output %d' % (mode,batch_name,','.join(map(str, source_pages)),len(output)), fontname=footer_font, fontsize=9, color=(.4,.45,.52))
        output.set_toc(toc)
        output.set_metadata({'title':p['title']+' - '+label,'author':'PaperDesk','subject':identity+'; '+status+'; 来源页：'+','.join(map(str,source_pages))})
        raw = output.tobytes(garbage=4, deflate=True)
    output.close()
    return Response(raw, media_type='application/pdf', headers={'Content-Disposition':'attachment; filename="'+stem+'.pdf"'})


def bibtex(p):
    clean = lambda v: re.sub(r'[{}\\]', '', str(v)).replace('\n', ' ')
    authors = paper_authors.names(p['authors'])
    key = re.sub(r'[^A-Za-z0-9]', '', (authors[0] if authors else '').split(' ')[0]) or 'paper'
    fields = {'title': p['title'], 'author': ' and '.join(authors), 'year': p['year'], 'journal': p['journal'], 'doi': p['doi']}
    return '@article{' + key + p['year'] + p['id'][:6] + ',\n' + ',\n'.join('  ' + k + ' = {' + clean(v) + '}' for k, v in fields.items() if v) + '\n}\n'



def install(app, context):
    C.update(context)
    app.get('/api/papers/{pid}/bilingual')(bilingual_pdf)
