"""Reading domain: opening and saved positions, reading time, PDF pages and coordinates, selection text.

Public modules (ADR-07 D11), the only ones other domains and the entry adapters import (PUBLIC_MODULES below,
checked by tests/backend/test_architecture_sql.py):
- service: opening details, the one reading-position write, position provenance reads, reading time, restore merge.
- rules: pure selection-text, selection-anchor and position-provenance rules.
- pdf: the PDF adapter (PyMuPDF): page rendering, region crops and the displayed-page coordinate conversion that
  note exports, analysis and translation previews use.
"""
PUBLIC_MODULES = ('service', 'rules', 'pdf')
