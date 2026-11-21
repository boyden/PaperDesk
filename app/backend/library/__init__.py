"""Library domain: papers, authors, folders, terms, PDF import, metadata repair and library exports.

Public modules (ADR-07 D11), the only ones other domains and the entry adapters import (PUBLIC_MODULES below,
checked by tests/backend/test_architecture_sql.py):
- service: library use cases and queries: the library view, page texts, paper sources, exports, restore merges.
- rules: pure library rules: the author-list and keyword/affiliation codecs (PD-LIB-016/017) and the short-ID format;
  note exports print a paper's byline with it.
- records: paper rows read and written inside the caller's transaction, including the one new-paper write; the batch
  API importers, the backup restore and the MCP/extension entries call. Kept apart from service.py by size (D12).
- folders: the folder tree and paper memberships inside the caller's transaction; same reason as records.
- pdf_import: the PDF file adapter (PyMuPDF): import, add-PDF and replace with their validation; pending_imports and
  the MCP import write through it.
- pending_imports: the one import judgement (bytes, then the paper's actual title) shared by the web upload and the
  browser extension, the uploads waiting for the user's decision with their server-side staging, and the choices
  check / replace / attach / import / keep re-checked under the library lock (PD-LIB-001, PD-EXT-001).
- readpaper_sources: the archived ReadPaper source records and their conversion ledger with its identity rule
  (`stable`); the ReadPaper import adapter's only access to these library tables.
"""
PUBLIC_MODULES = ('service', 'rules', 'records', 'folders', 'pdf_import', 'pending_imports', 'readpaper_sources')
