"""Saved context of the AI reading assistant after a compaction (PD-AI-001 compact 后继续对话, HOF-20261122-007).

Two local records of the translation domain, both derived from data the library keeps anyway and both rebuilt on
demand, so neither is ever the only copy of anything:

- ai_context_snapshots: one row per paper (a paper has one reading conversation). `summary` is the conversation
  summary the last successful compaction produced; `covered` lists the chat ids it summarizes (JSON); `boundary` is
  the `created` time of the last covered turn: later questions send the summary plus the conversation turns created
  after it, verbatim, and compact again only when that no longer fits the selected model (asking.py, compaction.py).
  `version` grows by one per update: a run saves its new snapshot only over the version its preview read (or only
  when there was none), so two concurrent questions never overwrite a newer snapshot or count a message twice.
  A snapshot whose covered messages are not all still in `chats` is never used or saved (a deleted answer's text
  must not reach a later request through an old summary); delete_message removes it at once (`invalidate`).
- ai_paper_summaries: the page-segment summaries of a compacted paper text, keyed by paper and `content_key`, the
  hash of the PDF's sha256, the exact page sections sent (scope, page markers, extracted text) and SUMMARY_VERSION.
  A replaced PDF, another scope or changed page text gives another key, so a stale summary is never reused; rows of
  a PDF the paper no longer has are removed when a new summary is saved, and at most PAPER_SUMMARIES_KEPT stay per paper.

Both are written only after the whole question succeeded, in the transaction that records the answer; a failed or
cancelled run leaves the previous rows as they were. Both go with the paper (ON DELETE CASCADE). A backup ZIP holds
the database file as is, but a restore does not merge these rows (they are not in service.BACKUP_TABLES): after a
restore they are rebuilt by the next compaction. Original PDFs, page text, chats and notes are never changed here.
"""
import hashlib
import json
import time

# Bump when the segment summary request changes (compaction.SEGMENT_TASK): older summaries then stop matching.
SUMMARY_VERSION = 'paper-summary-1'
PAPER_SUMMARIES_KEPT = 4


def migrate(c):
    c.executescript('''
      CREATE TABLE IF NOT EXISTS ai_context_snapshots(
        paper_id TEXT PRIMARY KEY, summary TEXT NOT NULL, covered TEXT NOT NULL, boundary REAL NOT NULL,
        model TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL, updated REAL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS ai_paper_summaries(
        paper_id TEXT NOT NULL, content_key TEXT NOT NULL, pdf_sha256 TEXT, segments TEXT NOT NULL,
        model TEXT NOT NULL DEFAULT '', created REAL, PRIMARY KEY(paper_id, content_key),
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
    ''')


def _present(c, pid, ids):
    """How many of the chat ids are still this paper's messages."""
    return c.execute('SELECT COUNT(*) FROM chats WHERE paper_id=? AND id IN (SELECT value FROM json_each(?))',
                     (pid, json.dumps(ids))).fetchone()[0]


def snapshot(c, pid):
    """The paper's saved conversation snapshot {summary, covered, boundary, model, version, valid}, or None. `valid`
    is False when a covered message no longer exists: such a snapshot is not used, and only replaced by a new one."""
    row = c.execute('SELECT summary,covered,boundary,model,version FROM ai_context_snapshots WHERE paper_id=?', (pid,)).fetchone()
    if row is None:
        return None
    try:
        covered = [i for i in json.loads(row['covered']) if isinstance(i, str)]
    except (TypeError, ValueError):
        covered = []
    valid = bool(covered) and len(set(covered)) == len(covered) and _present(c, pid, covered) == len(covered)
    return {'summary': row['summary'], 'covered': covered, 'boundary': row['boundary'], 'model': row['model'],
            'version': row['version'], 'valid': valid}


def save_snapshot(c, pid, base_version, summary, covered, boundary, model):
    """Save a new snapshot inside the caller's transaction, only over `base_version` (None: only when the paper has
    none) and only when every covered message still exists. Returns whether it was saved."""
    if not covered or len(set(covered)) != len(covered) or _present(c, pid, covered) != len(covered):
        return False
    now = time.time()
    if base_version is None:
        return c.execute('INSERT INTO ai_context_snapshots(paper_id,summary,covered,boundary,model,version,updated) '
                         'VALUES(?,?,?,?,?,1,?) ON CONFLICT(paper_id) DO NOTHING',
                         (pid, summary, json.dumps(covered), boundary, model, now)).rowcount == 1
    return c.execute('UPDATE ai_context_snapshots SET summary=?,covered=?,boundary=?,model=?,version=version+1,updated=? '
                     'WHERE paper_id=? AND version=?',
                     (summary, json.dumps(covered), boundary, model, now, pid, base_version)).rowcount == 1


def invalidate(c, pid, chat_id):
    """Inside the caller's transaction: remove the paper's snapshot when it summarizes `chat_id`. Returns whether it did."""
    return c.execute('DELETE FROM ai_context_snapshots WHERE paper_id=? AND EXISTS '
                     '(SELECT 1 FROM json_each(ai_context_snapshots.covered) WHERE value=?)', (pid, chat_id)).rowcount > 0


def paper_key(pdf_sha256, sections):
    """The content key of a paper summary: PDF version, the exact sections sent and the summary request version."""
    material = json.dumps([SUMMARY_VERSION, pdf_sha256 or '', sections], ensure_ascii=False, separators=(',', ':'))
    return hashlib.sha256(material.encode('utf-8')).hexdigest()


def paper_summary(c, pid, key):
    """{segments: [{label, pages, text, truncated}], model} of a saved paper summary, or None."""
    row = c.execute('SELECT segments,model FROM ai_paper_summaries WHERE paper_id=? AND content_key=?', (pid, key)).fetchone()
    if row is None:
        return None
    try:
        segments = json.loads(row['segments'])
    except (TypeError, ValueError):
        return None
    if not isinstance(segments, list) or not segments or not all(
            isinstance(s, dict) and isinstance(s.get('text'), str) and isinstance(s.get('label'), str) for s in segments):
        return None
    return {'segments': segments, 'model': row['model']}


def save_paper_summary(c, pid, key, pdf_sha256, segments, model):
    """Inside the caller's transaction: keep the segment summaries under `key`; drop rows of another PDF version and
    all but the newest PAPER_SUMMARIES_KEPT of the paper."""
    c.execute('INSERT OR REPLACE INTO ai_paper_summaries(paper_id,content_key,pdf_sha256,segments,model,created) VALUES(?,?,?,?,?,?)',
              (pid, key, pdf_sha256 or '', json.dumps(segments, ensure_ascii=False), model, time.time()))
    c.execute('DELETE FROM ai_paper_summaries WHERE paper_id=? AND pdf_sha256<>?', (pid, pdf_sha256 or ''))
    c.execute('DELETE FROM ai_paper_summaries WHERE paper_id=? AND content_key NOT IN '
              '(SELECT content_key FROM ai_paper_summaries WHERE paper_id=? ORDER BY created DESC LIMIT ?)',
              (pid, pid, PAPER_SUMMARIES_KEPT))
