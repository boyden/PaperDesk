"""Note exports: the reading-notes Markdown/HTML document, the annotated PDF and its report, the page-aware
reflowing bilingual PDF and offline note formatting, each returned as a shared.export.Export. The data directory is
passed in explicitly (`ctx`); the library's per-paper export dispatch calls the note kinds here."""
import base64
import hashlib
import html
import io
import re
import zipfile

import pymupdf as fitz
from markdown_it import MarkdownIt
from markdown_it.rules_inline import image as parse_image
from latex2mathml.converter import convert as mathml
from backend.shared.errors import Unprocessable
from backend.shared.export import Export
from backend.library import rules as library_rules
from backend.notes.rules import COLORS, organized_note
from backend.notes.service import paper_notes
from backend.notes import ai_results
from backend.reading.pdf import crop_png, display_matrix, extracted_rect
from backend.translation import service as translation_service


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


def bilingual_export(ctx, pid, batch):
    """Bilingual PDF of one stored task of this paper (PD-EXP-004), or the TXT of all results without source pages."""
    p = ctx.paper(pid)
    with ctx.connect() as c:
        rows, meta = translation_service.task(c, p['id'], batch, p['pages'])
        units = [dict(r) for r in c.execute('SELECT page,status FROM translation_job_units WHERE job_id=? AND paper_id=?', (batch,p['id']))]
    mode, source_pages = meta['mode'], meta['source_pages']
    status = '部分结果' if meta['partial'] else '完整性未确认' if not meta['completeness_known'] else '任务已完成'
    label = {'dictionary': '仅此词，非整页译文', 'translate_selection': '仅此选区，非整页译文',
             'translate_page': '本页翻译', 'translate_full': '全文任务原始请求范围', 'unknown': '任务类型未确认，仅导出已保存内容'}[mode]
    identity = '%s | %s | %s | %s | %s | %s' % (mode, batch, meta['provider_label'], meta['model'], meta['target'], status)
    short = re.sub(r'[^A-Za-z0-9_-]', '', str(p['id']))[:16]
    batch_name = re.sub(r'[^A-Za-z0-9_-]', '', batch)[:12]
    stem = 'paperdesk-%s-%s-%s%s' % (short, mode, batch_name, '-partial' if meta['partial'] else '')
    details = {'batch': batch, 'mode': mode, 'partial': meta['partial'], 'completeness_known': meta['completeness_known'],
               'source_pages': source_pages, 'skipped_pages': meta['skipped_pages'], 'missing_pages': meta['missing_pages'],
               'results': len(rows), 'format': 'txt_old_file' if meta['old_file'] else 'pdf' if source_pages else 'txt_without_source_pages'}
    if not source_pages or meta['old_file']:
        # A task of a replaced PDF never pairs its results with pages of the current file (PD-REF-003).
        where = ('旧文件（PDF 已替换）· 原页码 ' + '、'.join(map(str, source_pages)) if source_pages else '旧文件（PDF 已替换）') if meta['old_file'] else '未关联页码'
        content = '%s\n%s\n%s\n%s\n\n' % (p['title'], identity, label, where)
        content += '\n\n'.join('结果 %s\n原文\n%s\n\n结果\n%s' % (r['id'], r['original'], r['translated']) for r in rows)
        return Export(stem + '.txt', 'text/plain; charset=utf-8', content.encode('utf-8'), details=details)
    snippets = mode in {'dictionary', 'translate_selection'}
    # Selection and dictionary tasks never embed an entire source PDF page.
    groups = [(None, rows)] if snippets else [(n, [r for r in rows if r['page'] == n]) for n in source_pages]
    width, height = 1190, 842
    box = fitz.Rect(0, 0, width, height)
    text_box = fitz.Rect(621, 66, 1158, 789)
    source_box = fitz.Rect(30, 66, 571, 789)
    output = fitz.open()
    toc = []
    with ctx.pdf(pid) as original:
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
                    raise Unprocessable('译文版式过长或存在无法换行的内容，请拆分后导出')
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
    return Export(stem + '.pdf', 'application/pdf', raw, details=details)


