"""Local raster/vector/table catalog with durable manual corrections.

The module-level functions (`scan` and its helpers) are the analysis-process task and stay importable in a
spawned child. `FigureCatalog` holds one data directory's dependencies, so each app instance reads and
corrects only its own library and analysis cache.
"""
import csv
import hashlib
import io
import json
import math
import re
import time
import uuid

import pymupdf as fitz

from backend.shared.errors import Conflict, InvalidInput, NotFound
from backend.shared.export import Export
from backend.reading.pdf import extracted_bounds, extracted_rect, normalized_rect

# Automatic recognition of one PDF, in this order (each step is one function below):
#   1. read_layout        whole document: text blocks of every page, body font size, running headers/footers, columns
#   2. PageView          one page's ingredients: captions, body prose, other text, page furniture, graphics
#   3. pairing, in a fixed order on each page; every caption takes unclaimed graphics only:
#        a. pair_line_tables   table captions with a grid or ruled table within NEAR
#        b. pair_figures       figure captions with the graphics chained above or below them
#        c. pair_text_tables   remaining table captions with aligned text rows (tables without lines)
#        d. pair_side          captions still unpaired with the table or graphics beside them
#        e. pair_picture_tables  table captions still unpaired with the graphics on their table side (a table
#                               printed as a picture or as outlined glyphs, with no text to read)
#   4. one_per_label  a label found twice on a page keeps the larger region
#   5. find_uncaptioned    large graphics no caption took; listed for the record, hidden by the catalog (PD-FIG-001)
#   6. pair_facing_pages         whole document again: a figure caption that found nothing on its page takes the
#                      full-page uncaptioned figure on the page before or after it
# `scan(doc, progress, trace)` appends one entry per decision to `trace` when a list is given (debugging and QA);
# results never depend on it.

# A reliable caption starts its text block with the label; "Figure 3 shows ..." in prose is not a caption.
LABEL = re.compile(r'^\s*(?:(?P<figure>Fig(?:ure)?\.?|图)|(?P<table>Table|表))\s*'
                   r'(?P<number>S?\d+|(?-i:[IVX]+))(?P<suffix>[A-Za-z]?)(?P<rest>.*)', re.I | re.S)
# Chinese prose names a figure the same way: "表 6 所示的…", "图 2 显示…", "表 1 中的…", "表 1 和表 2…".
PROSE = re.compile(r'^[ \t]*(?:[a-z]{2,}|[),;]|\d|所示|显示|表明|列出|给出|可见|中的|中所|[，、；和与及])')
# When the label ends its line, only a lowercase word on the next line is prose; a title there may start with a
# digit or a bracket ("TABLE 7" / "1:1 verification ...").
PROSE_NEXT_LINE = re.compile(r'^[ \t]*\n\s*[a-z]{2,}')
TABLE_NOTE = re.compile(r'^\s*(?:Notes?\b|NOTES?\b|Abbreviations?\b|Source\b|[*†‡§¶]|[a-z]\s?[A-Z][a-z])')
TEXT_FLAGS = fitz.TEXT_PRESERVE_WHITESPACE | fitz.TEXT_PRESERVE_LIGATURES | fitz.TEXT_MEDIABOX_CLIP

# Thresholds in PDF points, or as a share of the page where noted.
FIGURE_GAP = 45     # largest blank gap between parts of one figure (panels, legends)
TABLE_GAP = 25      # largest blank gap between rows of one table
NEARER = 5          # step c: a caption takes rows only when it is this much nearer to them than another table
NEAR = 60           # largest gap between a table caption and its ruled or grid table
SIDE = 40           # largest horizontal gap between a side caption and its figure or table
FACING = .25        # smallest share of the page a figure on the facing page must cover to take a caption
PAGE_EDGE = .06     # top and bottom share of the page that is always page furniture
HEADER_ZONE = .12   # top and bottom share of the page where repeated running headers and footers are found
BAR_HEIGHT = .06    # a graphic lower than this share of the page height ...
BAR_TOP = .09       # ... ending in this top share of the page, or
BAR_BOTTOM = .07    # ... starting in this bottom share, is a header or footer bar (page furniture)
RULE_REACH = 85     # a ruled table's first rule lies this close below its table caption
RULED_DEPTH = 420   # a ruled table ends at the next table caption or this far below its first rule ...
RULED_ROW = 100     # ... unless it is ruled row by row, rules at most this far apart
RULE_BAND = 16      # rules this close to the first one near a caption may start side-by-side parts
PARTS_FILL = .6     # side-by-side parts under one spanning rule cover at least this share of its width
HEADER_GAP = 14     # largest gap between header lines above a table's first rule
CAPTION_PAIR = 12   # largest gap between the two lines of a bilingual caption (表 3 / Table 3)
MIN_RULES = 3       # top, middle and bottom rule of a three-line table
BELOW_BIAS = 8      # a figure caption sits below its figure unless the graphics above are this much farther
SMALLEST_LEFTOVER = .015  # an uncaptioned graphic covers at least this share of the page


def no_log(**entry):
    pass


def caption_label(text):
    """('figure'|'table', label) when a text block starts with a reliable figure or table caption."""
    match = LABEL.match(text)
    if not match or PROSE.match(match.group('rest')) or PROSE_NEXT_LINE.match(match.group('rest')):
        return None
    return ('table' if match.group('table') else 'figure'), match.group('number').upper()


def inside_share(a, b):
    area = min(a.width*a.height, b.width*b.height)
    intersection = a & b
    return intersection.width*intersection.height / area if area > 0 else 0


def overlaps(a, b, share=.3):
    """Horizontal overlap of two rects (or (x0, x1) spans) as a share of the narrower one."""
    a0, a1 = (a.x0, a.x1) if isinstance(a, fitz.Rect) else a
    b0, b1 = (b.x0, b.x1) if isinstance(b, fitz.Rect) else b
    width = min(a1-a0, b1-b0)
    return min(a1, b1) - max(a0, b0) > max(width*share, 0 if width > 0 else -1)


# ---- 1. Whole document ----

def summarize_lines(lines):
    sizes, rows, horizontal = {}, set(), True
    for line in lines:
        horizontal = horizontal and abs(line['dir'][1]) < .1 and line['dir'][0] > 0
        rows.add(round(line['bbox'][1]/2))
        for span in line['spans']:
            size = round(span['size']*2)/2
            sizes[size] = sizes.get(size, 0)+len(span['text'].strip())
    text = '\n'.join(''.join(span['text'] for span in line['spans']) for line in lines).strip()
    rect = fitz.Rect()
    for line in lines:
        rect |= line['bbox']
    return {'rect': rect, 'text': text, 'chars': sum(sizes.values()), 'lines': len(lines),
            'size': max(sizes, key=sizes.get) if sizes else 0, 'rows': len(rows), 'horizontal': horizontal}


def starts_caption(line, previous):
    """A line inside a block that begins a caption in a different font (e.g. under a table note)."""
    spans = [span for span in line['spans'] if span['text'].strip()]
    before = [span for span in previous['spans'] if span['text'].strip()]
    if not spans or not caption_label(''.join(span['text'] for span in line['spans'])):
        return False
    return not before or (spans[0]['font'], round(spans[0]['size'])) != (before[-1]['font'], round(before[-1]['size']))


def is_table_caption(text):
    label = caption_label(text)
    return label is not None and label[0] == 'table'


def is_label_only(text):
    """A table caption that is just its number ("TABLE V"), its title printed as a separate block below."""
    match = LABEL.match(text)
    return is_table_caption(text) and not match.group('rest').strip(' .:：|\n')


def is_table_rule(rule, rules):
    """A rule that starts a table: more rules of the same width follow under it (an underline or the edge of
    highlighted text inside a caption has none)."""
    return sum(1 for r in rules if same_width(r, rule) and rule[2] < r[2] <= rule[2]+RULED_DEPTH) >= MIN_RULES-1


def caption_cut(rect, rules):
    """Where a table caption's block runs on into its table: the height of the first table rule drawn inside
    the block across most of it, with a text line still under it; None when no such rule cuts the block."""
    cuts = [r[2] for r in rules if rect.y0+3 < r[2] < rect.y1-6
            and min(r[1], rect.x1)-max(r[0], rect.x0) >= rect.width*.5 and is_table_rule(r, rules)]
    return min(cuts) if cuts else None


