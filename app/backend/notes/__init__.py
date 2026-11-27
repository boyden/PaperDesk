"""Notes domain: pure note rules (`rules`), the note, history, order and attachment use cases (`service`),
their web routes (`routes`) and the note, annotated-PDF and bilingual exports (`exports`).

Public modules (ADR-07 D11), the only ones other domains and the entry adapters import (PUBLIC_MODULES below,
checked by tests/backend/test_architecture_sql.py):
- service, rules.
- exports: the notes' document and PDF export adapter (PyMuPDF, Markdown): the library's per-paper export dispatch
  hands it the annotated-PDF, Markdown and HTML kinds, and MCP its bilingual export.
- ai_results: authoritative AI answer-to-note saving and its portable source copy.
- origins: current-note source mappings; assembly migrates them, deleting a note removes its aliases.
"""
PUBLIC_MODULES = ('service', 'rules', 'exports', 'ai_results', 'origins')
