"""Reliable native citation text. One DOI content-negotiation path for every export.

The parser validates; it never rewrites the provider's fields. The small layout
pass only adds whitespace between top-level BibTeX fields. Missing citations are
an explicit result, not an invitation to guess publication types or search.
"""
import ipaddress
import hashlib
import re
import shutil
import socket
import subprocess
import time
from html.parser import HTMLParser
from urllib.parse import quote, urljoin, urlsplit

import httpx
from bibtexparser.bparser import BibTexParser
from bibtexparser.bwriter import BibTexWriter
from pyparsing import ParseBaseException

from backend.library import rules
from backend.shared.errors import Conflict, InvalidInput, Unprocessable, UpstreamFailed, UpstreamTimeout
from backend.shared.export import Export

MIME = {'bib': 'application/x-bibtex', 'ris': 'application/x-research-info-systems'}
MAX_BYTES = 1024 * 1024
BIB_TYPES = {'article', 'book', 'booklet', 'inbook', 'incollection', 'inproceedings', 'proceedings',
             'manual', 'mastersthesis', 'phdthesis', 'misc', 'techreport', 'unpublished', 'conference',
             'online', 'dataset', 'software', 'report', 'thesis', 'mvbook', 'reference', 'patent', 'standard'}
RIS_TYPES = {'ABST', 'ADVS', 'AGGR', 'ANCIENT', 'ART', 'BILL', 'BLOG', 'BOOK', 'CASE', 'CHAP', 'CHART',
             'CLSWK', 'COMP', 'CONF', 'CPAPER', 'CTLG', 'DATA', 'DBASE', 'DICT', 'EBOOK', 'ECHAP', 'EDBOOK',
             'EJOUR', 'ELEC', 'ENCYC', 'EQUA', 'FIGURE', 'GEN', 'GOVDOC', 'GRANT', 'HEAR', 'ICOMM', 'INPR',
             'JFULL', 'JOUR', 'LEGAL', 'MANSCPT', 'MAP', 'MGZN', 'MPCT', 'MULTI', 'MUSIC', 'NEWS', 'PAMP',
             'PAT', 'PCOMM', 'RPRT', 'SER', 'SLIDE', 'SOUND', 'STAND', 'STAT', 'THES', 'UNBILL', 'UNPB', 'VIDEO'}


def _bib_database(text):
    parser = BibTexParser(common_strings=True, interpolate_strings=False)
    parser.ignore_nonstandard_types = False
    parser.homogenise_fields = False
    try:
        database = parser.parse(text)
    except (ValueError, TypeError, KeyError, ParseBaseException) as error:
        raise Unprocessable('未取得可解析的 BibTeX 引用，请重试') from error
    if len(database.entries) != 1 or database.comments or database.preambles:
        raise Unprocessable('引用须为一条完整 BibTeX 记录')
    entry = database.entries[0]
    if entry.get('ENTRYTYPE') not in BIB_TYPES:
        raise Unprocessable('引用类型未知，未生成替代引用')
    return database


def _parse_bib(text):
    return _bib_database(text).entries[0]


def _ris_fields(text):
    fields = {}
    last = None
    for line in text.splitlines():
        match = re.fullmatch(r'([A-Z][A-Z0-9])  - ?(.*)', line)
        if match:
            last = match[1]
            fields.setdefault(last, []).append(match[2])
        elif line.strip() and last and line.startswith(' '):
            fields[last][-1] += '\n' + line
        elif line.strip():
            raise Unprocessable('未取得可解析的 RIS 引用，请重试')
    if len(fields.get('TY', [])) != 1 or fields['TY'][0] not in RIS_TYPES or fields.get('ER') != ['']:
        raise Unprocessable('RIS 引用类型未知或记录不完整')
    return fields