def read_blocks(page):
    """Compact text blocks of one page: rect, text, main font size, line count, stacked rows, horizontal.
    A table caption ends where a rule is drawn under it, even if the PDF stores the table's text in the same
    block; a table caption that is only its number takes the title block printed just under it."""
    result, rules = [], None
    for block in page.get_text('dict', flags=TEXT_FLAGS)['blocks']:
        if block.get('type') != 0 or not block.get('lines'):
            continue
        parts = [[block['lines'][0]]]
        for previous, line in zip(block['lines'], block['lines'][1:]):
            if starts_caption(line, previous):
                parts.append([])
            parts[-1].append(line)
        for lines in parts:
            summary = summarize_lines(lines)
            if not summary['text']:
                continue
            if len(lines) > 1 and is_table_caption(summary['text']):
                rules = find_rules(page)[0] if rules is None else rules
                cut = caption_cut(summary['rect'], rules)
                caption = [line for line in lines if line['bbox'][3] <= cut+1] if cut else []
                if caption and len(caption) < len(lines):
                    result.extend(summarize_lines(part) for part in (caption, [line for line in lines if line not in caption]))
                    continue
            result.append(summary)
    if any(is_label_only(b['text']) for b in result):
        join_titles(result, find_rules(page)[0] if rules is None else rules)
    return result


def join_titles(blocks, rules):
    """A table caption that is only its number takes the block printed just under it as its title, unless a
    rule lies between them (then what follows is the table). Changes `blocks` in place."""
    for caption in [b for b in blocks if is_label_only(b['text'])]:
        under = [b for b in blocks if b is not caption and b['horizontal'] and not caption_label(b['text'])
                 and -3 <= b['rect'].y0-caption['rect'].y1 < CAPTION_PAIR and overlaps(b['rect'], caption['rect'], 0)]
        if not under:
            continue
        title = min(under, key=lambda b: b['rect'].y0)
        if any(caption['rect'].y1-1 <= y <= title['rect'].y0+1 and overlaps((x0, x1), title['rect'], .5) for x0, x1, y in rules):
            continue
        blocks.remove(title)
        caption['rect'] = caption['rect'] | title['rect']
        caption['text'] = caption['text']+'\n'+title['text']
        for count in ('chars', 'lines', 'rows'):
            if count in caption:
                caption[count] += title[count]


def furniture_key(block):
    # Running headers and footers repeat the same words at the same height; page numbers vary.
    return re.sub(r'\d+', '#', block['text'].lower()).strip()[:60], round(block['rect'].y0/4)


def read_layout(doc):
    """Per-page text blocks and document-wide facts: body font size, repeated running headers/footers and
    whether prose is set in two columns."""
    pages, sizes, furniture, widths = [], {}, {}, [0, 0]
    for page in doc:
        blocks = read_blocks(page)
        bounds = extracted_bounds(page)
        pages.append(blocks)
        for block in blocks:
            if block['horizontal']:
                sizes[block['size']] = sizes.get(block['size'], 0)+block['chars']
                if block['chars'] >= 150 and block['lines'] >= 3:
                    widths[block['rect'].width < bounds.width*.55] += 1
            rect = block['rect']
            if rect.y1 < bounds.y0+bounds.height*HEADER_ZONE or rect.y0 > bounds.y1-bounds.height*HEADER_ZONE:
                furniture.setdefault(furniture_key(block), set()).add(page.number)
    body = max(sizes, key=sizes.get) if sizes else 0
    # Words (not bare numbers such as axis ticks) repeated on a good share of the pages.
    least = max(2, len(pages)*.25)
    repeated = {key for key, numbers in furniture.items() if len(numbers) >= least and re.search(r'[^\W\d_]', key[0])}
    return pages, {'body': body, 'repeated': repeated, 'columns': widths[1] > widths[0],
                   **vote_table_side(doc, pages)}


def is_body(block, body):
    """Running prose: body-sized, horizontal, paragraph-like and not mostly numbers (table rows are not prose)."""
    if not block['horizontal'] or abs(block['size']-body) > .6:
        return False
    text = block['text']
    digits = sum(ch.isdigit() for ch in text)
    if digits > len(text)*.3:
        return False
    # Lines of prose are long; many short lines are labels or table cells.
    if block['chars'] < block['lines']*30:
        return False
    return block['chars'] >= 80 or (block['rows'] >= 2 and block['chars'] >= 40)


# ---- Table evidence (also used when the user boxes a table by hand) ----

def table_cells(table):
    values = table.extract()
    if len(values) > 500 or any(len(row) > 60 for row in values):
        return []
    rows = [[str(v or '').strip() for v in row] for row in values]
    if sum(len(v) for row in rows for v in row) > 400000:
        return []
    return rows


def find_rules(page):
    """Horizontal rules longer than 60pt as (x0, x1, y), sorted top to bottom, plus filled shapes taller than
    3pt (chart bars). A rule may be a line or a thin filled rectangle, and may be drawn in pieces (one per
    column); pieces at the same height that touch are joined."""
    pieces, bars = [], []
    for path in page.get_drawings():
        for item in path['items']:
            if item[0] == 'l':
                a, b = item[1:3]
                if abs(a.y-b.y) < 1.5 and abs(a.x-b.x) >= 3:
                    pieces.append((min(a.x, b.x), max(a.x, b.x), (a.y+b.y)/2))
            elif item[0] == 're' and path.get('fill') is not None:
                r = fitz.Rect(item[1])
                if r.height < 1.5 and r.width >= 3:
                    pieces.append((r.x0, r.x1, (r.y0+r.y1)/2))
                elif r.width > 0 and r.height > 3:
                    bars.append(r)
    joined = []
    for x0, x1, y in sorted(set(pieces), key=lambda v: (round(v[2]), v[0], v[2], v[1])):
        if joined and abs(joined[-1][2]-y) < 1 and x0 <= joined[-1][1]+3:
            joined[-1] = (joined[-1][0], max(joined[-1][1], x1), joined[-1][2])
        else:
            joined.append((x0, x1, y))
    return sorted({r for r in joined if r[1]-r[0] > 60}, key=lambda v: (v[2], v[0])), bars


def start_levels(band, reverse=False):
    """One start rule per distinct width in a band of rules next to a caption (side-by-side parts start at
    slightly different heights); a narrow rule lying under a wider one is a column underline, not a start."""
    band = sorted(band, key=lambda r: -r[2] if reverse else r[2])
    starts = []
    for r in band:
        if not any(same_width(r, s) for s in starts):
            starts.append(r)
    return [r for r in starts if not any(s is not r and s[0] <= r[0]+5 and r[1] <= s[1]+5 and s[1]-s[0] > r[1]-r[0]+10
                                         for s in starts)]


def same_width(a, b):
    return abs(a[0]-b[0]) < 5 and abs(a[1]-b[1]) < 5


