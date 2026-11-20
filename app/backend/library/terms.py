"""Keywords and affiliations of a paper (PD-LIB-017): structured, manually edited bibliographic lists.

Stored as papers.keywords / papers.affiliations, each a JSON array of strings. The columns are added as plain
nullable TEXT, so the upgrade rewrites no existing row: NULL means "never filled" and reads as []. Values only
come from the user (forms, MCP update_paper) or a restored backup; nothing is inferred from title, PDF text
or AI, and nothing is fetched online. Order is kept; surrounding whitespace is trimmed and an exact repeat
within one paper is kept once.
"""
import json

FIELDS = ('keywords', 'affiliations')
MAX_ITEMS = 200
MAX_TEXT = 500


class TermError(ValueError):
    pass


def migrate(c):
    existing = {r[1] for r in c.execute('PRAGMA table_info(papers)')}
    for field in FIELDS:
        if field not in existing:
            c.execute('ALTER TABLE papers ADD COLUMN ' + field + ' TEXT')


def clean(value):
    """Validate an edited list. Blank items are dropped (the form splits by line); exact repeats kept once."""
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise TermError('关键词和单位必须是文本数组')
    items = list(dict.fromkeys(item.strip() for item in value if item.strip()))
    if len(items) > MAX_ITEMS or any(len(item) > MAX_TEXT for item in items):
        raise TermError('关键词或单位数量、长度超出上限；原资料未修改')
    return items


def decode(stored):
    if stored in (None, ''):
        return []
    value = json.loads(stored)
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise TermError('stored keywords/affiliations are not an array')
    return value


def encode(items):
    return json.dumps(list(items), ensure_ascii=False)


def values(value):
    """Items of a paper row whether it was unpacked (list) or read raw (stored JSON / NULL)."""
    return list(value) if isinstance(value, list) else decode(value)