EXPORT_REASONS = {
    'unknown_page': '来源页码未知，未猜测页面',
    'no_content': '没有可写入的区域或正文',
    'failed': '无法生成此批注',
    'partial_segments': '部分片段来源页无效，只写入有效页',
    'markdown': 'Markdown 格式以源文本写入批注',
    'formula': '公式以 TeX 源文本写入批注',
    'image': '插图不能写入批注，只保留图片标记文字',
    'old_file': '出处属于替换前的旧 PDF，未写入当前文件',
}


def annotate(doc, n):
    """Write one note into the export copy; return (status, reason codes) for PD-EXP-001.

    status is 'exported', 'simplified' or 'skipped'. Unknown pages are never guessed,
    and a note that fails part-way leaves no partial annotations behind."""
    if n.get('old_file_anchor'):
        return 'skipped', ['old_file']  # its page and coordinates belong to a replaced PDF (PD-REF-003)
    created = []
    try:
        status, reasons, body = write_annotations(doc, n, created)
    except Exception:
        for annot in reversed(created):
            annot.parent.delete_annot(annot)
        return 'skipped', ['failed']
    if status == 'skipped':
        return status, reasons
    reasons += pdf_comment_simplifications(body) if body else []
    return ('simplified' if reasons else 'exported'), reasons


def write_annotations(doc, n, created):
    located = lambda number: type(number) is int and 1 <= number <= len(doc)
    color = tuple(int(COLORS.get(n['color'], '#facc15')[i:i+2], 16)/255 for i in (1, 3, 5))
    g = n.get('geometry', {})
    if g:
        if not located(n['page']):
            return 'skipped', ['unknown_page'], ''
        page = doc[n['page']-1]
        view_points = [fitz.Point(x*page.rect.width, y*page.rect.height) for x, y in g['points']]
        inverse = ~display_matrix(page)
        points = [point * inverse for point in view_points]
        a, b = points[0], points[-1]
        box = fitz.Rect(min(a.x,b.x), min(a.y,b.y), max(a.x,b.x)+.1, max(a.y,b.y)+.1)
        if g['type'] == 'text':
            anchor = view_points[0]
            box = extracted_rect(page, fitz.Rect(anchor.x, anchor.y, min(page.rect.width, anchor.x+250), min(page.rect.height, anchor.y+80)))
            # Counter-rotate the text appearance so notes stay horizontal to the reader.
            annot = page.add_freetext_annot(box, n['content'], fontsize=12, fontname='china-s', text_color=color, rotate=page.rotation)
        elif g['type'] == 'pen':
            annot = page.add_ink_annot([[(p.x,p.y) for p in points]])
        elif g['type'] in {'line', 'arrow'}:
            annot = page.add_line_annot(a, b)
            if g['type'] == 'arrow':
                annot.set_line_ends(0, fitz.PDF_ANNOT_LE_CLOSED_ARROW)
        else:
            annot = page.add_circle_annot(box) if g['type'] == 'ellipse' else page.add_rect_annot(box)
        created.append(annot)
        if g['type'] != 'text':
            annot.set_colors(stroke=color)
            annot.set_border(width=2)
        annot.set_info(content=n['content'])
        annot.update()
        return 'exported', [], n['content']
    pieces = n.get('segments') or [{'page': n['page'], 'rects': n['rects']}]
    usable = [piece for piece in pieces if located(piece['page'])]
    reasons = ['partial_segments'] if len(usable) < len(pieces) else []
    for piece in usable:
        page = doc[piece['page']-1]
        for r in piece['rects']:
            rect = fitz.Rect(r[0]*page.rect.width, r[1]*page.rect.height, (r[0]+r[2])*page.rect.width, (r[1]+r[3])*page.rect.height)
            rect = extracted_rect(page, rect)
            annot = page.add_rect_annot(rect) if n['kind'] == 'screenshot' else page.add_highlight_annot(rect)
            created.append(annot)
            annot.set_colors(stroke=color)
            annot.set_info(content=n['content'] or n['quote'])
            annot.update()
    if not any(piece['rects'] for piece in pieces) and n['content']:
        if not located(n['page']):
            return 'skipped', ['unknown_page'], ''
        annot = doc[n['page']-1].add_text_annot((30, 30), n['content'])
        created.append(annot)
        annot.update()
    if not created:
        return 'skipped', ['unknown_page' if not usable else 'no_content'], ''
    return 'exported', reasons, n['content']