def find_ruled_tables(page, clip=None, log=no_log):
    """Ruled tables as (rect, cells, 'ruled'): at least MIN_RULES rules of one width under, over or beside a
    table caption (or inside a user's box). Parts found from one caption in one direction (side-by-side halves,
    a grid of sub-tables) form one table."""
    rules, bars = find_rules(page)
    blocks = [{'rect': fitz.Rect(b[:4]), 'text': str(b[4]).strip(), 'horizontal': True} for b in page.get_text('blocks')]
    join_titles(blocks, rules)  # "TABLE V" and its title are one caption: a table's header starts under both
    for b in blocks:  # a caption stored with its table's text ends at the rule under it, as in read_blocks
        cut = caption_cut(b['rect'], rules) if is_table_caption(b['text']) else None
        if cut:
            b['rect'] = fitz.Rect(b['rect'].x0, b['rect'].y0, b['rect'].x1, cut)
    captions = [b['rect'] for b in blocks if re.match(r'^\s*(?:Table|表)\s*[\dIVX]+', b['text'], re.I)]
    groups = []  # (key, rules of one piece); pieces with one key form one table
    if clip is not None:
        starts = [r for r in rules if r[0] >= clip.x0-2 and r[1] <= clip.x1+2 and clip.y0-2 <= r[2] <= clip.y1+2][:1]
        for start in starts:
            groups.append((('clip', 'below'), [r for r in rules if same_width(r, start) and start[2] <= r[2] < clip.y1+2]))
    for key, caption in enumerate(captions if clip is None else []):
        starts = []
        below = [r for r in rules if 0 <= r[2]-caption.y1 < RULE_REACH and overlaps((r[0], r[1]), caption, 0)]
        if below:
            starts += [(r, 'below') for r in start_levels([r for r in below if r[2] <= below[0][2]+RULE_BAND])]
        above = [r for r in rules if 0 <= caption.y0-r[2] < RULE_REACH and overlaps((r[0], r[1]), caption, 0)]
        if above:
            last = max(r[2] for r in above)
            starts += [(r, 'above') for r in start_levels([r for r in above if r[2] >= last-RULE_BAND], reverse=True)]
        side = [r for r in rules if caption.y0-RULE_REACH <= r[2] <= caption.y1 and
                (-5 < r[0]-caption.x1 < SIDE or -5 < caption.x0-r[1] < SIDE)]
        if side:
            y = min(side, key=lambda r: abs(r[2]-caption.y0))[2]  # the rule level with the caption's top
            starts += [(r, 'side') for r in side if abs(r[2]-y) < 2]
        for start, way in starts:
            if way != 'above':
                stop = min([c.y0 for c in captions if c.y0 > start[2]]+[page.rect.y1])
                limit = min(stop, start[2]+RULED_DEPTH)
                matching = [r for r in rules if same_width(r, start) and start[2] <= r[2] < limit]
                for r in [r for r in rules if same_width(r, start) and limit <= r[2] < stop] if matching else []:
                    if r[2]-matching[-1][2] > RULED_ROW:
                        break
                    matching.append(r)  # a table ruled row by row continues past the depth limit
                lo, hi = start[2], limit
            else:
                limit = max([c.y1 for c in captions if c.y1 < start[2]]+[start[2]-RULED_DEPTH])
                matching = [r for r in rules if same_width(r, start) and limit < r[2] <= start[2]]
                lo, hi = limit, start[2]
            if len(matching) >= MIN_RULES:
                groups.append(((key, way), matching))
                continue
            # A spanning rule over side-by-side parts: each part has its own narrower rules under it, and together the
            # parts fill most of the spanning rule (one narrow group alone is a column underline, not a part).
            inner = [r for r in rules if lo < r[2] < hi and r[0] >= start[0]-5 and r[1] <= start[1]+5 and not same_width(r, start)]
            parts = []
            for part in sorted({(round(r[0]/5), round(r[1]/5)) for r in inner}):
                same = [r for r in inner if (round(r[0]/5), round(r[1]/5)) == part]
                if len(same) >= MIN_RULES-1:
                    parts.append(sorted(same+[(same[0][0], same[0][1], start[2])], key=lambda v: v[2]))
            if sum(p[0][1]-p[0][0] for p in parts) >= (start[1]-start[0])*PARTS_FILL:
                groups.extend(((key, way), p) for p in parts)
    pieces = {}
    for key, matching in groups:
        if len(matching) < MIN_RULES:
            continue
        region = fitz.Rect(min(r[0] for r in matching)-2, min(r[2] for r in matching)-2,
                           max(r[1] for r in matching)+2, max(r[2] for r in matching)+2) & page.rect
        if key[1] == 'below' and key[0] != 'clip':
            region.y0 = header_top(page, region, captions)
        words = [fitz.Point((w[0]+w[2])/2, (w[1]+w[3])/2) for w in page.get_text('words', clip=region)]
        if sum(1 for b in bars if b in region + (-2, -2, 2, 2) and b.width < region.width*.15
               and not any(pt in b for pt in words)) >= 8:
            log(step='ruled table', result='skipped', why='narrow filled shapes without text inside: a chart', rect=list(region))
            continue
        cells = ruled_cells(page, region, log, ones=len(matching) >= 4)
        if cells:
            pieces.setdefault(key, []).append((region, cells))
    result = []
    for found in pieces.values():
        if len(found) == 1:
            result.append((found[0][0], found[0][1], 'ruled'))
            continue
        union = fitz.Rect()
        for region, _ in found:
            union |= region
        result.append((union, ruled_cells(page, union, log) or max(found, key=lambda v: abs(v[0]))[1], 'ruled'))
    return result


def header_top(page, region, captions):
    """A header row printed on a shaded band has no rule above it: header lines chained upward from the first
    rule (gaps up to HEADER_GAP), never past the nearest caption above."""
    top = max([c.y1 for c in captions if c.y1 <= region.y0+2 and overlaps(c, region, 0)] + [page.rect.y0])
    edge = region.y0+2
    for word in sorted((fitz.Rect(w[:4]) for w in page.get_text('words', clip=fitz.Rect(region.x0, top, region.x1, region.y0))
                        if w[1] >= top-1), key=lambda w: -w.y1):
        if word.y1 < edge-HEADER_GAP:
            break
        edge = min(edge, word.y0)
    return min(region.y0, edge-2)


def ruled_cells(page, region, log, ones=False):
    """Cells between the rules: 3+ rows and 2-30 columns, or one column (`ones`, a table with 4+ rules)."""
    try:
        # Text separators are used only inside the ruled/caption-bounded area.
        tables = page.find_tables(clip=region, vertical_strategy='text', horizontal_strategy='text').tables
        cells = [row for row in table_cells(tables[0]) if any(row)] if len(tables) == 1 else []
    except (ValueError, RuntimeError, IndexError, TypeError) as error:
        log(step='ruled table', result='skipped', why='table reading failed: %r' % error, rect=list(region))
        return []
    widest = max(map(len, cells), default=0)
    if ones and not cells:  # one column: each text line is a row
        cells = [[line.strip()] for line in page.get_text('text', clip=region).splitlines() if line.strip()]
        widest = 1
    return cells if len(cells) >= 3 and (2 if not ones else 1) <= widest <= 30 else []


def table_evidence(page, clip=None, log=no_log):
    """Grid tables (drawn cell borders) and three-line ruled tables as (rect, cells, source)."""
    # find_tables auto-derotates some versions internally. Analyze a temporary
    # unrotated view explicitly so its boxes and text stay in extraction space.
    rotation = page.rotation
    if rotation:
        page.set_rotation(0)
    try:
        return unrotated_table_evidence(page, clip, log)
    finally:
        if rotation:
            page.set_rotation(rotation)


def unrotated_table_evidence(page, clip, log):
    # Grid detection is intentionally conservative: text columns alone can be prose.
    try:
        finder = page.find_tables(clip=clip, strategy='lines_strict')
        result = []
        for table in finder.tables:
            if table.row_count < 2 or table.col_count < 2:
                continue
            cells = table_cells(table)
            if sum(bool(v) for row in cells for v in row) < 2:
                continue
            result.append((fitz.Rect(table.bbox), cells, 'grid'))
        for region, cells, source in find_ruled_tables(page, clip, log):
            if not any(inside_share(region, existing[0]) > .7 for existing in result):
                result.append((region, cells, source))
        return result
    except (ValueError, RuntimeError, IndexError, TypeError) as error:
        log(step='grid table', result='skipped', why='table reading failed: %r' % error)
        return []


