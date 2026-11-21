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

Paper tags (PD-LIB-004 文献标签统一, PD-LIB-012, PD-MCP-004): one rule for the single-paper edit, the bulk add and
REST/MCP writes. Each tag is trimmed and loses its leading `#`; empty items are ignored; tags equal up to case are
kept once with their first spelling; a paper holds at most 30 distinct tags. Over the limit is refused (TagError),
never truncated. Case-only duplicates already stored by older versions are never merged or dropped by a save: the bulk
add keeps the stored list verbatim, and a single-paper save that would collapse them is refused.

Paper titles for the extension's same-title check (PD-EXT-001 同标题冲突). Comparison only: stored titles are never
rewritten. `title_key` trims, collapses whitespace, applies Unicode NFKC and ignores case; two titles are the same only
when their whole keys are equal (no partial words, file names or fuzzy similarity). `comparison_titles` decides which
titles of an incoming PDF are trusted: the article page's structured title (citation_title, DC.title, og:title read by
the extension; never the tab title, URL or file name) and the PDF's own metadata title and first-page heading. Page
boilerplate such as "Author Information", file-name-like text, URLs and DOIs are not titles. Without any trusted
title, or when the page's title disagrees with every title in the PDF, the user must confirm the title first.

PDF title and year guesses at import (PD-LIB-001). An arXiv identifier stamp ("arXiv:1904.02113v1 [cs.CV] 3 Apr
2019", usually rotated in the left margin of a preprint's first page) is never a title: `arxiv_stamp` rejects it for the
import's title guess, the first-page heading and `usable_title` alike. `pdf_year` never takes the year from an arXiv
identifier: a stamp's own date year first, else the identifier's YYMM (1904 -> 2019), else the first 19xx/20xx on
the first page with arXiv identifiers removed.

Short IDs: persistent six-letter public IDs; internal paper/annotation IDs never change. Assigning one reads and
writes the database and is in library/records.py.
"""
import json
import re
import unicodedata

# ---------------------------------------------------------------- paper tags

MAX_PAPER_TAGS = 30


class TagError(ValueError):
    pass


def _tag_items(value):
    if not isinstance(value, list) or not all(isinstance(t, str) for t in value):
        raise TagError('标签格式无效')
    return [t for t in (t.strip().lstrip('#').strip() for t in value) if t]


def clean_tags(value):
    """Trimmed tags without a leading #, empties dropped, case-insensitive repeats kept once (first spelling)."""
    result, seen = [], set()
    for tag in _tag_items(value):
        if tag.casefold() not in seen:
            seen.add(tag.casefold())
            result.append(tag)
    return result


def distinct_tag_count(tags):
    return len({t.casefold() for t in tags})


def _check_limit(tags):
    count = distinct_tag_count(tags)
    if count > MAX_PAPER_TAGS:
        raise TagError('每篇文献最多 %d 个标签，本次保存后为 %d 个；请减少后再保存，原资料未修改' % (MAX_PAPER_TAGS, count))


def legacy_case_duplicates(stored):
    """Groups of stored spellings equal up to case (older data), e.g. [['ML', 'ml']]."""
    groups = {}
    for tag in stored:
        groups.setdefault(tag.casefold(), [])
        if tag not in groups[tag.casefold()]:
            groups[tag.casefold()].append(tag)
    return [spellings for spellings in groups.values() if len(spellings) > 1]


def replace_tags(stored, submitted):
    """The tag list a single-paper save stores. Refuses a list over the limit, and a list that would merge stored
    case-only duplicates (both spellings submitted again); dropping one of them on purpose is an ordinary edit."""
    items = _tag_items(submitted)
    for spellings in legacy_case_duplicates(stored):
        if sum(1 for spelling in spellings if spelling in items) > 1:
            raise TagError('这篇文献已有仅大小写不同的旧标签（%s），保存会将它们合并；请先删除不需要的写法后再保存，原资料未修改' % ' / '.join(spellings))
    result = clean_tags(items)
    _check_limit(result)
    return result


def add_tags(stored, added):
    """The tag list after a bulk add: the stored list unchanged (older case-only duplicates included) followed by the
    added tags it does not already hold (case-insensitive). Refuses a result over the limit."""
    held = {t.casefold() for t in stored}
    result = list(stored) + [t for t in clean_tags(added) if t.casefold() not in held]
    _check_limit(result)
    return result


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


# ---------------------------------------------------------------- paper titles (comparison only)

MAX_TITLE = 600
# Words a page or PDF shows in a title's place that are not a paper's title (compared as title keys).
NOT_TITLES = frozenset({
    'author information', 'authors', 'author', 'abstract', 'article', 'articles', 'full text', 'full article', 'pdf',
    'download pdf', 'view pdf', 'download', 'untitled', 'untitled document', 'title', 'document', 'manuscript',
    'sign in', 'log in', 'login', 'access denied', 'page not found', 'not found', 'error', 'just a moment...',
    'supplementary information', 'supplementary material', 'supplementary data', 'references', 'contents',
    'table of contents', 'cookies', 'home', 'research article', 'original article', 'review', 'letter',
})
FILE_LIKE = re.compile(r'\.(pdf|docx?|tex|dvi|ps|rtf|txt|html?)$')
TITLE_SEPARATORS = re.compile(r'\s+[|\u2013\u2014-]\s+')


ARXIV_ID = re.compile(r'arXiv:\s*(\d{2})(\d{2})\.\d{4,5}(?:v\d+)?', re.I)
YEAR = re.compile(r'\b(19\d{2}|20\d{2})\b')


def arxiv_stamp(value):
    """True when the text is an arXiv identifier stamp ("arXiv:1904.02113v1 [cs.CV] 3 Apr 2019"), not a title."""
    return isinstance(value, str) and ARXIV_ID.match(unicodedata.normalize('NFKC', value).strip()) is not None


def pdf_year(page_text, lines=()):
    """Publication year guess ('' when none) from a PDF's first page: its text and its separate lines (rotated
    margin text included, which the page text may garble). Never an arXiv identifier's digits."""
    for line in lines:
        line = unicodedata.normalize('NFKC', line if isinstance(line, str) else '').strip()
        stamp = ARXIV_ID.match(line)
        if stamp:
            date = YEAR.search(line[stamp.end():])
            if date:
                return date.group(0)
            if 1 <= int(stamp.group(2)) <= 12:
                return str(2000 + int(stamp.group(1)))
    year = YEAR.search(ARXIV_ID.sub(' ', page_text if isinstance(page_text, str) else ''))
    return year.group(0) if year else ''


def title_key(value):
    """Comparison form of a title: NFKC, whitespace collapsed and trimmed, case folded; '' for no text."""
    if not isinstance(value, str):
        return ''
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', value)).strip().casefold()


def usable_title(value, filename=''):
    """True when the text can stand for a paper's title: not empty boilerplate, a file name, a URL, a DOI or an arXiv
    stamp."""
    key = title_key(value)
    if not 6 <= len(key) <= MAX_TITLE or sum(ch.isalpha() for ch in key) < 3 or key in NOT_TITLES or arxiv_stamp(key):
        return False
    if FILE_LIKE.search(key) or key.startswith(('http://', 'https://', 'www.', 'doi:', 'microsoft word')):
        return False
    if re.fullmatch(r'10\.\d{4,9}/\S+', key):
        return False
    stem = title_key(re.sub(r'\.[A-Za-z0-9]{1,5}$', '', filename or ''))
    return not stem or key != stem


def page_title(value):
    """The page's structured title without a leading or trailing boilerplate segment ("Title | Author Information")."""
    text = re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', value if isinstance(value, str) else '')).strip()[:MAX_TITLE * 2]
    while True:
        parts = TITLE_SEPARATORS.split(text)
        if len(parts) < 2:
            return text
        if title_key(parts[-1]) in NOT_TITLES:
            text = text[:[m.start() for m in TITLE_SEPARATORS.finditer(text)][-1]].strip()
        elif title_key(parts[0]) in NOT_TITLES:
            text = text[TITLE_SEPARATORS.search(text).end():].strip()
        else:
            return text


def _agree(a, b):
    """Two trusted titles describe the same paper: equal keys, or one contains the other (a heading cut short)."""
    a, b = title_key(a), title_key(b)
    return a == b or (min(len(a), len(b)) >= 8 and (a in b or b in a))


def comparison_titles(page, pdf_titles, filename=''):
    """{'titles': [...], 'reason': ''} with the trusted titles to compare, or {'titles': [], 'reason': 'no_title' |
    'mismatch', 'suggestion', 'alternatives'} when the user must confirm the title first."""
    page = page_title(page)
    page = page if usable_title(page, filename) else ''
    found, keys = [], set()
    for title in pdf_titles:
        title = re.sub(r'\s+', ' ', title if isinstance(title, str) else '').strip()
        if usable_title(title, filename) and title_key(title) not in keys:
            keys.add(title_key(title))
            found.append(title[:MAX_TITLE])
    if not page and not found:
        return {'titles': [], 'reason': 'no_title', 'suggestion': '', 'alternatives': []}
    if page and found:
        agreeing = [title for title in found if _agree(page, title)]
        if not agreeing:
            return {'titles': [], 'reason': 'mismatch', 'suggestion': page, 'alternatives': found}
        found = agreeing
    titles = ([page] if page else []) + [title for title in found if title_key(title) != title_key(page)]
    return {'titles': titles, 'reason': '', 'suggestion': titles[0], 'alternatives': titles[1:]}


# ---------------------------------------------------------------- short IDs

def valid_short_id(value):
    return isinstance(value, str) and re.fullmatch(r'[a-z]{6}', value) is not None
