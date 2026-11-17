"""Offline note formatting and page-aware, reflowing bilingual PDF export."""
import html
import re

import pymupdf as fitz
from fastapi import HTTPException
from fastapi.responses import Response
from markdown_it import MarkdownIt
from latex2mathml.converter import convert as mathml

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
        rows = [dict(r) for r in c.execute('SELECT * FROM translations WHERE paper_id=? AND batch=? ORDER BY created,id', (pid, batch))]
        counts = {r['page']: dict(r) for r in c.execute("SELECT page,COUNT(*) total,SUM(status='completed') completed FROM translation_job_units WHERE job_id=? AND paper_id=? GROUP BY page", (batch,pid))}
    if not rows:
        raise HTTPException(400, '请先完成至少一段逐页翻译，再导出对照 PDF')
    if any(r['page'] == 0 for r in rows):
        raise HTTPException(400, '这批旧译文没有逐页关联，请使用本机逐页翻译后导出')
    # Unit coverage can be incomplete: always label exports as saved content, never as a completed translation.
    source_pages = sorted({r['page'] for r in rows})
    width, height = 1190, 842
    box = fitz.Rect(0, 0, width, height)
    text_box = fitz.Rect(621, 66, 1158, 789)
    source_box = fitz.Rect(30, 66, 571, 789)
    output = fitz.open()
    toc = []
    with C['pdf'](pid) as original:
        for number in range(1, len(original)+1):
            matching = [r for r in rows if r['page'] == number]
            translated = '\n\n'.join(r['translated'] for r in matching)
            content = markdown_html(translated, for_pdf=True) if matching else '<p>本页尚无此批次译文。</p>'
            progress = counts.get(number)
            notice = ('本页已完成 %d / %d 段。' % (progress['completed'],progress['total'])) if progress else '已保存的译文；可能仅包含本页部分选区。'
            content = '<body><p class="notice">' + notice + '请对照原文核查，公式保留 TeX 文本。</p>' + content + '</body>'
            css = 'body{font-family:serif;font-size:11pt;line-height:1.55;color:#263248}p{margin:0 0 12pt}h1,h2,h3{font-size:15pt}table{border-collapse:collapse;width:100%;font-size:9pt}td,th{border:0.5pt solid #aab4c3;padding:4pt}pre{white-space:pre-wrap;font-size:9pt}code{font-family:monospace;font-size:9pt}.notice{font-size:9pt;color:#68758b;margin-bottom:18pt}'
            story = fitz.Story(content, user_css=css)
            def rectfn(n, filled):
                if n > 300:
                    raise HTTPException(422, '译文版式过长或存在无法换行的内容，请拆分后导出')
                return box, text_box, None
            with story.write_with_links(rectfn) as laid_out:
                toc.append([1, '原文第 %d 页' % number, len(output)+1])
                for part in range(len(laid_out)):
                    output.insert_pdf(laid_out, from_page=part, to_page=part)
                    page = output[-1]
                    page.show_pdf_page(source_box, original, number-1)
                    page.draw_line((596, 58), (596, 797), color=(.82,.85,.9), width=.7)
                    suffix = ' / 续页 %d' % (part+1) if part else ''
                    page.insert_text((30, 37), '原文 · 第 %d 页%s' % (number, suffix), fontname='china-s', fontsize=13, color=(.2,.27,.38))
                    page.insert_text((621, 37), '中文译文 · 自动续页排版', fontname='china-s', fontsize=13, color=(.2,.27,.38))
                    footer_font = 'PaperDeskFooter' + str(len(output))
                    page.insert_font(fontname=footer_font, fontbuffer=fitz.Font('helv').buffer)
                    page.insert_text((30, 819), 'PaperDesk | Saved translation | Source %d/%d | Output %d' % (number,len(original),len(output)), fontname=footer_font, fontsize=9, color=(.4,.45,.52))
        output.set_toc(toc)
        output.set_metadata({'title':p['title']+' - 原文与已保存译文对照','author':'PaperDesk','subject':'原页 + 译文重排；公式保留 TeX；非完整性或翻译质量保证。已保存页：'+','.join(map(str,source_pages))})
        raw = output.tobytes(garbage=4, deflate=True)
    output.close()
    return Response(raw, media_type='application/pdf', headers={'Content-Disposition':'attachment; filename="paperdesk-bilingual.pdf"'})


def install(app, context):
    C.update(context)
    app.get('/api/papers/{pid}/bilingual')(bilingual_pdf)
