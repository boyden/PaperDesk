"""Convert extracted PDF geometry to the displayed, rotated page coordinate space."""
import pymupdf as fitz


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
