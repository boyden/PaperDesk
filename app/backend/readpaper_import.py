"""Merge an official local ReadPaper export without changing existing notes/PDFs.

Original payloads are archived verbatim, then converted additively to native notes.
"""
import hashlib
import json
import re
import time
import uuid
import zipfile
from datetime import datetime
from pathlib import Path

import pymupdf as fitz
from backend import library_folders, paper_ids, paper_authors
from backend import reading_positions


def stable(kind, source):
    return uuid.uuid5(uuid.NAMESPACE_URL, f'paperdesk/readpaper/{kind}/{source}').hex


def stamp(value):
    try:
        return datetime.fromisoformat(str(value).replace('Z', '+00:00')).timestamp()
    except (ValueError, TypeError):
        return time.time()


def merge_export(c, archive, data_dir, progress=lambda value: None):
    files = Path(data_dir) / 'pdfs'
    files.mkdir(parents=True, exist_ok=True)
    report = dict(source_records=0, folders=0, added=0, matched=0, already_imported=0, pdfs=0, metadata_only=0, memberships=0, source_annotations_archived=0)
    created_files = []
    try:
        with zipfile.ZipFile(archive) as z:
            source = json.loads(z.read('data.json'))
            folders, docs = source['docFolders'], source['docs']
            if not isinstance(folders, list) or not isinstance(docs, list):
                raise ValueError('Invalid ReadPaper export')
            folder_ids = {str(f['id']): stable('folder', f['id']) for f in folders}
            parent_ids = {str(f['id']): str(f.get('parentId') or '0') for f in folders}
            for fid in parent_ids:
                visited, parent = {fid}, parent_ids[fid]
                while parent not in ('0', ''):
                    if parent in visited or parent not in parent_ids:
                        raise ValueError('Invalid folder hierarchy')
                    visited.add(parent)
                    parent = parent_ids[parent]
            # Finish validation and file copies before committing the SQLite merge.
            with c:
                library_folders.migrate(c)
                for f in folders:
                    fid = folder_ids[str(f['id'])]
                    c.execute('INSERT OR IGNORE INTO folders(id,name,parent_id) VALUES(?,?,?)', (fid, f['name'], folder_ids.get(str(f.get('parentId')))))
                    c.execute('INSERT OR IGNORE INTO folder_order(folder_id,sort_order) VALUES(?,?)', (fid, int(f.get('sort') or 0)))
                report['folders'] = len(folders)
                tags = {str(t['id']): t['name'] for t in source.get('classifys', [])}
                grouped = {}
                for doc in docs:
                    grouped.setdefault(str(doc.get('sourceDocId') or doc['id']), []).append(doc)
                report['source_records'] = len(docs)
                for index, (sid, records) in enumerate(grouped.items()):
                    if c.execute('SELECT 1 FROM readpaper_sources WHERE source_id=?', (sid,)).fetchone():
                        report['already_imported'] += 1
                        continue
                    doc = records[0]
                    for item in records:
                        for relation in item.get('folderRelations') or []:
                            if str(relation['folderId']) not in folder_ids and str(relation['folderId']) != '0':
                                raise ValueError('Unknown folder membership')
                    attachment = (doc.get('paperPdf') or {}).get('attachment')
                    digest, content = None, None
                    if attachment:
                        member = attachment['relativePath']
                        if not member.startswith('pdfs/') or '..' in Path(member).parts:
                            raise ValueError('Invalid PDF member path')
                        content = z.read(member)
                        digest = hashlib.sha256(content).hexdigest()
                        if digest != attachment['checksum'] or len(content) != attachment['fileSize']:
                            raise ValueError(f'PDF checksum mismatch for {sid}')
                    match = c.execute('SELECT id FROM papers WHERE sha256=?', (digest,)).fetchone() if digest else None
                    pid = match[0] if match else stable('paper', sid)
                    if match:
                        report['matched'] += 1
                    else:
                        paper = doc.get('paper') or {}
                        title = next((str(v).strip() for v in [doc.get('userEditedDocName'), doc.get('metaDocName'), doc.get('docName'), doc.get('paperTitle'), paper.get('title')] if v and str(v).strip()), f'ReadPaper {sid}')
                        authors = doc.get('displayAuthors') or doc.get('metaAuthors') or paper.get('authors') or []
                        # Every source author is kept in order as one name (PD-LIB-016); an unstructured string stays whole.
                        authors = paper_authors.from_source((a.get('literal') or a.get('name') or ' '.join(filter(None,[a.get('given'),a.get('family')]))) if isinstance(a,dict) else str(a) for a in authors) if isinstance(authors, list) else paper_authors.from_source([authors])
                        filename, pages, texts = '', 0, []
                        if content is not None:
                            with fitz.open(stream=content, filetype='pdf') as pdf:
                                if pdf.needs_pass:
                                    raise ValueError(f'Encrypted PDF in source export: {sid}')
                                pages = len(pdf)
                                texts = [page.get_text() for page in pdf]
                            filename = pid + '.pdf'
                            dest = files / filename
                            if dest.exists():
                                if hashlib.sha256(dest.read_bytes()).hexdigest() != digest:
                                    raise ValueError('Existing PDF path has different bytes')
                            else:
                                # Generated UUID filename only; never extract an archive path.
                                dest.write_bytes(content)
                                created_files.append(dest)
                            report['pdfs'] += 1
                        else:
                            report['metadata_only'] += 1
                        date = doc.get('displayPublishDate') or doc.get('metaPublishDate') or paper.get('publishDate') or ''
                        year = re.search(r'(?:19|20)\d{2}', str(date))
                        own_tags = list(dict.fromkeys(tags[str(r['classifyId'])] for item in records for r in item.get('classifyRelations') or [] if str(r['classifyId']) in tags))
                        journal = doc.get('venue') or ''
                        if not journal and isinstance(doc.get('displayVenues'), list):
                            journal = '; '.join(v.get('name','') if isinstance(v,dict) else str(v) for v in doc['displayVenues'])
                        recent,ambiguous=reading_positions.latest_source(records)
                        _,position_evidence=reading_positions.source_progress(recent)
                        c.execute('''INSERT INTO papers(id,title,authors,year,journal,doi,abstract,filename,sha256,pages,tags,remarks,importance,created,updated,fulltext,read_position_known,read_position_evidence)
                            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', (pid,title,paper_authors.encode(authors),year.group(0) if year else '',journal,str(doc.get('userEditedDoi') or doc.get('metaDoi') or ''),paper.get('abstract') or '',filename,digest,pages,json.dumps(own_tags,ensure_ascii=False),doc.get('remark') or '',max(0,min(5,int(doc.get('importanceScore') or 0))),stamp(doc.get('createdAt')),stamp(doc.get('updatedAt')),'\n'.join(texts),0,'source_progress_conflict' if ambiguous else position_evidence))
                        c.executemany('INSERT INTO page_text(paper_id,page,text) VALUES(?,?,?)', [(pid,i+1,text) for i,text in enumerate(texts)])
                        paper_ids.assign(c, pid)
                        report['added'] += 1
                    # ReadPaper uses folderId=0 for its unfiled root.
                    memberships = list(dict.fromkeys(folder_ids[str(r['folderId'])] for item in records for r in item.get('folderRelations') or [] if str(r['folderId']) != '0'))
                    c.executemany('INSERT OR IGNORE INTO paper_folders(paper_id,folder_id) VALUES(?,?)', [(pid,fid) for fid in memberships])
                    # Existing primary folders, progress, metadata and notes stay intact.
                    if not match and memberships:
                        c.execute('UPDATE papers SET folder_id=? WHERE id=?', (memberships[0],pid))
                    report['memberships'] += len(memberships)
                    c.execute('INSERT INTO readpaper_sources(source_id,paper_id,source_json) VALUES(?,?,?)', (sid,pid,json.dumps(records,ensure_ascii=False)))
                    report['source_annotations_archived'] += sum(bool(item.get('note')) for item in records)
                    if index % 25 == 0:
                        progress({**report,'processed':index+1,'total':len(grouped)})
                from backend.readpaper_annotations import convert_sources
                report['native_annotations'] = convert_sources(c, data_dir)
        return report
    except BaseException:
        for file in created_files:
            file.unlink(missing_ok=True)
        raise
