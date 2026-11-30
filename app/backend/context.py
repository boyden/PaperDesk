"""Explicit runtime dependencies of one PaperDesk data directory (architecture roadmap 6.2, S4).

The application assembly (`backend.app`) creates one `AppContext` per data directory, initializes it and
passes it to the API routers. Importing this module performs no I/O, and nothing here imports the assembly back.
Data paths, the write lock, the request-preview snapshots, the analysis service, the figure catalog, the
translation job threads, the metadata-repair batches and the MCP access object all live on the instance, so two
contexts never share a library, settings, preview tokens or background work.
"""
import json
import sqlite3
import threading
from pathlib import Path

import pymupdf as fitz

from backend.shared.errors import NotFound, OperationFailed
from backend.integrations.extension import access as extension_access
from backend.library import rules as library_rules
from backend.library import folders as library_folders
from backend.integrations.mcp import writes as mcp_writes
from backend.integrations.mcp import retention as mcp_retention
from backend.library import records as library_records
from backend.library import pdf_import as paper_import
from backend.library import pending_imports
from backend.library import metadata_repair
from backend.library import service as library_service
from backend.notes import rules as note_rules
from backend.notes import origins as note_origins
from backend.notes import ai_results
from backend.settings import service as settings_service
from backend.storage import retention
from backend.storage import schema as storage_schema
from backend.storage import schema_upgrades as schema_upgrades
from backend.translation import jobs as translation_jobs
from backend.translation import remote_tasks as translation_remote
from backend.translation import context_memory as translation_context
from backend.translation import chat_kinds as translation_chat_kinds
from backend.translation import chat_records
from backend.analysis import figures, references
from backend.analysis.jobs import AnalysisService, rules_version
from backend.translation.transports import ENGINES, LEGACY_MODEL, NEW_INSTALL_MODEL


