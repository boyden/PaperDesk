"""Pure library rules: the author-list and keyword/affiliation codecs. Values in,
decisions out; nothing here opens the database or a file, or reads the clock.

Authors (PD-LIB-016). The only stored form is papers.authors = JSON array of name strings. Names keep the user's
text (commas, initials, group authors, duplicates); only surrounding whitespace is trimmed. Old single-string values
are converted once (PD-DAT-009, storage/schema_upgrades.authors_list): text that was written with PaperDesk's own
"; " separator is split there, anything else stays one whole item.

Keywords and affiliations (PD-LIB-017): structured, manually edited bibliographic lists, stored as papers.keywords /
papers.affiliations, each a JSON array of strings. NULL means "never filled" and reads as []. Values only come from
the user (forms, MCP update_paper, the keywords they pick after 按 DOI 查找关键词 in library/doi_keywords.py) or a
restored backup; nothing is inferred from title, PDF text or AI, and nothing is fetched without the user's Send. Order
is kept; surrounding whitespace is trimmed and an exact repeat within one paper is kept once. Keywords picked from a
DOI lookup are appended by `merge_terms`: stored items keep their order and spelling, an item equal to one already
there up to case/width/inner spaces (`term_key`) is not added again.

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

Publication venue (PD-LIB-003 Venue 识别, PD-REF-003 替换时的 Venue; HOF-20261121-003). One rule for the local upload,
the browser extension and the MCP import. Only trusted, paper-matched structured evidence counts, nothing is fetched
and nothing is guessed: `page_venue` (the article page's citation_journal_title / citation_conference_title /
prism.publicationName / DC.source, sent by the extension and used only when the page's own title is the trusted title
of this PDF, `page_venue_matches`), then `pdf_venue` from the PDF itself: its XMP prism:publicationName, a Subject that
reads as a citation ("Cell, 183 (2020) 1-15", "Nature Communications, doi:10..."), a first-page "Published in / as a
conference paper at" or "Proceedings of ..., pages" line, a journal header line (Elsevier "Journal 590 (2020) 125376", Nature
"NATURE COMMUNICATIONS | (2020) 11:1234", IEEE "..., VOL. 4, NO. 2", ACS "Cite This: ... 2020, 142, 1", "PLOS ONE |
https://doi.org/..."), then a bioRxiv / medRxiv header and finally an arXiv identifier stamp or arXiv DOI (-> "arXiv").
A DOI prefix alone names a publisher, not a venue, and is never used. Publisher, database and site names, URLs and
DOIs are never venues (`clean_venue`). `venue_change` decides what a recognised venue does to a stored one:
papers.journal_provenance is 'auto' (written by this rule), 'manual' (written by a person: forms, in-place edit, MCP,
metadata repair) or '' (unknown: every venue stored before provenance existed, ReadPaper and restored rows), and ''
is protected like 'manual'. A new value fills an empty venue or updates an automatic one; a protected value is kept
and the new value is offered as papers.journal_candidate; no recognised value keeps everything.

Short IDs: persistent six-letter public IDs; internal paper/annotation IDs never change. Assigning one reads and
writes the database and is in library/records.py.
"""
import html
import json
import re
import unicodedata
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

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


def term_key(text):
    """Comparison key for keyword duplicates (按 DOI 查找关键词): NFKC, case and inner whitespace ignored."""
    return ' '.join(unicodedata.normalize('NFKC', str(text)).casefold().split())


def merge_terms(existing, additions):
    """(merged, added): the stored list unchanged in order and spelling, then each addition whose key is new."""
    merged, seen, added = list(existing), {term_key(item) for item in existing}, []
    for item in additions:
        text = ' '.join(str(item).split())
        if text and term_key(text) not in seen:
            seen.add(term_key(text))
            merged.append(text)
            added.append(text)
    return merged, added


# ---------------------------------------------------------------- DOI lookup key

DOI_PREFIX = re.compile(r'^(?:(?:https?://)?(?:dx\.)?doi\.org/|doi:\s*)', re.I)
DOI_SHAPE = re.compile(r'10\.\d{4,9}(?:\.\d+)*/[^\s"]+')


def doi_key(value):
    """A DOI as remote lookups send and compare it: doi.org link / doi: prefix removed, trailing '/' dropped, lower
    case (DOIs are case-insensitive). The stored DOI keeps its own spelling."""
    return DOI_PREFIX.sub('', str(value or '').strip()).strip().rstrip('/').casefold()


