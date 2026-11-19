"""Ordered author list (PD-LIB-016). The only stored form is papers.authors = JSON array of name strings.

Names keep the user's text (commas, initials, group authors, duplicates); only surrounding
whitespace is trimmed. Old single-string values are converted once (PD-DAT-009): text that was
written with PaperDesk's own "; " separator is split there, anything else stays one whole item.
"""
import json

MAX_AUTHORS = 5000
MAX_NAME = 500


class AuthorError(ValueError):
    pass


def clean(value):
    """Validate an authors array from the API/MCP. Blank names are rejected, never silently dropped."""
    if not isinstance(value, list) or not all(isinstance(name, str) for name in value):
        raise AuthorError('作者必须是姓名字符串数组')
    names = [name.strip() for name in value]
    if any(not name for name in names):
        raise AuthorError('作者姓名不能为空；原资料未修改')
    if len(names) > MAX_AUTHORS or any(len(name) > MAX_NAME for name in names):
        raise AuthorError('作者数量或姓名长度超出上限；原资料未修改')
    return names


def decode(stored):
    """Stored JSON array -> list. Raises on anything else: after the upgrade there is no string form."""
    if stored in (None, ''):
        return []
    value = json.loads(stored)
    if not isinstance(value, list) or not all(isinstance(name, str) for name in value):
        raise AuthorError('stored authors are not an array')
    return value


def encode(names):
    return json.dumps(list(names), ensure_ascii=False)


def from_legacy(text):
    """One-time conversion of an old single-string value. Returns (names, needs_review)."""
    text = '' if text is None else str(text)
    stripped = text.strip()
    if not stripped:
        return [], False
    if stripped.startswith('['):
        try:
            value = json.loads(stripped)
            if isinstance(value, list) and all(isinstance(name, str) for name in value):
                return [name.strip() for name in value if name.strip()], False
        except ValueError:
            pass
    if ';' in stripped:
        return [part.strip() for part in stripped.split(';') if part.strip()], False
    # Unknown separator: keep the whole string as one name and flag it for manual tidying.
    return [stripped], (',' in stripped or ' and ' in stripped or '&' in stripped)


def from_source(names):
    """Structured author list from an import source (ReadPaper, Crossref): keep every name in order."""
    return [str(name).strip() for name in names if str(name or '').strip()]


def joined(names, separator='; '):
    return separator.join(names or [])


def names(value):
    """Authors of a paper row whether it was unpacked (list) or read raw (stored JSON)."""
    return list(value) if isinstance(value, list) else decode(value)
