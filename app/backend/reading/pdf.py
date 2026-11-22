"""The reading domain's PDF adapter (PyMuPDF): page lookup and region rendering (shared by reading, note exports,
analysis and AI-preview requests), the reader's page layout, page words and text, page images with their clarity cap
and in-paper search, and the conversion of extracted PDF geometry to the displayed, rotated page coordinate space.

Positions go out normalized to the displayed (rotated) page (`normalized_rect`)."""
import math

import pymupdf as fitz

from backend.shared.errors import InvalidInput, NotFound


def display_matrix(page):
    # PyMuPDF 1.26's rotation_matrix translations ignore /UserUnit. Extracted
    # geometry and page.rect already include it, so use the actual displayed size.
    width, height = page.rect.width, page.rect.height
    return {0: fitz.Matrix(1, 0, 0, 1, 0, 0),
            90: fitz.Matrix(0, 1, -1, 0, width, 0),
            180: fitz.Matrix(-1, 0, 0, -1, width, height),
            270: fitz.Matrix(0, -1, 1, 0, 0, height)}[page.rotation % 360]


def displayed_rect(page, rect):
    return fitz.Rect(rect) * display_matrix(page)


def extracted_rect(page, rect):
    return fitz.Rect(rect) * ~display_matrix(page)


def extracted_bounds(page):
    return extracted_rect(page, page.rect)


def normalized_rect(page, rect):
    r = displayed_rect(page, rect) & page.rect
    return [r.x0/page.rect.width, r.y0/page.rect.height,
            r.width/page.rect.width, r.height/page.rect.height]


def check_page(doc, number):
    if number < 1 or number > len(doc):
        raise InvalidInput('页码超出范围')
    return doc[number - 1]


def crop_png(open_pdf, pid, page, x, y, w, h, scale=1.6):
    """PNG of a normalized page region; the range is checked before the PDF is opened."""
    if min(x, y) < 0 or min(w, h) <= 0 or x + w > 1.001 or y + h > 1.001:
        raise InvalidInput('截图范围无效')
    with open_pdf(pid) as doc:
        p = check_page(doc, page)
        # get_pixmap's clip is already in displayed (rotated) page coordinates.
        r = fitz.Rect(x * p.rect.width, y * p.rect.height, (x + w) * p.rect.width, (y + h) * p.rect.height)
        scale = min(max(.5, scale), 4, 2400 / max(r.width, r.height))
        return p.get_pixmap(matrix=fitz.Matrix(scale, scale), clip=r, alpha=False).tobytes('png')


def pdf_file(ctx, pid):
    """Path of the paper's stored PDF."""
    p = ctx.paper(pid)
    if not p['filename']:
        raise NotFound('没有 PDF')
    return ctx.files / p['filename']


def layout(ctx, pid):
    """Every page's displayed size and the outline."""
    with ctx.pdf(pid) as doc:
        return {'pages': [{'page': i + 1, 'width': p.rect.width, 'height': p.rect.height} for i, p in enumerate(doc)], 'toc': doc.get_toc()}


def outline(ctx, pid):
    """The PDF's embedded outline as [level, title, page] rows ([] when it has none)."""
    with ctx.pdf(pid) as doc:
        return doc.get_toc()


def page_words(ctx, pid, number):
    """One page's size, rotation, positioned words (normalized), sorted text and the outline."""
    with ctx.pdf(pid) as doc:
        p = check_page(doc, number)
        words = []
        for word in p.get_text('words', sort=True):
            x, y, width, height = normalized_rect(p, word[:4])
            if width > 0 and height > 0:
                words.append({'text': word[4], 'x': x, 'y': y, 'w': width, 'h': height, 'block': word[5], 'line': word[6]})
        return {'width': p.rect.width, 'height': p.rect.height, 'rotation': p.rotation, 'words': words, 'text': p.get_text(sort=True), 'toc': doc.get_toc()}


def page_png(ctx, pid, number, scale):
    """PNG of one whole page at `scale`, capped for HiDPI and zoom without unbounded bitmap allocations."""
    with ctx.pdf(pid) as doc:
        p = check_page(doc, number)
        if not math.isfinite(scale):
            raise InvalidInput('页面清晰度参数无效')
        safe_scale = min(8, max(.2, scale), 6000 / max(p.rect.width, p.rect.height), math.sqrt(24000000 / (p.rect.width * p.rect.height)))
        return p.get_pixmap(matrix=fitz.Matrix(safe_scale, safe_scale), alpha=False).tobytes('png')


def search(ctx, pid, q):
    """Pages containing q (first 200 characters): page number, a text snippet around the first hit and up to 60
    normalized hit rectangles; at most 100 pages."""
    ctx.paper(pid)
    if not q.strip():
        return []
    with ctx.pdf(pid) as doc:
        result = []
        for i, p in enumerate(doc):
            matches = p.search_for(q[:200])
            if matches:
                text = p.get_text(sort=True)
                pos = text.lower().find(q.lower())
                result.append({'page': i + 1, 'snippet': text[max(0, pos - 90):max(0, pos) + 230], 'rects': [normalized_rect(p, r) for r in matches[:60]]})
        return result[:100]