class AppContext:
    def __init__(self, root, data):
        self.root = Path(root)
        self.data = Path(data).resolve()
        self.files = self.data / 'pdfs'
        self.db = self.data / 'library.sqlite3'
        self.settings_path = self.data / 'settings.json'
        self.lock = threading.RLock()
        # Reviewed outbound requests awaiting Send, keyed by single-use token.
        self.previews = {}
        # Full-PDF analysis runs in one separate process with a disposable cache (architecture 06, D3–D5).
        # Task modules are named by import path because the spawned analysis process imports them itself.
        self.analysis = AnalysisService(self.data / 'analysis-cache.sqlite3', {
            'figures': ('backend.analysis.figures', 'scan', rules_version('backend.analysis.figures', 'backend.reading.pdf'), '{}'),
            'references': ('backend.analysis.references', 'parse', rules_version('backend.analysis.references', 'backend.reading.pdf'), '{}'),
        }, engine='pymupdf-' + fitz.VersionBind)
        # Figure corrections of this data directory over its own analysis results.
        self.figures = figures.FigureCatalog(self)
        # Live local translation job threads; jobs of another data directory are never seen or stopped here.
        self.translation_jobs = translation_jobs.Workers()
        self.remote_translation_requests = translation_remote.Requests()
        # Model windows the local Ollama server reported, keyed by (native base, model) with an expiry (translation/budget.py).
        self.model_windows = {}
        # Ordinary AI questions being answered, keyed by the web's run id: phase and cancel (translation/asking.py).
        self.ai_runs = {}
        # Metadata-repair batches awaiting Send, review or apply, keyed by single-use token.
        self.repair_batches = {}
        # MCP access (pairing, tools, readers, tasks) of this data directory; created by the app assembly.
        self.mcp_access = None

    def connect(self):
        if getattr(self, 'restore_pending', ''):
            raise OperationFailed(self.restore_pending)
        c = sqlite3.connect(self.db, timeout=30)
        c.row_factory = sqlite3.Row
        c.create_function('organized_note', 3, note_rules.organized_note, deterministic=True)
        c.execute('PRAGMA foreign_keys=ON')
        return c

    def initialize(self):
        """Create the data directory and current schema, then run the one-time upgrades."""
        # Startup settles interrupted restores before serving. A live process with an unsettled compensation
        # cannot accept later writes that a restart's restore point would overwrite.
        self.restore_pending = ''
        self.data.mkdir(parents=True, exist_ok=True)
        self.files.mkdir(exist_ok=True)
        with self.connect() as c:
            c.executescript('''
            CREATE TABLE IF NOT EXISTS folders(id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT);
            CREATE TABLE IF NOT EXISTS papers(
              id TEXT PRIMARY KEY, title TEXT NOT NULL, authors TEXT DEFAULT '[]', year TEXT DEFAULT '',
              journal TEXT DEFAULT '', doi TEXT DEFAULT '', abstract TEXT DEFAULT '',
              filename TEXT DEFAULT '', sha256 TEXT UNIQUE, pages INTEGER DEFAULT 0,
              tags TEXT DEFAULT '[]', status TEXT DEFAULT 'unread',
              page INTEGER DEFAULT 1, created REAL, updated REAL,
              fulltext TEXT DEFAULT '', demo INTEGER DEFAULT 0);
            CREATE TABLE IF NOT EXISTS page_text(paper_id TEXT, page INTEGER, text TEXT, PRIMARY KEY(paper_id,page),
              FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
            CREATE TABLE IF NOT EXISTS notes(id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, page INTEGER DEFAULT 1,
              kind TEXT DEFAULT 'excerpt', content TEXT DEFAULT '', quote TEXT DEFAULT '',
              rects TEXT DEFAULT '[]', color TEXT DEFAULT 'yellow', tags TEXT DEFAULT '[]', created REAL, updated REAL,
              FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
            CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY, paper_id TEXT NOT NULL, role TEXT, content TEXT, created REAL,
              kind TEXT DEFAULT NULL, FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE);
            ''')

            storage_schema.migrate(c)
            # Current note origins support restore deduplication; deletion retains no permanent restore list (r4).
            note_origins.migrate(c)
            chat_records.migrate(c)
            ai_results.migrate(c)
            translation_jobs.migrate(c)
            # Saved AI context after a compaction (PD-AI-001 compact 后继续对话): derived, rebuilt on demand.
            translation_context.migrate(c)
            # What each chat row is (HOF-20261122-019 r1): chats.kind added, old rows classified once by evidence only.
            translation_chat_kinds.migrate(c)
            figures.migrate(c)
            # Keywords/affiliations (PD-LIB-017): additive nullable columns, no row rewritten.
            library_records.migrate_term_columns(c)
            library_records.migrate_number_reservations(c)
            library_records.migrate_upload_receipts(c)
            # Venue provenance (PD-LIB-003, PD-REF-003): additive columns; existing venues read as protected.
            library_records.migrate_venue_columns(c)
            library_folders.migrate(c)
            # One current source per paper (HOF-20261121-002 r2): pdf_sha256 added once, every row kept.
            library_service.migrate_sources(c)
            mcp_writes.migrate(c)
            extension_access.migrate(c)
            # Single-paper opening counts only that paper's notes (architecture 06, D2).
            c.execute('CREATE INDEX IF NOT EXISTS notes_paper ON notes(paper_id)')
        # One-time upgrades run after the schema exists, outside any open transaction.
        schema_upgrades.stable_addresses(self.db, self.data)
        schema_upgrades.remove_starred(self.db, self.data)
        schema_upgrades.authors_list(self.db, self.data, library_rules)
        schema_upgrades.folder_single_source(self.db, self.data)
        # A PDF replacement interrupted by a crash: put the old file back or finish removing it (PD-REF-003).
        paper_import.recover_replacements(self)
        # Uploads waiting for the user's decision, local and extension (PD-LIB-001 批量与恢复, PD-EXT-001 后台及并发):
        # Keep complete undecided inputs; only a receipt proves settlement.
        self.migrate_retention()
        pending_imports.recover(self,self.completed_imports())
        # A backup restore interrupted mid-apply is finished or discarded, stale previews removed (PD-DAT-006).
        settings_service.recover_restores(self)
        from backend.settings import edit_drafts
        self.draft_migration = edit_drafts.migrate(self)
        self.retention = retention.Worker(self)

    def get_settings(self):
        stored = json.loads(self.settings_path.read_text()) if self.settings_path.exists() else None
        # A new data directory starts on OpenAI GPT-6.1 Terra · Medium (HOF-20261122-018); an existing settings file keeps
        # the model values it was always read with, and no reasoning effort is invented for it (absent = service default,
        # nothing sent), so upgrading never changes an existing user's AI service, its requests or a translation that
        # follows it (PD-NET-003).
        model = NEW_INSTALL_MODEL if stored is None else LEGACY_MODEL
        defaults = {**model, 'api_key': '',
                    # Window (tokens) the user entered for a model without a trusted preset; 0 = not entered (PD-AI-001).
                    'context_window': 0,
                    # Stored configuration of every AI model service other than the selected one (PD-NET-003).
                    'model_profiles': {},
                    'translation_provider': 'microsoft', 'translation_url': ENGINES['microsoft']['url'], 'translation_keys': {}, 'translation_target': 'zh',
                    'dictionary_provider': 'youdao_dict', 'selection_action': 'translate', 'ai_instructions': ''}
        if stored is not None:
            # The pre-r1 character limit is no longer a budget: it is kept, renamed, never deleted (HOF-20261121-009).
            if 'context_chars' in stored:
                legacy = stored.pop('context_chars')
                stored.setdefault('legacy_context_chars', legacy)
            defaults.update(stored)
        provider, endpoint = defaults['translation_provider'], defaults['translation_url']
        # Migrate the previous single-engine key without returning it to the browser.
        # Keys live only in translation_keys; a stray single key in the file is never read (architecture 05 M0).
        defaults.pop('translation_key', None)
        profile = defaults['translation_keys'].get(provider, {})
        defaults['translation_key'] = profile.get('key', '') if profile.get('url') == endpoint else ''
        return defaults

    def paper(self, pid):
        with self.connect() as c:
            row = c.execute('SELECT * FROM papers WHERE id=?', (pid,)).fetchone()
        if row is None:
            raise NotFound('文献不存在')
        return dict(row)

    def pdf_path(self, p):
        path = self.files / p['filename']
        if not p['filename'] or not path.is_file():
            raise NotFound('这条文献还没有 PDF，请先添加文件')
        return path

    def pdf(self, pid):
        return fitz.open(self.pdf_path(self.paper(pid)))


    def migrate_retention(self):
        from backend.shared import request_identity
        from backend.analysis import service as analysis_service
        analysis_service.migrate_retention(self)
        retention.migrate(self)
        with self.connect() as c:
            mcp_retention.migrate(c)
            extension_access.migrate_request_keys(c)
        pending_imports.migrate_request_keys(self, request_identity.upgrade,self.completed_imports())
        settings_service.register_retention(self)
        from backend.settings import client_state
        client_state.recover(self)

    def completed_imports(self):
        with self.connect() as c:
            return extension_access.completed_imports(c) | {(pending_imports.LOCAL,k) for k in library_records.completed_uploads(c)}

    def sweep_retention(self, now):
        if getattr(self, 'restore_pending', ''):
            return {'operations': 0, 'artifacts': 0, 'files': 0}
        with self.lock, self.connect() as c:
            from backend.analysis import service as analysis_service
            analysis_service.sweep_retention(self, c)
            result = mcp_retention.sweep(c, self, now)
            extension_access.expire_imports(c, now)
            library_records.expire_number_reservations(c, now)
            library_records.expire_uploads(c, now)
            return {**result, 'files': retention.sweep_files(c, self, now) + settings_service.cleanup_retention(self, now)}

    def delete_paper_copies(self, c, pid):
        """Queue durable copy cleanup inside the paper deletion transaction."""
        from backend.settings import edit_drafts
        from backend.analysis import service as analysis_service
        analysis_service.delete_cache(c, library_records.stored(c,pid)['sha256'])
        mcp_retention.delete_paper(self, c, pid)
        edit_drafts.delete_paper(self, c, pid)

    def forget_deleted_paper(self, pid):
        """Drop request memory only after the delete commits, while holding self.lock."""
        metadata_repair.forget_paper(self, pid)
        for key, value in list(self.previews.items()):
            if mcp_retention.without_paper(value, pid) != value:
                del self.previews[key]
