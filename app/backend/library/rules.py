"""Pure library rules: the author-list and keyword/affiliation codecs and the public short-ID format. Values in,
decisions out; nothing here opens the database or a file, or reads the clock.

Authors (PD-LIB-016). The only stored form is papers.authors = JSON array of name strings. Names keep the user's
text (commas, initials, group authors, duplicates); only surrounding whitespace is trimmed. Old single-string values
are converted once (PD-DAT-009, storage/schema_upgrades.authors_list): text that was written with PaperDesk's own
"; " separator is split there, anything else stays one whole item.

Keywords and affiliations (PD-LIB-017): structured, manually edited bibliographic lists, stored as papers.keywords /
papers.affiliations, each a JSON array of strings. NULL means "never filled" and reads as []. Values only come from
the user (forms, MCP update_paper) or a restored backup; nothing is inferred from title, PDF text or AI, and nothing
is fetched online. Order is kept; surrounding whitespace is trimmed and an exact repeat within one paper is kept once.

Short IDs: persistent six-letter public IDs; internal paper/annotation IDs never change. Assigning one reads and
writes the database and is in library/records.py.
"""
import json
import re

# ---------------------------------------------------------------- authors

MAX_AUTHORS = 5000
MAX_NAME = 500


class AuthorError(ValueError):
    pass


def clean_authors(value):
    """Validate an authors array from the API/MCP. Blank names are rejected, never silently dropped."""
    if not isinstance(value, list) or not all(isinstance(name, str) for name in value):
        raise AuthorError('作者必须是姓名字符串数组')
    names = [name.strip() for name in value]
    if any(not name for name in names):
        raise AuthorError('作者姓名不能为空；原资料未修改')
    if len(names) > MAX_AUTHORS or any(len(name) > MAX_NAME for name in names):
        raise AuthorError('作者数量或姓名长度超出上限；原资料未修改')
    return names


def decode_authors(stored):
    """Stored JSON array -> list. Raises on anything else: after the upgrade there is no string form."""
    if stored in (None, ''):
        return []
    value = json.loads(stored)
    if not isinstance(value, list) or not all(isinstance(name, str) for name in value):
        raise AuthorError('stored authors are not an array')
    return value


def encode_authors(names):
    return json.dumps(list(names), ensure_ascii=False)


def authors_from_legacy(text):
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


def authors_from_source(names):
    """Structured author list from an import source (ReadPaper, Crossref): keep every name in order."""
    return [str(name).strip() for name in names if str(name or '').strip()]


def joined_authors(names, separator='; '):
    return separator.join(names or [])


def author_names(value):
    """Authors of a paper row whether it was unpacked (list) or read raw (stored JSON)."""
    return list(value) if isinstance(value, list) else decode_authors(value)


# ---------------------------------------------------------------- keywords and affiliations

TERM_FIELDS = ('keywords', 'affiliations')
MAX_TERMS = 200
MAX_TERM_TEXT = 500


class TermError(ValueError):
    pass


def clean_terms(value):
    """Validate an edited list. Blank items are dropped (the form splits by line); exact repeats kept once."""
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise TermError('关键词和单位必须是文本数组')
    items = list(dict.fromkeys(item.strip() for item in value if item.strip()))
    if len(items) > MAX_TERMS or any(len(item) > MAX_TERM_TEXT for item in items):
        raise TermError('关键词或单位数量、长度超出上限；原资料未修改')
    return items


def decode_terms(stored):
    if stored in (None, ''):
        return []
    value = json.loads(stored)
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise TermError('stored keywords/affiliations are not an array')
    return value


def encode_terms(items):
    return json.dumps(list(items), ensure_ascii=False)


def term_values(value):
    """Items of a paper row whether it was unpacked (list) or read raw (stored JSON / NULL)."""
    return list(value) if isinstance(value, list) else decode_terms(value)


# ---------------------------------------------------------------- short IDs

def valid_short_id(value):
    return isinstance(value, str) and re.fullmatch(r'[a-z]{6}', value) is not None
