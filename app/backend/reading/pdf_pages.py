"""Page lookup and region rendering shared by reading, export and AI-preview requests."""
import pymupdf as fitz

from backend.shared.errors import InvalidInput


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