def annotation_export(doc, notes):
    """Annotate every note and report what was simplified or not written (PD-EXP-001)."""
    report = {'total': len(notes), 'exported': 0, 'simplified': [], 'skipped': []}
    for n in notes:
        status, reasons = annotate(doc, n)
        if status == 'exported':
            report['exported'] += 1
            continue
        report[status].append({
            'id': n['id'], 'kind': n['kind'], 'page': n['page'] if type(n['page']) is int and n['page'] > 0 else 0,
            'excerpt': ' '.join(str(n['content'] or n['quote'] or '').split())[:80],
            'in_notes_export': organized_note(n['kind'], n['content'], n['quote']),
            'reasons': [{'code': code, 'label': EXPORT_REASONS[code]} for code in reasons]})
    return report


def annotation_report(ctx, pid):
    """The exact simplified/not-written list of the annotated PDF export (PD-EXP-001)."""
    ctx.paper(pid)
    notes = paper_notes(ctx, pid)
    with ctx.pdf(pid) as doc:
        return annotation_export(doc, notes)


def annotated_pdf(ctx, pid):
    """The paper's PDF with every note written as an annotation, and the report summary as a header."""
    notes = paper_notes(ctx, pid)
    with ctx.pdf(pid) as doc:
        report = annotation_export(doc, notes)
        summary = 'exported=%d; simplified=%d; skipped=%d' % (report['exported'], len(report['simplified']), len(report['skipped']))
        return Export('annotated.pdf', 'application/pdf', doc.tobytes(), headers={'X-PaperDesk-Annotation-Report': summary},
                      details={'notes': report['total'], 'exported': report['exported'], 'simplified': report['simplified'],
                               'skipped': report['skipped'], 'complete': not report['skipped']})


