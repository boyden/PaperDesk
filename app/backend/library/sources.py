"""Where a paper's PDF came from (PD-LIB-001 来源记录, PD-RDR-002): `web` with the PDF's http(s) URL, or `local` for
an upload from this computer through the web file picker or drag-and-drop.

Only those two import paths record a source, inside the import's own transaction; MCP directory imports, ReadPaper
imports and papers imported before sources were recorded have none, which the reader shows as unknown. Sources are
only added, never guessed from DOI or metadata; one paper may keep several (web URLs and a local upload).
"""
import time
from urllib.parse import urlsplit

MAX_URL = 2048


def web_url(value):
    """The URL if it is a usable http(s) address of at most 2048 characters, else '' (ignored, never an error)."""
    if not isinstance(value, str):
        return ''
    value = value.strip()
    if not value or len(value) > MAX_URL or any(ord(ch) < 33 for ch in value):
        return ''
    try:
        parts = urlsplit(value)
    except ValueError:
        return ''
    return value if parts.scheme in ('http', 'https') and parts.hostname else ''


def add(c, pid, kind, url=''):
    """Record one source inside the caller's transaction; repeating it changes nothing."""
    if kind == 'web' and not web_url(url) or kind not in ('web', 'local'):
        raise ValueError('invalid paper source')
    c.execute('INSERT OR IGNORE INTO paper_sources(paper_id,kind,url,created) VALUES(?,?,?,?)',
              (pid, kind, url if kind == 'web' else '', time.time()))


def for_paper(c, pid):
    """The paper's recorded sources: web URLs first (oldest first), then the local upload; [] means unknown."""
    rows = c.execute("SELECT kind,url FROM paper_sources WHERE paper_id=? ORDER BY kind='local',created,url", (pid,))
    return [{'kind': r['kind'], 'url': r['url']} for r in rows]
