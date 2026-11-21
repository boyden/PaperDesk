"""Offline bibliography parsing. Identifiers come only from PDF text or URI annotations."""
import hashlib
import ipaddress
import re
import unicodedata
from urllib.parse import quote, unquote, urlparse

import pymupdf as fitz
from backend.reading.pdf import normalized_rect

HEADING = re.compile(r'^(?:\d+[.\s]+)?(?:references|bibliography|参考文献)\s*$', re.I)
STOP = re.compile(r'^(?:[A-Z][.\s]+)?(?:appendix|appendices|acknowledg(?:e)?ments|author contributions|competing interests|additional information|supplementary information|supplementary materials?|data availability|code availability|publisher[’\']s note|open access|参考文献附录)\b', re.I)
NUMBER = re.compile(r'^\s*(?:\[(\d{1,3})\]|(\d{1,3})[.)](?=\s|$))\s*')
# A bare leading number ("1 Locker GY, …", Lancet / Vancouver lists): an entry start only as the next number in
# sequence and not indented under the current entry, so a wrapped line that begins with a number stays in its entry.
BARE_NUMBER = re.compile(r'^\s*(\d{1,3})\s+(?=\S)')
YEAR = re.compile(r'\b(?:19|20)\d{2}[a-z]?\b')
DOI = re.compile(r'\b10\.\d{4,9}/[^\s<>"\]]+', re.I)
# Bump when parsed entries change for the same PDF; old cache entries then stop matching.
ALGORITHM = 'references-2'
ARXIV = re.compile(r'(?:arxiv\s*:\s*|arxiv\.org/(?:abs|pdf)/|10\.48550/arxiv\.)(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?/\d{7}(?:v\d+)?)', re.I)


def plain_key(text):
    return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', text).encode('ascii','ignore').decode().lower())


def safe_url(value):
    value = str(value).strip().rstrip('.,;')
    if any(ord(c)<32 for c in value) or re.search(r'\s', value):
        return None
    try:
        parsed=urlparse(value)
        if parsed.scheme not in {'http','https'} or not parsed.hostname or parsed.username or parsed.password:
            return None
        host=parsed.hostname.lower()
        if host in {'localhost','testserver'} or host.endswith(('.local','.localhost')):
            return None
        try:
            if not ipaddress.ip_address(host).is_global:
                return None
        except ValueError:
            pass
        _=parsed.port
        return value
    except ValueError:
        return None


def clean_identifier(value):
    value=value.rstrip('.,;:')
    while value.endswith(')') and value.count(')')>value.count('('):value=value[:-1]
    return value


def join_lines(lines):
    result=''
    for line in lines:
        text=unicodedata.normalize('NFKC',line['text']).strip()
        if not result:
            result=text;continue
        # Preserve actual hyphens but repair line breaks inside DOI / URL tokens.
        tail=result.split()[-1] if result.split() else ''
        join=tail.endswith('-') or ((tail.startswith(('http://','https://','10.')) or '/arXiv.' in tail) and tail.endswith(('/', '.', '=', '?', '&')))
        result+=('' if join else ' ')+text
    result=re.sub(r'(https?):\s+//',r'\1://',result)
    return re.sub(r'\s+',' ',result).strip()