def markdown_resources(source):
    """Collect actual Markdown images, preserving all other source (including code/TeX).

    Only self-contained raster bytes are accepted. Reference images are resolved by
    CommonMark, never by opening a user-controlled path or making a network request.
    """
    resources, edits, captures = {}, [], []
    parser = MarkdownIt('commonmark', {'html': False}).enable('table').enable('strikethrough')
    # Parsing is for validation/packaging only. Recognize even unsafe destinations
    # so they are rejected explicitly instead of masquerading as complete notes.
    parser.validateLink = lambda destination: True

    def image_rule(state, silent):
        start = state.pos
        result = parse_image(state, silent)
        if result and not silent:
            token = state.tokens[-1]
            captures.append((start, state.pos, token))
        return result

    parser.inline.ruler.at('image', image_rule)
    def math_source(state, silent):
        start = state.pos
        if state.src[start:start+1] != '$':
            return False
        marker = '$$' if state.src[start:start+2] == '$$' else '$'
        end = state.src.find(marker, start+len(marker))
        if end <= start+len(marker) or (marker == '$' and '\n' in state.src[start+1:end]):
            return False
        if not silent:
            state.push('paper_math', '', 0).content = state.src[start:end+len(marker)]
        state.pos = end+len(marker)
        return True
    parser.inline.ruler.before('text', 'paper_math', math_source)
    env = {}
    tokens = parser.parse(source, env)
    lines = source.splitlines(keepends=True)
    offsets, total = [], 0
    for line in lines:
        offsets.append(total)
        total += len(line)
    offsets.append(total)

    def resource(src):
        match = re.fullmatch(r'data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)', src)
        if not match:
            raise Unprocessable('笔记图片缺少可打包的本地内容；请先保存图片后再导出。')
        try:
            data = base64.b64decode(match[2], validate=True)
            signature = ('png' if data.startswith(b'\x89PNG\r\n\x1a\n') else
                         'jpeg' if data.startswith(b'\xff\xd8\xff') else
                         'webp' if data[:4] == b'RIFF' and data[8:12] == b'WEBP' else '')
            if signature != match[1]:
                raise ValueError('Image MIME mismatch')
            # Decode the image too: a valid prefix on truncated bytes is not an image.
            fitz.Pixmap(data)
        except Exception as exc:
            raise Unprocessable('笔记图片内容损坏，未生成不完整的资源包。') from exc
        name = 'images/' + hashlib.sha256(data).hexdigest() + '.' + ('jpg' if signature == 'jpeg' else signature)
        resources[name] = data
        return name

    # Re-parse inline content to obtain parser-confirmed source spans. Block maps
    # keep identical text in code fences from being mistaken for an actual image.
    bounds, cursor = [0, len(lines)], 0
    for token in tokens:
        if token.map:
            bounds = token.map
        if token.type != 'inline':
            continue
        captures.clear()
        parser.inline.parse(token.content, parser, env, [])
        if not captures:
            continue
        positions, row = [], bounds[0]
        for part in token.content.splitlines(keepends=True):
            needle = part.rstrip('\r\n')
            while row < bounds[1]:
                start = max(0, cursor-offsets[row])
                col = lines[row].find(needle, start)
                if col >= 0:
                    positions.extend(offsets[row]+col+i for i in range(len(needle)))
                    positions.extend(offsets[row]+len(lines[row])-len(part[len(needle):])+i for i in range(len(part[len(needle):])))
                    cursor = offsets[row]+col+len(needle)
                    row += 1
                    break
                row += 1
            else:
                raise Unprocessable('无法定位笔记图片的 Markdown 来源，未生成资源包。')
        for start, end, image in captures:
            name = resource(image.attrGet('src') or '')
            alt = image.content  # CommonMark preserves the original escaped alt source.
            title = image.attrGet('title')
            suffix = ' "' + title.replace('\\', '\\\\').replace('"', '\\"') + '"' if title else ''
            edits.append((positions[start], positions[end-1]+1, '!['+alt+']('+name+suffix+')'))
    # References can also be links; retain the definition and its label, but make
    # the stored image local there as well, rather than leaving a second data URL.
    for reference in env.get('references', {}).values():
        if not reference['href'].startswith('data:image/'):
            continue
        name = resource(reference['href'])
        begin, end = reference['map']
        original = ''.join(lines[begin:end])
        label = re.match(r' {0,3}(\[(?:\\.|[^\]])+\]):', original)
        if not label:
            raise Unprocessable('无法定位图片引用定义，未生成资源包。')
        title = reference.get('title', '')
        suffix = ' "' + title.replace('\\', '\\\\').replace('"', '\\"') + '"' if title else ''
        edits.append((offsets[begin], offsets[end], label[1]+': '+name+suffix+'\n'))
    for start, end, replacement in sorted(edits, reverse=True):
        source = source[:start] + replacement + source[end:]
    return source, resources


def notes_document(ctx, p, kind):
    """Snapshot and serialize once; no resource can change halfway through export."""
    with ctx.lock:
        return _notes_document(ctx, ctx.paper(p['id']), kind)