def validate(text, style, doi):
    """Require the returned record's own DOI, never a DOI in a URL/reference list."""
    if not isinstance(text, str) or not text.strip() or len(text.encode('utf-8')) > MAX_BYTES or '\x00' in text:
        raise Unprocessable('未取得可用引用，请重试')
    if re.search(r'<\s*(?:!doctype|html|head|body)\b', text, re.I):
        raise Unprocessable('引用服务返回网页，未取得引用，请重试')
    if style == 'bib':
        entry = _parse_bib(text)
        own = rules.doi_key(entry.get('doi', ''))
    else:
        fields = _ris_fields(text)
        values = fields.get('DO', [])
        own = rules.doi_key(values[0]) if len(values) == 1 else ''
    if not own or own != rules.doi_key(doi):
        raise Unprocessable('引用 DOI 与当前文献不一致，未采用该结果')
    return text


def _check_arxiv_version(ctx, paper, text, style, doi):
    """Reject only an explicit API version differing from the cached PDF first page."""
    if not doi.startswith('10.48550/arxiv.'):
        return
    identifier = doi.removeprefix('10.48550/arxiv.')
    values = [_parse_bib(text).get('eprint')] if style == 'bib' else _ris_fields(text).get('UR', [])
    pattern = r'(?:arxiv:\s*|https?://(?:www\.)?arxiv\.org/(?:abs|pdf)/)?' + re.escape(identifier) + r'v([1-9][0-9]*)(?:\.pdf)?'
    versions = {m[1] for value in values if isinstance(value, str)
                if (m := re.fullmatch(pattern, value.strip(), re.I))}
    if not versions:
        return
    with ctx.connect() as c:
        page = c.execute('SELECT text FROM page_text WHERE paper_id=? AND page=1', (paper['id'],)).fetchone()
    local = re.search(r'^\s*arxiv\s*:\s*' + re.escape(identifier) + r'v([1-9][0-9]*)\b',
                      page['text'] or '', re.I | re.M) if page else None
    if local and versions != {local[1]}:
        raise Unprocessable('引用预印本版本与当前 PDF 不一致，未采用该结果')


class _CitationMarkup(HTMLParser):
    """Reject unsupported markup rather than silently discard its semantics."""
    allowed = {'i', 'em', 'b', 'strong', 'sub', 'sup', 'scp', 'sc', 'span', 'br',
               'math', 'mi', 'mn', 'mo', 'ms', 'mtext', 'mrow', 'mfrac', 'msub',
               'msup', 'msubsup', 'mroot', 'msqrt', 'mtable', 'mtr', 'mtd',
               'semantics', 'annotation'}

    def handle_starttag(self, tag, attrs):
        if tag not in self.allowed or any(name.startswith('on') or name in {'src', 'href'} for name, _ in attrs):
            raise Unprocessable('引用含不支持的出版标记，原始响应已保留')

    handle_startendtag = handle_starttag


_TEXT_FIELDS = {'title', 'subtitle', 'booktitle', 'journal', 'journaltitle', 'shorttitle', 'author', 'editor',
                'publisher', 'institution', 'school', 'abstract', 'note', 'keywords',
                'TI', 'T1', 'T2', 'T3', 'ST', 'JO', 'JF', 'JA', 'AU', 'A1', 'A2', 'A3', 'A4', 'PB', 'AB', 'N1', 'KW'}


