#!/usr/bin/env python3
"""Build helper: render every PaperDesk favicon and browser-extension icon size from the one local SVG source.

Input: web/public/brand/paperdesk-mark.svg. Output (overwritten): web/public/brand/paperdesk-{16,32,180}.png,
web/public/favicon.ico and extension/icons/paperdesk-{16,32,48,128}.png; prints the SHA-256 of each file.
Run from app/ after changing the mark: .venv/bin/python scripts/build/build_brand_assets.py
"""
import hashlib
import json
import struct
from pathlib import Path

import pymupdf

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / 'web' / 'public' / 'brand'
EXTENSION_ICONS = ROOT / 'extension' / 'icons'


def build():
    source = BRAND / 'paperdesk-mark.svg'
    pngs = {}
    with pymupdf.open(stream=source.read_bytes(), filetype='svg') as document:
        for size in (16, 32, 48, 128, 180):
            pixmap = document[0].get_pixmap(matrix=pymupdf.Matrix(size / 32, size / 32), alpha=True)
            pngs[size] = pixmap.tobytes('png')
        for size in (16, 32, 180):
            (BRAND / f'paperdesk-{size}.png').write_bytes(pngs[size])
        # The browser extension (PD-EXT-003) uses the same mark at the sizes Chrome asks for.
        EXTENSION_ICONS.mkdir(exist_ok=True)
        for size in (16, 32, 48, 128):
            (EXTENSION_ICONS / f'paperdesk-{size}.png').write_bytes(pngs[size])
    # Standard ICO directory with the exact generated PNG payloads; no second drawing.
    entries, data, offset = [], [], 6 + 16 * 2
    for size in (16, 32):
        png = pngs[size]
        entries.append(struct.pack('<BBBBHHII', size, size, 0, 0, 1, 32, len(png), offset))
        data.append(png)
        offset += len(png)
    (ROOT / 'web' / 'public' / 'favicon.ico').write_bytes(struct.pack('<HHH', 0, 1, 2) + b''.join(entries + data))
    outputs = [source, *[BRAND / f'paperdesk-{size}.png' for size in (16, 32, 180)], ROOT / 'web' / 'public' / 'favicon.ico',
               *[EXTENSION_ICONS / f'paperdesk-{size}.png' for size in (16, 32, 48, 128)]]
    print(json.dumps({str(path.relative_to(ROOT)): hashlib.sha256(path.read_bytes()).hexdigest() for path in outputs}, indent=2))


if __name__ == '__main__':
    build()
