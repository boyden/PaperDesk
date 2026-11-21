"""Shared database schema upgrades.

Public modules (ADR-07 D11; PUBLIC_MODULES below, checked by tests/backend/test_architecture_sql.py): none. The startup
schema and the one-time upgrades are run only by the application assembly (context.py).
"""
PUBLIC_MODULES = ()