def _clean_field(value, target, field):
    # The BibTeX parser normalizes multiline indentation even in opaque fields.
    if target == 'latex' and re.search(r'\\begin\{(?:verbatim\*?|Verbatim|lstlisting|minted)\}', value):
        raise Unprocessable('引用含暂不支持的 TeX 字面块，原始响应已保留')
    if field not in _TEXT_FIELDS:
        # URLs, identifiers and opaque/custom values are not publisher prose.
        return value
    native_syntax = '\\' in value or '%' in value
    protected = []
    prefix = 'PAPERDESKTEX' + hashlib.sha256(value.encode()).hexdigest() + 'TOKEN'
    def protect(match):
        protected.append(match[0])
        return prefix + str(len(protected) - 1) + 'END'
    def restore(output):
        for index, token in enumerate(protected):
            marker = prefix + str(index) + 'END'
            if output.count(marker) != 1:
                raise Unprocessable('出版引用字符校验失败，原始响应已保留')
            output = output.replace(marker, token)
        return output
    if target == 'latex':
        # Inline literal TeX bodies are not HTML; spaces remain content.
        value = re.sub(r'\\[Vv]erb\*?(?P<delimiter>[^A-Za-z\s])[^\r\n]*?(?P=delimiter)', protect, value)
        # Let Pandoc's native math readers see delimiters. Other escapes and
        # complete comment lines must survive HTML conversion unchanged.
        value = re.sub(r'\\(?:[a-zA-Z]+|[^a-zA-Z()\[\]])|[{}]', protect, value)
        value = re.sub(r'%[^\r\n]*(?:\r\n?|\n|$)', protect, value)
    if not native_syntax:
        # Known prose can contain provider line wrapping; opaque/custom values
        # and other TeX retain their original whitespace instead of guessing.
        value = re.sub(r'[ \t]*(?:\r\n?|\n)[ \t]*', ' ', value).strip()
    if not re.search(r'<[a-zA-Z][^>]*>|&(?:#[xX]?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);', value):
        return restore(value)
    _CitationMarkup(convert_charrefs=False).feed(value)
    executable = shutil.which('pandoc')
    if not executable:
        raise Unprocessable('出版引用转换需要本机 Pandoc，原始响应已保留')
    # Pandoc owns HTML/entities/math conversion; BibTexWriter owns record syntax.
    # Neither receives a shell or network access.
    value = re.sub(r'<(?:scp|sc)\s*>', '<span class="smallcaps">', value, flags=re.I)
    value = re.sub(r'</(?:scp|sc)\s*>', '</span>', value, flags=re.I)
    try:
        result = subprocess.run([executable, '--sandbox', '--from=html+tex_math_dollars+tex_math_single_backslash', '--to='+target,
                                 '--wrap=none', '--fail-if-warnings'], input=value,
                                text=True, capture_output=True, timeout=5, check=True)
    except (OSError, subprocess.SubprocessError) as error:
        raise Unprocessable('出版引用无法可靠转换，原始响应已保留') from error
    output = result.stdout.strip()
    if not output or re.search(r'</?(?:scp|sc|math)\b', output, re.I):
        raise Unprocessable('出版引用无法可靠转换，原始响应已保留')
    return restore(output)


def format_bib(text):
    database = _bib_database(text)
    entry = database.entries[0]
    for field, value in entry.items():
        if field not in {'ID', 'ENTRYTYPE'} and isinstance(value, str):
            entry[field] = _clean_field(value, 'latex', field)
    writer = BibTexWriter()
    writer.indent = '  '
    # The parser inserts fields from the end; retain the provider's reading order.
    writer.display_order = list(reversed(entry))
    formatted = writer.write(database)
    if _parse_bib(formatted) != entry:
        raise Unprocessable('引用格式化校验失败，原始响应已保留')
    return formatted


def format_ris(text):
    fields = _ris_fields(text)
    # Keep record order, repeated authors, custom tags and continuation lines.
    return '\n'.join(tag + '  - ' + _clean_field(value, 'plain', tag)
                     for tag, values in fields.items() for value in values) + '\n'


def _display(text, style):
    return format_bib(text) if style == 'bib' else format_ris(text)


def _public_https_url(url):
    try:
        parsed = urlsplit(url)
        valid = parsed.scheme == 'https' and parsed.hostname and not parsed.username and not parsed.password and parsed.port in (None, 443)
    except ValueError:
        valid = False
    if not valid:
        raise UpstreamFailed('引用服务重定向地址无效')
    try:
        addresses = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
    except OSError as error:
        raise UpstreamFailed('无法连接引用服务，请重试') from error
    if not addresses or any(not ipaddress.ip_address(address[4][0]).is_global for address in addresses):
        raise UpstreamFailed('引用服务地址不是公网 HTTPS 地址')
    return url