def _page_lines(page, number):
    lines=[]
    for bi,block in enumerate(page.get_text('dict')['blocks']):
        if block['type']!=0:continue
        for line in block['lines']:
            text=''.join(span['text'] for span in line['spans']).strip()
            if not text:continue
            rect=fitz.Rect(line['bbox'])
            # Header DOI, running title and page number do not belong to references.
            height=page.rect.height if page.rotation in (0,180) else page.rect.width
            if rect.y1<height*.045 or rect.y0>height*.96:continue
            if re.fullmatch(r'\d{1,4}',text) and rect.y0>height*.9:continue
            lines.append({'text':text,'rect':rect,'block':bi,'page':number})
    width=page.rect.width if page.rotation in (0,180) else page.rect.height
    starts=_columns(lines,width)
    ordered=[]
    for column,start in enumerate(starts):
        end=starts[column+1] if column+1<len(starts) else float('inf')
        subset=[v for v in lines if start<=v['rect'].x0<end]
        subset.sort(key=lambda v:(v['rect'].y0,v['rect'].x0))
        bands=[]
        for line in subset:
            if bands and abs(bands[-1][0]['rect'].y0-line['rect'].y0)<2.8:
                bands[-1].append(line)
            else:bands.append([line])
        rows=[]
        for band in bands:
            band.sort(key=lambda v:v['rect'].x0)
            merged=dict(band[0]);merged['rect']=fitz.Rect(merged['rect'])
            for line in band[1:]:
                merged['text']+=' '+line['text'];merged['rect']|=line['rect']
            rows.append(merged)
        ordered.extend(rows)
    return ordered


def _columns(lines, width):
    """Left edges of the page's text columns (two, three or more; [-inf] for one): vertical gutters that no line of
    ordinary width crosses. A strip narrower than 15% of the page (a column of entry labels) or holding fewer than
    six lines (a stray note) joins its neighbour; columns that many lines span are read as one."""
    narrow=[v['rect'] for v in lines if v['rect'].width<=width*.55]
    segments=[]
    for rect in sorted(narrow,key=lambda r:r.x0):
        if segments and rect.x0<=segments[-1]['x1']+3:
            segments[-1]['x1']=max(segments[-1]['x1'],rect.x1);segments[-1]['count']+=1
        else:segments.append({'x0':rect.x0,'x1':rect.x1,'count':1})
    merged=[]
    for segment in segments:
        if merged and (merged[-1]['x1']-merged[-1]['x0']<width*.15 or merged[-1]['count']<6):
            merged[-1]['x1']=segment['x1'];merged[-1]['count']+=segment['count']
        else:merged.append(dict(segment))
    if len(merged)>1 and (merged[-1]['x1']-merged[-1]['x0']<width*.15 or merged[-1]['count']<6):
        last=merged.pop();merged[-1]['x1']=last['x1'];merged[-1]['count']+=last['count']
    if len(merged)<2:
        return [float('-inf')]
    gutters=[(a['x1'],b['x0']) for a,b in zip(merged,merged[1:])]
    crossing=sum(1 for v in lines if any(v['rect'].x0<g0 and v['rect'].x1>g1 for g0,g1 in gutters))
    if crossing>=min(v['count'] for v in merged)*.25:
        return [float('-inf')]
    return [float('-inf')]+[g1-1 for _,g1 in gutters]


def _uri_links(page):
    rotation=page.rotation
    if rotation:page.set_rotation(0)
    try:
        return [{'url':url,'rect':fitz.Rect(link['from'])} for link in page.get_links()
                if link.get('uri') and (url:=safe_url(link['uri']))]
    finally:
        if rotation:page.set_rotation(rotation)


