"""Pure note rules: kinds, colors, organized-note test and validation of geometry, body and tags.

No database, web framework or clock: every function takes values and returns a decision or raises
`NoteError`, which the notes use cases turn into the entry's error (HTTP status and detail).
"""
import math
import unicodedata

COLORS = {'yellow': '#facc15', 'blue': '#60a5fa', 'pink': '#f472b6', 'purple': '#a78bfa', 'orange': '#fb923c'}
KINDS = {'summary', 'excerpt', 'vocabulary', 'highlight', 'screenshot', 'drawing', 'text'}


class NoteError(Exception):
    """A rejected note value; status is the HTTP status the entry answers with."""
    def __init__(self, status, detail):
        super().__init__(detail)
        self.status, self.detail = status, detail


def organized_note(kind, content, quote):
    if kind not in {'highlight', 'drawing', 'text'}:
        return True
    normalize = lambda value: ' '.join(unicodedata.normalize('NFKC', str(value or '')).split())
    thought = normalize(content)
    return kind == 'highlight' and bool(thought) and thought != normalize(quote)


def geometry(value, kind):
    if not isinstance(value, dict):
        raise NoteError(400, '绘图格式无效')
    if kind not in {'drawing', 'text'}:
        return {}
    shape = value.get('type')
    if shape not in {'rect', 'ellipse', 'line', 'arrow', 'pen', 'text'}:
        raise NoteError(400, '绘图类型无效')
    points = value.get('points', [])
    if not isinstance(points, list) or not 1 <= len(points) <= 3000:
        raise NoteError(400, '绘图点数无效')
    for point in points:
        if not isinstance(point, list) or len(point) != 2 or any(type(v) not in (int, float) or not math.isfinite(v) or not 0 <= v <= 1 for v in point):
            raise NoteError(400, '绘图坐标无效')
    if shape != 'text' and len(points) < 2:
        raise NoteError(400, '至少需要两个绘图点')
    return {'type': shape, 'points': points}


def note_content(value):
    value = str(value)
    if len(value) > 2200000:
        raise NoteError(413, '笔记内容过大，请减少插图或分成多条笔记（最多 220 万字符）')
    return value


def tags(value):
    if not isinstance(value, list) or not all(isinstance(t, str) for t in value):
        raise NoteError(400, '标签格式无效')
    result, seen = [], set()
    for supplied in value:
        tag = supplied.strip().lstrip('#').strip()[:60]
        if tag and tag.casefold() not in seen:
            result.append(tag)
            seen.add(tag.casefold())
    return result[:30]