def text_cells(page, region):
    """Cells of a caption-anchored table without grid lines: words grouped into rows by baseline and into
    columns by vertical gaps that almost no row crosses (a few spanning group labels may cross them)."""
    words = [w for w in page.get_text('words', clip=region) if w[4].strip()]
    if len(words) < 4:
        return []
    rows = []
    for word in sorted(words, key=lambda w: ((w[1]+w[3])/2, w[0])):
        middle = (word[1]+word[3])/2
        if rows and abs(rows[-1][0]-middle) < 3:
            rows[-1][1].append(word)
        else:
            rows.append([middle, [word]])
    x0, x1 = int(region.x0), int(math.ceil(region.x1))
    cover = [0]*(x1-x0+1)
    for _, line in rows:
        seen = set()
        for w in line:
            seen.update(range(max(int(w[0])-x0, 0), min(int(math.ceil(w[2]))-x0, x1-x0)+1))
        for x in seen:
            cover[x] += 1
    allowed = max(1, len(rows)//10)
    edges, start = [], None
    for x, count in enumerate(cover+[len(rows)]):
        if count <= allowed and start is None:
            start = x
        elif count > allowed and start is not None:
            if x-start >= 4 and start > 0 and x < len(cover):
                edges.append(x0+(start+x)/2)
            start = None
    if not edges or len(edges) > 29 or len(rows) > 500:
        return []
    cells = []
    for _, line in rows:
        row = ['']*(len(edges)+1)
        for w in sorted(line, key=lambda w: w[0]):
            column = sum(1 for e in edges if (w[0]+w[2])/2 > e)
            row[column] = (row[column]+' '+w[4]).strip()
        cells.append(row)
    return cells if len(cells) >= 2 else []


def make_item(number, page, rect, kind, source, cells=None, caption=''):
    # Paper-independent: identical PDF bytes share one cached result (06 D5).
    rect = rect & extracted_bounds(page)
    norm = [round(value, 6) for value in normalized_rect(page, rect)]
    return {'page': number, 'rect': norm, 'kind': kind, 'source': source, 'cells': cells or [], 'caption': caption}


def automatic_id(pid, item):
    # Same formula as before the cache existed, so stored corrections keep matching.
    key = json.dumps([pid, item['page'], item['kind'], item['rect']], separators=(',', ':'))
    return 'auto_' + hashlib.sha256(key.encode()).hexdigest()[:24]


# ---- 2. One page's ingredients ----

def visible_drawings(page):
    """Drawn paths with their boxes cut to the active clip; parts clipped away entirely are dropped.
    Without this a figure whose paths overflow its clip reaches over headers and neighbouring text."""
    clips, result = [], []
    for drawing in page.get_drawings(extended=True):
        level = drawing.get('level', 0)
        while clips and clips[-1][0] >= level:
            clips.pop()
        kind = drawing.get('type')
        if kind == 'group':
            continue
        rect = fitz.Rect(drawing.get('scissor') or drawing['rect']) if kind == 'clip' else fitz.Rect(drawing['rect'])
        if clips:
            c = clips[-1][1]
            rect = fitz.Rect(max(rect.x0, c.x0), max(rect.y0, c.y0), min(rect.x1, c.x1), min(rect.y1, c.y1))
            if rect.x0 > rect.x1 or rect.y0 > rect.y1:
                rect = fitz.Rect(0, 0, -1, -1) if kind == 'clip' else None
        if kind == 'clip':
            clips.append((level, rect))
        elif rect is not None and drawing.get('items'):
            result.append({**drawing, 'rect': rect})
    return result


class Graphic:
    """A picture ('raster'), a cluster of drawn paths ('vector'), a frame or shading around prose ('textbox') or a
    header or footer bar ('furniture'). `claimed` once a caption's region has taken it."""
    __slots__ = ('rect', 'source', 'claimed')

    def __init__(self, rect, source):
        self.rect, self.source, self.claimed = rect, source, False


class PageView:
    """One page's captions, prose, page furniture and graphics in extraction space.

    captions  [{'kind', 'label', 'rect', 'text', 'order'}]; order is the reading order on the page
    body      rects of running prose outside figures
    text      rects of other text (labels, table cells, figure text)
    obstacles rects a region never grows across: captions, body prose, page furniture, header and footer bars
    graphics  [Graphic]
    notes     rects of table notes, which end a table without lines
    """

    def __init__(self, page, blocks, facts):
        self.page = page
        self.table_side, self.table_side_sure = facts['table_side'], facts['table_side_sure']
        self.table_side_clear = facts['table_side_clear']
        self.columns = facts['columns']
        self.bounds = extracted_bounds(page)
        self.mid = (self.bounds.x0+self.bounds.x1)/2
        furniture = self.sort_text(blocks, facts)
        drawings = self.collect_graphics()
        self.mark_bars()
        self.mark_textboxes(drawings)
        self.settle_text(furniture)
        self.notes = [b['rect'] for b in blocks if b['horizontal'] and TABLE_NOTE.match(b['text'])]

    def sort_text(self, blocks, facts):
        """Each horizontal text block is a caption, page furniture, body prose or other text."""
        bounds, body, repeated = self.bounds, facts['body'], facts['repeated']
        self.captions, self.body, self.text, self.obstacles, furniture = [], [], [], [], []
        self.rows = {}  # text rect -> table rows in its block (a whole table may be one block)
        top, bottom = bounds.y0+bounds.height*PAGE_EDGE, bounds.y1-bounds.height*PAGE_EDGE
        for block in blocks:
            if not block['horizontal']:
                continue  # margin stamps such as "Downloaded from ..." run vertically
            rect, label = block['rect'], caption_label(block['text'])
            if label:
                self.captions.append({'kind': label[0], 'label': label[1], 'rect': rect, 'text': block['text'][:1800],
                                      'order': len(self.captions)})
                self.obstacles.append(rect)
            elif rect.y1 < top or rect.y0 > bottom or furniture_key(block) in repeated and (
                    rect.y1 < bounds.y0+bounds.height*HEADER_ZONE or rect.y0 > bounds.y1-bounds.height*HEADER_ZONE):
                furniture.append(rect)
            elif is_body(block, body):
                self.body.append(rect)
            else:
                self.text.append(rect)
                # Cells side by side are separate lines on one baseline: a block with more lines than printed
                # rows is a table and counts its rows; wrapped prose (one line per row) counts once.
                self.rows[tuple(rect)] = block['rows'] if block['lines'] > block['rows'] else 1
        # A bilingual caption (表 3 printed just above Table 3) is one caption.
        merged = []
        for c in self.captions:
            p = merged[-1] if merged else None
            if p and (p['kind'], p['label']) == (c['kind'], c['label']) and -3 <= c['rect'].y0-p['rect'].y1 < CAPTION_PAIR \
                    and overlaps(p['rect'], c['rect'], 0):
                self.obstacles.remove(c['rect'])
                self.obstacles.remove(p['rect'])
                p['rect'] = p['rect'] | c['rect']
                p['text'] = (p['text']+'\n'+c['text'])[:1800]
                self.obstacles.append(p['rect'])
            else:
                merged.append(c)
        for order, c in enumerate(merged):
            c['order'] = order
        self.captions = merged
        return furniture

    def collect_graphics(self):
        """Pictures and clusters of drawn paths; returns the visible drawings for the text-box test."""
        page, bounds = self.page, self.bounds
        self.graphics = []
        for image in page.get_image_info():
            rect = fitz.Rect(image['bbox']) & bounds
            if rect.width >= 8 and rect.height >= 8:
                self.graphics.append(Graphic(rect, 'raster'))
        drawings = visible_drawings(page)
        if drawings:
            area = bounds.width*bounds.height
            # Page-wide hairlines (header rules, column separators) would join unrelated drawings.
            parts = [d for d in drawings if not (min(d['rect'].width, d['rect'].height) < 1.5 and
                                                 max(d['rect'].width, d['rect'].height) > bounds.width*.6)]
            for rect in page.cluster_drawings(clip=bounds, drawings=parts, x_tolerance=10, y_tolerance=10) if parts else []:
                rect = rect & bounds
                # Page frames and hairlines are not figure parts.
                if rect.width*rect.height < area*.85 and max(rect.width, rect.height) >= 8:
                    self.graphics.append(Graphic(rect, 'vector'))
        return drawings

    def mark_bars(self):
        """A low graphic in the top or bottom band (journal colour bar, "Open access" strip, header rule) is page
        furniture: never a figure part or candidate, and figures stop growing at it."""
        bounds, height = self.bounds, self.bounds.height
        for graphic in self.graphics:
            rect = graphic.rect
            if rect.height < height*BAR_HEIGHT and (rect.y1 < bounds.y0+height*BAR_TOP or rect.y0 > bounds.y1-height*BAR_BOTTOM):
                graphic.source = 'furniture'
                self.obstacles.append(rect)

    def mark_textboxes(self, drawings):
        """Body prose inside a drawing is a framed or shaded text box (A04), not part of a figure; prose
        printed over a raster or a vector diagram stays figure text."""
        rasters = [g.rect for g in self.graphics if g.source == 'raster']
        for graphic in self.graphics:
            rect = graphic.rect
            if graphic.source != 'vector' or any(inside_share(r, rect) > .5 for r in rasters):
                continue
            inner = [b for b in self.body if b in rect + (-2, -2, 2, 2)]
            if inner and sum(b.width*b.height for b in inner) > rect.width*rect.height*.3 and \
                    sum(1 for d in drawings if fitz.Rect(d['rect']) in rect + (-2, -2, 2, 2)) <= 6:
                graphic.source = 'textbox'  # a frame or shading around prose, not a drawing with many parts

    def settle_text(self, furniture):
        """Prose inside a figure is figure text; the remaining prose and the furniture outside figures block
        regions. Repeated words inside a drawing (axis titles of similar plots on many pages) are figure text;
        header words on a furniture bar are not."""
        boxes = [g.rect for g in self.graphics if g.source not in ('textbox', 'furniture')]
        moved = [b for b in self.body if any(b in r + (-2, -2, 2, 2) for r in boxes)]
        self.body = [b for b in self.body if b not in moved]
        self.text.extend(moved)
        self.obstacles.extend(self.body)
        for rect in furniture:
            (self.text if any(rect in r + (-2, -2, 2, 2) for r in boxes) else self.obstacles).append(rect)

    def claim(self, indexes):
        for index in indexes:
            self.graphics[index].claimed = True

    def absorb(self, region):
        """Shading, rules and images inside a table or figure region are part of it, not separate candidates."""
        for graphic in self.graphics:
            rect = graphic.rect
            if not graphic.claimed and inside_share(rect, region) > .6 and rect.width*rect.height <= region.width*region.height*1.2:
                graphic.claimed = True

    def span(self, rect):
        """The caption's column, or the full width when the caption crosses the page middle or the page
        has no column of prose (single-column layout)."""
        columns = self.columns or any(b.width < self.bounds.width*.55 and (b.x1 <= self.mid+15 or b.x0 >= self.mid-15) for b in self.body)
        if not columns or rect.x0 < self.mid-15 and rect.x1 > self.mid+15:
            return (self.bounds.x0, self.bounds.x1)
        return (self.bounds.x0, self.mid) if rect.x1 <= self.mid+15 else (self.mid, self.bounds.x1)

    def band(self, anchor, up, span, regions):
        """Vertical limit from the caption to the nearest prose, caption, furniture or region in its columns."""
        blockers = [r for r in self.obstacles + regions if r != anchor and overlaps(r, span)]
        if up:
            return max([r.y1 for r in blockers if r.y1 <= anchor.y0+2] + [self.bounds.y0])
        return min([r.y0 for r in blockers if r.y0 >= anchor.y1-2] + [self.bounds.y1])

    def grow(self, anchor, up, gap, sources, regions, share=.5):
        """Graphics chained to the caption inside its band, widening the column to the parts found.
        Returns (first gap, [(graphic index, part rect)], region) or None."""
        # Candidates come from the caption's column; prose stops the band only where it overlaps the caption
        # or the parts found so far (a side column of prose next to a wide caption does not).
        span, extent, found = self.span(anchor), (anchor.x0, anchor.x1), None
        for _ in range(3):
            limit = self.band(anchor, up, extent, regions)
            inside = (lambda r: r.y0 >= limit-2 and r.y1 <= anchor.y0+2) if up else (
                lambda r: r.y1 <= limit+2 and r.y0 >= anchor.y1-2)
            parts = []
            for index, graphic in enumerate(self.graphics):
                rect = graphic.rect
                if graphic.claimed or graphic.source not in sources or not overlaps(rect, span, share):
                    continue
                # A frame around figure and caption is cut at the caption; a graphic beside the caption is a side
                # figure, not a frame (`side`).
                if up and rect.y0 < anchor.y0-10 < anchor.y0 < rect.y1 and overlaps(rect, anchor, 0):
                    rect = fitz.Rect(rect.x0, rect.y0, rect.x1, anchor.y0-1)
                elif not up and rect.y0 < anchor.y1 < anchor.y1+10 < rect.y1 and overlaps(rect, anchor, 0):
                    rect = fitz.Rect(rect.x0, anchor.y1+1, rect.x1, rect.y1)
                if inside(rect):
                    parts.append((rect, index))
            bridges = [(r, None) for r in self.text if inside(r) and overlaps(r, span)]
            chain = sorted(parts+bridges, key=(lambda v: -v[0].y1) if up else (lambda v: v[0].y0))
            edge, first, members, region = anchor.y0 if up else anchor.y1, None, [], fitz.Rect()
            for rect, index in chain:
                distance = edge-rect.y1 if up else rect.y0-edge
                if distance > gap:
                    break
                edge = min(edge, rect.y0) if up else max(edge, rect.y1)
                if index is not None:
                    first = max(distance, 0) if first is None else first
                    members.append((index, rect))
                    region |= rect
            if not members:
                return found
            found = (first, members, region)
            wider = (min(span[0], region.x0), max(span[1], region.x1))
            reach = (min(anchor.x0, region.x0), max(anchor.x1, region.x1))
            if wider == span and reach == extent:
                break
            span, extent = wider, reach
        return found

    def with_labels(self, region, up, anchor, regions):
        """Figure text (panel letters, axis titles) touching the graphics, kept inside the caption's band."""
        limit = self.band(anchor, up, (region.x0, region.x1), regions)
        for _ in range(2):
            for rect in self.text:
                if (rect.y0 >= limit-2 and rect.y1 <= anchor.y0+2) if up else (rect.y1 <= limit+2 and rect.y0 >= anchor.y1-2):
                    if rect.intersects(region + (-8, -8, 8, 8)):
                        region = region | rect
        return region

    def text_rows(self, anchor, up, regions):
        """A table without lines: aligned text rows and shading chained to its caption, before any note.
        Returns (region, [graphic index]) or None when fewer than two text rows chain up (a block counts its
        printed rows: a whole table may be one block). As in grow, prose stops
        the rows only where it lies over or under the caption or the rows found so far (a wide caption's column
        span may reach the prose of the next column)."""
        span, extent, found = self.span(anchor), (anchor.x0, anchor.x1), None
        for _ in range(3):
            limit = self.band(anchor, up, extent, regions)
            inside = (lambda r: r.y0 >= limit-2 and r.y1 <= anchor.y0+2) if up else (
                lambda r: r.y1 <= limit+2 and r.y0 >= anchor.y1-2)
            rows = [(r, None) for r in self.text if inside(r) and overlaps(r, span)]
            rows += [(g.rect, i) for i, g in enumerate(self.graphics) if not g.claimed and inside(g.rect) and overlaps(g.rect, span, .5)]
            chain = sorted(rows, key=(lambda v: -v[0].y1) if up else (lambda v: v[0].y0))
            edge, region, members, texts = anchor.y0 if up else anchor.y1, fitz.Rect(), [], 0
            for rect, index in chain:
                distance = edge-rect.y1 if up else rect.y0-edge
                if distance > TABLE_GAP or (not up and index is None and any(rect == n for n in self.notes)):
                    break
                edge = min(edge, rect.y0) if up else max(edge, rect.y1)
                region |= rect
                if index is None:
                    texts += self.rows.get(tuple(rect), 1)
                else:
                    members.append(index)
            found = (region, members) if texts >= 2 else None
            reach = (min(anchor.x0, region.x0), max(anchor.x1, region.x1)) if found else extent
            if reach == extent:
                return found
            extent = reach
        return found

    def side(self, anchor):
        """A figure beside its caption: the largest unclaimed graphic within SIDE points to its left or right
        (5pt overlap allowed) that shares more than half the shorter height with the caption, plus the graphics
        stacked above or below it on the same side within FIGURE_GAP, as long as no prose paragraph is taken in.
        Returns (region, members) or None."""
        free = [(index, g.rect) for index, g in enumerate(self.graphics) if not g.claimed and g.source in ('raster', 'vector')]
        seeds = [(index, rect) for index, rect in free if is_beside(rect, anchor)]
        if not seeds:
            return None
        # Largest first; equal areas keep reading order (graphic index), so a page always pairs the same way.
        index, region = max(seeds, key=lambda v: (v[1].width*v[1].height, -v[0]))
        left = (region.x0+region.x1)/2 < (anchor.x0+anchor.x1)/2
        members, grew = [index], True
        while grew:
            grew = False
            for other, rect in free:
                if other in members or not overlaps(rect, region, .3):
                    continue
                union = region | rect
                if (union.x1 > anchor.x0+5) if left else (union.x0 < anchor.x1-5):
                    continue  # the other side of the caption, or across it
                if max(rect.y0-region.y1, region.y0-rect.y1) <= FIGURE_GAP and \
                        not any(abs(b & union) > abs(b)*.5 for b in self.body):
                    region, grew = union, True
                    members.append(other)
        return region, members


def side_gap(rect, anchor):
    return max(rect.x0-anchor.x1, anchor.x0-rect.x1)


def owned_by_other(rect, caption, captions, side):
    """A table right under another table caption (right over it where this document puts captions below), or
    holding that caption inside its frame, is that caption's table, never a side table of this one. A caption
    with the same number (a continued table) is the same table."""
    def holds(other):
        r = other['rect']
        near = 0 <= rect.y0-r.y1+4 < NEAR if side == 'above' else 0 <= r.y0-rect.y1+4 < NEAR
        return near or inside_share(r, rect) > .8
    return any(other is not caption and other['kind'] == 'table' and other['label'] != caption['label']
               and overlaps(rect, other['rect'], 0) and holds(other) for other in captions)


def is_beside(rect, anchor):
    """Left or right of the caption within SIDE (5pt overlap allowed), sharing more than half the shorter height."""
    shared = min(rect.y1, anchor.y1)-max(rect.y0, anchor.y0)
    return -5 < side_gap(rect, anchor) < SIDE and shared > .5*min(rect.height, anchor.height)


# ---- 3. Pairing captions with regions ----
# Each step appends (rect, kind, source, cells, caption text) to `found`, the region to `regions`, which later
# steps treat as occupied, and the caption's reading order to `matched`. Table evidence (grid and ruled tables)
# is read once per page and shared by steps a and d.

def caption_name(caption):
    return '%s %s' % (caption['kind'], caption['label'])


def pair_line_tables(view, tables, evidence, regions, found, matched, log):
    """a. Table captions with a grid or ruled table within NEAR in their column. A ruled table between two
    table captions belongs to the caption with no other table text on its far side; otherwise to the caption
    above it. Ties are broken by reading order, never by object identity, so a page always pairs the same way
    (QA 2026-11-22: id() made two tables swap numbers between runs). Returns the captions left unpaired."""
    pairs = []
    for order, caption in enumerate(tables):
        anchor = caption['rect']
        for index, (rect, _, _, _) in enumerate(evidence):
            if not overlaps(rect, view.span(anchor), 0):
                continue
            if not overlaps(rect, anchor, 0) and any(is_beside(rect, other['rect']) for other in tables if other is not caption):
                continue  # a table standing beside another table caption belongs to that caption
            if view.table_side == 'above' and rect.y1 <= anchor.y0+4 and any(
                    0 <= rect.y0-other['rect'].y1+4 < NEAR and overlaps(rect, other['rect'], 0) for other in tables if other is not caption):
                continue  # captions sit above tables here: a table under another caption is that caption's
            if view.table_side == 'below' and rect.y0 >= anchor.y1-4 and any(
                    0 <= other['rect'].y0-rect.y1+4 < NEAR and overlaps(rect, other['rect'], 0) for other in tables if other is not caption):
                continue  # captions sit below tables here: a table over another caption is that caption's
            below = rect.y0 >= anchor.y1-4
            distance = rect.y0-anchor.y1 if below else anchor.y0-rect.y1 if rect.y1 <= anchor.y0+4 else None
            if distance is None and inside_share(anchor, rect) > .8:
                distance = 0  # the caption is printed inside the table's frame (a caption bar)
            if distance is not None and distance < NEAR:
                far_side = view.text_rows(anchor, below, [r for r, *_ in evidence])
                wrong_side = below == (view.table_side == 'below')
                pairs.append((far_side is not None, wrong_side, distance, order, caption, index))
    done = set()
    for _, _, distance, order, caption, index in sorted(pairs, key=lambda v: v[:4]):
        if order in done or evidence[index][3]:
            continue
        rect, cells, source, _ = evidence[index]
        evidence[index][3] = True
        done.add(order)
        regions.append(rect)
        view.absorb(rect)
        found.append((rect, 'table', source, cells, caption['text']))
        matched.add(caption['order'])
        log(step='a line table', caption=caption_name(caption), result='paired', why='%s table %.0fpt away' % (source, distance))
    # A side caption takes the line table beside it before any text-row table is tried.
    for order, caption in enumerate(tables):
        if order in done:
            continue
        anchor = caption['rect']
        beside = [(side_gap(e[0], anchor), index) for index, e in enumerate(evidence)
                  if not e[3] and is_beside(e[0], anchor) and not owned_by_other(e[0], caption, tables, view.table_side)]
        if beside:
            index = min(beside)[1]
            rect, cells, source, _ = evidence[index]
            evidence[index][3] = True
            done.add(order)
            regions.append(rect)
            view.absorb(rect)
            found.append((rect, 'table', source, cells, caption['text']))
            matched.add(caption['order'])
            log(step='a line table', caption=caption_name(caption), result='paired', why='%s table beside the caption' % source)
    return [caption for order, caption in enumerate(tables) if order not in done]


def pair_figures(view, figures, regions, found, matched, log):
    """b. Figure captions with every raster and vector part chained to them, nearest side first."""
    for caption in figures:
        anchor = caption['rect']
        options = [(grown, up) for up in (True, False)
                   for grown in [view.grow(anchor, up, FIGURE_GAP, ('raster', 'vector'), regions)] if grown]
        if not options:
            log(step='b figure', caption=caption_name(caption), result='none',
                why='no free graphic chained above or below within %dpt' % FIGURE_GAP)
            continue
        (first, parts, region), up = min(options, key=lambda v: v[0][0] - (BELOW_BIAS if v[1] else 0))
        # Parts under the caption come first; a further part joins only if the region then still holds no
        # prose paragraph (a page-edge tab or a neighbour's drawing must not pull text in).
        core = [p for p in parts if overlaps(p[1], anchor, .3)] or parts[:1]
        region, members = fitz.Rect(), []
        for index, rect in core:
            region |= rect
            members.append(index)
        for index, rect in sorted((p for p in parts if p not in core), key=lambda p: -abs(p[1] & (region + (-60, -60, 60, 60)))):
            if not any(abs(b & (region | rect)) > abs(b)*.5 for b in view.body):
                region |= rect
                members.append(index)
        sources = {view.graphics[i].source for i in members}
        view.claim(members)
        region = view.with_labels(region, up, anchor, regions)
        # A part that reaches into the neighbouring column's prose (a header rule or a background image
        # drawn across the page) is cut back to the caption's column.
        span = view.span(anchor)
        cut = any(abs(b & region) > abs(b)*.5 for b in view.body)
        if cut:
            region = fitz.Rect(max(region.x0, span[0]), region.y0, min(region.x1, span[1]), region.y1)
        view.absorb(region)
        regions.append(region)
        found.append((region, 'image', sources.pop() if len(sources) == 1 else 'mixed', [], caption['text']))
        matched.add(caption['order'])
        log(step='b figure', caption=caption_name(caption), result='paired',
            why='%d of %d parts %s the caption, first %.0fpt away%s' % (
                len(members), len(parts), 'above' if up else 'below', first, ', cut to its column' if cut else ''))


def pair_text_tables(view, pending, regions, found, matched, log):
    """c. Table captions still unpaired with aligned text rows (and shading) below or above them.
    Rows are not this caption's when a table already found on their far side is clearly nearer to them (by more
    than NEARER points). Another table caption on their far side that is not clearly farther contests them,
    unless that caption has a nearer table of its own on its other side. Uncontested rows win (below first, then
    above), then rows whose contender has its own table; rows still contested are left to the later steps. When
    every rule vote of the document agrees on the caption side, rows on that side are never contested."""
    tables_up = view.table_side == 'below'
    for caption in pending:
        anchor = caption['rect']
        others = [c['rect'] for c in view.captions if c['kind'] == 'table' and c is not caption and c['label'] != caption['label']]
        tables = [f[0] for f in found if f[1] == 'table']
        options = []
        for up in (False, True):
            rows = view.text_rows(anchor, up, regions)
            if rows:
                trusted = view.table_side_clear and up == tables_up
                claim = row_claim(view, rows[0], anchor, up, [] if trusted else others, tables, regions)
                if claim is not None:
                    options.append((claim, up, rows))
        if not options:
            log(step='c text table', caption=caption_name(caption), result='none',
                why='fewer than 2 text rows within %dpt above or below, or rows nearer another table' % TABLE_GAP)
            continue
        _, up, (region, members) = min(options, key=lambda v: v[:2])
        view.claim(members)
        view.absorb(region)
        regions.append(region)
        found.append((region, 'table', 'mixed', text_cells(view.page, region), caption['text']))
        matched.add(caption['order'])
        log(step='c text table', caption=caption_name(caption), result='paired', why='text rows %s the caption' % ('above' if up else 'below'))


def row_claim(view, region, anchor, up, captions, tables, regions):
    """How well the caption `anchor` owns rows found above (up) or below it: 0 uncontested, 1 contested only by
    captions that have a nearer table of their own on their other side, None when a found table is clearly
    nearer to the rows or a contender has no nearer table of its own."""
    gap = anchor.y0-region.y1 if up else region.y0-anchor.y1
    far = lambda r: region.y0-r.y1 if up else r.y0-region.y1
    if any(overlaps(region, t, 0) and -3 <= far(t) < gap-NEARER for t in tables):
        return None
    claim = 0
    for other in captions:
        distance = far(other)
        if not (overlaps(region, other, 0) and -3 <= distance <= gap+NEARER):
            continue
        # The contender's own table: a found table or text rows on its side away from these rows.
        away = [other.y0-t.y1 if up else t.y0-other.y1 for t in tables if overlaps(t, other, 0)]
        own = view.text_rows(other, up, regions)
        if own:
            away.append(other.y0-own[0].y1 if up else own[0].y0-other.y1)
        if not any(-3 <= d < distance for d in away):
            return None
        claim = 1
    return claim


def pair_side(view, evidence, regions, found, matched, log):
    """d. A caption that found nothing above or below takes what stands beside it: a table caption the nearest
    unused grid or ruled table there, a figure caption the graphics there (`PageView.side`)."""
    for caption in view.captions:
        if caption['order'] in matched:
            continue
        anchor = caption['rect']
        if caption['kind'] == 'table':
            beside = [(side_gap(e[0], anchor), index) for index, e in enumerate(evidence)
                      if not e[3] and is_beside(e[0], anchor) and not owned_by_other(e[0], caption, view.captions, view.table_side)]
            if not beside:
                log(step='d side', caption=caption_name(caption), result='none', why='no unused table within %dpt beside it' % SIDE)
                continue
            index = min(beside)[1]
            rect, cells, source, _ = evidence[index]
            evidence[index][3] = True
            regions.append(rect)
            view.absorb(rect)
            found.append((rect, 'table', source, cells, caption['text']))
        else:
            beside = view.side(anchor)
            if not beside:
                log(step='d side', caption=caption_name(caption), result='none', why='no free graphic within %dpt beside it' % SIDE)
                continue
            region, members = beside
            sources = {view.graphics[i].source for i in members}
            view.claim(members)
            view.absorb(region)
            regions.append(region)
            found.append((region, 'image', sources.pop() if len(sources) == 1 else 'mixed', [], caption['text']))
        matched.add(caption['order'])
        log(step='d side', caption=caption_name(caption), result='paired', why='%s beside the caption' % caption['kind'])


def pair_picture_tables(view, regions, found, matched, log):
    """e. Table captions that found no table take the free graphics chained to them: the table is a picture (an
    image, or text drawn as outlines). One direction serves the whole page, the one that gives more of these
    captions a picture (a page of tables each over its caption pairs every caption looking up, and leaves the
    last one empty looking down); on a tie the document's caption side decides, if a rule showed it. The
    table's own rules (full-width lines over the graphics, up to the next obstacle) set its top and bottom, so a
    header or last row drawn outside the graphics is kept."""
    pending = [c for c in view.captions if c['kind'] == 'table' and c['order'] not in matched]
    if not pending:
        return
    plans = {}
    for up in (True, False):
        grown = [(c, view.grow(c['rect'], up, TABLE_GAP, ('raster', 'vector'), regions)) for c in pending]
        plans[up] = [(c, g) for c, g in grown if g and g[0] <= TABLE_GAP]
    if len(plans[True]) != len(plans[False]):
        up = len(plans[True]) > len(plans[False])
    elif plans[True] and view.table_side_sure:
        up = view.table_side == 'below'
    else:
        for caption in pending:
            log(step='e picture table', caption=caption_name(caption), result='none',
                why='no free graphic within %dpt, or as many above as below on an undecided page' % TABLE_GAP)
        return
    rules = find_rules(view.page)[0]
    taken = set()
    for caption, (first, parts, region) in plans[up]:
        members = [i for i, _ in parts]
        if taken & set(members):
            log(step='e picture table', caption=caption_name(caption), result='none', why='its graphics belong to another caption')
            continue
        anchor = caption['rect']
        limit = view.band(anchor, up, (region.x0, region.x1), regions)
        for x0, x1, y in rules:
            if min(x1, region.x1)-max(x0, region.x0) >= region.width*.8 and (
                    limit-2 <= y <= anchor.y0+2 if up else anchor.y1-2 <= y <= limit+2):
                region |= fitz.Rect(x0, y-1, x1, y+1)
        taken.update(members)
        sources = {view.graphics[i].source for i in members}
        view.claim(members)
        view.absorb(region)
        regions.append(region)
        found.append((region, 'table', sources.pop() if len(sources) == 1 else 'mixed', [], caption['text']))
        matched.add(caption['order'])
        log(step='e picture table', caption=caption_name(caption), result='paired',
            why='%d graphics %s the caption, first %.0fpt away' % (len(parts), 'above' if up else 'below', first))


# ---- 4. and 5. ----

def one_per_label(found, log):
    """The same label twice on a page (a caption split over blocks) keeps the larger region."""
    result = {}
    for position, (rect, kind, source, cells, caption) in enumerate(found):
        key = (kind, (caption_label(caption) or ('', position))[1])
        if key in result:
            log(step='4 one per label', caption='%s %s' % key, result='merged', why='same label twice; larger region kept')
        if key not in result or rect.width*rect.height > result[key][0].width*result[key][0].height:
            result[key] = (rect, kind, source, cells, caption)
    return list(result.values())


def find_uncaptioned(view, regions, log):
    """Large graphics no caption took, as (rect, source): pictures and drawings, not text boxes or bars."""
    area, accepted = view.bounds.width*view.bounds.height, []
    for graphic in sorted(view.graphics, key=lambda g: g.rect.width*g.rect.height, reverse=True):
        rect, source = graphic.rect, graphic.source
        if graphic.claimed or source in ('textbox', 'furniture') or rect.width*rect.height < area*SMALLEST_LEFTOVER:
            continue
        if (source == 'raster' and (rect.width < 60 or rect.height < 40)) or (source == 'vector' and (rect.width < 50 or rect.height < 35)):
            continue
        if any(inside_share(rect, r) > .65 for r in regions) or any(inside_share(rect, r) > .85 for r, _ in accepted):
            continue
        # A framed or shaded box that mostly holds text is a text box, not a figure (A04).
        words = [r for r in view.text+view.body if r in rect + (-2, -2, 2, 2)]
        if source == 'vector' and sum(r.width*r.height for r in words) > rect.width*rect.height*.3:
            continue
        accepted.append((rect, source))
    if accepted:
        log(step='5 uncaptioned', result='kept', why='%d large graphics without a caption' % len(accepted))
    return accepted


def scan_page(number, page, blocks, facts, log=no_log):
    """Captioned and uncaptioned items of one page, plus the figure captions that found nothing here (for the
    facing-page step) and whether the page has any figure caption of its own."""
    view = PageView(page, blocks, facts)
    regions, found, matched = [], [], set()
    figures = [c for c in view.captions if c['kind'] == 'figure']
    tables = [c for c in view.captions if c['kind'] == 'table']
    evidence = [[rect, cells, source, False] for rect, cells, source in table_evidence(page, log=log)] if tables else []
    pending = pair_line_tables(view, tables, evidence, regions, found, matched, log)
    pair_figures(view, figures, regions, found, matched, log)
    pair_text_tables(view, pending, regions, found, matched, log)
    pair_side(view, evidence, regions, found, matched, log)
    pair_picture_tables(view, regions, found, matched, log)
    items = [make_item(number, page, rect, kind, source, cells, caption)
             for rect, kind, source, cells, caption in one_per_label(found, log)]
    items += [make_item(number, page, rect, 'image', source) for rect, source in find_uncaptioned(view, regions, log)]
    # A second block with the label of a figure already found here (a caption split over blocks) is not unmatched.
    labels = {c['label'] for c in figures if c['order'] in matched}
    unmatched = [c['text'] for c in figures if c['order'] not in matched and c['label'] not in labels]
    return sorted(items, key=lambda v: (v['rect'][1], v['rect'][0])), unmatched, bool(figures)


def pair_facing_pages(pages, log=no_log):
    """6. Figure captions printed on the page before or after their full-page figure (Cell, Nature): a figure
    caption that found nothing on its own page takes the largest uncaptioned region covering at least FACING of
    the previous page, else of the next page, when that page has no figure caption of its own. Each page lends
    its figure to one caption at most. The item stays on the figure's page; only its caption comes from the
    caption's page."""
    lent = set()
    for number, (_, unmatched, _) in enumerate(pages, 1):
        for caption in unmatched:
            for other in (number-1, number+1):
                if not 1 <= other <= len(pages) or other in lent or pages[other-1][2]:
                    continue
                free = [item for item in pages[other-1][0] if item['kind'] == 'image' and not item['caption']
                        and item['rect'][2]*item['rect'][3] >= FACING]
                if free:
                    # Largest first; equal areas keep reading order on that page.
                    max(free, key=lambda v: v['rect'][2]*v['rect'][3])['caption'] = caption
                    lent.add(other)
                    log(page=number, step='6 facing page', caption=caption[:40], result='paired',
                        why='full-page figure on page %d' % other)
                    break
            else:
                log(page=number, step='6 facing page', caption=caption[:40], result='none',
                    why='no free full-page figure on the page before or after')


def vote_table_side(doc, layout):
    """Whether this document puts table captions above or below its tables: each table caption votes by the
    horizontal rule that touches it (a top rule just under the caption, or a bottom rule just over it). With no
    vote at all the side is assumed to be above and `table_side_sure` is False. `table_side_clear`: every vote
    (at least two) went the same way."""
    above = below = 0
    for page, blocks in zip(doc, layout):
        captions = [b['rect'] for b in blocks if b['horizontal'] and (caption_label(b['text']) or ('',))[0] == 'table']
        if not captions:
            continue
        rules, _ = find_rules(page)
        for c in captions:
            near_below = any(0 <= r[2]-c.y1 < 20 and overlaps((r[0], r[1]), c, 0) for r in rules)
            near_above = any(0 <= c.y0-r[2] < 20 and overlaps((r[0], r[1]), c, 0) for r in rules)
            above += near_below and not near_above
            below += near_above and not near_below
    return {'table_side': 'below' if below > above else 'above', 'table_side_sure': above != below,
            'table_side_clear': min(above, below) == 0 and max(above, below) >= 2}


def scan(doc, progress, trace=None):
    """Analysis-process task: every automatic figure/table of one open PDF. With a list as `trace`, each
    pairing decision is appended to it as {'page', 'step', 'caption', 'result', 'why'}."""
    layout, facts = read_layout(doc)
    if trace is not None:
        trace.append({'page': 0, 'step': '1 layout', 'result': facts['table_side'],
                      'why': 'table captions sit %s their tables%s' % (
                          facts['table_side'], '' if facts['table_side_sure'] else ' (assumed: no rule touches a table caption)')})
    pages = []
    total = len(doc)
    for number, page in enumerate(doc, 1):
        log = no_log if trace is None else (lambda number=number, **entry: trace.append({'page': number, **entry}))
        pages.append(scan_page(number, page, layout[number-1], facts, log))
        progress(number, total)
    pair_facing_pages(pages, no_log if trace is None else (lambda **entry: trace.append(entry)))
    return [item for items, _, _ in pages for item in items]


# ---- Stored corrections ----

def migrate(c):
    c.execute('''CREATE TABLE IF NOT EXISTS figure_regions(
      id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, page INTEGER NOT NULL,
      rect TEXT NOT NULL, caption TEXT DEFAULT '', kind TEXT DEFAULT 'image',
      source TEXT DEFAULT 'manual', cells TEXT DEFAULT '[]', hidden INTEGER DEFAULT 0,
      created REAL, updated REAL,
      FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE)''')


def stored_item(row):
    # A stored region is a complete copy: manual regions, or corrected/hidden automatic ones.
    manual = row['source'] == 'manual'
    return {'id': row['id'], 'page': row['page'], 'rect': json.loads(row['rect']), 'caption': row['caption'],
            'kind': row['kind'], 'source': row['source'], 'cells': json.loads(row['cells']),
            'hidden': row['hidden'], 'manual': manual, 'corrected': not manual}


def norm_rect(rect):
    x, y, w, h = rect
    return fitz.Rect(x, y, x+w, y+h)


def iou(a, b):
    inter = a & b
    shared = inter.width*inter.height if not inter.is_empty else 0
    union = a.width*a.height + b.width*b.height - shared
    return shared/union if union > 0 else 0


def sorted_items(items):
    return sorted(items, key=lambda v: (v['page'], v['rect'][1], v['rect'][0]))


def region_from_body(body, paper):
    page = body.get('page')
    if type(page) is not int or not 1 <= page <= paper['pages']:
        raise InvalidInput('图表页码无效')
    rect = body.get('rect')
    if not isinstance(rect, list) or len(rect) != 4 or any(type(v) not in (int, float) or not math.isfinite(v) for v in rect):
        raise InvalidInput('图表范围无效')
    x, y, w, h = rect
    if x < 0 or y < 0 or w <= 0 or h <= 0 or x+w > 1.000001 or y+h > 1.000001:
        raise InvalidInput('图表范围必须位于 PDF 页面内')
    kind = body.get('kind', 'image')
    if kind not in {'image', 'table'}:
        raise InvalidInput('请选择图片或表格')
    return page, rect, kind, str(body.get('caption', '')).strip()[:1800]


def spreadsheet_value(value):
    # Spreadsheet programs may execute a cell starting with a formula marker.
    return "'"+value if value.lstrip().startswith(('=', '+', '-', '@')) else value


class FigureCatalog:
    """Figures of one data directory: automatic results from its analysis service plus its stored corrections."""

    def __init__(self, ctx):
        # `ctx` supplies connect, lock, paper, pdf, pdf_path and analysis of exactly one data directory.
        self.ctx = ctx

    def automatic_state(self, pid, priority='reading'):
        paper = self.ctx.paper(pid)
        return self.ctx.analysis.request('figures', paper['sha256'], self.ctx.pdf_path(paper), priority)

    def overlay(self, pid, automatic, include_hidden=False):
        """Visible list: automatic results with manual corrections, hidden flags and manual regions applied.
        include_hidden keeps hidden entries (MCP get_figure / include_hidden reads)."""
        result = [{**item, 'id': automatic_id(pid, item), 'hidden': 0, 'manual': False, 'corrected': False} for item in automatic]
        with self.ctx.connect() as c:
            stored = {r['id']: stored_item(r) for r in c.execute('SELECT * FROM figure_regions WHERE paper_id=?', (pid,))}
        automatic_ids = {v['id'] for v in result}
        # A correction or hide of an automatic region whose id no longer comes back (re-analysis after a rule change
        # moves regions) is still the user's decision: it stays as stored and replaces any new
        # automatic region of the same kind that covers mostly the same area (PD-FIG-001).
        orphans = [item for fid, item in stored.items() if fid not in automatic_ids and not item['manual']]

        def replaced(item):
            if item['id'] in stored:
                return False
            rect = norm_rect(item['rect'])
            return any(o['page'] == item['page'] and o['kind'] == item['kind'] and iou(norm_rect(o['rect']), rect) >= .5
                       for o in orphans)
        result = [stored.get(item['id'], item) for item in result if not replaced(item)]
        result.extend(item for fid, item in stored.items() if fid not in automatic_ids)
        return sorted_items(v for v in result if include_hidden or not v['hidden'])

    def visible_figure(self, pid, fid):
        """One visible figure. Manual regions never wait for automatic analysis."""
        with self.ctx.connect() as c:
            row = c.execute('SELECT * FROM figure_regions WHERE paper_id=? AND id=?', (pid, fid)).fetchone()
        if row is not None and row['source'] == 'manual':
            return None if row['hidden'] else stored_item(row)
        state = self.automatic_state(pid)
        if state['status'] != 'complete':
            # Automatic figures are edited from a loaded list; this only happens after cache loss.
            raise Conflict('图表识别尚未完成，请稍后重试')
        return next((v for v in self.overlay(pid, state['result']) if v['id'] == fid), None)

    def save(self, pid, body):
        paper = self.ctx.paper(pid)
        page, rect, kind, caption = region_from_body(body, paper)
        fid = body.get('id')
        if fid:
            known = self.visible_figure(pid, fid)
            if not known:
                raise NotFound('图表不存在或已隐藏')
            source = known['source']
        else:
            fid, source = 'manual_' + uuid.uuid4().hex, 'manual'
        cells = []
        if kind == 'table':
            with self.ctx.pdf(pid) as doc:
                p = doc[page-1]
                clip = fitz.Rect(rect[0]*p.rect.width, rect[1]*p.rect.height,
                                 (rect[0]+rect[2])*p.rect.width, (rect[1]+rect[3])*p.rect.height)
                clip = extracted_rect(p, clip)
                candidates = table_evidence(p, clip)
                if len(candidates) == 1:
                    cells = candidates[0][1]
        now = time.time()
        with self.ctx.lock, self.ctx.connect() as c:
            # A reader still showing a replaced PDF must not store its regions on the new one (PD-REF-003).
            if 'pdf_sha256' in body:
                current = c.execute('SELECT sha256 FROM papers WHERE id=?', (pid,)).fetchone()
                if current is None or (current['sha256'] or '') != body['pdf_sha256']:
                    raise Conflict('PDF 已被替换，请重新打开论文；本次修改未保存')
            c.execute('''INSERT INTO figure_regions(id,paper_id,page,rect,caption,kind,source,cells,hidden,created,updated)
              VALUES(?,?,?,?,?,?,?,?,0,?,?) ON CONFLICT(id) DO UPDATE SET page=excluded.page,rect=excluded.rect,
              caption=excluded.caption,kind=excluded.kind,cells=excluded.cells,hidden=0,updated=excluded.updated''',
              (fid, pid, page, json.dumps(rect), caption, kind, source, json.dumps(cells, ensure_ascii=False), now, now))
        # Same shape as the list entry; a new manual region never waits for automatic analysis.
        return {'id': fid, 'page': page, 'rect': rect, 'caption': caption, 'kind': kind, 'source': source,
                'cells': cells, 'hidden': 0, 'manual': source == 'manual', 'corrected': source != 'manual'}

    def hidden(self, pid):
        # Hidden regions are complete copies in the library, so this never waits for analysis.
        self.ctx.paper(pid)
        with self.ctx.connect() as c:
            rows = c.execute('SELECT * FROM figure_regions WHERE paper_id=? AND hidden=1', (pid,)).fetchall()
        items = sorted_items(stored_item(row) for row in rows)
        return {'count': len(items), 'items': items}

    def restore(self, pid, body):
        self.ctx.paper(pid)
        ids = body.get('ids')
        if not isinstance(ids, list) or not ids or any(not isinstance(fid, str) for fid in ids) or len(set(ids)) != len(ids):
            raise InvalidInput('请选择要恢复的图表')
        with self.ctx.lock, self.ctx.connect() as c:
            hidden = {row['id'] for row in c.execute('SELECT id FROM figure_regions WHERE paper_id=? AND hidden=1', (pid,))}
            if any(fid not in hidden for fid in ids):
                raise Conflict('隐藏图表已变化，请刷新列表后重试')
            c.executemany('UPDATE figure_regions SET hidden=0 WHERE paper_id=? AND id=?', [(pid, fid) for fid in ids])
        return {'ok': True}

    def remove(self, pid, fid):
        figure = self.visible_figure(pid, fid)
        if not figure:
            raise NotFound('图表不存在')
        if figure['manual']:
            with self.ctx.lock, self.ctx.connect() as c:
                c.execute('DELETE FROM figure_regions WHERE paper_id=? AND id=?', (pid, fid))
        else:
            self.save(pid, figure)
            with self.ctx.lock, self.ctx.connect() as c:
                c.execute('UPDATE figure_regions SET hidden=1 WHERE paper_id=? AND id=?', (pid, fid))
        return {'ok': True}

    def table_csv_export(self, pid, fid):
        """All cells of one visible table as CSV (shared by the figure panel and MCP export)."""
        figure = self.visible_figure(pid, fid)
        if not figure or not figure['cells']:
            raise NotFound('没有可导出的表格单元格，请先核对或框选表格范围')
        out = io.StringIO(newline='')
        writer = csv.writer(out)
        writer.writerows([spreadsheet_value(v) for v in row] for row in figure['cells'])
        return Export('table-page-%d.csv' % figure['page'], 'text/csv; charset=utf-8', ('﻿' + out.getvalue()).encode('utf-8'),
                      details={'figure_id': fid, 'page': figure['page'], 'rows': len(figure['cells']),
                               'columns': max(map(len, figure['cells'])), 'complete': True})