def _metadata(text):
    body=NUMBER.sub('',text).strip()
    # Titles / authors are parsed conservatively; the exact original stays available.
    author_end=None
    match=re.search(r'\bet\s+al\.\s+',body)
    if match:author_end=match.end()
    else:
        surname_initials=bool(re.match(r'^[^\s,]+,\s+(?:[A-Z]\.)',body))
        for match in re.finditer(r'[.!?]\s+(?=[A-Z](?:[A-Za-z]+|\s))',body):
            before=body[:match.start()];last=re.search(r'([A-Za-z]+)$',before)
            if last and (len(last.group(1))>1 or surname_initials):
                author_end=match.end();break
    year_match=re.search(r'\(((?:19|20)\d{2}[a-z]?)\)',body)
    without_ids=re.sub(r'https?://\S+|10\.\d{4,9}/\S+|arXiv\s*:\s*\S+','',body,flags=re.I)
    years=YEAR.findall(without_ids)
    # Vancouver / Lancet: "Science 2006; 313: 1960–64" (the page range is not the year).
    vancouver=re.search(r'\b((?:19|20)\d{2}[a-z]?)\s*;\s*\d',without_ids)
    year=year_match.group(1) if year_match else vancouver.group(1) if vancouver else (years[-1] if years else '')
    # APA puts the year after the author list.
    apa=re.search(r'\(((?:19|20)\d{2}[a-z]?)\)\.\s*',body)
    if apa and apa.start()<300 and (author_end is None or apa.start()<author_end):author_end=apa.end()
    authors=body[:author_end].strip().rstrip('.') if author_end else ''
    if apa and author_end==apa.end():authors=body[:apa.start()].strip().rstrip('.')
    tail=body[author_end:].strip() if author_end else ''
    title=re.split(r'[.!?]\s+(?=[A-Z])|\s+(?:doi:|URL\s|https?://)',tail,maxsplit=1)[0] if tail else ''
    title=re.sub(r',?\s*(?:January|February|March|April|May|June|July|August|September|October|November|December)?\s*(?:19|20)\d{2}[a-z]?\.?$','',title,flags=re.I).strip(' .')
    if not 8<=len(title)<=650 or re.search(r',\s*\d+(?:\(\d+\))?\s*:\s*\d',title):title=''
    first=re.split(r',|\s+and\s+|\s*&\s*|\s+et\s+al\.?',authors,maxsplit=1)[0].strip()
    surname=first.split()[-1].strip('.;') if first else ''
    if first and len(first.split())==1:surname=first
    # Vancouver / Lancet "Locker GY": surname first, then initials.
    elif re.fullmatch(r'[^\W\d_][\w\-’\']+(?: [^\W\d_][\w\-’\']+)* [A-Z]{1,3}',first):surname=first.rsplit(' ',1)[0].split()[-1]
    return {'title':title,'authors':authors[:1200],'year':year,'author_key':plain_key(surname),'author_label':surname}


def _links(text, uris):
    values=[(clean_identifier(m.group(0)),'pdf_text') for m in re.finditer(r'https?://[^\s<>"\]]+',text)]
    values.extend((u,'pdf_link') for u in uris)
    doi_matches=[clean_identifier(m.group(0)) for m in DOI.finditer(text)]
    arxiv_matches=[clean_identifier(m.group(1)) for m in ARXIV.finditer(text)]
    for value,_ in values:
        decoded=unquote(value)
        doi_matches.extend(clean_identifier(m.group(0)) for m in DOI.finditer(decoded))
        arxiv_matches.extend(clean_identifier(m.group(1)) for m in ARXIV.finditer(decoded))
    doi=next(iter(dict.fromkeys(doi_matches)),'')
    arxiv=next(iter(dict.fromkeys(arxiv_matches)),'')
    links=[]
    if doi:links.append({'url':'https://doi.org/'+quote(doi,safe='/:();+-._'),'kind':'doi','label':'打开 DOI','source':'PDF 中的 DOI'})
    if arxiv:links.append({'url':'https://arxiv.org/abs/'+arxiv.removesuffix('.pdf'),'kind':'arxiv','label':'打开 arXiv','source':'PDF 中的 arXiv 编号'})
    for value,source in values:
        url=safe_url(clean_identifier(value))
        if not url or any(v['url'].rstrip('/')==url.rstrip('/') for v in links):continue
        if urlparse(url).hostname in {'doi.org','dx.doi.org'} and doi:continue
        links.append({'url':url,'kind':'url','label':'打开原始链接','source':'PDF 链接' if source=='pdf_link' else '参考文献原文'})
    return doi,arxiv,links[:8]


def _author_start(text):
    return bool(re.match(r'^[A-Z][\w\-’\']+,\s+',text) and re.search(r'\((?:19|20)\d{2}[a-z]?\)',text))