def valid_doi(key):
    """True for a lookup key shaped like a DOI: '10.' registrant code, '/', a suffix without spaces or quotes."""
    return len(key) <= 300 and DOI_SHAPE.fullmatch(key) is not None


# ---------------------------------------------------------------- paper titles (comparison only)

MAX_TITLE = 600
# Words a page or PDF shows in a title's place that are not a paper's title (compared as title keys).
NOT_TITLES = frozenset({
    'author information', 'authors', 'author', 'abstract', 'article', 'articles', 'full text', 'full article', 'pdf',
    'download pdf', 'view pdf', 'download', 'check for updates', 'untitled', 'untitled document', 'title', 'document', 'manuscript',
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
    text = page_text if isinstance(page_text, str) else ''
    publication = re.search(r'\bPublished\s+online\s*:?\s*([^\r\n]*)', text, re.I)
    if publication:
        # Early-view PDFs may have only Received/Accepted dates and an explicit
        # publication placeholder. Those dates are not a publication year.
        if re.match(r'(?:x{2,}|to\s+be\s+confirmed|pending)\b', publication.group(1), re.I):
            return ''
        published_year = YEAR.search(publication.group(1))
        if published_year:
            return published_year.group(0)
    year = YEAR.search(ARXIV_ID.sub(' ', text))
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


def automatic_title(value):
    """Remove only the exact trailing UI badges confirmed in automatic source titles.

    Manual titles do not pass through here. Preserve original spelling, spacing and length outside the badge;
    a badge by itself or in the middle of a title is not enough evidence to rewrite anything.
    """
    text=value.strip() if isinstance(value,str) else ''
    suffix=re.search(r'\s+(?:[|\u2013\u2014-]\s+)?(?:Check for updates|Author Information)$',text)
    if suffix:
        candidate=text[:suffix.start()].rstrip()
        if usable_title(candidate):
            return candidate
    return text


def page_title(value):
    """The page's structured title without a leading or trailing boilerplate segment ("Title | Author Information")."""
    text = re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', value if isinstance(value, str) else '')).strip()[:MAX_TITLE * 2]
    while True:
        parts = TITLE_SEPARATORS.split(text)
        if len(parts) < 2:
            return automatic_title(text)
        if title_key(parts[-1]) in NOT_TITLES:
            text = text[:[m.start() for m in TITLE_SEPARATORS.finditer(text)][-1]].strip()
        elif title_key(parts[0]) in NOT_TITLES:
            text = text[TITLE_SEPARATORS.search(text).end():].strip()
        else:
            return automatic_title(text)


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


# ---------------------------------------------------------------- publication venue

MAX_VENUE = 300
# Publishers, databases and sites a page or PDF may name in a venue's place (compared as title keys).
NOT_VENUES = frozenset({
    'elsevier', 'elsevier b.v.', 'elsevier ltd', 'elsevier inc.', 'sciencedirect', 'science direct', 'springer',
    'springer nature', 'springerlink', 'springer link', 'nature publishing group', 'wiley', 'john wiley & sons',
    'wiley online library', 'wiley-blackwell', 'ieee', 'ieee xplore', 'acm', 'acm digital library', 'taylor & francis',
    'taylor and francis', 'taylor & francis online', 'sage', 'sage publications', 'oxford university press', 'oup',
    'oxford academic', 'cambridge university press', 'cambridge core', 'mdpi', 'frontiers', 'frontiers media sa',
    'plos', 'cell press', 'american chemical society', 'acs publications', 'royal society of chemistry', 'rsc',
    'iop publishing', 'de gruyter', 'karger', 'thieme', 'jstor', 'pubmed', 'pmc', 'pubmed central', 'europe pmc',
    'google scholar', 'researchgate', 'semantic scholar', 'openreview', 'openreview.net', 'crossref', 'scopus',
    'web of science', 'journal', 'proceedings', 'conference', 'unknown', 'none', 'n/a', 'na', 'null', 'untitled',
    'pdf', 'article', 'research article', 'preprint',
})
PUBLISHED = re.compile(r'^published\s+(?:in|as\s+an?\s+(?:\w+\s+)?paper\s+(?:at|in))\s*:?\s*(.+)$', re.I)
PROCEEDINGS = re.compile(r'^(proceedings\s+of\s+.+?),\s*(?:pages?|pp\.)\s*\d', re.I)
VENUE_LINES = (
    re.compile(r'^([A-Za-z][A-Za-z&.,:\'\- ]{2,150}?)\s+\d{1,4}\s+\((?:19|20)\d{2}\)\s+[A-Za-z]?\d[\d–—\-–]*$'),
    re.compile(r'^([A-Za-z][A-Za-z&.:\'\- ]{2,150}?)\s*\|\s*\((?:19|20)\d{2}\)\s*\d+\s*:\s*\d+'),
    re.compile(r'^([A-Za-z][A-Za-z&.:\'\- ]{2,150}?)\s*\|\s*(?:https?://)?(?:dx\.)?doi\.org/10\.', re.I),
    re.compile(r'^([A-Z][A-Za-z&.:\'\- ]{4,150}?),\s*VOL\.\s*\d+,\s*NO\.\s*\d+', re.I),
    re.compile(r'^cite\s+this:\s*([A-Za-z][A-Za-z&.:\'\- ]{2,150}?)\s+(?:19|20)\d{2},\s*\d+,\s*\d+', re.I),
)
PREPRINT_LINE = re.compile(r'^(bioRxiv|medRxiv)\s+preprint\b', re.I)
ARXIV_DOI = re.compile(r'^10\.48550/arxiv\.', re.I)
SUBJECT_CITATION = re.compile(r'^\s*([^,;]{2,200}?)\s*,\s*(?:doi:?\s*10\.|\d+\s*\((?:19|20)\d{2}\)|vol\.?\s*\d+|(?:19|20)\d{2},?\s*\d+)', re.I)
# A complete citation in the PDF Subject (e.g. "Journal of Example 2026.270:497-506").
# This format is never applied to page/body text or a bare journal-like heading.
SUBJECT_COMPACT_CITATION = re.compile(
    r'^\s*([^,;]{2,200}?)\s+(?:19|20)\d{2}\s*[.;,]\s*\d{1,4}(?:\(\d+(?:[-–]\d+)?\))?\s*:\s*'
    r'[A-Za-z]?\d+(?:\s*[-–—−]\s*[A-Za-z]?\d+)?\.?\s*$', re.I)
XMP_NAME = re.compile(r'<prism:publicationName\b[^>]*>(.*?)</prism:publicationName>|prism:publicationName\s*=\s*"([^"]*)"', re.I | re.S)


def clean_venue(value):
    """The venue text when it can stand for a publication venue, else ''. Whitespace collapsed, NFKC, surrounding
    punctuation trimmed; any arXiv form reads "arXiv". Never a publisher, database or site name, URL, DOI or number."""
    if not isinstance(value, str):
        return ''
    text = re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', html.unescape(value))).strip(' \t,;:|-–—')
    if text.endswith('.') and '.' not in text[:-1]:
        text = text[:-1].rstrip()  # a sentence's full stop; an abbreviated name ("J. Am. Chem. Soc.") keeps its own
    key = text.casefold()
    if re.fullmatch(r'arxiv(?:\.org)?(?: e-?prints?| preprint)?', key):
        return 'arXiv'
    if not 2 <= len(text) <= MAX_VENUE or sum(ch.isalpha() for ch in text) < 2 or key in NOT_VENUES:
        return ''
    if '://' in key or key.startswith(('www.', 'doi:', '10.')) or re.search(r'\b[\w-]+\.(?:com|org|net|edu|gov|io|cn)\b', key):
        return ''
    return text


def _cut_venue(text):
    """A venue named at the start of a citation line: up to the first parenthesis, comma, semicolon or volume, without
    a trailing year ("ICLR 2020" -> "ICLR")."""
    text = re.split(r'\s*\(|,|;|\s+vol(?:ume)?\.?\s', text, maxsplit=1, flags=re.I)[0]
    return re.sub(r'\s+(?:19|20)\d{2}$', '', text.strip())


def pdf_venue(xmp='', subject='', lines=(), doi='', stamps=()):
    """The venue the PDF itself states ('' when none), from its XMP metadata, its Subject and its first page: `lines`
    are the header and footer lines (where journals print their running head and "Published in" notes; a citation in
    the body is never read), `stamps` every first-page line, searched only for an arXiv identifier stamp."""
    for match in XMP_NAME.finditer(xmp if isinstance(xmp, str) else ''):
        found = clean_venue(re.sub(r'<[^>]+>', ' ', match.group(1) if match.group(1) is not None else match.group(2)))
        if found:
            return found
    match = SUBJECT_CITATION.match(unicodedata.normalize('NFKC', subject if isinstance(subject, str) else ''))
    if match and clean_venue(match.group(1)):
        return clean_venue(match.group(1))
    match = SUBJECT_COMPACT_CITATION.fullmatch(unicodedata.normalize('NFKC', subject if isinstance(subject, str) else ''))
    if match and clean_venue(match.group(1)):
        return clean_venue(match.group(1))
    texts = [re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', line)).strip() for line in lines if isinstance(line, str)]
    texts = [text for text in texts if 0 < len(text) <= 400]
    for text in texts:
        match = PUBLISHED.match(text)
        found = clean_venue(_cut_venue(match.group(1))) if match else ''
        if not found:
            match = PROCEEDINGS.match(text)
            found = clean_venue(match.group(1)) if match else ''
        if not found:
            for pattern in VENUE_LINES:
                match = pattern.match(text)
                if match and clean_venue(match.group(1)):
                    found = clean_venue(match.group(1))
                    break
        if found:
            return found
    for text in texts:
        match = PREPRINT_LINE.match(text)
        if match:
            return 'bioRxiv' if match.group(1).lower() == 'biorxiv' else 'medRxiv'
    if any(arxiv_stamp(text) for text in list(texts) + [s for s in stamps if isinstance(s, str)]) or ARXIV_DOI.match(doi if isinstance(doi, str) else ''):
        return 'arXiv'
    return ''


# A cover can hide the first printed running head. Only corroborated running
# citations in the first three physical pages count; never arbitrary body text.
RUNNING_MONTH = r'(?:JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUN(?:E)?|JUL(?:Y)?|AUG(?:UST)?|SEP(?:TEMBER)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?)\.?'
RUNNING_VENUE = r'(?P<venue>[A-Za-z][A-Za-z&.,:\'\- ]{2,150}?)'
RUNNING_DATE = RUNNING_MONTH + r'\s+(?P<year>(?:19|20)\d{2})'
RUNNING_CITATIONS = (
    re.compile(r'^' + RUNNING_DATE + r'\s+' + RUNNING_VENUE + r'\s*\|\s*(?P<page>\d{1,6})$', re.I),
    re.compile(r'^(?P<page>\d{1,6})\s*\|\s*' + RUNNING_VENUE + r'\s+' + RUNNING_DATE + r'$', re.I),
)


def pdf_running_venue(page_lines):
    """One identical venue/year on two distinct physical AND printed pages, else no guess."""
    found = {}
    for index, lines in enumerate(page_lines[:3]):
        for line in lines:
            text = re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', line)).strip()
            for pattern in RUNNING_CITATIONS:
                match = pattern.fullmatch(text)
                venue = clean_venue(match['venue']) if match else ''
                if venue:
                    key = (venue.casefold(), match['year'])
                    evidence = found.setdefault(key, {'venue': venue, 'physical': set(), 'printed': set()})
                    evidence['physical'].add(index)
                    evidence['printed'].add(int(match['page']))
    if len(found) != 1:
        return ''
    evidence = next(iter(found.values()))
    return evidence['venue'] if len(evidence['physical']) >= 2 and len(evidence['printed']) >= 2 else ''


def page_venue_matches(page, judged, filename=''):
    """True when the article page's structured venue describes this PDF: the page's own title is usable and the title
    judgement (`comparison_titles`) trusted it without disagreement."""
    return not judged.get('reason') and usable_title(page_title(page), filename)


def import_venue(page_venue, pdf_venue_found):
    """The venue an import records: the matched page's structured venue, else the PDF's own, else ''."""
    return clean_venue(page_venue) or clean_venue(pdf_venue_found)


def venue_change(journal, provenance, candidate, new):
    """What a recognised venue does to a paper's stored one (PD-REF-003 替换时的 Venue): ({column: value}, outcome).

    outcome: 'none' (nothing recognised; nothing changes), 'unchanged' (the same venue up to title_key), 'updated'
    (an empty or automatic venue takes the new value, marked 'auto') or 'candidate' (a manual or unknown venue is
    kept and the new value is offered in journal_candidate)."""
    new, journal, candidate = clean_venue(new), journal or '', candidate or ''
    if not new:
        return {}, 'none'
    if title_key(new) == title_key(journal):
        return ({'journal_candidate': ''} if candidate else {}), 'unchanged'
    if not journal.strip() or provenance == 'auto':
        return {'journal': new, 'journal_provenance': 'auto', 'journal_candidate': ''}, 'updated'
    return ({'journal_candidate': new} if candidate != new else {}), 'candidate'


# Authors of an imported PDF ---------------------------------------------------------------------------------------
# A PDF's Author metadata often holds only the first author (Elsevier sets it so) or a whole list in one string
# (HOF-20261122-023: a one-name value is never taken as the complete list when the PDF says more). In order:
# 1. the XMP dc:creator sequence, the publisher's ordered list, when it has two or more entries and its first entry is
#    the metadata author, degrees and titles ignored ("Liron Pantanowitz MD"), or there is no metadata author;
# 2. the metadata value split into names when it holds a list;
# 3. the PDF's own author line starting with the metadata name and closed by "and"/"&" before the last author, or
#    (Elsevier style, no "and") a comma list whose last line ends without a separator and is followed by a blank line,
#    an affiliation or an e-mail. Affiliation marks (letters a, b, digits, *, ∗, †) after a name are dropped. Every
#    entry must read as a person's name; a list with an ellipsis ("Zi-Yu Qiu, ..., Ding Ma") or anything else
#    uncertain is never used and the metadata name stays.
# 4. A metadata name that the first two pages never print ("Administrator", a computer user name) is not an author:
#    the list stays empty rather than recording it. A PDF without a text layer cannot be checked and keeps the value.
# Nothing is fetched: a list that may still be incomplete is completed only by the user's own author check
# (metadata_repair, `author_completion`).
_MARK = r'(?:\d{1,3}|[*∗⁎†‡§¶#])'
_AUTHOR_MARKS = re.compile(r'[\d*∗⁎†‡§¶#]+(?:\s*,\s*[\d*∗⁎†‡§¶#]+)*')
# Marks set after a name ("Simon Graham a,b ,1 ,∗," / "Shao1,2"): a lone lowercase letter needs a space before it.
_TRAILING_MARKS = re.compile(rf'(?<=[^\W\d_.]|\.)(?:\s+[a-z]|\s*{_MARK})(?:\s*,?\s*(?:[a-z]|{_MARK}))*(?=\s*(?:[,;&]|\band\b|$))')
_AUTHOR_SPLIT = re.compile(r'\s*(?:,|;|&|\band\b)\s*')
_NAME_WORD = r"[^\W\d_][^\W\d_'’.\-]*(?:[.'’\-][^\W\d_]*)*\.?"
_PERSON = re.compile(rf'{_NAME_WORD}(?:\s+{_NAME_WORD}){{0,4}}')
_AFFILIATION_START = re.compile(r'^\s*(?:[\d*∗†‡§¶#]|[a-z]\s+[A-Z])')
_MAX_AUTHOR_LINES = 8
_CONTINUES = re.compile(r',\s*(?:[\d*†‡§¶#]+\s*,?\s*)*$')


_PARTICLES = {'van', 'von', 'de', 'der', 'den', 'del', 'della', 'di', 'da', 'du', 'dos', 'das', 'la', 'le', 'bin', 'al', 'el', 'ter', 'ten'}
# Degrees and titles after a name ("Lizhi Shao, PhD, Zhenyu Liu, MD") are dropped, never read as names.
_DEGREES = {'phd', 'md', 'ms', 'msc', 'mphil', 'ma', 'ba', 'bs', 'bsc', 'mba', 'mbbs', 'mph', 'dphil', 'dds', 'dmd',
            'rn', 'jr', 'sr', 'facs', 'frcp', 'frcpath', 'frcr', 'meng', 'beng', 'mbchb', 'pharmd', 'dvm', 'ii', 'iii'}


def _person(name):
    words = name.split()
    return (bool(_PERSON.fullmatch(name)) and len(name) <= 80 and name[:1].isupper()
            and all(word[:1].isupper() or word.casefold() in _PARTICLES for word in words))


# Group or organisation entries ("Salesforce Research", "TCGA Consortium") are dropped, never read as a person.
_ORGANISATION_WORDS = {'research', 'university', 'institute', 'laboratory', 'laboratories', 'lab', 'labs', 'group',
                       'team', 'consortium', 'center', 'centre', 'inc', 'ltd', 'corporation', 'company', 'network',
                       'department', 'hospital', 'school', 'college', 'foundation', 'investigators', 'collaboration'}


def _degree(part):
    return (part.replace('.', '').replace(' ', '').casefold() in _DEGREES
            or any(word.strip('.').casefold() in _ORGANISATION_WORDS for word in part.split()))


def _same_name(a, b):
    return ' '.join(a.split()).casefold() == ' '.join(b.split()).casefold()


def split_author_list(text):
    """'A; B; C' or 'A, B and C' -> names when every part reads as a person's name; else []."""
    parts = [part.strip() for part in _AUTHOR_SPLIT.split(_AUTHOR_MARKS.sub(' ', text or '')) if part.strip()]
    parts = [part for part in parts if not _degree(part)]
    if len(parts) < 2 or len(parts) > MAX_AUTHORS or not all(_person(' '.join(part.split())) for part in parts):
        return []
    return [' '.join(part.split()) for part in parts]


def xmp_creators(xmp):
    """The ordered dc:creator entries of a PDF's XMP packet (whitespace collapsed, entities decoded), or []."""
    match = re.search(r'<dc:creator\b[^>]*>\s*<rdf:(Seq|Bag)\b[^>]*>(.*?)</rdf:\1>', xmp if isinstance(xmp, str) else '', re.S)
    if not match:
        return []
    names = [' '.join(html.unescape(re.sub(r'<[^>]+>', '', item)).split())
             for item in re.findall(r'<rdf:li\b[^>]*>(.*?)</rdf:li>', match.group(2), re.S)]
    return [name for name in names if name]


_NAME_SUFFIXES = {'jr', 'sr', 'ii', 'iii'}


def _without_titles(name):
    """A creator entry without academic degrees after it ("Liron Pantanowitz MD") or a title before it ("Prof")."""
    words = ' '.join(str(name or '').split()).split(' ')
    while len(words) > 2 and words[-1].strip(',').replace('.', '').casefold() in _DEGREES - _NAME_SUFFIXES:
        words.pop()
    while len(words) > 2 and words[0].replace('.', '').casefold() in {'prof', 'professor', 'dr'}:
        words.pop(0)
    return ' '.join(words).strip(' ,')


def _creator_list(creators, meta):
    """XMP creators when they are a trustworthy ordered list for this PDF (see above), else []."""
    names = [_without_titles(name) for name in creators or () if str(name or '').strip()]
    if len(names) < 2 or len(names) > MAX_AUTHORS:
        return []
    if any(len(name) > 300 or '@' in name or '://' in name or not re.search(r'[^\W\d_]', name) for name in names):
        return []
    if meta:
        # "Liron Pantanowitz MD" is the same person as the XMP entry "Liron Pantanowitz" (degrees and titles dropped).
        first = _without_titles((_metadata_list(meta) or [meta])[0])
        if not same_author(first, names[0]):
            return []
    return names


def _strip_marks(line):
    return _TRAILING_MARKS.sub('', line)


def _comma_list(lines, index):
    """Elsevier-style author lines from `index`: every line but the last ends with a separator; the last ends without
    one and is followed by a blank line, an affiliation, an e-mail or the end of the page. Else []."""
    block = []
    for offset, follow in enumerate(lines[index:index + _MAX_AUTHOR_LINES]):
        if not follow.strip() or '@' in follow or (block and _AFFILIATION_START.match(follow)):
            return []
        clean = _strip_marks(follow.strip())
        block.append(clean)
        if re.search(r'[,;]\s*$', clean):
            continue
        after = lines[index + offset + 1] if index + offset + 1 < len(lines) else ''
        if after.strip() and '@' not in after and not _AFFILIATION_START.match(after):
            return []
        return split_author_list(' '.join(block))
    return []


def _metadata_list(meta):
    """The Author metadata split into names when it holds a list, else []."""
    listed = split_author_list(meta) if re.search(r';|&|\band\b', meta) else []
    if not listed and ',' in meta:
        # "A B, C D, E F": split only when every part has two or more words ("Smith, J." stays one value).
        commas = [part.strip() for part in meta.split(',') if part.strip()]
        if all(len(part.split()) >= 2 for part in commas):
            listed = split_author_list(meta)
    return listed


def pdf_authors(meta_author, page_texts, creators=()):
    """Authors for a new paper from the PDF's Author metadata, its XMP dc:creator list and the text of its first pages
    (see above)."""
    meta = ' '.join(str(meta_author or '').split())
    listed = _creator_list(creators, meta)
    if listed:
        printed = unicodedata.normalize('NFC', ' '.join(' '.join(page_texts or ()).split()))
        def verified_name(name):
            # Some publisher XMP contains a broken numeric entity, e.g. amp#x00E8;.
            # Repair only with this PDF's printed name as independent evidence;
            # never reinterpret existing user-edited author fields or guess a name.
            decoded = html.unescape(re.sub(r'(?<!&)amp(?=\#(?:[xX][0-9a-fA-F]{1,8}|[0-9]{1,8});)', '&', name))
            matched = re.search(r'(?<![^\W\d_])' + re.escape(unicodedata.normalize('NFC', decoded)) + r'(?![^\W\d_])', printed)
            return decoded if decoded != name and matched else name
        return [verified_name(name) for name in listed]
    if not meta:
        return []
    listed = _metadata_list(meta)
    if listed:
        return listed
    if not _printed(meta, page_texts):
        # "Administrator" or a computer user name set by the PDF tool, not printed in the paper: no author.
        return []
    if not _person(meta):
        return [_without_titles(meta)]
    for text in page_texts[:2]:
        lines = (text or '').splitlines()
        for index, line in enumerate(lines):
            if not line.strip().startswith(meta):
                continue
            if index and _CONTINUES.search(lines[index - 1]):
                continue  # the name sits inside a list begun on the line above, not at its start
            # The line runs until the final "and"/"&" before the last author; without one it is not used, so a
            # heading such as "Correspondence" after the names is never read as a name.
            block, closed = [], False
            for follow in lines[index:index + _MAX_AUTHOR_LINES]:
                if not follow.strip() or '@' in follow or (block and _AFFILIATION_START.match(follow)):
                    break
                block.append(_strip_marks(follow.strip()))
                if re.search(r'\band\b|&', follow):
                    closed = True
                    break
            names = split_author_list(' '.join(block)) if closed else []
            if not names:
                names = _comma_list(lines, index)
            if names and _same_name(names[0], meta):
                return names
    return [_without_titles(meta)]


def _squeezed(text):
    text = unicodedata.normalize('NFKD', unicodedata.normalize('NFKC', str(text or '')))
    return re.sub(r'[\W_]+', '', ''.join(ch for ch in text if not unicodedata.combining(ch))).casefold()


def _printed(name, page_texts):
    """True when the first two pages print this name (case, accents, spaces and punctuation ignored; degrees and
    titles dropped; also family name first, "Yu Sheng" printed as "Sheng Yu")."""
    words = _without_titles(name).split()
    keys = {_squeezed(' '.join(words)), _squeezed(' '.join(words[1:] + words[:1])), _squeezed(' '.join(words[-1:] + words[:-1]))} - {''}
    pages = [_squeezed(text) for text in page_texts[:2]]
    if sum(len(page) for page in pages) < 200:
        return True  # a scanned PDF without a text layer: nothing to check against, the value stays
    return any(key in page for key in keys for page in pages)


# Authors from the article page (PD-EXT-001): the extension sends the page's Highwire `citation_author` values (or
# Dublin Core `dc.creator` without them), the publisher's printed byline in order. They are used for a new paper only
# when the page's title is this PDF's trusted title (`page_venue_matches`), and then instead of the PDF's own guess.
# "Family, Given" values become "Given Family"; blank, over-long and repeated values are dropped.

def page_authors(values):
    """The page's author values as a clean ordered list ([] when unusable)."""
    if not isinstance(values, list):
        return []
    names = []
    for value in values[:MAX_AUTHORS]:
        if not isinstance(value, str):
            continue
        name = ' '.join(value.split())
        parts = [part.strip() for part in name.split(',')]
        if len(parts) == 2 and all(parts) and not _degree(parts[1]):
            name = parts[1] + ' ' + parts[0]
        name = _without_titles(name.strip(' ,;'))
        if name and len(name) <= MAX_NAME and re.search(r'[^\W\d_]', name) and not any(_same_name(name, n) for n in names):
            names.append(name)
    return names


def import_authors(page_names, pdf_names):
    """The authors a new paper records: the matched page's list, else the PDF's own."""
    return list(page_names) if page_names else list(pdf_names)


# Author check (HOF-20261122-023, PD-LIB-016): the user's explicit check of a paper's stored authors against a
# reliable ordered list (Crossref by DOI). Names compare loosely (case, accents, punctuation, "Family, Given" order,
# initials); the stored names must all appear in the reliable list in the same order. Then the list is completed:
# the stored names keep their spelling at their places and the missing names are added in order ('complete'), or
# nothing is missing ('same'). A stored name that is not in the reliable list, or out of order, may be a manual edit:
# 'conflict', and nothing is offered for writing. An empty stored list is completed like any other.

def _name_words(name):
    text = unicodedata.normalize('NFKD', unicodedata.normalize('NFKC', str(name or '')))
    text = ''.join(ch for ch in text if not unicodedata.combining(ch)).casefold()
    return re.findall(r'[^\W_]+', text)


def same_author(a, b):
    """True when two author names are the same person's name up to case, accents, punctuation, word order and
    initials and middle names ("Y. Niu", "Niu, Yi", "Yi Niu"; "Nasir M. Rajpoot", "Nasir Rajpoot")."""
    x, y = _name_words(a), _name_words(b)
    if not x or not y:
        return False
    if x == y or sorted(x) == sorted(y) or ''.join(x) == ''.join(y):
        return True  # also "Jia-Qiang Ma" / "Jiaqiang Ma"
    if len(x) < 2 or len(y) < 2:
        return False
    if x[-1] == y[-1] and (x[0] == y[0] or x[0][0] == y[0][0] and (len(x[0]) == 1 or len(y[0]) == 1)):
        return True  # "Y. Niu" / "Yi Niu", "Nasir M. Rajpoot" / "Nasir Rajpoot"
    for p, q in ((x, y), (y, x)):
        if p[0] == q[-1] and p[-1][0] == q[0][0] and (len(p[-1]) == 1 or p[-1] == q[0]):
            return True  # "Niu Y" / "Yi Niu"
    return False


def author_completion(current, reliable):
    """{'status': 'same'|'complete'|'conflict'|'unconfirmed', 'proposed': [...], 'added': [indices into proposed]}."""
    current, reliable = list(current or []), [name for name in (reliable or []) if str(name).strip()]
    if not reliable:
        return {'status': 'unconfirmed', 'proposed': [], 'added': []}
    places, start = [], 0
    for name in current:
        found = next((j for j in range(start, len(reliable)) if same_author(name, reliable[j])), None)
        if found is None:
            return {'status': 'conflict', 'proposed': list(reliable), 'added': []}
        places.append(found)
        start = found + 1
    proposed = list(reliable)
    for name, place in zip(current, places):
        proposed[place] = name
    added = [j for j in range(len(reliable)) if j not in set(places)]
    return {'status': 'complete' if added else 'same', 'proposed': proposed, 'added': added}


# Paper source addresses (PD-EXT-001 来源记录, PD-RDR-002; HOF-20261122-023). A web source is the page the user was on;
# it is stored and shown only without credentials or temporary signatures. `safe_source_url` drops the fragment and
# any user:password part. A pre-signed link (S3/CloudFront/Google/Azure signature parameters) stops working once it
# expires and its address without them is not a page the user can open, so it is no source at all (''): the paper's
# source stays unknown. Other secret-bearing parameters (tokens, sessions, keys, codes, passwords, hashes) are
# removed and the rest of the address is kept. Over-long or non-http(s) values are ''.
MAX_SOURCE_URL = 2048
_SIGNED_PARAMS = re.compile(r'^(?:x-amz-.*|x-goog-.*|awsaccesskeyid|signature|key-pair-id|policy|sig|se|sp|sv|skoid|sktid)$', re.I)
_SECRET_PARAMS = re.compile(r'^(?:.*token.*|.*secret.*|.*passw.*|pwd|auth|authorization|.*session.*|.*sessid|sid|tid|'
                            r'code|state|ticket|key|.*api[-_]?key.*|apikey|access[-_]?key|credential.*|.*signature.*|'
                            r'expires?|exp|hash|md5|hmac|nonce|otp|login|user(?:name)?|email)$', re.I)


def safe_source_url(value):
    """The address to store or show as a web source, or '' when there is none (see above)."""
    if not isinstance(value, str):
        return ''
    value = value.strip()
    if not value or len(value) > 64 * 1024 or any(ord(ch) < 33 for ch in value):
        return ''
    try:
        parts = urlsplit(value)
        host = parts.hostname
        parts.port  # an invalid port raises ValueError
    except ValueError:
        return ''
    if parts.scheme.lower() not in ('http', 'https') or not host:
        return ''
    pairs = parse_qsl(parts.query, keep_blank_values=True)
    if any(_SIGNED_PARAMS.match(key) for key, _ in pairs):
        return ''
    kept = [(key, val) for key, val in pairs if not _SECRET_PARAMS.match(key)]
    netloc = parts.netloc.rpartition('@')[2]
    query = parts.query if len(kept) == len(pairs) else urlencode(kept)
    url = urlunsplit((parts.scheme, netloc, parts.path, query, ''))
    return url if len(url) <= MAX_SOURCE_URL else ''