def _notes_document(ctx, p, kind):
    """Organized notes as a Markdown resource ZIP or safe self-contained HTML."""
    pid = p['id']
    notes = paper_notes(ctx, pid)
    byline = library_rules.joined_authors(library_rules.author_names(p['authors'])) + ' · ' + p['year']
    text = '# ' + p['title'] + '\n\n' + byline + '\n\n'
    html_parts = ['<h1>' + html.escape(p['title']) + '</h1><p>' + html.escape(byline) + '</p>']
    if p.get('takeaway'):
        text += '## 阅读要点\n\n' + p['takeaway'] + '\n\n'
        html_parts.append('<section><h2>阅读要点</h2><p>' + html.escape(p['takeaway']).replace('\n', '<br>') + '</p></section>')
    included = 0
    missing_images = 0
    for n in sorted(notes, key=lambda n: (n['page'], n['sort_order'], n['created'])):
        if not organized_note(n['kind'], n['content'], n['quote']):
            continue
        included += 1
        heading = {'summary': '总结', 'excerpt': '摘录', 'vocabulary': '单词与短语', 'highlight': '高亮', 'screenshot': '截图'}[n['kind']] + (' · 第 ' + str(n['page']) + ' 页' if n['page'] else ' · 未关联页码') + (' · 旧 PDF' if n.get('old_file_anchor') else '')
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
            source = n.get('translation_source') or {}
            if source.get('partial'):
                provenance += ' · 未完成（保存时）'
            elif not source.get('completeness_known'):
                provenance += ' · 保存时完整性未知'
            text += provenance + '\n\n'
            html_parts.append('<p class="translation-source">' + html.escape(provenance) + '</p>')
        quoted = '\n\n'.join('[第 %d 页] %s' % (seg['page'], seg['quote']) for seg in n['segments']) if n.get('segments') else n['quote']
        if quoted:
            text += '> ' + quoted.replace('\n', '\n> ') + '\n\n'
            html_parts.append('<blockquote>' + html.escape(quoted) + '</blockquote>')
        if n['kind'] == 'screenshot' and n['rects'] and n.get('old_file_anchor'):
            missing_images += 1
            # The region belongs to the replaced PDF; cropping the current file would show something else.
            text += '（截图区域属于替换前的旧 PDF，当前文件中无法显示）\n\n'
            html_parts.append('<p class="note-tags">截图区域属于替换前的旧 PDF，当前文件中无法显示</p>')
        elif n['kind'] == 'screenshot' and n['rects']:
            r = n['rects'][0]
            png = crop_png(ctx.pdf, pid, n['page'], *r)
            data_url = 'data:image/png;base64,' + base64.b64encode(png).decode()
            text += '![截图](' + data_url + ')\n\n'
            html_parts.append('<img alt="截图" src="' + data_url + '">')
        content = ai_results.export_content(n)
        text += content + '\n\n'
        safe_content = markdown_html(content)
        html_parts.append('<div class="note-text">' + safe_content + '</div></section>')
    # Highlights without a personal thought and drawings stay out of organized notes (PD-EXP-002).
    details = {'notes': included, 'excluded_unorganized': len(notes) - included, 'empty': not included, 'complete': not missing_images,
               'missing_images': missing_images,
               'images': 'embedded_data_urls', 'packaging': 'single_file'}
    if kind == 'html':
        try:
            markdown_resources(text)
        except Unprocessable:
            details.update(complete=False, resource_warning='部分图片缺少可导出的本地内容')
            html_parts.append('<p class="image-placeholder">部分图片缺少可导出的本地内容；占位文字不代表图片已保存。</p>')
        content = note_document(p['title'], ''.join(html_parts))
        return Export('reading-notes.html', 'text/html', content.encode('utf-8'), details=details)
    if missing_images:
        raise Unprocessable('截图属于替换前的 PDF，缺少原图片，未生成不完整的资源包。')
    text, resources = markdown_resources(text)
    output = io.BytesIO()
    with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED) as bundle:
        # Fixed member metadata makes identical snapshots byte-identical for HTTP/MCP.
        for name, content in [('notes.md', text.encode('utf-8')), *sorted(resources.items())]:
            member = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            member.compress_type = zipfile.ZIP_DEFLATED
            member.external_attr = 0o600 << 16
            bundle.writestr(member, content)
    details.update(images='relative_resources', packaging='zip', image_count=len(resources), entrypoint='notes.md')
    return Export('reading-notes.zip', 'application/zip', output.getvalue(), details=details)
