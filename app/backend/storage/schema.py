"""Startup schema of the shared reader tables: additive columns of papers, notes and translations, and the note history,
note creation receipts, translation history, translation task notes, attachments, reading activity and paper source
tables (paper_sources is recorded and upgraded by library.service).

Runs inside `AppContext.initialize()`'s schema transaction. Columns and tables are only added; the one
rename-and-copy below gives the translation task note tables their result_id key once and keeps every row.
"""


def migrate(c):
    from backend.storage import library_identity
    library_identity.migrate(c)
    additions = {'papers': {'takeaway': "TEXT DEFAULT ''", 'last_read_at': 'REAL DEFAULT 0', 'reading_progress': 'REAL DEFAULT 0', 'remarks': "TEXT DEFAULT ''", 'importance': 'INTEGER DEFAULT 0', 'impact_factor': "TEXT DEFAULT ''", 'quartile': "TEXT DEFAULT ''", 'metric_year': "TEXT DEFAULT ''", 'read_offset': 'REAL DEFAULT 0', 'version_group': "TEXT DEFAULT ''"},
                 'notes': {'segments': "TEXT DEFAULT '[]'", 'geometry': "TEXT DEFAULT '{}'", 'sort_order': 'REAL DEFAULT 0',
                           # SHA-256 of the PDF the note's page/quote/coordinates belong to when that PDF was replaced
                           # (PD-REF-003); NULL means the paper's current PDF.
                           'anchor_sha': 'TEXT DEFAULT NULL'},
                 # Same mark for translation history rows: the SHA-256 of the PDF the row's pages belong to once that
                 # PDF was replaced (PD-REF-003 翻译历史与旧来源); NULL means the paper's current PDF.
                 'translations': {'anchor_sha': 'TEXT DEFAULT NULL'}}
    additions['papers'].update(read_position_known='INTEGER DEFAULT NULL',read_position_evidence="TEXT DEFAULT ''")
    for table, fields in additions.items():
        existing = {r[1] for r in c.execute('PRAGMA table_info(' + table + ')')}
        if not existing:
            continue  # created below with its current columns
        for field, sql in fields.items():
            if field not in existing:
                c.execute('ALTER TABLE ' + table + ' ADD COLUMN ' + field + ' ' + sql)
    c.executescript('''
      CREATE TABLE IF NOT EXISTS restore_operations(operation_id TEXT PRIMARY KEY, preview_id TEXT NOT NULL UNIQUE, created REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS note_history(seq INTEGER PRIMARY KEY AUTOINCREMENT, paper_id TEXT NOT NULL,
        before_json TEXT, after_json TEXT, undone INTEGER DEFAULT 0,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS note_creation_receipts(token TEXT PRIMARY KEY, paper_id TEXT NOT NULL,
        note_id TEXT NOT NULL, payload_hash TEXT NOT NULL, created REAL NOT NULL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translations(id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, page INTEGER,
        original TEXT, translated TEXT, provider TEXT, batch TEXT, created REAL, anchor_sha TEXT DEFAULT NULL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translation_batches(batch TEXT PRIMARY KEY, paper_id TEXT NOT NULL,
        partial INTEGER DEFAULT 0, completed INTEGER DEFAULT 1, total INTEGER DEFAULT 1,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translation_task_notes(task_token TEXT PRIMARY KEY, paper_id TEXT NOT NULL,
        note_id TEXT NOT NULL UNIQUE, provider TEXT DEFAULT '', target TEXT DEFAULT '', model TEXT DEFAULT '', created REAL,
        FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translation_task_note_members(task_token TEXT PRIMARY KEY, paper_id TEXT NOT NULL,
        note_id TEXT NOT NULL, FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS translation_history_upgrades(version TEXT PRIMARY KEY, report TEXT NOT NULL, created REAL);
      CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, name TEXT, size INTEGER,
        content BLOB, created REAL, FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS reading_activity(paper_id TEXT, day TEXT, seconds REAL DEFAULT 0,
        PRIMARY KEY(paper_id,day), FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS paper_sources(paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK(kind IN ('web','local')), url TEXT NOT NULL DEFAULT '', created REAL NOT NULL,
        pdf_sha256 TEXT NOT NULL DEFAULT '', PRIMARY KEY(paper_id,kind,url));
      CREATE TABLE IF NOT EXISTS paper_citations(paper_id TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,
        format TEXT NOT NULL CHECK(format IN ('bib','ris')),doi TEXT NOT NULL,pdf_sha256 TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL,source_url TEXT NOT NULL,created REAL NOT NULL,PRIMARY KEY(paper_id,format));
    ''')
    existing = {r[1] for r in c.execute('PRAGMA table_info(translation_batches)')}
    for field, sql in {'provider': "TEXT DEFAULT ''", 'target': "TEXT DEFAULT ''", 'model': "TEXT DEFAULT ''",
                       'source_quote': "TEXT DEFAULT ''", 'source_page': 'INTEGER DEFAULT 0', 'mode': "TEXT DEFAULT ''",
                       'source_segments': "TEXT DEFAULT '[]'", 'source_pages': "TEXT DEFAULT '[]'",
                       'skipped_pages': "TEXT DEFAULT '[]'",
                       'completeness_known': 'INTEGER DEFAULT 0', 'classification_basis': "TEXT DEFAULT 'unconfirmed'"}.items():
        if field not in existing:
            c.execute('ALTER TABLE translation_batches ADD COLUMN ' + field + ' ' + sql)
    # Preserve the existing selection-chain identity (result_id=''), while
    # letting separate displayed rows in a page/full task save independently.
    for table in ('translation_task_notes', 'translation_task_note_members'):
        columns = {r[1] for r in c.execute('PRAGMA table_info(' + table + ')')}
        if 'result_id' not in columns:
            c.execute('ALTER TABLE ' + table + ' RENAME TO ' + table + '_previous')
            if table == 'translation_task_notes':
                c.execute('''CREATE TABLE translation_task_notes(task_token TEXT NOT NULL,paper_id TEXT NOT NULL,
                    note_id TEXT NOT NULL UNIQUE,provider TEXT DEFAULT '',target TEXT DEFAULT '',model TEXT DEFAULT '',created REAL,
                    result_id TEXT NOT NULL DEFAULT '',PRIMARY KEY(task_token,result_id),
                    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE)''')
                c.execute('INSERT INTO translation_task_notes SELECT *,\'\' FROM translation_task_notes_previous')
            else:
                c.execute('''CREATE TABLE translation_task_note_members(task_token TEXT NOT NULL,paper_id TEXT NOT NULL,
                    note_id TEXT NOT NULL,result_id TEXT NOT NULL DEFAULT '',PRIMARY KEY(task_token,result_id),
                    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE)''')
                c.execute('INSERT INTO translation_task_note_members SELECT *,\'\' FROM translation_task_note_members_previous')
            c.execute('DROP TABLE ' + table + '_previous')
    if 'source_json' not in {r[1] for r in c.execute('PRAGMA table_info(translation_task_notes)')}:
        c.execute("ALTER TABLE translation_task_notes ADD COLUMN source_json TEXT NOT NULL DEFAULT '{}'")
    c.execute('''INSERT OR IGNORE INTO translation_task_note_members(task_token,paper_id,note_id,result_id)
        SELECT task_token,paper_id,note_id,result_id FROM translation_task_notes''')