def _hanging(line, entry):
    """True when the line sits indented under a line of the current entry (a hanging-indent continuation)."""
    x=line['rect'].x0
    return any(v['page']==line['page'] and x-40<v['rect'].x0<x-3 for v in entry)


def parse(doc, progress=lambda done, total: None):
    """Analysis-process task: bibliography entries of one open PDF, without library matches."""
    pages=[];uri_pages=[];total=len(doc)
    for i,page in enumerate(doc):
        pages.append(_page_lines(page,i+1));uri_pages.append(_uri_links(page))
        progress(i+1,total)
    started=False;current=[];entries=[];style=None;stopped=False;last=0
    def finish():
        nonlocal current
        if current:
            entries.append(current);current=[]
    for lines in pages:
        for line in lines:
            text=line['text']
            if HEADING.match(text):
                started=True;continue
            if not started:continue
            if len(text)<120 and STOP.match(text):
                finish();stopped=True;break
            number=NUMBER.match(text)
            if not number and style in (None,'numbered'):
                bare=BARE_NUMBER.match(text)
                number=bare if bare and int(bare.group(1))==last+1 and not _hanging(line,current) else None
            author_start=_author_start(text)
            if number or author_start:
                if style is None:style='numbered' if number else 'author_year'
                if (style=='numbered' and number) or (style=='author_year' and author_start):
                    finish()
                    if number:last=int(next(g for g in number.groups() if g))
            if current or number or author_start:
                current.append(line)
        if stopped:break
    finish()
    items=[];seen=set()
    for lines in entries[:600]:
        text=join_lines(lines)
        if len(text)<18:continue
        number=NUMBER.match(text) or (BARE_NUMBER.match(text) if style=='numbered' else None)
        label=next(g for g in number.groups() if g) if number else ''
        body=text[number.end():].strip() if number else text
        meta=_metadata(body)
        if not label:label=(meta['author_label']+' '+meta['year']).strip() or '未编号引用'
        if label in seen and number:
            continue
        seen.add(label)
        uris=[];positions=[]
        for line in lines:
            page=doc[line['page']-1];rect=line['rect']
            positions.append({'page':line['page'],'rect':normalized_rect(page,rect)})
            for uri in uri_pages[line['page']-1]:
                intersection=uri['rect']&rect
                if intersection.width>0 and intersection.height>0:
                    uris.append(uri['url'])
        doi,arxiv,links=_links(text,uris)
        rid='ref-'+(label if number else hashlib.sha256(text.encode()).hexdigest()[:14])
        item={'id':rid,'label':label,'number':int(label) if number else None,'text':text,**meta,
              'doi':doi,'arxiv':arxiv,'links':links,'url':links[0]['url'] if links else '',
              'positions':positions,'page':positions[0]['page'],'rect':positions[0]['rect'],
              'verified_online':False}
        item['search_url']='https://scholar.google.com/scholar?q='+quote(meta['title'] or body[:250])
        items.append(item)
    return {'items':items,'method':'按 PDF 原文与链接整理；可打开已给出的 DOI、arXiv 或原始链接。' if items else '未识别到参考文献条目，可在原文中查找 References。',
            'style':style or 'unknown','offline':True}


def with_local_matches(result, papers, source_pid):
    """API-process step: match parsed entries against the current library (DOI or exact long title)."""
    items=[]
    for item in result['items']:
        matches=[]
        for paper in papers:
            if paper['id']==source_pid:continue
            same_doi=item['doi'] and str(paper.get('doi','')).lower().removeprefix('https://doi.org/')==item['doi'].lower()
            same_title=item['title'] and len(plain_key(item['title']))>=25 and plain_key(paper.get('title',''))==plain_key(item['title'])
            if same_doi or same_title:matches.append({'id':paper['id'],'title':paper['title'],'match':'doi' if same_doi else 'title'})
        items.append({**item,'local_matches':matches})
    return {**result,'items':items}
