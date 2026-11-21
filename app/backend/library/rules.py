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


# ---------------------------------------------------------------- short IDs

def valid_short_id(value):
    return isinstance(value, str) and re.fullmatch(r'[a-z]{6}', value) is not None


# Authors of an imported PDF ---------------------------------------------------------------------------------------
# A PDF's Author metadata often holds only the first author (Elsevier sets it so) or a whole list in one string. The
# import keeps the metadata name unless the PDF's own author line starts with that same name and every entry reads as
# a person's name; a list with an ellipsis ("Zi-Yu Qiu, ..., Ding Ma") or anything else uncertain is never used.
_AUTHOR_MARKS = re.compile(r'[\d*†‡§¶#]+(?:\s*,\s*[\d*†‡§¶#]+)*')
_AUTHOR_SPLIT = re.compile(r'\s*(?:,|;|&|\band\b)\s*')
_NAME_WORD = r"[^\W\d_][^\W\d_'’.\-]*(?:[.'’\-][^\W\d_]*)*\.?"
_PERSON = re.compile(rf'{_NAME_WORD}(?:\s+{_NAME_WORD}){{0,4}}')
_AFFILIATION_START = re.compile(r'^\s*[\d*†‡§¶#]')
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


def pdf_authors(meta_author, page_texts):
    """Authors for a new paper from the PDF's Author metadata and the text of its first pages (see above)."""
    meta = ' '.join(str(meta_author or '').split())
    if not meta:
        return []
    listed = split_author_list(meta) if re.search(r';|&|\band\b', meta) else []
    if not listed and ',' in meta:
        # "A B, C D, E F": split only when every part has two or more words ("Smith, J." stays one value).
        commas = [part.strip() for part in meta.split(',') if part.strip()]
        if all(len(part.split()) >= 2 for part in commas):
            listed = split_author_list(meta)
    if listed:
        return listed
    if not _person(meta):
        return [meta]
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
                block.append(follow.strip())
                if re.search(r'\band\b|&', follow):
                    closed = True
                    break
            names = split_author_list(' '.join(block)) if closed else []
            if names and _same_name(names[0], meta):
                return names
    return [meta]