def fetch(doi, style):
    """A user action sends only the public DOI; no PDF, notes or stored credentials."""
    url = 'https://doi.org/' + quote(doi, safe='/')
    try:
        with httpx.Client(timeout=20, follow_redirects=False, trust_env=False) as client:
            for _ in range(6):
                url = _public_https_url(url)
                with client.stream('GET', url, headers={'Accept': MIME[style], 'User-Agent': 'PaperDeskLocal/0.1'}) as response:
                    if response.is_redirect:
                        location = response.headers.get('location')
                        if not location:
                            raise UpstreamFailed('引用服务返回无效重定向')
                        url = urljoin(url, location)
                        continue
                    response.raise_for_status()
                    if 'html' in response.headers.get('content-type', '').lower():
                        raise Unprocessable('引用服务返回网页，未取得引用，请重试')
                    content = bytearray()
                    for chunk in response.iter_bytes():
                        content.extend(chunk)
                        if len(content) > MAX_BYTES:
                            raise Unprocessable('引用响应过大，未采用该结果')
                    text = bytes(content).decode('utf-8-sig')
                    if re.search(r'<\s*(?:!doctype|html|head|body)\b', text, re.I):
                        raise Unprocessable('引用服务返回网页，未取得引用，请重试')
                    return text, url
    except httpx.TimeoutException as error:
        raise UpstreamTimeout('引用服务超时，请重试') from error
    except (httpx.HTTPError, UnicodeError) as error:
        raise UpstreamFailed('未取得引用，请稍后重试') from error
    raise UpstreamFailed('引用服务重定向次数过多')


def get(ctx, paper, style):
    if style not in MIME:
        raise InvalidInput('不支持此引用格式')
    doi = rules.doi_key(paper.get('doi'))
    sha = paper.get('sha256') or ''
    with ctx.connect() as c:
        cached = c.execute('SELECT * FROM paper_citations WHERE paper_id=? AND format=? AND doi=? AND pdf_sha256=?',
                           (paper['id'], style, doi, sha)).fetchone()
    if cached:
        validate(cached['content'], style, doi)
        _check_arxiv_version(ctx, paper, cached['content'], style, doi)
        return dict(text=_display(cached['content'], style), format=style, source_url=cached['source_url'])
    if not doi:
        raise Unprocessable('未取得可靠引用：这篇文献没有 DOI 或已保存的原生引用')
    if not rules.valid_doi(doi):
        raise Unprocessable('DOI 格式无效，未取得引用')
    text, source = fetch(doi, style)
    validate(text, style, doi)
    _check_arxiv_version(ctx, paper, text, style, doi)
    with ctx.lock, ctx.connect() as c:
        current = c.execute('SELECT doi,sha256 FROM papers WHERE id=?', (paper['id'],)).fetchone()
        if current is None or rules.doi_key(current['doi']) != doi or (current['sha256'] or '') != sha:
            raise Conflict('文献 DOI 或 PDF 已改变，请重新取得引用')
        c.execute('''INSERT INTO paper_citations(paper_id,format,doi,pdf_sha256,content,source_url,created)
            VALUES(?,?,?,?,?,?,?) ON CONFLICT(paper_id,format) DO UPDATE SET doi=excluded.doi,
            pdf_sha256=excluded.pdf_sha256,content=excluded.content,source_url=excluded.source_url,created=excluded.created''',
                  (paper['id'], style, doi, sha, text, source, time.time()))
    return dict(text=_display(text, style), format=style, source_url=source)


def export(ctx, papers, style='bib', filename='references.bib'):
    if not papers:
        raise InvalidInput('没有可导出的文献')
    entries, keys, incomplete = [], [], 0
    for paper in papers:
        result = get(ctx, paper, style)
        text = result['text']
        if style == 'bib':
            record = _parse_bib(text)
            key = record['ID']
            keys.append(key)
            incomplete += int(not record.get('author') or not record.get('year'))
        else:
            record = _ris_fields(text)
            incomplete += int(not (record.get('AU') or record.get('A1')) or not (record.get('PY') or record.get('Y1')))
        entries.append(text)
    if style == 'bib':
        for index, key in enumerate(keys):
            if keys.count(key) > 1:
                unique = key + '-' + hashlib.sha256(papers[index]['id'].encode()).hexdigest()[:12]
                entries[index] = re.sub(r'(^\s*@\w+\s*[{(])([^,\r\n]+)(,)',
                                        lambda m: m[1] + unique + m[3], entries[index], count=1)
    return Export(filename, 'text/plain' if style == 'bib' else MIME['ris'], '\n'.join(entries).encode('utf-8'),
                  details={'papers': len(papers), 'incomplete_entries': incomplete, 'citation_source': 'native'})
