"""Selection anchors: normalized page rectangles and the per-page segments of one selection.

Shared by notes (where a note is anchored) and translation (which selection a task sent). Values are
validated, never repaired; an invalid anchor is rejected with HTTP 400.
"""
import math

from fastapi import HTTPException


def rects(value):
    if not isinstance(value, list) or len(value) > 4000:
        raise HTTPException(400, '标注坐标格式无效')
    for r in value:
        if not isinstance(r, list) or len(r) != 4 or any(type(v) not in (int, float) or not math.isfinite(v) for v in r) or min(r) < 0 or r[0]+r[2] > 1.01 or r[1]+r[3] > 1.01:
            raise HTTPException(400, '标注坐标无效')
    return value


def segments(value, p):
    if not isinstance(value, list) or len(value) > 100:
        raise HTTPException(400, '选区片段格式无效')
    result = []
    for v in value:
        if not isinstance(v, dict) or type(v.get('page')) != int or not 1 <= v['page'] <= max(1, p['pages']):
            raise HTTPException(400, '选区来源页码无效')
        result.append({'page': v['page'], 'quote': str(v.get('quote', ''))[:40000], 'rects': rects(v.get('rects', []))})
    return result
