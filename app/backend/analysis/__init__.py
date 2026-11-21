"""PDF analysis domain (architecture 04 section 7, architecture 06 D3–D5).

`jobs.AnalysisService` schedules full-PDF analysis in one spawned process (`worker`) with a disposable
per-data-directory cache (`cache`). `figures` and `references` hold the analysis tasks; `figures.FigureCatalog`
and `routes.router(ctx)` serve one data directory's corrections and HTTP routes.

Public modules (ADR-07 D11; PUBLIC_MODULES below, checked by tests/backend/test_architecture_sql.py): service only.
"""
PUBLIC_MODULES = ('service',)
